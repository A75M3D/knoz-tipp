import { describe, expect, it } from 'vitest';
import { safeExternalExamUrl } from './externalExam';

describe('safeExternalExamUrl', () => {
  it('accepts and normalizes a valid HTTPS form URL', () => {
    expect(safeExternalExamUrl(' https://docs.google.com/forms/d/e/example/viewform ')).toBe('https://docs.google.com/forms/d/e/example/viewform');
  });

  it.each(['', 'javascript:alert(1)', 'http://example.com', '//example.com/path', 'https://', 'https://user:password@example.com'])('rejects an unsafe or malformed URL: %s', value => {
    expect(safeExternalExamUrl(value)).toBeNull();
  });

  it('rejects non-string values', () => {
    expect(safeExternalExamUrl(null)).toBeNull();
    expect(safeExternalExamUrl({ toString: () => 'https://example.com' })).toBeNull();
  });
});
