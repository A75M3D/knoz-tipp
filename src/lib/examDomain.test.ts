import { describe, expect, it } from 'vitest';
import { normalizeExamQuestion, normalizeExamText, validateExam } from './examDomain';

describe('exam data normalization', () => {
  it('reads localized text fields without coercing objects to JavaScript object strings', () => {
    expect(normalizeExamText({ ar: 'اختبار الأحياء', en: 'Biology exam' })).toBe('اختبار الأحياء');
    expect(normalizeExamText({ label: { text: 'خيار صحيح' } })).toBe('خيار صحيح');
    expect(normalizeExamText({ unexpected: true }, 'قيمة غير صالحة')).toBe('قيمة غير صالحة');
    expect(normalizeExamText({ unexpected: true })).not.toContain('[object Object]');
  });

  it('normalizes valid question objects and rejects object-valued question/options', () => {
    const valid = normalizeExamQuestion({ text: 'ما العضو؟', type: 'single', options: ['قلب', 'رئة', 'كبد', 'كلية'], correct: [0], explanation: '' });
    expect(valid?.text).toBe('ما العضو؟');
    expect(normalizeExamQuestion({ text: { unexpected: 'value' }, type: 'single', options: ['A', 'B', 'C', 'D'], correct: [0] })).toBeNull();
    expect(normalizeExamQuestion({ text: 'سؤال', type: 'single', options: ['A', { value: 'B' }, 'C', 'D'], correct: [0] })?.options[1]).toBe('B');
  });

  it('requires every saved exam question to have strict string text fields', () => {
    const error = validateExam('امتحان', [{ text: 'سؤال', type: 'single', options: ['A', 'B', 'C', 'D'], correct: [0], explanation: '' }, { text: { label: 'bad' } as unknown as string, type: 'single', options: ['A', 'B', 'C', 'D'], correct: [0], explanation: '' }], 'medium');
    expect(error).toContain('نص السؤال');
  });
});
