export type ProviderFailure = Error & {
  provider: 'Gemini';
  status?: number;
  retryable: boolean;
};

const DEFAULT_TIMEOUT_MS = 25_000;
const MAX_TIMEOUT_MS = 60_000;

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

function requestTimeoutMs() {
  const configured = Number(process.env.AI_PROVIDER_TIMEOUT_MS);
  return Number.isInteger(configured) ? Math.max(5_000, Math.min(MAX_TIMEOUT_MS, configured)) : DEFAULT_TIMEOUT_MS;
}

function retryableStatus(status: number) {
  return status === 408 || status === 425 || status === 429 || status >= 500;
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
