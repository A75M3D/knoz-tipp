import { createHash } from 'node:crypto';

export type ProviderFailure = Error & {
  provider: 'Gemini' | 'OpenRouter';
  status?: number;
  retryable: boolean;
};

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_OPENROUTER_MODEL = 'google/gemini-3.5-flash';
const DEFAULT_TIMEOUT_MS = 25_000;
const MAX_TIMEOUT_MS = 60_000;
const DEFAULT_OPENROUTER_CHAIN_TIMEOUT_MS = 80_000;
const MAX_OPENROUTER_CHAIN_TIMEOUT_MS = 100_000;

class AiProviderError extends Error implements ProviderFailure {
  constructor(
    message: string,
    readonly provider: ProviderFailure['provider'],
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export class InvalidGeneratedOutputError extends Error {
  constructor() {
    super('The AI provider returned an invalid question set.');
    this.name = 'InvalidGeneratedOutputError';
  }
}

export function shouldFallbackToOpenRouter(error: unknown) {
  return error instanceof InvalidGeneratedOutputError
    || (error instanceof AiProviderError && error.provider === 'Gemini' && error.retryable);
}

export function openRouterModel() {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
}

function requestTimeoutMs() {
  const configured = Number(process.env.AI_PROVIDER_TIMEOUT_MS);
  return Number.isInteger(configured) ? Math.max(5_000, Math.min(MAX_TIMEOUT_MS, configured)) : DEFAULT_TIMEOUT_MS;
}

function openRouterChainTimeoutMs() {
  const configured = Number(process.env.OPENROUTER_CHAIN_TIMEOUT_MS);
  return Number.isInteger(configured)
    ? Math.max(10_000, Math.min(MAX_OPENROUTER_CHAIN_TIMEOUT_MS, configured))
    : DEFAULT_OPENROUTER_CHAIN_TIMEOUT_MS;
}

function openRouterKeys() {
  const keys: Array<{ slot: string; key: string }> = [];
  const baseKey = process.env.OPENROUTER_API_KEY?.trim();
  if (baseKey) keys.push({ slot: '0', key: baseKey });
  for (let slot = 1; slot <= 32; slot += 1) {
    const key = process.env[`OPENROUTER_API_KEY_${slot}`]?.trim();
    if (key) keys.push({ slot: String(slot), key });
  }
  // Include the unsuffixed key as slot 0 alongside numbered keys; ignore duplicate secrets.
  return keys.filter((candidate, index) => keys.findIndex(item => item.key === candidate.key) === index);
}

export function hasOpenRouterKeys() {
  return openRouterKeys().length > 0;
}

/** Rendezvous hashing keeps each UID's key order stable and minimizes reassignment when slots are added. */
function keysForUser(uid: string, keys: Array<{ slot: string; key: string }>) {
  return keys.map(candidate => ({
    candidate,
    score: createHash('sha256').update(`${uid}\0${candidate.slot}`).digest('hex'),
  })).sort((a, b) => b.score.localeCompare(a.score)).map(item => item.candidate);
}

function retryableStatus(status: number) {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function tryNextOpenRouterKey(status: number) {
  return retryableStatus(status) || status === 401 || status === 402 || status === 403;
}

export async function generateWithGemini(prompt: string) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new AiProviderError('Gemini is not configured.', 'Gemini', false, 503);

  let response: Response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || 'gemini-3.8-flash')}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(requestTimeoutMs()),
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.35 } }),
    });
  } catch {
    throw new AiProviderError('Gemini request failed.', 'Gemini', true);
  }

  if (!response.ok) throw new AiProviderError('Gemini request failed.', 'Gemini', retryableStatus(response.status), response.status);
  const data = await response.json().catch(() => null) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null;
  const text = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim();
  if (!text) throw new AiProviderError('Gemini returned no generated content.', 'Gemini', true, response.status);
  return text;
}

function responseSchema(questionCount: number) {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['questions'],
    properties: {
      questions: {
        type: 'array',
        minItems: questionCount,
        maxItems: questionCount,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['text', 'type', 'options', 'correct', 'explanation', 'source'],
          properties: {
            text: { type: 'string' },
            type: { type: 'string', enum: ['single', 'multiple', 'true-false'] },
            options: { type: 'array', items: { type: 'string' } },
            correct: { type: 'array', items: { type: 'integer' } },
            explanation: { type: 'string' },
            source: { type: 'string' },
          },
        },
      },
    },
  };
}

export async function generateWithOpenRouter(prompt: string, uid: string, questionCount: number) {
  const keys = openRouterKeys();
  if (keys.length === 0) throw new AiProviderError('OpenRouter is not configured.', 'OpenRouter', false, 503);
  const assignedKeys = keysForUser(uid, keys);
  const model = openRouterModel();
  const deadline = Date.now() + openRouterChainTimeoutMs();
  let lastError: unknown;
  for (let index = 0; index < assignedKeys.length; index += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    const assigned = assignedKeys[index];
    try {
      const response = await fetch(OPENROUTER_BASE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${assigned.key}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(Math.min(requestTimeoutMs(), remainingMs)),
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.35,
          max_tokens: Math.min(16_000, 1_200 + questionCount * 350),
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'generated_exam', strict: true, schema: responseSchema(questionCount) },
          },
        }),
      });

      if (!response.ok) {
        const failure = new AiProviderError('OpenRouter request failed.', 'OpenRouter', tryNextOpenRouterKey(response.status), response.status);
        if (!failure.retryable || index === assignedKeys.length - 1) throw failure;
        lastError = failure;
        continue;
      }

      const data = await response.json().catch(() => null) as { choices?: Array<{ message?: { content?: unknown } }> } | null;
      const content = data?.choices?.[0]?.message?.content;
      const text = typeof content === 'string'
        ? content.trim()
        : Array.isArray(content)
          ? content.map(part => part && typeof part === 'object' && 'text' in part ? String((part as { text: unknown }).text) : '').join('').trim()
          : '';
      if (!text) {
        const failure = new AiProviderError('OpenRouter returned no generated content.', 'OpenRouter', true, response.status);
        if (index === assignedKeys.length - 1) throw failure;
        lastError = failure;
        continue;
      }
      return { text, model };
    } catch (error) {
      if (error instanceof AiProviderError) {
        if (!error.retryable || index === assignedKeys.length - 1) throw error;
        lastError = error;
        continue;
      }
      const failure = new AiProviderError('OpenRouter request failed.', 'OpenRouter', true);
      if (index === assignedKeys.length - 1) throw failure;
      lastError = failure;
    }
  }
  throw lastError instanceof Error ? lastError : new AiProviderError('OpenRouter request failed.', 'OpenRouter', true);
}
