/*
 * All demo writes. Every statement is an upsert keyed on a demo-owned
 * natural key, or an insert that skips existing rows. There are NO deletes.
 */
import { Prisma } from '@/database/generated/prisma/client';
import { Environment, ResourceSource } from '@/database/generated/prisma/enums';
import { DemoAccountKey, demoAwsAccounts } from './data/aws-accounts';
import {
  DemoProjectKey,
  demoMemberships,
  demoProjectAccounts,
  demoProjects
} from './data/projects';
import { DemoResource, demoResources } from './data/resources';
import { DEMO_ADMIN_KEY, DemoUserKey, demoUsers } from './data/users';
import {
  ESTIMATED_DAYS,
  addDays,
  costWindow,
  generateCosts,
  unitsToDecimalString
} from './cost-generator';
import type { Db } from './guards';

const MINUTE = 60_000;
const DELETED_AT = new Date('2026-11-20T04:00:00.000Z');
const LEGACY_LAST_SYNC = new Date('2026-06-30T03:00:00.000Z');

export type DemoEntityIds = {
  users: Map<DemoUserKey, string>;
  accounts: Map<DemoAccountKey, string>;
  projects: Map<DemoProjectKey, string>;
};

const ENVIRONMENT_TAG: Record<Environment, string> = {
  DEV: 'development',
  TEST: 'test',
  UAT: 'uat',
  STAGING: 'staging',
  PROD: 'production'
};

export function demoTagsFor(resource: DemoResource): Record<string, string> {
  if (resource.untagged) {
    return { Name: resource.resourceName };
  }
  const project = demoProjects.find((p) => p.key === resource.project);
  const owner = demoUsers.find((u) => u.key === resource.owner);
  const tags: Record<string, string> = { Name: resource.resourceName };
  if (resource.environment)
    tags.Environment = ENVIRONMENT_TAG[resource.environment];
  if (project) {
    tags.Application = project.application;
    tags.CostCenter = project.costCenter;
  }
  if (owner) tags.Owner = owner.email;
  tags.ManagedBy =
    resource.source === ResourceSource.MANUAL ? 'Manual' : 'Terraform';
  if (resource.dataClassification)
    tags.DataClassification = resource.dataClassification;
  return tags;
}

export function expectedTagCount(): number {
  return demoResources.reduce(
    (sum, r) => sum + Object.keys(demoTagsFor(r)).length,
    0
  );
}

export function resolveArn(
  resource: DemoResource,
  awsAccountId: string | null
): string | null {
  if (!resource.arn) return null;
  return resource.arn
    .replace('{acct}', awsAccountId ?? '')
    .replace('{region}', resource.region);
}

export type DatasetWriteStats = {
  users: number;
  accounts: number;
  projects: number;
  memberships: number;
  links: number;
  resources: number;
  tags: number;
};

