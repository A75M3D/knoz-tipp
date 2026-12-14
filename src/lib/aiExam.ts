import { getCurrentUserIdToken } from './auth';
import { apiErrorMessage } from './apiErrors';

export type QuestionType = 'single' | 'multiple' | 'true-false';
export type GeneratedExamQuestion = {
  text: string;
  type: QuestionType;
  options: string[];
  correct: number[];
  explanation: string;
  source?: string;
};

export type GeneratedExam = { questions: GeneratedExamQuestion[]; difficulty?: 'easy' | 'medium' | 'hard' };

export async function generateExamFromText(
  sourceText: string,
  questionCount: number,
  difficulty: 'easy' | 'medium' | 'hard' = 'medium',
  mode: 'student' | 'admin' = 'student',
): Promise<GeneratedExam> {
  const text = sourceText.trim();
  if (!text) throw new Error('لا يوجد نص قابل للتحليل من ملف PDF.');
  if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 50) throw new Error('عدد الأسئلة يجب أن يكون بين 1 و50.');
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/generate-exam', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ sourceText: text, questionCount, difficulty, mode }),
  });
  const payload = await response.json().catch(() => ({})) as { exam?: GeneratedExam; error?: unknown };
  if (!response.ok || !payload.exam) throw new Error(apiErrorMessage(payload.error, 'تعذر إنشاء الاختبار حالياً.'));
  return payload.exam;
}
