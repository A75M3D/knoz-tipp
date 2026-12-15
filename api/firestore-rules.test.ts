import { readFile } from 'node:fs/promises';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const emulator = process.env.FIRESTORE_EMULATOR_HOST;
const rulesDescribe = emulator ? describe : describe.skip;

rulesDescribe('Firestore external exam access rules (Firebase Emulator)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    const [host, rawPort] = (emulator as string).split(':');
    testEnv = await initializeTestEnvironment({
      projectId: 'demo-knoz-tipp-rules',
      firestore: { host, port: Number(rawPort), rules: await readFile('firestore.rules', 'utf8') },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async context => {
      await setDoc(doc(context.firestore(), 'externalExams', 'published'), { title: 'امتحان منشور', url: 'https://example.com/form', published: true });
    });
  });

  afterAll(async () => { await testEnv?.cleanup(); });

  it('denies direct exam reads to signed-in non-admin users', async () => {
    const student = testEnv.authenticatedContext('student-1').firestore();
    await assertFails(getDoc(doc(student, 'externalExams', 'published')));
  });

  it('denies direct exam reads to unauthenticated visitors', async () => {
    const guest = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(guest, 'externalExams', 'published')));
  });

  it('allows an admin claim to read an external exam', async () => {
    const admin = testEnv.authenticatedContext('admin-1', { admin: true }).firestore();
    const result = await assertSucceeds(getDoc(doc(admin, 'externalExams', 'published')));
    expect(result.exists()).toBe(true);
  });

  it('allows the configured admin email to manage external exams without an admin claim', async () => {
    const admin = testEnv.authenticatedContext('admin-email', { email: 'knozsupport@gmail.com', email_verified: true }).firestore();
    const result = await assertSucceeds(getDoc(doc(admin, 'externalExams', 'published')));
    expect(result.exists()).toBe(true);
    await assertSucceeds(setDoc(doc(admin, 'externalExams', 'created-by-email-admin'), {
      title: 'امتحان أضافه المشرف',
      url: 'https://example.com/new-form',
      published: true,
    }));
  });

  it('denies admin privileges to an unverified account using the configured admin email', async () => {
    const unverified = testEnv.authenticatedContext('unverified-admin-email', {
      email: 'knozsupport@gmail.com',
      email_verified: false,
    }).firestore();
    await assertFails(getDoc(doc(unverified, 'externalExams', 'published')));
    await assertFails(setDoc(doc(unverified, 'externalExams', 'unauthorized'), {
      title: 'محاولة غير مصرح بها',
      url: 'https://example.com/form',
      published: true,
    }));
  });
});
