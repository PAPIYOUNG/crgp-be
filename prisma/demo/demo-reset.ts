/*
 * DESTRUCTIVE: empties every application table and keeps the schema.
 * Separate from demo-seed.ts, which never deletes and still refuses to write
 * next to non-demo data.
 *
 * Usage (environment is read from the shell only; .env is NOT loaded):
 *   pnpm reset:demo            preview in a READ ONLY transaction
 *   pnpm reset:demo --apply    erase, with the phrase printed by the preview
 *
 * Required: DATABASE_URL and the same target variables as the seed, see
 *           prisma/lib/demo-target.ts
 * --apply:  DEMO_RESET_CONFIRM=<phrase printed by the preview>
 *
 * The phrase includes a fingerprint of the data, so it is void for any other
 * database and as soon as any row changes.
 */
import { PrismaClient } from '@/database/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  DemoTarget,
  describeDemoTarget,
  resolveDemoTarget
} from '../lib/demo-target';
import { SeedGuardError } from '../lib/target-guard';
import {
  Db,
  checkSchema,
  checkServerIdentity,
  maskEmail,
  withReadOnlyTransaction
} from './guards';
import {
  APP_TABLES,
  assertConfirmed,
  assertExpectedTables,
  confirmationPhrase,
  fingerprintOf,
  parseResetArgs
} from './reset-guards';

/* APP_TABLES is a constant, so these identifiers are never user input */
const TABLE_LIST = APP_TABLES.map((t) => `public."${t}"`).join(', ');

async function checkServer(db: Db, declared: DemoTarget) {
  await checkServerIdentity(db, declared);
  const [{ schema }] = await db.$queryRaw<{ schema: string }[]>`
    SELECT current_schema()::text AS "schema"`;
  if (schema !== 'public') {
    throw new SeedGuardError('Only the "public" schema is supported');
  }

  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT tablename::text AS name FROM pg_tables WHERE schemaname = 'public'`;
  assertExpectedTables(tables.map((t) => t.name));

  const problems = await checkSchema(db);
  if (problems.length) {
    throw new SeedGuardError(`Incompatible schema: ${problems.join('; ')}`);
  }
}

async function readState(db: Db, declared: DemoTarget) {
  const counts: Record<string, number> = {};
  const parts: string[] = [];
  for (const table of APP_TABLES) {
    const [row] = await db.$queryRawUnsafe<{ n: number; digest: string }[]>(
      `SELECT count(*)::int AS n,
              md5(coalesce(string_agg(h, '' ORDER BY h), '')) AS digest
         FROM (SELECT md5(t::text) AS h FROM public."${table}" t) rows`
    );
    counts[table] = row.n;
    parts.push(`${table}:${row.n}:${row.digest}`);
  }
  return { counts, fingerprint: fingerprintOf(declared, parts) };
}

/* Columns, constraints, indexes and enums, to prove the schema is kept. */
async function schemaDigest(db: Db): Promise<string> {
  const [row] = await db.$queryRaw<{ digest: string }[]>`
    SELECT md5(string_agg(line, chr(10) ORDER BY line)) AS digest FROM (
      SELECT concat_ws('|', 'col', table_name, column_name, udt_name,
                       is_nullable, column_default) AS line
        FROM information_schema.columns WHERE table_schema = 'public'
      UNION ALL
      SELECT concat_ws('|', 'con', conrelid::regclass, conname,
                       pg_get_constraintdef(oid))
        FROM pg_constraint WHERE connamespace = 'public'::regnamespace
      UNION ALL
      SELECT concat_ws('|', 'idx', indexdef)
        FROM pg_indexes WHERE schemaname = 'public'
      UNION ALL
      SELECT concat_ws('|', 'enum', t.typname, e.enumsortorder, e.enumlabel)
        FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typnamespace = 'public'::regnamespace
    ) s`;
  return row.digest;
}

async function preview(prisma: PrismaClient, declared: DemoTarget) {
  await withReadOnlyTransaction(prisma, async (ro) => {
    await checkServer(ro, declared);
    const { counts, fingerprint } = await readState(ro, declared);
    const users = await ro.user.findMany({
      select: { email: true, role: true },
      orderBy: { createdAt: 'asc' },
      take: 10
    });

    console.log('\nRows that --apply would permanently erase:');
    console.table(counts);
    console.log('Users (masked, first 10), to confirm this is the right DB:');
    users.forEach((u) => console.log(`  - ${maskEmail(u.email)} (${u.role})`));
    console.log('\nNothing was changed. No backup is taken by this tool.');
    console.log('To erase exactly this data, run --apply with:');
    console.log(
      `  DEMO_RESET_CONFIRM='${confirmationPhrase(declared, fingerprint)}'`
    );
  });
}

async function apply(prisma: PrismaClient, declared: DemoTarget) {
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '10s'`;
      await checkServer(tx, declared);
      // Lock first: no row can appear between the fingerprint check and erase
      await tx.$executeRawUnsafe(
        `LOCK TABLE ${TABLE_LIST} IN ACCESS EXCLUSIVE MODE`
      );
      const { fingerprint } = await readState(tx, declared);
      assertConfirmed(declared, fingerprint);

      const schemaBefore = await schemaDigest(tx);
      // No CASCADE: fails if a table outside the list references these
      await tx.$executeRawUnsafe(`TRUNCATE TABLE ${TABLE_LIST}`);

      const { counts } = await readState(tx, declared);
      if (Object.values(counts).some((n) => n !== 0)) {
        throw new SeedGuardError('Tables are not empty after reset');
      }
      if ((await schemaDigest(tx)) !== schemaBefore) {
        throw new SeedGuardError('Schema changed during reset');
      }
    },
    { timeout: 120_000, maxWait: 20_000 }
  );
  console.log(
    '✔ Committed: all application tables are empty, schema unchanged.'
  );
  console.log('Next: pnpm seed:demo --inspect');
}

async function main() {
  const args = parseResetArgs(process.argv.slice(2));
  const declared = resolveDemoTarget();
  console.log(
    `Demo reset — ${describeDemoTarget(declared)} mode=${args.apply ? 'APPLY (destructive)' : 'preview'}`
  );
  if (args.apply && !process.env.DEMO_RESET_CONFIRM) {
    throw new SeedGuardError(
      '--apply requires DEMO_RESET_CONFIRM; run the preview first'
    );
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
  });
  try {
    await (args.apply ? apply : preview)(prisma, declared);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const refused = error instanceof SeedGuardError;
  console.error(
    refused
      ? `\nReset refused: ${error.message}`
      : '\nReset failed; the transaction was rolled back.'
  );
  if (!refused) console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
