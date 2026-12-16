/*
 * CRGP production demo seed — fictional "Aster Commerce Group" dataset.
 *
 * Usage (environment is read from the shell only; .env is NOT loaded):
 *   pnpm seed:demo --self-test                 pure checks, no database
 *   pnpm seed:demo --inspect                   report (PostgreSQL READ ONLY transaction)
 *   pnpm seed:demo                             dry-run (transaction rolled back)
 *   pnpm seed:demo --apply                     commit
 *   pnpm seed:demo --costs-only [--apply]      refresh cost window only
 *   pnpm seed:demo --verify                    verification (PostgreSQL READ ONLY transaction)
 *   --acknowledge-existing                     local only: proceed despite non-demo data
 *
 * Required: DATABASE_URL and the target variables in prisma/lib/demo-target.ts
 * Full seed: DEMO_PUBLIC_PASSWORD (>= 12 chars), the published demo login
 * Remote --apply: DEMO_SEED_CONFIRM_APPLY=apply:<env>:<db>@<host>:<port>:<systemId>
 *
 * Safety: scoped upserts only, no DELETE statements, single transaction,
 * non-demo data snapshot must be unchanged, fails closed on non-demo data in
 * staging-demo and production-demo (no bypass).
 */
import { PrismaClient } from '@/database/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { describeDemoTarget } from '../lib/demo-target';
import { SeedGuardError } from '../lib/target-guard';
import { DemoAccountKey, demoAwsAccounts } from './data/aws-accounts';
import { DemoUserKey, demoUsers } from './data/users';
import {
  InspectionReport,
  SeedEnv,
  assertWriteAllowed,
  checkSchema,
  checkServerIdentity,
  inspectDatabase,
  nonDemoSnapshot,
  resolveDemoIds,
  validateTarget,
  withReadOnlyTransaction
} from './guards';
import { budgetOutlook, runSelfTest } from './self-test';
import { verifyDemo } from './verify';
import { writeDemoCosts, writeDemoDataset } from './writer';

const KNOWN_FLAGS = new Set([
  '--self-test',
  '--inspect',
  '--verify',
  '--apply',
  '--costs-only',
  '--acknowledge-existing'
]);

class DryRunRollback extends Error {
  constructor() {
    super('dry-run rollback');
  }
}

function parseArgs(argv: string[]) {
  for (const arg of argv) {
    if (!KNOWN_FLAGS.has(arg))
      throw new SeedGuardError(`Unknown argument: ${arg}`);
  }
  const has = (flag: string) => argv.includes(flag);
  const exclusive = ['--self-test', '--inspect', '--verify'].filter(has);
  if (exclusive.length > 1 || (exclusive.length === 1 && has('--apply'))) {
    throw new SeedGuardError(
      '--self-test, --inspect, --verify and --apply are mutually exclusive'
    );
  }
  return {
    selfTest: has('--self-test'),
    inspect: has('--inspect'),
    verify: has('--verify'),
    apply: has('--apply'),
    costsOnly: has('--costs-only'),
    acknowledgeExisting: has('--acknowledge-existing')
  };
}

/*
 * Local-only date simulation for testing month transitions (R-1).
 * Refused for remote databases so their rows always use the real date.
 */
