import { PrismaClient } from '@/database/generated/prisma/client';
import {
  DEMO_EMAIL_DOMAIN,
  DEMO_PUBLIC_ADMIN_EMAIL
} from '@/common/constant/demo.constants';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';

import { users } from './seeds/user.seed';
import { awsAccounts } from './seeds/aws.seed';
import { projects } from './seeds/projects.seed';
import { projectMembers } from './seeds/project-members.seed';
import { projectAwsAccounts } from './seeds/project-aws.seed';
import {
  SeedGuardError,
  assertLocalServer,
  describeTarget,
  isLoopbackHost,
  parseDatabaseUrl,
  requireEnv
} from './lib/target-guard';
import { readServerIdentity } from './lib/demo-target';

/*
 * LEGACY DEVELOPMENT SEED — DESTRUCTIVE.
 * ลบ users / projects / aws accounts ทั้งหมดก่อน seed ใหม่
 * ใช้ได้เฉพาะ local database ที่ยืนยันชื่อชัดเจนเท่านั้น
 *
 * Required environment (set in the shell for this run only):
 *   SEED_TARGET_ENV=local
 *   SEED_LOCAL_DB_NAME=<local database name>
 *   SEED_CONFIRM_LOCAL_RESET=reset-local:<local database name>
 *   DEV_SEED_PASSWORD=<at least 8 characters>
 * Optional:
 *   SEED_ALLOW_SERVER_ADDR=<exact address reported by a local container>
 */
function assertLocalSeedConfiguration() {
  if (process.env.NODE_ENV === 'production') {
    throw new SeedGuardError('Refusing to run: NODE_ENV=production');
  }
  if (/^(true|1|yes|on)$/i.test(process.env.DEMO_MODE ?? '')) {
    throw new SeedGuardError('Refusing to run: DEMO_MODE is enabled');
  }
  if (process.env.SEED_TARGET_ENV !== 'local') {
    throw new SeedGuardError('SEED_TARGET_ENV must be "local"');
  }

  const target = parseDatabaseUrl(process.env.DATABASE_URL);
  const expectedDb = requireEnv('SEED_LOCAL_DB_NAME');

  if (!isLoopbackHost(target.host)) {
    throw new SeedGuardError(
      `Refusing to run against non-loopback host ${target.host}`
    );
  }
  if (target.database !== expectedDb) {
    throw new SeedGuardError(
      `DATABASE_URL database "${target.database}" does not match SEED_LOCAL_DB_NAME`
    );
  }
  if (process.env.SEED_CONFIRM_LOCAL_RESET !== `reset-local:${expectedDb}`) {
    throw new SeedGuardError(
      `SEED_CONFIRM_LOCAL_RESET must equal "reset-local:${expectedDb}"`
    );
  }

  const password = requireEnv('DEV_SEED_PASSWORD');
  if (password.length < 8) {
    throw new SeedGuardError('DEV_SEED_PASSWORD must be at least 8 characters');
  }

  return { target, expectedDb, password };
}

async function assertLocalDatabase(expectedDb: string) {
  const identity = await readServerIdentity(prisma);
  assertLocalServer(identity, expectedDb, process.env.SEED_ALLOW_SERVER_ADDR);

  // ป้องกันการล้างฐานข้อมูลที่มี demo dataset อยู่
  const demoUsers = await prisma.user.count({
    where: {
      OR: [
        { email: { endsWith: DEMO_EMAIL_DOMAIN } },
        { email: DEMO_PUBLIC_ADMIN_EMAIL }
      ]
    }
  });
  if (demoUsers > 0) {
    throw new SeedGuardError(
      'Refusing to run: database contains the demo dataset. Use a separate local database.'
    );
  }
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL
});

const prisma = new PrismaClient({ adapter });

async function main() {
  // ตรวจ config ก่อนเชื่อมต่อ แล้วตรวจ server หลังเชื่อมต่อ ก่อนลบข้อมูลใดๆ
  const { target, expectedDb, password } = assertLocalSeedConfiguration();
  await assertLocalDatabase(expectedDb);
  console.log(`Legacy dev seed target: ${describeTarget(target)}`);

  // ลบตารางลูกก่อน เพราะมี Foreign Key
  await prisma.projectMember.deleteMany();
  await prisma.projectAwsAccount.deleteMany();

  await prisma.project.deleteMany();
  await prisma.awsAccount.deleteMany();
  await prisma.user.deleteMany();

  // Users
  const hashedUsers = await Promise.all(
    users.map(async (user) => ({
      ...user,
      passwordHash: await bcrypt.hash(password, 10)
    }))
  );

  await prisma.user.createMany({
    data: hashedUsers
  });

  const admin = await prisma.user.findUnique({
    where: {
      email: 'admin@crgp.com'
    },
    select: {
      id: true
    }
  });

  if (!admin) {
    throw new Error('Seed admin user not found');
  }

  // AWS Accounts
  await prisma.awsAccount.createMany({
    data: awsAccounts
  });

  // Projects (เอาเฉพาะ Adminสร้าง Project ไปก่อน)

  await prisma.project.createMany({
    data: projects.map((project) => ({
      ...project,
      createdById: admin.id
    }))
  });

  // Project Members

  for (const member of projectMembers) {
    const project = await prisma.project.findUnique({
      where: {
        projectCode: member.projectCode
      },
      select: {
        id: true
      }
    });

    const user = await prisma.user.findUnique({
      where: {
        email: member.userEmail
      },
      select: {
        id: true
      }
    });

    if (!project) {
      throw new Error(`Project not found: ${member.projectCode}`);
    }

    if (!user) {
      throw new Error(`User not found: ${member.userEmail}`);
    }

    await prisma.projectMember.create({
      data: {
        projectId: project.id,
        userId: user.id,
        memberRole: member.memberRole
      }
    });
  }

  // Project AWS Accounts (ให้ linkedById เป็น Admin ไปก่อน)

  for (const relation of projectAwsAccounts) {
    const project = await prisma.project.findUnique({
      where: {
        projectCode: relation.projectCode
      },
      select: {
        id: true
      }
    });

    const awsAccount = await prisma.awsAccount.findUnique({
      where: {
        awsAccountId: relation.awsAccountNumber
      },
      select: {
        id: true
      }
    });

    const linkedBy = await prisma.user.findUnique({
      where: {
        email: relation.linkedByEmail
      },
      select: {
        id: true
      }
    });

    if (!project) {
      throw new Error(`Project not found: ${relation.projectCode}`);
    }

    if (!awsAccount) {
      throw new Error(`AWS account not found: ${relation.awsAccountNumber}`);
    }

    if (!linkedBy) {
      throw new Error(`Linked user not found: ${relation.linkedByEmail}`);
    }

    await prisma.projectAwsAccount.create({
      data: {
        projectId: project.id,
        awsAccountId: awsAccount.id,
        linkedById: linkedBy.id
      }
    });
  }
}

main()
  .then(async () => {
    console.log('🌱 Seed completed');
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(
      error instanceof SeedGuardError ? `Seed refused: ${error.message}` : error
    );
    await prisma.$disconnect();
    process.exit(1);
  });
