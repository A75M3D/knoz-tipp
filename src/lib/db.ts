import Dexie, { type EntityTable } from 'dexie';
import type { StudentProgress } from './data';

export const localDb = new Dexie('knoz-tibb') as Dexie & { progress: EntityTable<StudentProgress & { id: string }, 'id'> };
localDb.version(1).stores({ progress: 'id' });
export async function getLocalProgress(): Promise<StudentProgress> { return (await localDb.progress.get('student')) ?? { completed: 0, streak: 0, lastVisited: new Date().toISOString() }; }
export async function saveLocalProgress(progress: StudentProgress) { await localDb.progress.put({ id: 'student', ...progress }); }
