import { describe, expect, it } from 'vitest';

const MAX_SOURCE_CHARS = 180_000;
const MAX_QUESTIONS = 50;

function validate(sourceText: unknown, questionCount: unknown) {
  const text = typeof sourceText === 'string' ? sourceText.trim() : '';
  const count = Number(questionCount ?? 10);
  return Boolean(text) && text.length <= MAX_SOURCE_CHARS && Number.isInteger(count) && count >= 1 && count <= MAX_QUESTIONS;
}

describe('generate-exam request validation', () => {
  it('accepts bounded source text and question count', () => {
    expect(validate('محتوى طبي موثوق', 10)).toBe(true);
  });
  it('rejects empty or oversized source text', () => {
    expect(validate('   ', 10)).toBe(false);
    expect(validate('x'.repeat(MAX_SOURCE_CHARS + 1), 10)).toBe(false);
  });
  it('rejects invalid question counts', () => {
    expect(validate('text', 0)).toBe(false);
    expect(validate('text', 51)).toBe(false);
    expect(validate('text', 1.5)).toBe(false);
  });
});
