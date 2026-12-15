import { describe, expect, it } from 'vitest';
import { normalizePublicExternalExam } from './student-external-exams';

function item(data: Record<string, unknown>) {
  return { id: 'exam-1', data: () => data };
}

describe('normalizePublicExternalExam', () => {
  it('returns a published exam with a valid HTTPS URL and normalized fields', () => {
    expect(normalizePublicExternalExam(item({ title: ' امتحان الأحياء ', description: ' وصف ', url: 'https://docs.google.com/forms/d/e/example/viewform', academicLevel: 2, published: true }))).toEqual({
      id: 'exam-1', title: 'امتحان الأحياء', description: 'وصف', url: 'https://docs.google.com/forms/d/e/example/viewform', academicLevel: 2, published: true,
    });
  });

  it('does not expose unpublished exams or malformed/external unsafe URLs', () => {
    expect(normalizePublicExternalExam(item({ title: 'مخفي', url: 'https://example.com', published: false }))).toBeNull();
    expect(normalizePublicExternalExam(item({ title: 'رابط غير آمن', url: 'javascript:alert(1)', published: true }))).toBeNull();
  });

  it('defaults invalid academic levels without dropping a safe exam', () => {
    expect(normalizePublicExternalExam(item({ title: 'امتحان', url: 'https://example.com/form', academicLevel: 99, published: true }))?.academicLevel).toBe(1);
  });
});
