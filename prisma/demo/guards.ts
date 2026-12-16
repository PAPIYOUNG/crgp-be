import type { Prisma, PrismaClient } from '@/database/generated/prisma/client';
import {
  DemoEnv,
  DemoTarget,
  assertServerIdentity,
  readServerIdentity,
  resolveDemoTarget,
  targetLabel
} from '../lib/demo-target';
import { SeedGuardError } from '../lib/target-guard';
import { demoAwsAccounts } from './data/aws-accounts';
import { demoCostProfiles } from './data/cost-profiles';
import {
  demoMemberships,
  demoProjectAccounts,
  demoProjects
} from './data/projects';
import { demoResources } from './data/resources';
import { demoUsers } from './data/users';
import { LEGACY_SEED_EMAILS, PREVIOUS_DEMO_ADMIN_EMAIL } from './keys';

export type Db = PrismaClient | Prisma.TransactionClient;
export type SeedEnv = DemoEnv;

/* ------------------------------------------------------------------ */
/* PostgreSQL-enforced read-only access                                */
/* ------------------------------------------------------------------ */

export const READ_ONLY_TRANSACTION_OPTIONS = {
  timeout: 120_000,
  maxWait: 20_000
} as const;

/**
 * Runs `fn` inside a transaction that PostgreSQL itself marks READ ONLY, so
 * any INSERT/UPDATE/DELETE/DDL issued by mistake is rejected by the server
 * ("cannot execute ... in a read-only transaction"). The mode is confirmed
 * before `fn` runs; if it cannot be confirmed nothing is read or written.
 */
export async function withReadOnlyTransaction<T>(
  db: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return db.$transaction(async (tx) => {
    // must be the first statement of the transaction
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const [state] = await tx.$queryRaw<{ readOnly: string }[]>`
      SELECT current_setting('transaction_read_only') AS "readOnly"`;
    if (state?.readOnly !== 'on') {
      throw new SeedGuardError(
        'Could not start a PostgreSQL read-only transaction; nothing was read or written'
      );
    }
    return fn(tx);
  }, READ_ONLY_TRANSACTION_OPTIONS);
}

/* ------------------------------------------------------------------ */
/* Target validation (before connecting)                               */
/* ------------------------------------------------------------------ */

export function validateTarget(options: { apply: boolean }): DemoTarget {
  const declared = resolveDemoTarget();
  if (options.apply && declared.env !== 'local') {
    const phrase = `apply:${targetLabel(declared)}`;
    if (process.env.DEMO_SEED_CONFIRM_APPLY !== phrase) {
      throw new SeedGuardError(
        `--apply in ${declared.env} requires DEMO_SEED_CONFIRM_APPLY='${phrase}'`
      );
    }
  }
  return declared;
}

/* ------------------------------------------------------------------ */
/* Server identity + schema compatibility (read-only)                  */
/* ------------------------------------------------------------------ */

export async function checkServerIdentity(db: Db, declared: DemoTarget) {
  const identity = await readServerIdentity(db);
  assertServerIdentity(declared, identity);
  return identity;
}

