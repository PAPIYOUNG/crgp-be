/*
 * Reserved email domain of the fictional demo users (RFC 2606, cannot belong
 * to a real person). The demo ADMIN password is published, so these accounts
 * may only be used while DEMO_MODE enforces read-only access.
 */
export const DEMO_EMAIL_DOMAIN = '@aster-demo.example';

export function isDemoEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);
}
