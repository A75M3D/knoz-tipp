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

const TEXT_FIELDS = ['ar', 'text', 'label', 'value', 'name', 'title', 'en'] as const;

/**
 * Convert only readable scalar/localized text to a string. Unknown objects are
 * rejected instead of becoming the literal JavaScript string "[object Object]".
 */
export function normalizeExamText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value.trim() || fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) {
    const parts = value.map(item => normalizeExamText(item)).filter(Boolean);
    return parts.join('، ') || fallback;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const field of TEXT_FIELDS) {
      if (field in record) {
        const text = normalizeExamText(record[field]);
        if (text) return text;
      }
    }
  }
  return fallback;
}

export function normalizeExamQuestion(value: unknown): ExamQuestion | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const question = value as Record<string, unknown>;
  const text = normalizeExamText(question.text);
  const type: QuestionType | null = question.type === 'single' || question.type === 'multiple' || question.type === 'true-false'
    ? question.type
    : null;
  if (!text || !type || !Array.isArray(question.options)) return null;
  const options = question.options.map(option => normalizeExamText(option));
  if (options.some(option => !option)) return null;
  const correctSource = Array.isArray(question.correct) ? question.correct : typeof question.correct === 'number' ? [question.correct] : [];
  const correct = correctSource.map(Number);
  const explanation = normalizeExamText(question.explanation);
  const source = normalizeExamText(question.source);
  const normalized: ExamQuestion = {
    text,
    type,
    options,
    correct,
    explanation,
    ...(source ? { source } : {}),
  };
  return validateQuestion(normalized) ? null : normalized;
}

export function validateQuestion(question: Partial<ExamQuestion>): string | null {
  if (typeof question.text !== 'string' || !question.text.trim()) return 'نص السؤال مطلوب ويجب أن يكون نصاً صالحاً.';
  const type = question.type;
  if (type !== 'single' && type !== 'multiple' && type !== 'true-false') return 'نوع السؤال غير صالح.';
  if (!Array.isArray(question.options) || question.options.some(option => typeof option !== 'string' || !option.trim())) {
    return 'يجب أن تكون خيارات السؤال نصوصاً صالحة.';
  }
  const options = question.options;
  const correct = Array.isArray(question.correct) ? question.correct.map(Number) : [];
  const expected = type === 'true-false' ? 2 : 4;
  if (options.length !== expected) return 'عدد الخيارات أو محتواها غير صالح.';
  if (type === 'true-false' && (options[0] !== 'صحيح' || options[1] !== 'خطأ')) return 'أسئلة صح وخطأ يجب أن تستخدم صحيح/خطأ.';
  const minCorrect = type === 'multiple' ? 2 : 1;
  if (correct.length < minCorrect || (type !== 'multiple' && correct.length !== 1) || new Set(correct).size !== correct.length || correct.some(index => !Number.isInteger(index) || index < 0 || index >= expected)) return 'الإجابات الصحيحة غير صالحة.';
  return null;
}

export function validateExam(title: string, questions: ExamQuestion[], difficulty: Difficulty): string | null {
  if (typeof title !== 'string' || !title.trim()) return 'عنوان الامتحان مطلوب ويجب أن يكون نصاً صالحاً.';
  if (!['easy', 'medium', 'hard'].includes(difficulty)) return 'مستوى الصعوبة غير صالح.';
  if (!Array.isArray(questions) || !questions.length || questions.length > 50) return 'عدد الأسئلة يجب أن يكون بين 1 و50.';
  for (const question of questions) {
    if (!question || typeof question !== 'object') return 'بيانات أحد الأسئلة غير صالحة.';
    const error = validateQuestion(question);
    if (error) return error;
  }
  return null;
}

export function publicQuestion(question: ExamQuestion) {
  const normalized = normalizeExamQuestion(question);
  if (!normalized) return null;
  const { correct: _correct, explanation: _explanation, source: _source, ...safe } = normalized;
  return safe;
}