const EXPECTED_COLUMNS: Record<string, string[]> = {
  users: [
    'id',
    'first_name',
    'last_name',
    'email',
    'password_hash',
    'avatar_url',
    'role',
    'department',
    'status',
    'created_at',
    'updated_at'
  ],
  projects: [
    'id',
    'project_name',
    'project_code',
    'description',
    'business_department',
    'technical_department',
    'monthly_budget',
    'budget_currency',
    'status',
    'start_date',
    'end_date',
    'created_by_id',
    'created_at',
    'updated_at'
  ],
  project_members: ['id', 'project_id', 'user_id', 'member_role', 'joined_at'],
  aws_accounts: [
    'id',
    'aws_account_id',
    'account_name',
    'owner_department',
    'default_region',
    'role_arn',
    'external_id',
    'connection_status',
    'verified_at',
    'connection_error',
    'is_active',
    'last_config_synced_at',
    'last_cost_synced_at',
    'last_tag_synced_at',
    'created_at',
    'updated_at'
  ],
  project_aws_accounts: [
    'id',
    'project_id',
    'aws_account_id',
    'linked_by_id',
    'linked_at'
  ],
  cloud_resources: [
    'id',
    'aws_account_id',
    'project_id',
    'resource_identifier',
    'resource_arn',
    'resource_name',
    'resource_type',
    'region',
    'availability_zone',
    'resource_status',
    'source',
    'provider',
    'environment',
    'owner_id',
    'description',
    'configuration',
    'aws_capture_time',
    'last_synced_at',
    'is_deleted',
    'deleted_at',
    'created_at',
    'updated_at'
  ],
  resource_tags: [
    'id',
    'resource_id',
    'tag_key',
    'tag_value',
    'created_at',
    'updated_at'
  ],
  cost_records: [
    'id',
    'aws_account_id',
    'resource_id',
    'period_start',
    'period_end',
    'service',
    'region',
    'amount',
    'currency',
    'is_estimated',
    'synced_at',
    'created_at',
    'updated_at'
  ],
  activity_logs: [
    'id',
    'user_id',
    'action',
    'entity_type',
    'projectId',
    'awsAccountId',
    'cloudResourceId'
  ],
  sync_jobs: ['id', 'aws_account_id'],
  resource_documentations: ['id', 'resource_id'],
  file_attachments: ['id', 'project_id', 'resource_id']
};

/* Unique constraints the upserts rely on (column sets). */
const EXPECTED_UNIQUE: Record<string, string[][]> = {
  users: [['email']],
  projects: [['project_code']],
  aws_accounts: [['aws_account_id']],
  project_members: [['project_id', 'user_id']],
  project_aws_accounts: [['project_id', 'aws_account_id']],
  cloud_resources: [['aws_account_id', 'resource_type', 'resource_identifier']],
  resource_tags: [['resource_id', 'tag_key']],
  cost_records: [
    ['aws_account_id', 'period_start', 'period_end', 'service', 'region']
  ]
};

const EXPECTED_ENUMS: Record<string, string[]> = {
  SystemRole: ['ADMIN', 'USER'],
  UserStatus: ['ACTIVE', 'INACTIVE'],
  Department: [
    'IT',
    'ENGINEERING',
    'FINANCE',
    'SALES',
    'MARKETING',
    'OPERATIONS',
    'SECURITY'
  ],
  ProjectStatus: ['ACTIVE', 'INACTIVE', 'ARCHIVED'],
  ProjectMemberRole: ['BUSINESS_OWNER', 'TECHNICAL_OWNER', 'MEMBER'],
  ResourceSource: ['MANUAL', 'AWS_CONFIG'],
  ResourceProvider: ['AWS', 'AZURE', 'GCP', 'ON_PREM'],
  Environment: ['DEV', 'STAGING', 'PROD'],
  AwsConnectionStatus: ['PENDING', 'CONNECTED', 'FAILED']
};

export async function checkSchema(db: Db): Promise<string[]> {
  const problems: string[] = [];

  const columns = await db.$queryRaw<
    { table_name: string; column_name: string }[]
  >`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = current_schema()`;
  const byTable = new Map<string, Set<string>>();
  for (const row of columns) {
    if (!byTable.has(row.table_name)) byTable.set(row.table_name, new Set());
    byTable.get(row.table_name)!.add(row.column_name);
  }
  for (const [table, expected] of Object.entries(EXPECTED_COLUMNS)) {
    const present = byTable.get(table);
    if (!present) {
      problems.push(`missing table ${table}`);
      continue;
    }
    for (const column of expected) {
      if (!present.has(column))
        problems.push(`missing column ${table}.${column}`);
    }
  }

  const uniques = await db.$queryRaw<
    { table_name: string; columns: string[] }[]
  >`
    SELECT t.relname AS table_name,
           array_agg(a.attname::text ORDER BY a.attname) AS columns
    FROM pg_index i
    JOIN pg_class t ON t.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = current_schema()
    JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(i.indkey)
    WHERE i.indisunique
    GROUP BY t.relname, i.indexrelid`;
  for (const [table, sets] of Object.entries(EXPECTED_UNIQUE)) {
    for (const set of sets) {
      const wanted = [...set].sort().join(',');
      const found = uniques.some(
        (u) =>
          u.table_name === table && [...u.columns].sort().join(',') === wanted
      );
      if (!found)
        problems.push(`missing unique constraint ${table}(${set.join(', ')})`);
    }
  }

  const enums = await db.$queryRaw<{ enum_name: string; label: string }[]>`
    SELECT t.typname AS enum_name, e.enumlabel AS label
    FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace AND n.nspname = current_schema()`;
  for (const [name, labels] of Object.entries(EXPECTED_ENUMS)) {
    const present = new Set(
      enums.filter((e) => e.enum_name === name).map((e) => e.label)
    );
    for (const label of labels) {
      if (!present.has(label))
        problems.push(`missing enum value ${name}.${label}`);
    }
  }
  return problems;
}

