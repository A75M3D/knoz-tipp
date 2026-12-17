import type { GeneratedExam } from './aiExam';

export const PRIVATE_EXAM_KEY_PREFIX = 'knooz-private-exam:';
export type PrivatePracticeAttempt = { score: number; answers: number[][]; submittedAt: string };
export type LocalStudentExam = {
  id: string;
  ownerUid: string;
  name: string;
  size: number;
  exam: GeneratedExam;
  attempts: PrivatePracticeAttempt[];
  answers: number[][];
  createdAt: string;
  updatedAt: string;
};

export function privateExamKey(ownerUid: string, id: string) {
  return `${PRIVATE_EXAM_KEY_PREFIX}${ownerUid}:${id}`;
}

export function privateExamActiveKey(ownerUid: string) {
  return `${PRIVATE_EXAM_KEY_PREFIX}${ownerUid}:active`;
}

function isLocalStudentExam(value: unknown, ownerUid: string): value is LocalStudentExam {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<LocalStudentExam>;
  return record.ownerUid === ownerUid
    && typeof record.id === 'string'
    && typeof record.name === 'string'
    && Boolean(record.exam && Array.isArray(record.exam.questions))
    && Array.isArray(record.attempts)
    && Array.isArray(record.answers);
}

export function readLocalStudentExam(storage: Pick<Storage, 'getItem'>, ownerUid: string, id: string): LocalStudentExam | null {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(privateExamKey(ownerUid, id)) || 'null');
    return isLocalStudentExam(parsed, ownerUid) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadLocalStudentExams(storage: Pick<Storage, 'length' | 'key' | 'getItem'>, ownerUid: string): LocalStudentExam[] {
  const prefix = `${PRIVATE_EXAM_KEY_PREFIX}${ownerUid}:`;
  const documents: LocalStudentExam[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix) || key === privateExamActiveKey(ownerUid)) continue;
    try {
      const parsed: unknown = JSON.parse(storage.getItem(key) || 'null');
      if (isLocalStudentExam(parsed, ownerUid)) documents.push(parsed);
    } catch {
      // An invalid legacy cache entry is ignored, never displayed as an exam.
    }
  }
  return documents.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function saveLocalStudentExam(storage: Pick<Storage, 'setItem'>, exam: LocalStudentExam) {
  storage.setItem(privateExamKey(exam.ownerUid, exam.id), JSON.stringify(exam));
}

export function deleteLocalStudentExam(storage: Pick<Storage, 'removeItem'>, ownerUid: string, id: string) {
  storage.removeItem(privateExamKey(ownerUid, id));
}
