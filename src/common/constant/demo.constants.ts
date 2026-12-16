/*
 * The demo ADMIN password is published, so demo accounts may only be used while
 * DEMO_MODE enforces read-only access. An account is a demo account if it is
 * either:
 *  - on the reserved domain of the fictional users (RFC 2606, cannot belong to
 *    a real person), or
 *  - the published login below, matched exactly: crgp.com is a real domain, so
 *    its other addresses must stay ordinary accounts.
 */
export const DEMO_EMAIL_DOMAIN = '@aster-demo.example';

export const DEMO_PUBLIC_ADMIN_EMAIL = 'demo@crgp.com';

export function isDemoEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return (
    normalized === DEMO_PUBLIC_ADMIN_EMAIL ||
    normalized.endsWith(DEMO_EMAIL_DOMAIN)
  );
}
