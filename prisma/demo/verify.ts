/*
 * Read-only verification of the demo dataset and of the cost figures the
 * application will display. Budget figures are recomputed with the same
 * formulas as ProjectService.getAllProject/getOneProject and compared with
 * the deterministic generator (R-5, date-aware acceptance).
 */
import { Prisma } from '@/database/generated/prisma/client';
import { demoAwsAccounts } from './data/aws-accounts';
import {
  demoMemberships,
  demoProjectAccounts,
  demoProjects
} from './data/projects';
import { DEMO_RESOURCE_EXPECTED, demoResources } from './data/resources';
import { demoUsers } from './data/users';
import {
  accountTotalUnits,
  costRowKey,
  generateCosts,
  unitsToDecimalString
} from './cost-generator';
import type { Db } from './guards';
import { demoTagsFor, expectedTagCount, resolveArn } from './writer';

export type BudgetLine = {
  project: string;
  status: string;
  budget: string | null;
  costMtd: string;
  expectedMtd: string;
  usagePct: number;
  remaining: string | null;
  previousMonth: string;
  changePct: number;
  state: 'OVER_BUDGET' | 'NEAR_BUDGET' | 'WITHIN_BUDGET' | 'NO_BUDGET';
  crossesBudgetOnDay: number | null;
};

export type VerifyResult = {
  failures: string[];
  budget: BudgetLine[];
  summary: Record<string, number>;
};

function monthBounds(asOf: Date) {
  const y = asOf.getUTCFullYear();
  const m = asOf.getUTCMonth();
  return {
    monthStart: new Date(Date.UTC(y, m, 1)),
    nextMonthStart: new Date(Date.UTC(y, m + 1, 1)),
    previousMonthStart: new Date(Date.UTC(y, m - 1, 1))
  };
}

