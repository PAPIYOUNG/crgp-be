import {
  Department,
  SystemRole,
  UserStatus
} from '@/database/generated/prisma/enums';
import { DEMO_PUBLIC_ADMIN_EMAIL, demoEmail } from '../keys';

/*
 * passwordSource:
 *  - public: DEMO_PUBLIC_PASSWORD (the published demo login, role ADMIN;
 *            the backend only accepts it while DEMO_MODE keeps it read-only)
 *  - random: 32 random bytes generated per run and never output,
 *            so the account cannot be logged into
 */
export type DemoUserKey =
  | 'olivia'
  | 'daniel'
  | 'priya'
  | 'marcus'
  | 'sofia'
  | 'kenji'
  | 'hannah'
  | 'liam';

export type DemoUser = {
  key: DemoUserKey;
  firstName: string;
  lastName: string;
  email: string;
  role: SystemRole;
  department: Department;
  status: UserStatus;
  passwordSource: 'public' | 'random';
};

export const DEMO_ADMIN_KEY: DemoUserKey = 'olivia';

export const demoUsers: DemoUser[] = [
  {
    key: 'olivia',
    firstName: 'Olivia',
    lastName: 'Hart',
    email: DEMO_PUBLIC_ADMIN_EMAIL,
    role: SystemRole.ADMIN,
    department: Department.IT,
    status: UserStatus.ACTIVE,
    passwordSource: 'public'
  },
  {
    key: 'daniel',
    firstName: 'Daniel',
    lastName: 'Reyes',
    email: demoEmail('daniel.reyes'),
    role: SystemRole.USER,
    department: Department.FINANCE,
    status: UserStatus.ACTIVE,
    passwordSource: 'random'
  },
  {
    key: 'priya',
    firstName: 'Priya',
    lastName: 'Nair',
    email: demoEmail('priya.nair'),
    role: SystemRole.USER,
    department: Department.ENGINEERING,
    status: UserStatus.ACTIVE,
    passwordSource: 'random'
  },
  {
    key: 'marcus',
    firstName: 'Marcus',
    lastName: 'Lee',
    email: demoEmail('marcus.lee'),
    role: SystemRole.USER,
    department: Department.IT,
    status: UserStatus.ACTIVE,
    passwordSource: 'random'
  },
  {
    key: 'sofia',
    firstName: 'Sofia',
    lastName: 'Alvarez',
    email: demoEmail('sofia.alvarez'),
    role: SystemRole.USER,
    department: Department.MARKETING,
    status: UserStatus.ACTIVE,
    passwordSource: 'random'
  },
  {
    key: 'kenji',
    firstName: 'Kenji',
    lastName: 'Watanabe',
    email: demoEmail('kenji.watanabe'),
    role: SystemRole.USER,
    department: Department.SECURITY,
    status: UserStatus.ACTIVE,
    passwordSource: 'random'
  },
  {
    key: 'hannah',
    firstName: 'Hannah',
    lastName: 'Okafor',
    email: demoEmail('hannah.okafor'),
    role: SystemRole.USER,
    department: Department.OPERATIONS,
    status: UserStatus.ACTIVE,
    passwordSource: 'random'
  },
  {
    key: 'liam',
    firstName: 'Liam',
    lastName: 'Becker',
    email: demoEmail('liam.becker'),
    role: SystemRole.USER,
    department: Department.ENGINEERING,
    status: UserStatus.INACTIVE,
    passwordSource: 'random'
  }
];
