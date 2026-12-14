export function apiErrorMessage(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value instanceof Error && value.message.trim()) return value.message.trim();
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    for (const key of ['message', 'error', 'detail', 'description']) {
      const nested = record[key];
      if (typeof nested === 'string' && nested.trim()) return nested.trim();
      if (nested && typeof nested === 'object') {
        const nestedMessage = apiErrorMessage(nested, '');
        if (nestedMessage) return nestedMessage;
      }
    }
  }
  return fallback;
}
