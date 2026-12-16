import { describe, expect, it } from 'vitest';
import { levelLeadersFromPublicDocuments } from './firestore';

describe('public level leaderboard documents', () => {
  it('maps only public leaderboard fields, clamps percentages, and sorts by level', () => {
    const leaders = levelLeadersFromPublicDocuments([
      { id: 'level-3', data: { userId: 'student-3', name: 'طالب ثالث', academicLevel: 3, percentage: 120, avatar: 'https://example.test/avatar.png', email: 'private@example.test' } },
      { id: 'level-1', data: { userId: 'student-1', name: 'طالب أول', academicLevel: 1, percentage: 20 } },
    ]);

    expect(leaders).toEqual([
      { id: 'student-1', userId: 'student-1', name: 'طالب أول', academicLevel: 1, percentage: 20, avatar: undefined },
      { id: 'student-3', userId: 'student-3', name: 'طالب ثالث', academicLevel: 3, percentage: 100, avatar: 'https://example.test/avatar.png' },
    ]);
    expect(leaders[1]).not.toHaveProperty('email');
  });

  it('ignores documents without a valid level leader summary', () => {
    expect(levelLeadersFromPublicDocuments([
      { id: 'private-ranking', data: { progress: 75, name: 'لا يوجد مستوى' } },
      { id: 'invalid-level', data: { name: 'مستوى غير صالح', academicLevel: 7, percentage: 90 } },
      { id: 'empty-name', data: { academicLevel: 2, percentage: 90 } },
    ])).toEqual([]);
  });
});
