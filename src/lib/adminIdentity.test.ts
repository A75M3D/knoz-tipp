import { describe, expect, it } from 'vitest';
import { isAdminIdentity } from './adminIdentity';

describe('client admin identity policy', () => {
  it('requires a verified configured email unless a trusted admin claim is present', () => {
    expect(isAdminIdentity('knozsupport@gmail.com', false, undefined)).toBe(false);
    expect(isAdminIdentity('KnozSupport@gmail.com', true, undefined)).toBe(true);
    expect(isAdminIdentity('other@example.com', false, true)).toBe(true);
  });
});