export async function verifyDemo(db: Db, asOf: Date): Promise<VerifyResult> {
  const failures: string[] = [];
  const expect = (condition: boolean, message: string) => {
    if (!condition) failures.push(message);
  };

  // ---- users
  const users = await db.user.findMany({
    where: { email: { in: demoUsers.map((u) => u.email) } },
    select: {
      id: true,
      email: true,
      role: true,
      status: true,
      department: true,
      avatarUrl: true
    }
  });
  expect(
    users.length === demoUsers.length,
    `users: expected ${demoUsers.length}, found ${users.length}`
  );
  for (const spec of demoUsers) {
    const row = users.find((u) => u.email === spec.email);
    expect(
      !!row &&
        row.role === spec.role &&
        row.status === spec.status &&
        row.department === spec.department &&
        row.avatarUrl === null,
      `user ${spec.key} does not match the dataset`
    );
  }
  const userIdByKey = new Map(
    demoUsers.map((u) => [u.key, users.find((r) => r.email === u.email)?.id])
  );

  // ---- accounts
  const accounts = await db.awsAccount.findMany({
    where: { awsAccountId: { in: demoAwsAccounts.map((a) => a.awsAccountId) } }
  });
  expect(
    accounts.length === demoAwsAccounts.length,
    `aws accounts: expected ${demoAwsAccounts.length}, found ${accounts.length}`
  );
  for (const spec of demoAwsAccounts) {
    const row = accounts.find((a) => a.awsAccountId === spec.awsAccountId);
    expect(
      !!row && row.externalId === spec.externalId,
      `account ${spec.key} is not demo-owned`
    );
    expect(
      !!row && row.roleArn === null,
      `account ${spec.key} has a roleArn (D-5 violation)`
    );
    expect(
      !!row &&
        row.connectionStatus === spec.connectionStatus &&
        row.isActive === spec.isActive,
      `account ${spec.key} status does not match the dataset`
    );
  }
  const accountIdByKey = new Map(
    demoAwsAccounts.map((a) => [
      a.key,
      accounts.find((r) => r.awsAccountId === a.awsAccountId)?.id
    ])
  );

  // ---- projects, memberships, links
  const projects = await db.project.findMany({
    where: { projectCode: { in: demoProjects.map((p) => p.projectCode) } },
    include: { members: true, projectAwsAccounts: true }
  });
  expect(
    projects.length === demoProjects.length,
    `projects: expected ${demoProjects.length}, found ${projects.length}`
  );
  const projectIdByKey = new Map(
    demoProjects.map((p) => [
      p.key,
      projects.find((r) => r.projectCode === p.projectCode)?.id
    ])
  );
  const memberCount = projects.reduce((sum, p) => sum + p.members.length, 0);
  const linkCount = projects.reduce(
    (sum, p) => sum + p.projectAwsAccounts.length,
    0
  );
  expect(
    memberCount === demoMemberships.length,
    `memberships: expected ${demoMemberships.length}, found ${memberCount}`
  );
  expect(
    linkCount === demoProjectAccounts.length,
    `project-account links: expected ${demoProjectAccounts.length}, found ${linkCount}`
  );
  for (const m of demoMemberships) {
    const project = projects.find(
      (p) => p.id === projectIdByKey.get(m.project)
    );
    const member = project?.members.find(
      (x) => x.userId === userIdByKey.get(m.user)
    );
    expect(
      !!member && member.memberRole === m.role,
      `membership ${m.project}/${m.user} missing or wrong role`
    );
  }

  // ---- resources + tags
  const demoAccountDbIds = [...accountIdByKey.values()].filter(
    Boolean
  ) as string[];
  const resources = await db.cloudResource.findMany({
    where: {
      OR: [
        { awsAccountId: { in: demoAccountDbIds } },
        {
          awsAccountId: null,
          resourceIdentifier: {
            in: demoResources
              .filter((r) => !r.account)
              .map((r) => r.resourceIdentifier)
          }
        }
      ]
    },
    include: { tags: true }
  });
  expect(
    resources.length === DEMO_RESOURCE_EXPECTED.total,
    `resources: expected ${DEMO_RESOURCE_EXPECTED.total}, found ${resources.length}`
  );
  expect(
    resources.filter((r) => r.isDeleted).length ===
      DEMO_RESOURCE_EXPECTED.softDeleted,
    'soft-deleted resource count mismatch'
  );
  expect(
    resources.filter((r) => r.projectId === null).length ===
      DEMO_RESOURCE_EXPECTED.unassigned,
    'unassigned resource count mismatch'
  );
  expect(
    resources.filter((r) => r.awsAccountId === null).length ===
      DEMO_RESOURCE_EXPECTED.manual,
    'manual resource count mismatch'
  );
  const tagCount = resources.reduce((sum, r) => sum + r.tags.length, 0);
  expect(
    tagCount === expectedTagCount(),
    `tags: expected ${expectedTagCount()}, found ${tagCount}`
  );

  for (const spec of demoResources) {
    const accountId = spec.account ? accountIdByKey.get(spec.account) : null;
    const row = resources.find(
      (r) =>
        r.awsAccountId === (accountId ?? null) &&
        r.resourceType === spec.resourceType &&
        r.resourceIdentifier === spec.resourceIdentifier
    );
    if (!row) {
      failures.push(`resource ${spec.resourceIdentifier} missing`);
      continue;
    }
    const accountSpec = demoAwsAccounts.find((a) => a.key === spec.account);
    expect(
      row.resourceArn === resolveArn(spec, accountSpec?.awsAccountId ?? null),
      `resource ${spec.resourceIdentifier} ARN mismatch`
    );
    const expectedTags = demoTagsFor(spec);
    expect(
      row.tags.length === Object.keys(expectedTags).length &&
        row.tags.every((t) => expectedTags[t.tagKey] === t.tagValue),
      `resource ${spec.resourceIdentifier} tags mismatch`
    );
    // business rule enforced by CloudResourceService: account must be linked to the project
    if (row.projectId && row.awsAccountId) {
      const project = projects.find((p) => p.id === row.projectId);
      expect(
        !!project?.projectAwsAccounts.some(
          (l) => l.awsAccountId === row.awsAccountId
        ),
        `resource ${spec.resourceIdentifier} belongs to a project its account is not linked to`
      );
    }
  }

  // ---- cost rows: every generated row present with the exact amount
  const generated = generateCosts(asOf);
  const windowStart = generated.reduce(
    (min, r) => (r.periodStart < min ? r.periodStart : min),
    generated[0].periodStart
  );
  const keyByAccountId = new Map(
    demoAwsAccounts.map((a) => [accountIdByKey.get(a.key), a.key])
  );
  const costRows = await db.costRecord.findMany({
    where: {
      awsAccountId: { in: demoAccountDbIds },
      periodStart: { gte: windowStart }
    },
    select: {
      awsAccountId: true,
      service: true,
      region: true,
      periodStart: true,
      amount: true,
      isEstimated: true,
      currency: true,
      resourceId: true
    }
  });
  const actualByKey = new Map(
    costRows.map((r) => [
      costRowKey(
        keyByAccountId.get(r.awsAccountId) ?? 'unknown',
        r.service,
        r.region ?? 'null',
        r.periodStart
      ),
      r
    ])
  );
  let amountMismatches = 0;
  let flagMismatches = 0;
  for (const row of generated) {
    const actual = actualByKey.get(
      costRowKey(row.account, row.service, row.region, row.periodStart)
    );
    if (!actual) {
      amountMismatches++;
      continue;
    }
    if (
      !new Prisma.Decimal(unitsToDecimalString(row.amountUnits)).equals(
        actual.amount
      )
    )
      amountMismatches++;
    if (actual.isEstimated !== row.isEstimated) flagMismatches++;
  }
  expect(
    costRows.length === generated.length,
    `cost rows in window: expected ${generated.length}, found ${costRows.length}`
  );
  expect(
    amountMismatches === 0,
    `${amountMismatches} cost rows missing or with a non-deterministic amount`
  );
  expect(
    flagMismatches === 0,
    `${flagMismatches} cost rows with a wrong isEstimated flag`
  );
  expect(
    costRows.every((r) => r.currency === 'USD' && r.resourceId === null),
    'cost rows must be account-level USD rows'
  );

  // ---- budget figures exactly as ProjectService computes them
  const { monthStart, nextMonthStart, previousMonthStart } = monthBounds(asOf);
  const budget: BudgetLine[] = [];
  for (const spec of demoProjects) {
    const project = projects.find((p) => p.projectCode === spec.projectCode);
    if (!project) continue;
    const linked = project.projectAwsAccounts.map((l) => l.awsAccountId);
    const sumFor = async (from: Date, to: Date) =>
      linked.length === 0
        ? new Prisma.Decimal(0)
        : ((
            await db.costRecord.aggregate({
              where: {
                awsAccountId: { in: linked },
                currency: project.budgetCurrency,
                periodStart: { gte: from, lt: to }
              },
              _sum: { amount: true }
            })
          )._sum.amount ?? new Prisma.Decimal(0));
    const costMtd = await sumFor(monthStart, nextMonthStart);
    const previous = await sumFor(previousMonthStart, monthStart);

    const linkedKeys = demoProjectAccounts
      .filter((l) => l.project === spec.key)
      .map((l) => l.account);
    const todayExclusive = new Date(
      Date.UTC(asOf.getUTCFullYear(), asOf.getUTCMonth(), asOf.getUTCDate() + 1)
    );
    const expectedUnits = linkedKeys.reduce(
      (sum, key) => sum + accountTotalUnits(key, monthStart, todayExclusive),
      0
    );
    const expectedMtd = new Prisma.Decimal(unitsToDecimalString(expectedUnits));
    expect(
      costMtd.equals(expectedMtd),
      `${spec.projectName}: MTD ${costMtd.toFixed(4)} != generator ${expectedMtd.toFixed(4)}`
    );

    const monthlyBudget = project.monthlyBudget;
    const usagePct =
      monthlyBudget && monthlyBudget.gt(0)
        ? Number(costMtd.div(monthlyBudget).mul(100).toFixed(2))
        : 0;
    const changePct = previous.gt(0)
      ? Number(costMtd.sub(previous).div(previous).mul(100).toFixed(2))
      : 0;

    let crossesBudgetOnDay: number | null = null;
    if (monthlyBudget) {
      const budgetUnits = Number(monthlyBudget.mul(10_000).toFixed(0));
      let running = 0;
      for (
        let day = monthStart, n = 1;
        day < nextMonthStart;
        day = new Date(day.getTime() + 86_400_000), n++
      ) {
        const next = new Date(day.getTime() + 86_400_000);
        running += linkedKeys.reduce(
          (sum, key) => sum + accountTotalUnits(key, day, next),
          0
        );
        if (running >= budgetUnits) {
          crossesBudgetOnDay = n;
          break;
        }
      }
    }

    budget.push({
      project: spec.projectName,
      status: spec.status,
      budget: monthlyBudget?.toFixed(2) ?? null,
      costMtd: costMtd.toFixed(2),
      expectedMtd: expectedMtd.toFixed(2),
      usagePct,
      remaining: monthlyBudget ? monthlyBudget.sub(costMtd).toFixed(2) : null,
      previousMonth: previous.toFixed(2),
      changePct,
      state: !monthlyBudget
        ? 'NO_BUDGET'
        : costMtd.gte(monthlyBudget)
          ? 'OVER_BUDGET'
          : costMtd.gte(monthlyBudget.mul(0.8))
            ? 'NEAR_BUDGET'
            : 'WITHIN_BUDGET',
      crossesBudgetOnDay
    });
  }

  // date-aware consistency: displayed state must follow from the generator
  for (const line of budget) {
    if (line.crossesBudgetOnDay !== null) {
      const over = asOf.getUTCDate() >= line.crossesBudgetOnDay;
      expect(
        (line.state === 'OVER_BUDGET') === over,
        `${line.project}: state ${line.state} inconsistent with crossover day ${line.crossesBudgetOnDay}`
      );
    }
  }

  return {
    failures,
    budget,
    summary: {
      users: users.length,
      awsAccounts: accounts.length,
      projects: projects.length,
      memberships: memberCount,
      projectAccountLinks: linkCount,
      resources: resources.length,
      resourceTags: tagCount,
      costRowsInWindow: costRows.length
    }
  };
}
