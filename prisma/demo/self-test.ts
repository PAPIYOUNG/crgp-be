/*
 * Pure checks (no database): dataset consistency and R-1 cost determinism
 * across execution dates and month transitions.
 */
import { demoAwsAccounts } from './data/aws-accounts';
import { demoCostProfiles } from './data/cost-profiles';
import {
  demoMemberships,
  demoProjectAccounts,
  demoProjects
} from './data/projects';
import { DEMO_RESOURCE_EXPECTED, demoResources } from './data/resources';
import { demoUsers } from './data/users';
import {
  accountTotalUnits,
  addDays,
  costRowKey,
  costWindow,
  generateCosts,
  isoDay,
  unitsToDecimalString
} from './cost-generator';
import { DEMO_EXTERNAL_ID_PREFIX, DEMO_PUBLIC_ADMIN_EMAIL } from './keys';
import { expectedTagCount } from './writer';
import { isDemoEmail } from '@/common/constant/demo.constants';
import { assertWriteAllowed } from './guards';
import {
  SeedGuardError,
  assertLocalServer,
  isLoopbackHost
} from '../lib/target-guard';

export function runSelfTest(): string[] {
  const failures: string[] = [];
  const expect = (condition: boolean, message: string) => {
    if (!condition) failures.push(message);
  };

  // ---- dataset consistency
  expect(demoUsers.length === 8, 'expected 8 users');
  expect(demoProjects.length === 7, 'expected 7 projects');
  expect(demoAwsAccounts.length === 8, 'expected 8 AWS accounts');
  expect(demoMemberships.length === 22, 'expected 22 memberships');
  expect(demoProjectAccounts.length === 8, 'expected 8 project-account links');
  expect(
    demoResources.length === DEMO_RESOURCE_EXPECTED.total,
    'resource total mismatch'
  );
  expect(
    demoResources.filter((r) => r.account).length ===
      DEMO_RESOURCE_EXPECTED.aws,
    'AWS resource count mismatch'
  );
  expect(
    demoResources.filter((r) => !r.account).length ===
      DEMO_RESOURCE_EXPECTED.manual,
    'manual resource count mismatch'
  );
  expect(
    demoResources.filter((r) => r.isDeleted).length ===
      DEMO_RESOURCE_EXPECTED.softDeleted,
    'soft-deleted count mismatch'
  );
  expect(
    demoResources.filter((r) => r.project === null).length ===
      DEMO_RESOURCE_EXPECTED.unassigned,
    'unassigned count mismatch'
  );
  expect(
    demoUsers.every((u) => isDemoEmail(u.email)),
    'every user must be recognised as a demo account'
  );
  const publicUsers = demoUsers.filter((u) => u.passwordSource === 'public');
  expect(
    publicUsers.length === 1 &&
      publicUsers[0].email === DEMO_PUBLIC_ADMIN_EMAIL &&
      publicUsers[0].role === 'ADMIN' &&
      publicUsers[0].status === 'ACTIVE',
    'the published login must be the single active ADMIN'
  );
  expect(
    demoUsers.filter((u) => u.role === 'ADMIN').length === 1,
    'exactly one ADMIN'
  );
  expect(
    demoAwsAccounts.every((a) => /^\d{12}$/.test(a.awsAccountId)),
    'account IDs must be 12 digits'
  );
  expect(
    demoAwsAccounts.every((a) =>
      a.externalId.startsWith(DEMO_EXTERNAL_ID_PREFIX)
    ),
    'externalId prefix'
  );
  expect(
    new Set(demoProjects.map((p) => p.projectName.toLowerCase())).size === 7,
    'project names must be unique'
  );

  for (const project of demoProjects) {
    const roles = demoMemberships
      .filter((m) => m.project === project.key)
      .map((m) => m.role);
    expect(
      roles.includes('BUSINESS_OWNER') && roles.includes('TECHNICAL_OWNER'),
      `${project.key} needs both owners`
    );
  }
  for (const account of demoAwsAccounts) {
    expect(
      demoProjectAccounts.filter((l) => l.account === account.key).length === 1,
      `${account.key} must be linked to exactly one project (no double-counted cost)`
    );
  }
  const resourceKeys = new Set<string>();
  for (const r of demoResources) {
    const key = `${r.account}|${r.resourceType}|${r.resourceIdentifier}`;
    expect(!resourceKeys.has(key), `duplicate resource key ${key}`);
    resourceKeys.add(key);
    if (r.account && r.project) {
      expect(
        demoProjectAccounts.some(
          (l) => l.account === r.account && l.project === r.project
        ),
        `${r.resourceIdentifier}: account not linked to project`
      );
    }
  }
  expect(expectedTagCount() > 200, 'tag count unexpectedly low');

  // ---- R-1: determinism across execution dates and month transitions
  const asOfDates = [
    '2026-11-30',
    '2026-12-01',
    '2026-12-14',
    '2026-12-31',
    '2027-01-01',
    '2027-01-15',
    '2027-02-28',
    '2027-03-01'
  ].map((d) => new Date(`${d}T12:00:00.000Z`));
  const amountByKey = new Map<string, number>();
  for (const asOf of asOfDates) {
    const rows = generateCosts(asOf);
    const { start, end } = costWindow(asOf);
    const seen = new Set<string>();
    for (const row of rows) {
      const key = costRowKey(
        row.account,
        row.service,
        row.region,
        row.periodStart
      );
      expect(!seen.has(key), `duplicate generated cost key ${key}`);
      seen.add(key);
      expect(row.region.length > 0, 'cost region must be non-null');
      expect(row.amountUnits > 0, 'cost amount must be positive');
      expect(
        row.periodStart >= start && row.periodStart <= end,
        'row outside window'
      );
      const previous = amountByKey.get(key);
      if (previous !== undefined) {
        expect(
          previous === row.amountUnits,
          `amount for ${key} changed between execution dates`
        );
      }
      amountByKey.set(key, row.amountUnits);
      expect(
        row.isEstimated === row.periodStart >= addDays(end, -1),
        `isEstimated wrong for ${key} as of ${isoDay(asOf)}`
      );
    }
    const expectedRows =
      Object.values(demoCostProfiles).reduce(
        (sum, lines) => sum + (lines?.length ?? 0),
        0
      ) *
      (Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
    expect(rows.length === expectedRows, `row count as of ${isoDay(asOf)}`);
  }
  // ---- target guard + R-2 write decision
  for (const host of [
    'localhost',
    'LOCALHOST.',
    'app.localhost',
    '127.0.0.1',
    '127.0.0.2',
    '::1',
    '[::1]',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1'
  ]) {
    expect(isLoopbackHost(host), `${host} must be treated as loopback`);
  }
  for (const host of [
    'db.example.com',
    'containers-us-west.proxy.rlwy.net',
    '10.0.0.5',
    '192.168.1.10',
    '::ffff:10.0.0.1',
    '128.0.0.1'
  ]) {
    expect(!isLoopbackHost(host), `${host} must not be treated as loopback`);
  }
  const throws = (fn: () => unknown) => {
    try {
      fn();
      return false;
    } catch (error) {
      return error instanceof SeedGuardError;
    }
  };
  const server = { version: 'PostgreSQL 18', systemId: '1' };
  expect(
    !throws(() =>
      assertLocalServer(
        { ...server, serverAddress: '127.0.0.1', database: 'db' },
        'db',
        undefined
      )
    ),
    'loopback server accepted'
  );
  expect(
    !throws(() =>
      assertLocalServer(
        { ...server, serverAddress: null, database: 'db' },
        'db',
        undefined
      )
    ),
    'unix socket accepted'
  );
  expect(
    throws(() =>
      assertLocalServer(
        { ...server, serverAddress: '10.4.0.7', database: 'db' },
        'db',
        undefined
      )
    ),
    'tunnel to remote server refused'
  );
  expect(
    !throws(() =>
      assertLocalServer(
        { ...server, serverAddress: '172.17.0.2', database: 'db' },
        'db',
        '172.17.0.2'
      )
    ),
    'explicitly allowed container accepted'
  );
  expect(
    throws(() =>
      assertLocalServer(
        { ...server, serverAddress: '127.0.0.1', database: 'other' },
        'db',
        undefined
      )
    ),
    'database name mismatch refused'
  );

  const blocking = {
    blocking: [{ table: 'users', count: 1, details: [] }],
    collisions: []
  };
  const clean = { blocking: [], collisions: [] };
  const collision = { blocking: [], collisions: ['x'] };
  expect(
    assertWriteAllowed('production-demo', clean, false) === 'clean',
    'clean production-demo allowed'
  );
  expect(
    throws(() => assertWriteAllowed('production-demo', blocking, false)),
    'production-demo blocks non-demo data'
  );
  expect(
    throws(() => assertWriteAllowed('staging-demo', blocking, true)),
    'R-2: acknowledge must not bypass staging-demo'
  );
  expect(
    throws(() => assertWriteAllowed('production-demo', blocking, true)),
    'R-2: acknowledge must not bypass production-demo'
  );
  expect(
    throws(() => assertWriteAllowed('local', blocking, false)),
    'local blocks without acknowledgement'
  );
  expect(
    assertWriteAllowed('local', blocking, true) === 'acknowledged',
    'local proceeds with acknowledgement'
  );
  expect(
    throws(() => assertWriteAllowed('local', collision, true)),
    'collisions always refused'
  );
  expect(
    throws(() => assertWriteAllowed('production-demo', collision, true)),
    'collisions always refused (production)'
  );

  expect(unitsToDecimalString(12345678) === '1234.5678', 'decimal formatting');
  expect(unitsToDecimalString(5) === '0.0005', 'decimal formatting small');

  return failures;
}

/* Budget outlook for documentation: crossover day per project for a month. */
export function budgetOutlook(year: number, monthIndex0: number) {
  const start = new Date(Date.UTC(year, monthIndex0, 1));
  const next = new Date(Date.UTC(year, monthIndex0 + 1, 1));
  return demoProjects.map((project) => {
    const accounts = demoProjectAccounts
      .filter((l) => l.project === project.key)
      .map((l) => l.account);
    const monthTotal =
      accounts.reduce((sum, a) => sum + accountTotalUnits(a, start, next), 0) /
      10_000;
    let crossover: number | null = null;
    if (project.monthlyBudget) {
      let running = 0;
      for (let day = start, n = 1; day < next; day = addDays(day, 1), n++) {
        running +=
          accounts.reduce(
            (sum, a) => sum + accountTotalUnits(a, day, addDays(day, 1)),
            0
          ) / 10_000;
        if (running >= project.monthlyBudget) {
          crossover = n;
          break;
        }
      }
    }
    return {
      project: project.projectName,
      budget: project.monthlyBudget,
      monthTotal: Math.round(monthTotal * 100) / 100,
      monthEndUsagePct: project.monthlyBudget
        ? Math.round((monthTotal / project.monthlyBudget) * 10_000) / 100
        : null,
      overBudgetFromDay: crossover
    };
  });
}