export async function writeDemoDataset(
  db: Db,
  passwordHashes: Map<DemoUserKey, string>,
  now: Date
): Promise<{ ids: DemoEntityIds; stats: DatasetWriteStats }> {
  const ids: DemoEntityIds = {
    users: new Map(),
    accounts: new Map(),
    projects: new Map()
  };
  const stats: DatasetWriteStats = {
    users: 0,
    accounts: 0,
    projects: 0,
    memberships: 0,
    links: 0,
    resources: 0,
    tags: 0
  };

  // Users: update also restores profile/password/avatar to the dataset state
  for (const user of demoUsers) {
    const passwordHash = passwordHashes.get(user.key);
    if (!passwordHash) throw new Error(`missing password hash for ${user.key}`);
    const data = {
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      department: user.department,
      status: user.status,
      avatarUrl: null,
      passwordHash
    };
    const row = await db.user.upsert({
      where: { email: user.email },
      create: { email: user.email, ...data },
      update: data,
      select: { id: true }
    });
    ids.users.set(user.key, row.id);
    stats.users++;
  }
  const adminId = ids.users.get(DEMO_ADMIN_KEY)!;

  // AWS accounts: roleArn is always null (D-5)
  for (const account of demoAwsAccounts) {
    const data = {
      accountName: account.accountName,
      ownerDepartment: account.ownerDepartment,
      defaultRegion: account.defaultRegion,
      roleArn: null,
      externalId: account.externalId,
      connectionStatus: account.connectionStatus,
      verifiedAt: account.verifiedAt,
      connectionError: account.connectionError,
      isActive: account.isActive,
      lastConfigSyncedAt: account.synced
        ? new Date(now.getTime() - 150 * MINUTE)
        : null,
      lastTagSyncedAt: account.synced
        ? new Date(now.getTime() - 145 * MINUTE)
        : null,
      lastCostSyncedAt: account.synced
        ? new Date(now.getTime() - 140 * MINUTE)
        : null
    };
    const row = await db.awsAccount.upsert({
      where: { awsAccountId: account.awsAccountId },
      create: { awsAccountId: account.awsAccountId, ...data },
      update: data,
      select: { id: true }
    });
    ids.accounts.set(account.key, row.id);
    stats.accounts++;
  }

  // Projects
  for (const project of demoProjects) {
    const data = {
      projectName: project.projectName,
      description: project.description,
      businessDepartment: project.businessDepartment,
      technicalDepartment: project.technicalDepartment,
      monthlyBudget:
        project.monthlyBudget === null
          ? null
          : new Prisma.Decimal(project.monthlyBudget),
      budgetCurrency: project.budgetCurrency,
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      createdById: adminId
    };
    const row = await db.project.upsert({
      where: { projectCode: project.projectCode },
      create: { projectCode: project.projectCode, ...data },
      update: data,
      select: { id: true }
    });
    ids.projects.set(project.key, row.id);
    stats.projects++;
  }

  for (const membership of demoMemberships) {
    const projectId = ids.projects.get(membership.project)!;
    const userId = ids.users.get(membership.user)!;
    await db.projectMember.upsert({
      where: { projectId_userId: { projectId, userId } },
      create: { projectId, userId, memberRole: membership.role },
      update: { memberRole: membership.role }
    });
    stats.memberships++;
  }

  for (const link of demoProjectAccounts) {
    const projectId = ids.projects.get(link.project)!;
    const awsAccountId = ids.accounts.get(link.account)!;
    await db.projectAwsAccount.upsert({
      where: { projectId_awsAccountId: { projectId, awsAccountId } },
      create: { projectId, awsAccountId, linkedById: adminId },
      update: { linkedById: adminId }
    });
    stats.links++;
  }

  // Resources + tags
  const tags: { resourceId: string; tagKey: string; tagValue: string }[] = [];
  for (const resource of demoResources) {
    const accountSpec = resource.account
      ? demoAwsAccounts.find((a) => a.key === resource.account)!
      : null;
    const awsAccountId = resource.account
      ? ids.accounts.get(resource.account)!
      : null;
    const isLegacy = resource.account === 'legacyRetail';
    const data = {
      resourceArn: resolveArn(resource, accountSpec?.awsAccountId ?? null),
      resourceName: resource.resourceName,
      region: resource.region,
      availabilityZone: resource.availabilityZone ?? null,
      resourceStatus: resource.resourceStatus,
      source: resource.source,
      provider: resource.provider,
      environment: resource.environment,
      projectId: resource.project ? ids.projects.get(resource.project)! : null,
      ownerId: resource.owner ? ids.users.get(resource.owner)! : null,
      description: resource.description ?? null,
      configuration: resource.configuration ?? Prisma.DbNull,
      awsCaptureTime:
        resource.source === ResourceSource.AWS_CONFIG
          ? isLegacy
            ? LEGACY_LAST_SYNC
            : new Date(now.getTime() - 160 * MINUTE)
          : null,
      lastSyncedAt: isLegacy
        ? LEGACY_LAST_SYNC
        : new Date(now.getTime() - 150 * MINUTE),
      isDeleted: resource.isDeleted,
      deletedAt: resource.isDeleted ? DELETED_AT : null
    };

    let resourceId: string;
    if (awsAccountId) {
      const row = await db.cloudResource.upsert({
        where: {
          awsAccountId_resourceType_resourceIdentifier: {
            awsAccountId,
            resourceType: resource.resourceType,
            resourceIdentifier: resource.resourceIdentifier
          }
        },
        create: {
          awsAccountId,
          resourceType: resource.resourceType,
          resourceIdentifier: resource.resourceIdentifier,
          ...data
        },
        update: data,
        select: { id: true }
      });
      resourceId = row.id;
    } else {
      // NULL awsAccountId ไม่ถูกบังคับด้วย unique constraint จึงต้อง find ก่อน
      const existing = await db.cloudResource.findFirst({
        where: {
          awsAccountId: null,
          resourceIdentifier: resource.resourceIdentifier
        },
        select: { id: true }
      });
      const row = existing
        ? await db.cloudResource.update({
            where: { id: existing.id },
            data,
            select: { id: true }
          })
        : await db.cloudResource.create({
            data: {
              resourceType: resource.resourceType,
              resourceIdentifier: resource.resourceIdentifier,
              ...data
            },
            select: { id: true }
          });
      resourceId = row.id;
    }
    stats.resources++;

    for (const [tagKey, tagValue] of Object.entries(demoTagsFor(resource))) {
      tags.push({ resourceId, tagKey, tagValue });
    }
  }

  // Batched: one round trip per tag is too slow over an SSH tunnel
  const existingTags = await db.resourceTag.findMany({
    where: { resourceId: { in: [...new Set(tags.map((t) => t.resourceId))] } },
    select: { resourceId: true, tagKey: true, tagValue: true }
  });
  const currentValue = new Map(
    existingTags.map((t) => [`${t.resourceId}|${t.tagKey}`, t.tagValue])
  );
  await db.resourceTag.createMany({ data: tags, skipDuplicates: true });
  for (const { resourceId, tagKey, tagValue } of tags) {
    const current = currentValue.get(`${resourceId}|${tagKey}`);
    if (current !== undefined && current !== tagValue) {
      await db.resourceTag.update({
        where: { resourceId_tagKey: { resourceId, tagKey } },
        data: { tagValue }
      });
    }
  }
  stats.tags = tags.length;

  return { ids, stats };
}

