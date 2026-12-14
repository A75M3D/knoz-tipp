import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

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
