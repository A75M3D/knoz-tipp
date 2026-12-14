import { describe, expect, it } from 'vitest';
import { loadLocalStudentExams, privateExamActiveKey, readLocalStudentExam, saveLocalStudentExam, type LocalStudentExam } from './privateExamStorage';

class MemoryStorage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  key(index: number) { return Array.from(this.values.keys())[index] || null; }
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

const examFor = (ownerUid: string, id: string): LocalStudentExam => ({
  id, ownerUid, name: `${id}.pdf`, size: 123,
  exam: { difficulty: 'medium', questions: [{ text: 'سؤال؟', type: 'single', options: ['A', 'B', 'C', 'D'], correct: [0], explanation: '' }] },
  attempts: [{ score: 100, answers: [[0]], submittedAt: '2026-12-14T12:00:00.000Z' }],
  answers: [[1]], createdAt: '2026-12-14T11:00:00.000Z', updatedAt: '2026-12-14T12:00:00.000Z',
});

describe('private PDF exam local storage', () => {
  it('restores generated questions, draft answers and history from browser storage', () => {
    const storage = new MemoryStorage();
    const exam = examFor('uid-a', 'file-hash');
    saveLocalStudentExam(storage, exam);
    storage.setItem(privateExamActiveKey('uid-a'), exam.id);
    expect(readLocalStudentExam(storage, 'uid-a', exam.id)).toEqual(exam);
    expect(loadLocalStudentExams(storage, 'uid-a')).toEqual([exam]);
  });

  it('isolates local exams between students sharing one browser', () => {
    const storage = new MemoryStorage();
    saveLocalStudentExam(storage, examFor('uid-a', 'same-file'));
    saveLocalStudentExam(storage, examFor('uid-b', 'same-file'));
    expect(loadLocalStudentExams(storage, 'uid-a').map(exam => exam.ownerUid)).toEqual(['uid-a']);
    expect(loadLocalStudentExams(storage, 'uid-b').map(exam => exam.ownerUid)).toEqual(['uid-b']);
  });

  it('ignores corrupt and foreign records instead of displaying them', () => {
    const storage = new MemoryStorage();
    storage.setItem('knooz-private-exam:uid-a:broken', '{');
    storage.setItem('knooz-private-exam:uid-a:foreign', JSON.stringify(examFor('uid-b', 'foreign')));
    expect(loadLocalStudentExams(storage, 'uid-a')).toEqual([]);
  });
});