export type CostWriteStats = {
  windowStart: string;
  windowEnd: string;
  generated: number;
  inserted: number;
  finalized: number;
};

export async function writeDemoCosts(
  db: Db,
  accountIds: Map<DemoAccountKey, string>,
  now: Date
): Promise<CostWriteStats> {
  const rows = generateCosts(now);
  const { start, end } = costWindow(now);
  const syncedAt = new Date(now.getTime() - 140 * MINUTE);

  let inserted = 0;
  const chunkSize = 1000;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const result = await db.costRecord.createMany({
      data: rows.slice(i, i + chunkSize).map((row) => ({
        awsAccountId: accountIds.get(row.account)!,
        resourceId: null,
        periodStart: row.periodStart,
        periodEnd: row.periodEnd,
        service: row.service,
        region: row.region,
        amount: new Prisma.Decimal(unitsToDecimalString(row.amountUnits)),
        currency: 'USD',
        isEstimated: row.isEstimated,
        syncedAt
      })),
      // existing (account, day, service, region) rows hold identical
      // deterministic amounts and are kept as-is
      skipDuplicates: true
    });
    inserted += result.count;
  }

  // Days that are no longer within the estimate window become final
  const estimatedFrom = addDays(end, -(ESTIMATED_DAYS - 1));
  const finalized = await db.costRecord.updateMany({
    where: {
      awsAccountId: { in: [...accountIds.values()] },
      periodStart: { lt: estimatedFrom },
      isEstimated: true
    },
    data: { isEstimated: false }
  });

  // Mirror a successful cost sync on connected demo accounts
  for (const account of demoAwsAccounts.filter((a) => a.synced)) {
    await db.awsAccount.update({
      where: { id: accountIds.get(account.key)! },
      data: { lastCostSyncedAt: syncedAt }
    });
  }

  return {
    windowStart: start.toISOString().slice(0, 10),
    windowEnd: end.toISOString().slice(0, 10),
    generated: rows.length,
    inserted,
    finalized: finalized.count
  };
}
