/*
 * Guards for the destructive reset (demo-reset.ts). Kept separate from the
 * seed guards so that resetting never weakens the seed's non-demo protection.
 */
import { createHash } from 'node:crypto';
import { DemoTarget, targetLabel } from '../lib/demo-target';
import { SeedGuardError } from '../lib/target-guard';

/* Every application table (schema.prisma @@map); nothing else is touched. */
export const APP_TABLES = [
  'activity_logs',
  'aws_accounts',
  'cloud_resources',
  'cost_records',
  'file_attachments',
  'project_aws_accounts',
  'project_members',
  'projects',
  'resource_documentations',
  'resource_tags',
  'sync_jobs',
  'users'
] as const;

/* May exist next to the application tables; always left untouched. */
const IGNORED_TABLES = ['_prisma_migrations'];

export function parseResetArgs(argv: string[]): { apply: boolean } {
  for (const arg of argv) {
    if (arg !== '--apply') throw new SeedGuardError(`Unknown option: ${arg}`);
  }
  return { apply: argv.includes('--apply') };
}

export function assertExpectedTables(found: string[]): void {
  const expected: readonly string[] = APP_TABLES;
  const missing = expected.filter((t) => !found.includes(t));
  const unexpected = found.filter(
    (t) => !expected.includes(t) && !IGNORED_TABLES.includes(t)
  );
  if (missing.length || unexpected.length) {
    throw new SeedGuardError(
      `Unexpected table set (missing: ${missing.join(', ') || 'none'}; unknown: ${unexpected.join(', ') || 'none'})`
    );
  }
}

export function fingerprintOf(declared: DemoTarget, parts: string[]): string {
  return createHash('sha256')
    .update([targetLabel(declared), ...parts].join('\n'))
    .digest('hex')
    .slice(0, 16);
}

export function confirmationPhrase(
  declared: DemoTarget,
  fingerprint: string
): string {
  return `erase-without-backup:${targetLabel(declared)}:${fingerprint}`;
}

/* The phrase is only obtainable from a preview of this exact data. */
export function assertConfirmed(
  declared: DemoTarget,
  fingerprint: string
): void {
  if (
    process.env.DEMO_RESET_CONFIRM !== confirmationPhrase(declared, fingerprint)
  ) {
    throw new SeedGuardError(
      'DEMO_RESET_CONFIRM does not match this target and its current data; run the preview again and review it'
    );
  }
}