/* ------------------------------------------------------------------ */
/* Demo ownership resolution                                           */
/* ------------------------------------------------------------------ */

export type DemoIds = {
  users: Map<string, string>; // email -> id
  projects: Map<string, string>; // projectCode -> id
  accounts: Map<string, string>; // awsAccountId -> id
  resources: Set<string>; // cloud_resources.id
};

function resourceKey(
  accountDbId: string | null,
  type: string,
  identifier: string
) {
  return `${accountDbId ?? 'null'}|${type}|${identifier}`;
}

export async function resolveDemoIds(db: Db): Promise<DemoIds> {
  const users = await db.user.findMany({
    where: { email: { in: demoUsers.map((u) => u.email) } },
    select: { id: true, email: true }
  });
  const projects = await db.project.findMany({
    where: { projectCode: { in: demoProjects.map((p) => p.projectCode) } },
    select: { id: true, projectCode: true }
  });
  const accounts = await db.awsAccount.findMany({
    where: { awsAccountId: { in: demoAwsAccounts.map((a) => a.awsAccountId) } },
    select: { id: true, awsAccountId: true, externalId: true }
  });
  const ownedAccounts = accounts.filter(
    (a) =>
      demoAwsAccounts.find((d) => d.awsAccountId === a.awsAccountId)
        ?.externalId === a.externalId
  );
  const accountIdByKey = new Map(
    demoAwsAccounts.map((d) => [
      d.key,
      ownedAccounts.find((a) => a.awsAccountId === d.awsAccountId)?.id ?? null
    ])
  );

  const expectedResourceKeys = new Set(
    demoResources.map((r) =>
      resourceKey(
        r.account ? (accountIdByKey.get(r.account) ?? 'missing') : null,
        r.resourceType,
        r.resourceIdentifier
      )
    )
  );
  const candidates = await db.cloudResource.findMany({
    where: {
      OR: [
        { awsAccountId: { in: ownedAccounts.map((a) => a.id) } },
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
    select: {
      id: true,
      awsAccountId: true,
      resourceType: true,
      resourceIdentifier: true
    }
  });

  return {
    users: new Map(users.map((u) => [u.email, u.id])),
    projects: new Map(projects.map((p) => [p.projectCode, p.id])),
    accounts: new Map(ownedAccounts.map((a) => [a.awsAccountId, a.id])),
    resources: new Set(
      candidates
        .filter((c) =>
          expectedResourceKeys.has(
            resourceKey(c.awsAccountId, c.resourceType, c.resourceIdentifier)
          )
        )
        .map((c) => c.id)
    )
  };
}

/* ------------------------------------------------------------------ */
/* Inspection / classification (read-only, R-2)                       */
/* ------------------------------------------------------------------ */

export type Finding = { table: string; count: number; details: string[] };

export type InspectionReport = {
  totals: Record<string, number>;
  demoOwned: Record<string, number>;
  blocking: Finding[]; // non-demo or unexpected data
  informational: Finding[];
  collisions: string[];
  legacyUsers: string[]; // masked
};

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}***@${domain ?? ''}`;
}

function maskAccountId(id: string): string {
  return `********${id.slice(-4)}`;
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isPreviousDemoAdmin(email: string): boolean {
  return email.trim().toLowerCase() === PREVIOUS_DEMO_ADMIN_EMAIL;
}

export async function inspectDatabase(db: Db): Promise<InspectionReport> {
  const ids = await resolveDemoIds(db);
  const demoUserIds = [...ids.users.values()];
  const demoProjectIds = [...ids.projects.values()];
  const demoAccountIds = [...ids.accounts.values()];
  const demoResourceIds = [...ids.resources];

  const report: InspectionReport = {
    totals: {},
    demoOwned: {},
    blocking: [],
    informational: [],
    collisions: [],
    legacyUsers: []
  };
  const block = (table: string, count: number, details: string[] = []) => {
    if (count > 0)
      report.blocking.push({ table, count, details: details.slice(0, 15) });
  };

  // users
  const users = await db.user.findMany({
    select: { id: true, email: true, role: true }
  });
  report.totals.users = users.length;
  report.demoOwned.users = demoUserIds.length;
  const nonDemoUsers = users.filter((u) => !ids.users.has(u.email));
  report.legacyUsers = nonDemoUsers
    .filter((u) => LEGACY_SEED_EMAILS.includes(u.email.toLowerCase()))
    .map(
      (u) =>
        `${maskEmail(u.email)} (${u.role}) — legacy seed account; password is in public git history`
    );
  if (users.some((u) => isPreviousDemoAdmin(u.email))) {
    report.collisions.push(
      'the demo ADMIN still has its previous email; rename that row instead of seeding a second one (docs/demo-runbook.md)'
    );
  }
  block(
    'users',
    nonDemoUsers.length,
    nonDemoUsers.map((u) => `${maskEmail(u.email)} (${u.role})`)
  );

  // projects
  const projects = await db.project.findMany({
    select: { id: true, projectCode: true, projectName: true }
  });
  report.totals.projects = projects.length;
  report.demoOwned.projects = demoProjectIds.length;
  const demoNames = new Map(
    demoProjects.map((p) => [normalizeName(p.projectName), p.projectCode])
  );
  for (const project of projects) {
    const spec = demoProjects.find(
      (p) => p.projectCode === project.projectCode
    );
    if (
      spec &&
      normalizeName(spec.projectName) !== normalizeName(project.projectName)
    ) {
      report.collisions.push(
        `reserved project code ${project.projectCode} holds an unexpected project name`
      );
    }
    if (!spec && demoNames.has(normalizeName(project.projectName))) {
      report.collisions.push(
        `a non-demo project already uses the demo project name "${project.projectName}"`
      );
    }
  }
  block('projects', projects.length - demoProjectIds.length);

  // aws accounts
  const accounts = await db.awsAccount.findMany({
    select: { id: true, awsAccountId: true, externalId: true, roleArn: true }
  });
  report.totals.aws_accounts = accounts.length;
  report.demoOwned.aws_accounts = demoAccountIds.length;
  const nonDemoAccounts = accounts.filter(
    (a) => !ids.accounts.has(a.awsAccountId)
  );
  for (const account of nonDemoAccounts) {
    if (demoAwsAccounts.some((d) => d.awsAccountId === account.awsAccountId)) {
      report.collisions.push(
        `AWS account ${maskAccountId(account.awsAccountId)} uses a demo account ID but is not demo-owned (externalId mismatch)`
      );
    }
  }
  block(
    'aws_accounts',
    nonDemoAccounts.length,
    nonDemoAccounts.map(
      (a) =>
        `${maskAccountId(a.awsAccountId)}${a.roleArn ? ' — has a roleArn (possibly a real connected account)' : ''}`
    )
  );

  // project members / project aws accounts
  const memberPairs = new Set(
    demoMemberships.map((m) => {
      const user = demoUsers.find((u) => u.key === m.user)!;
      const project = demoProjects.find((p) => p.key === m.project)!;
      return `${ids.projects.get(project.projectCode)}|${ids.users.get(user.email)}`;
    })
  );
  const members = await db.projectMember.findMany({
    select: { projectId: true, userId: true }
  });
  report.totals.project_members = members.length;
  const nonDemoMembers = members.filter(
    (m) => !memberPairs.has(`${m.projectId}|${m.userId}`)
  );
  report.demoOwned.project_members = members.length - nonDemoMembers.length;
  block('project_members', nonDemoMembers.length);

  const linkPairs = new Set(
    demoProjectAccounts.map((l) => {
      const project = demoProjects.find((p) => p.key === l.project)!;
      const account = demoAwsAccounts.find((a) => a.key === l.account)!;
      return `${ids.projects.get(project.projectCode)}|${ids.accounts.get(account.awsAccountId)}`;
    })
  );
  const links = await db.projectAwsAccount.findMany({
    select: { projectId: true, awsAccountId: true }
  });
  report.totals.project_aws_accounts = links.length;
  const nonDemoLinks = links.filter(
    (l) => !linkPairs.has(`${l.projectId}|${l.awsAccountId}`)
  );
  report.demoOwned.project_aws_accounts = links.length - nonDemoLinks.length;
  block('project_aws_accounts', nonDemoLinks.length);

  // cloud resources
  const resourceTotal = await db.cloudResource.count();
  report.totals.cloud_resources = resourceTotal;
  report.demoOwned.cloud_resources = demoResourceIds.length;
  block('cloud_resources', resourceTotal - demoResourceIds.length);

  // resource tags: on non-demo resources, or unexpected keys on demo resources
  const tagTotal = await db.resourceTag.count();
  report.totals.resource_tags = tagTotal;
  const nonDemoTags = await db.resourceTag.count({
    where: { resourceId: { notIn: demoResourceIds } }
  });
  const demoTagRows = tagTotal - nonDemoTags;
  report.demoOwned.resource_tags = demoTagRows;
  block('resource_tags', nonDemoTags);

  // cost records: non-demo accounts, unknown service/region, or resource-level rows
  const costTotal = await db.costRecord.count();
  report.totals.cost_records = costTotal;
  const nonDemoCosts = await db.costRecord.count({
    where: { awsAccountId: { notIn: demoAccountIds } }
  });
  block('cost_records', nonDemoCosts, ['cost rows on non-demo AWS accounts']);
  const demoAccountKeyById = new Map(
    demoAwsAccounts.map((d) => [ids.accounts.get(d.awsAccountId), d.key])
  );
  const groups = await db.costRecord.groupBy({
    by: ['awsAccountId', 'service', 'region'],
    where: { awsAccountId: { in: demoAccountIds } },
    _count: { _all: true }
  });
  const unexpectedLines = groups.filter((g) => {
    const key = demoAccountKeyById.get(g.awsAccountId);
    const lines = key ? (demoCostProfiles[key] ?? []) : [];
    return !lines.some((l) => l.service === g.service && l.region === g.region);
  });
  block(
    'cost_records',
    unexpectedLines.reduce((sum, g) => sum + g._count._all, 0),
    [
      'cost rows on demo accounts with a service/region outside the demo profile'
    ]
  );
  block(
    'cost_records',
    await db.costRecord.count({
      where: { awsAccountId: { in: demoAccountIds }, resourceId: { not: null } }
    }),
    ['resource-level cost rows on demo accounts']
  );
  report.demoOwned.cost_records =
    costTotal -
    nonDemoCosts -
    unexpectedLines.reduce((sum, g) => sum + g._count._all, 0);

  // tables the demo never writes: any row is unexpected
  for (const [table, count] of [
    ['sync_jobs', await db.syncJob.count()],
    ['resource_documentations', await db.resourceDocumentation.count()],
    ['file_attachments', await db.fileAttachment.count()]
  ] as const) {
    report.totals[table] = count;
    report.demoOwned[table] = 0;
    block(table, count);
  }

  // activity logs: rows that reference only demo entities are informational
  const activityTotal = await db.activityLog.count();
  const demoScopedActivity = await db.activityLog.count({
    where: {
      userId: { in: demoUserIds },
      AND: [
        { OR: [{ projectId: null }, { projectId: { in: demoProjectIds } }] },
        {
          OR: [{ awsAccountId: null }, { awsAccountId: { in: demoAccountIds } }]
        },
        {
          OR: [
            { cloudResourceId: null },
            { cloudResourceId: { in: demoResourceIds } }
          ]
        }
      ]
    }
  });
  report.totals.activity_logs = activityTotal;
  report.demoOwned.activity_logs = demoScopedActivity;
  block('activity_logs', activityTotal - demoScopedActivity);
  if (demoScopedActivity > 0) {
    report.informational.push({
      table: 'activity_logs',
      count: demoScopedActivity,
      details: ['activity of demo users on demo entities (kept, not modified)']
    });
  }

  return report;
}

/* ------------------------------------------------------------------ */
/* Non-demo snapshot (must be identical before and after writes)       */
/* ------------------------------------------------------------------ */

export async function nonDemoSnapshot(db: Db): Promise<string> {
  const ids = await resolveDemoIds(db);
  const demoUserIds = [...ids.users.values()];
  const demoProjectIds = [...ids.projects.values()];
  const demoAccountIds = [...ids.accounts.values()];
  const demoResourceIds = [...ids.resources];

  const snapshot = {
    users: await db.user.aggregate({
      where: { id: { notIn: demoUserIds } },
      _count: { _all: true },
      _max: { updatedAt: true }
    }),
    projects: await db.project.aggregate({
      where: { id: { notIn: demoProjectIds } },
      _count: { _all: true },
      _max: { updatedAt: true }
    }),
    accounts: await db.awsAccount.aggregate({
      where: { id: { notIn: demoAccountIds } },
      _count: { _all: true },
      _max: { updatedAt: true }
    }),
    members: await db.projectMember.count({
      where: {
        OR: [
          { projectId: { notIn: demoProjectIds } },
          { userId: { notIn: demoUserIds } }
        ]
      }
    }),
    links: await db.projectAwsAccount.count({
      where: {
        OR: [
          { projectId: { notIn: demoProjectIds } },
          { awsAccountId: { notIn: demoAccountIds } }
        ]
      }
    }),
    resources: await db.cloudResource.aggregate({
      where: { id: { notIn: demoResourceIds } },
      _count: { _all: true },
      _max: { updatedAt: true }
    }),
    tags: await db.resourceTag.aggregate({
      where: { resourceId: { notIn: demoResourceIds } },
      _count: { _all: true },
      _max: { updatedAt: true }
    }),
    costs: await db.costRecord.aggregate({
      where: { awsAccountId: { notIn: demoAccountIds } },
      _count: { _all: true },
      _max: { updatedAt: true },
      _sum: { amount: true }
    }),
    syncJobs: await db.syncJob.count(),
    docs: await db.resourceDocumentation.count(),
    files: await db.fileAttachment.count(),
    activity: await db.activityLog.count()
  };
  return JSON.stringify(snapshot);
}

/* ------------------------------------------------------------------ */
/* Write decision (R-2)                                                */
/* ------------------------------------------------------------------ */

export function assertWriteAllowed(
  env: SeedEnv,
  report: Pick<InspectionReport, 'blocking' | 'collisions'>,
  acknowledgeExisting: boolean
): 'clean' | 'acknowledged' {
  if (report.collisions.length) {
    throw new SeedGuardError(
      'Demo namespace collisions detected; nothing was written'
    );
  }
  if (!report.blocking.length) {
    return 'clean';
  }
  if (env !== 'local') {
    // ไม่มีทาง bypass ใน staging/production แม้ส่ง --acknowledge-existing
    throw new SeedGuardError(
      `Non-demo or unexpected data detected in ${env}; refusing to write (fail closed). ` +
        'Existing records were not modified.' +
        (acknowledgeExisting
          ? ' --acknowledge-existing is only honored locally.'
          : '')
    );
  }
  if (!acknowledgeExisting) {
    throw new SeedGuardError(
      'Non-demo data detected; re-run with --acknowledge-existing (local only) to proceed without modifying it'
    );
  }
  return 'acknowledged';
}
