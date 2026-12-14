export type Difficulty = 'easy' | 'medium' | 'hard';
export type QuestionType = 'single' | 'multiple' | 'true-false';

export type ExamQuestion = {
  text: string;
  type: QuestionType;
  options: string[];
  correct: number[];
  explanation: string;
  source?: string;
};

export type ExamVersion = {
  version: number;
  difficulty: Difficulty;
  questions: ExamQuestion[];
  createdAt?: string;
  publishedAt?: string;
};

export type ExamStatus = 'DRAFT' | 'ACTIVE' | 'INACTIVE';
export type ExamRecord = {
  id: string;
  title: string;
  documentId: string;
  difficulty: Difficulty;
  status: ExamStatus;
  published?: boolean;
  version: number;
  questionCount: number;
  items?: ExamQuestion[];
  createdAt?: string;
  publishedAt?: string;
  publishedBy?: string;
  sourceFileName?: string;
  versions?: ExamVersion[];
};

export function validateQuestion(question: Partial<ExamQuestion>): string | null {
  const type = question.type;
  const options = Array.isArray(question.options) ? question.options.map(String).map(value => value.trim()) : [];
  const correct = Array.isArray(question.correct) ? question.correct.map(Number) : [];
  const expected = type === 'true-false' ? 2 : 4;
  if (!String(question.text || '').trim()) return 'نص السؤال مطلوب.';
  if (type !== 'single' && type !== 'multiple' && type !== 'true-false') return 'نوع السؤال غير صالح.';
  if (options.length !== expected || options.some(option => !option)) return 'عدد الخيارات أو محتواها غير صالح.';
  if (type === 'true-false' && (options[0] !== 'صحيح' || options[1] !== 'خطأ')) return 'أسئلة صح وخطأ يجب أن تستخدم صحيح/خطأ.';
  const minCorrect = type === 'multiple' ? 2 : 1;
  if (correct.length < minCorrect || new Set(correct).size !== correct.length || correct.some(index => !Number.isInteger(index) || index < 0 || index >= expected)) return 'الإجابات الصحيحة غير صالحة.';
  return null;
}

export function validateExam(title: string, questions: ExamQuestion[], difficulty: Difficulty): string | null {
  if (!title.trim()) return 'عنوان الامتحان مطلوب.';
  if (!['easy', 'medium', 'hard'].includes(difficulty)) return 'مستوى الصعوبة غير صالح.';
  if (!questions.length || questions.length > 50) return 'عدد الأسئلة يجب أن يكون بين 1 و50.';
  for (const question of questions) {
    const error = validateQuestion(question);
    if (error) return error;
  }
  return null;
}

export function publicQuestion(question: ExamQuestion) {
  const { correct: _correct, explanation: _explanation, source: _source, ...safe } = question;
  return safe;
}
