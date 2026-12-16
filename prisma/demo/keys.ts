/*
 * Ownership markers for the fictional "Aster Commerce Group" demo dataset.
 * A record is demo-owned only if it matches one of these markers; the demo
 * seed never writes to anything else.
 */

import { DEMO_EMAIL_DOMAIN } from '@/common/constant/demo.constants';

export { DEMO_EMAIL_DOMAIN };

/* AwsAccount.externalId prefix that marks an account as demo-owned. */
export const DEMO_EXTERNAL_ID_PREFIX = 'crgp-demo-';

/* CloudResource.resourceIdentifier prefix for manual (non-AWS) demo resources. */
export const DEMO_MANUAL_ID_PREFIX = 'manual-demo-';

/* Reserved Project.projectCode range: de000000-0000-4000-8000-00000000000N */
export function demoProjectCode(n: number): string {
  return `de000000-0000-4000-8000-${n.toString().padStart(12, '0')}`;
}

export function demoEmail(localPart: string): string {
  return `${localPart}${DEMO_EMAIL_DOMAIN}`;
}

/* Emails created by the legacy development seed (prisma/seeds/user.seed.ts),
 * whose shared password is in public git history. */
export const LEGACY_SEED_EMAILS = [
  'admin@crgp.com',
  'alice@crgp.com',
  'bob@crgp.com',
  'charlie@crgp.com',
  'david@crgp.com',
  'emma@crgp.com'
];
