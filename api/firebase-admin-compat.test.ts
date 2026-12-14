import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { createPrivateKey, generateKeyPairSync } from 'node:crypto';
import { normalizeFirebasePrivateKey } from './_auth.js';

describe('Firebase Admin CommonJS compatibility', () => {
  it('loads the auth entrypoint when synchronous require(ESM) is disabled', () => {
    expect(() => {
      execFileSync(
        process.execPath,
        ['--no-experimental-require-module', '-e', "require('firebase-admin/auth')"],
        { cwd: process.cwd(), stdio: 'pipe' },
      );
    }).not.toThrow();
  });
});

describe('Firebase Admin private key normalization', () => {
  const pem = generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey
    .export({ type: 'pkcs8', format: 'pem' })
    .toString();
  const normalizedPem = pem.trim();

  it('unquotes and converts escaped PEM line breaks', () => {
    const quoted = normalizeFirebasePrivateKey(JSON.stringify(pem));
    const singleEscaped = normalizeFirebasePrivateKey(`'${pem.replace(/\n/g, '\\n')}'`);
    const doubleEscaped = normalizeFirebasePrivateKey(pem.replace(/\n/g, '\\\\n'));

    expect(quoted).toBe(normalizedPem);
    expect(singleEscaped).toBe(normalizedPem);
    expect(doubleEscaped).toBe(normalizedPem);
    expect(() => createPrivateKey(quoted!)).not.toThrow();
  });

  it('extracts private_key from a service-account JSON value', () => {
    const value = JSON.stringify({ private_key: pem });
    expect(normalizeFirebasePrivateKey(value)).toBe(normalizedPem);
  });

  it('normalizes CRLF line endings and handles empty input', () => {
    expect(normalizeFirebasePrivateKey(pem.replace(/\n/g, '\r\n'))).toBe(normalizedPem);
    expect(normalizeFirebasePrivateKey(undefined)).toBeUndefined();
    expect(normalizeFirebasePrivateKey('  ')).toBeUndefined();
  });
});
