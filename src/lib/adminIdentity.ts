export const ADMIN_EMAIL = 'knozsupport@gmail.com';

export function isAdminIdentity(email: string | null | undefined, emailVerified: boolean, adminClaim: unknown) {
  return adminClaim === true || (emailVerified && (email || '').trim().toLowerCase() === ADMIN_EMAIL);
}
