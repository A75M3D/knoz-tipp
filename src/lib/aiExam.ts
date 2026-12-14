import { getCurrentUserIdToken } from './auth';

export type GeneratedExamQuestion = {
  text: string;
  options: string[];
  correct: number;
  explanation: string;
  source?: string;
};

export type GeneratedExam = { questions: GeneratedExamQuestion[] };

export async function generateExamFromText(sourceText: string, questionCount: number, mode: 'student' | 'admin' = 'student'): Promise<GeneratedExam> {
  const text = sourceText.trim();
  if (!text) throw new Error('لا يوجد نص قابل للتحليل من ملف PDF.');
  if (!Number.isInteger(questionCount) || questionCount < 1 || questionCount > 50) throw new Error('عدد الأسئلة يجب أن يكون بين 1 و50.');
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/generate-exam', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ sourceText: text, questionCount, mode }),
  });
  const payload = await response.json() as { exam?: GeneratedExam; error?: string };
  if (!response.ok || !payload.exam) throw new Error(payload.error || 'تعذر إنشاء الاختبار حالياً.');
  return payload.exam;
}