function resolveNow(env: SeedEnv): Date {
  const raw = process.env.DEMO_SEED_AS_OF;
  if (!raw) return new Date();
  if (env !== 'local') {
    throw new SeedGuardError(
      'DEMO_SEED_AS_OF is only allowed with DEMO_SEED_ENV=local'
    );
  }
  const date = new Date(`${raw}T12:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(date.getTime())) {
    throw new SeedGuardError('DEMO_SEED_AS_OF must be YYYY-MM-DD');
  }
  console.log(`(local simulation) as-of date: ${raw}`);
  return date;
}

function loadPublicPassword(): string {
  const password = process.env.DEMO_PUBLIC_PASSWORD ?? '';
  if (password.length < 12) {
    throw new SeedGuardError(
      'DEMO_PUBLIC_PASSWORD must be at least 12 characters'
    );
  }
  return password;
}

async function hashPasswords(publicPassword: string) {
  const hashes = new Map<DemoUserKey, string>();
  for (const user of demoUsers) {
    const plain =
      user.passwordSource === 'public'
        ? publicPassword
        : randomBytes(32).toString('base64url'); // never output; account cannot log in
    hashes.set(user.key, await bcrypt.hash(plain, 10)); // same cost as BcryptService
  }
  return hashes;
}

function printReport(report: InspectionReport) {
  console.log('\nExisting data (total / demo-owned):');
  for (const table of Object.keys(report.totals)) {
    console.log(
      `  ${table.padEnd(26)} ${String(report.totals[table]).padStart(7)} / ${report.demoOwned[table] ?? 0}`
    );
  }
  if (report.legacyUsers.length) {
    console.log(
      '\n⚠ Legacy seed users detected (credentials previously exposed):'
    );
    report.legacyUsers.forEach((line) => console.log(`  - ${line}`));
  }
  if (report.collisions.length) {
    console.log('\n✖ Collisions with the demo namespace:');
    report.collisions.forEach((line) => console.log(`  - ${line}`));
  }
  if (report.blocking.length) {
    console.log('\n✖ Non-demo or unexpected data (blocks writes):');
    for (const finding of report.blocking) {
      console.log(`  - ${finding.table}: ${finding.count}`);
      finding.details.forEach((detail) => console.log(`      ${detail}`));
    }
  }
  if (report.informational.length) {
    console.log('\nℹ Informational:');
    report.informational.forEach((f) =>
      console.log(`  - ${f.table}: ${f.count} — ${f.details.join('; ')}`)
    );
  }
  if (!report.blocking.length && !report.collisions.length) {
    console.log('\n✔ Only demo-owned data present (or database empty).');
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.selfTest) {
    const failures = runSelfTest();
    const now = new Date();
    console.log('Budget outlook for the current UTC month:');
    console.table(budgetOutlook(now.getUTCFullYear(), now.getUTCMonth()));
    if (failures.length) {
      failures.forEach((f) => console.error(`✖ ${f}`));
      process.exitCode = 1;
    } else {
      console.log('✔ self-test passed');
    }
    return;
  }

  const validated = validateTarget({ apply: args.apply });
  const now = resolveNow(validated.env);
  const mode = args.inspect
    ? 'inspect'
    : args.verify
      ? 'verify'
      : args.apply
        ? 'APPLY'
        : 'dry-run';
  console.log(
    `Demo seed — ${describeDemoTarget(validated)} mode=${mode}${args.costsOnly ? ' (costs-only)' : ''}`
  );

  const writing = !args.inspect && !args.verify;
  const password = writing && !args.costsOnly ? loadPublicPassword() : null;

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL })
  });

  try {
    /*
     * Every pre-write check (identity, schema, inspection and, in --verify,
     * the full verification) runs inside a PostgreSQL READ ONLY transaction:
     * --inspect and --verify cannot write even if a query were wrong.
     */
    const { report, verifyResult } = await withReadOnlyTransaction(
      prisma,
      async (ro) => {
        const identity = await checkServerIdentity(ro, validated);
        console.log(
          `Connected: database=${identity.database} serverAddress=${identity.serverAddress ?? 'unix-socket'} (READ ONLY transaction)`
        );

        const schemaProblems = await checkSchema(ro);
        if (schemaProblems.length) {
          schemaProblems.forEach((p) => console.error(`✖ schema: ${p}`));
          throw new SeedGuardError(
            'Database schema is not compatible with schema.prisma; nothing was written'
          );
        }
        console.log('✔ schema compatible');

        const report = await inspectDatabase(ro);
        const verifyResult = args.verify ? await verifyDemo(ro, now) : null;
        return { report, verifyResult };
      }
    );
    printReport(report);

    if (args.inspect) {
      const blocked =
        report.blocking.length > 0 || report.collisions.length > 0;
      console.log(
        blocked
          ? '\nResult: a write would be REFUSED.'
          : '\nResult: a write would be allowed.'
      );
      process.exitCode = blocked ? 2 : 0;
      return;
    }

    if (args.verify && verifyResult) {
      const result = verifyResult;
      console.log('\nDemo dataset:', result.summary);
      console.log('\nBudget view (as computed by the application today, UTC):');
      console.table(result.budget);
      const failures = [
        ...result.failures,
        ...report.blocking.map(
          (f) => `non-demo data present: ${f.table} (${f.count})`
        )
      ];
      if (failures.length) {
        failures.forEach((f) => console.error(`✖ ${f}`));
        console.error(
          '\nVerification FAILED. If only cost rows are missing for recent days, run the cost refresh.'
        );
        process.exitCode = 1;
      } else {
        console.log('✔ verification passed');
      }
      return;
    }

    // ---------------- write path ----------------
    if (
      assertWriteAllowed(validated.env, report, args.acknowledgeExisting) ===
      'acknowledged'
    ) {
      console.log(
        'Proceeding locally with --acknowledge-existing; non-demo records will not be modified.'
      );
    }

    if (args.costsOnly) {
      const ids = await resolveDemoIds(prisma);
      if (ids.accounts.size !== demoAwsAccounts.length) {
        throw new SeedGuardError(
          'Demo AWS accounts are missing; run the full seed first'
        );
      }
    }

    const hashes = password ? await hashPasswords(password) : null;
    const before = await nonDemoSnapshot(prisma);

    try {
      await prisma.$transaction(
        async (tx) => {
          let accountIds: Map<DemoAccountKey, string>;
          if (!args.costsOnly) {
            const { ids, stats } = await writeDemoDataset(tx, hashes!, now);
            accountIds = ids.accounts;
            console.log('\nUpserted:', stats);
          } else {
            const resolved = await resolveDemoIds(tx);
            accountIds = new Map(
              demoAwsAccounts.map((a) => [
                a.key,
                resolved.accounts.get(a.awsAccountId)!
              ])
            );
          }
          const costStats = await writeDemoCosts(tx, accountIds, now);
          console.log('Costs:', costStats);

          // invariants before commit
          const after = await nonDemoSnapshot(tx);
          if (after !== before) {
            throw new SeedGuardError(
              'Non-demo data snapshot changed inside the transaction; rolled back'
            );
          }
          const result = await verifyDemo(tx, now);
          if (result.failures.length) {
            result.failures.forEach((f) => console.error(`✖ ${f}`));
            throw new SeedGuardError(
              'Post-write verification failed; rolled back'
            );
          }
          console.log(
            '✔ invariants passed (non-demo data unchanged, dataset and costs verified)'
          );
          console.table(result.budget);

          if (!args.apply) throw new DryRunRollback();
        },
        { timeout: 900_000, maxWait: 30_000 }
      );
      console.log('\n✔ Committed.');
    } catch (error) {
      if (error instanceof DryRunRollback) {
        console.log(
          '\n✔ Dry-run complete: transaction rolled back, nothing was written.'
        );
        return;
      }
      throw error;
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  if (error instanceof SeedGuardError) {
    console.error(`\nSeed refused: ${error.message}`);
  } else {
    console.error('\nSeed failed; the transaction (if any) was rolled back.');
    console.error(error instanceof Error ? error.message : error);
  }
  process.exitCode = 1;
});
