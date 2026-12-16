import { Department, SystemRole } from '@/database/generated/prisma/enums';

export const users = [
  {
    firstName: 'System',
    lastName: 'Admin',
    email: 'admin@crgp.com',
    role: SystemRole.ADMIN,
    department: Department.IT
  },
  {
    firstName: 'Alice',
    lastName: 'Johnson',
    email: 'alice@crgp.com',
    role: SystemRole.USER,
    department: Department.IT
  },
  {
    firstName: 'Bob',
    lastName: 'Smith',
    email: 'bob@crgp.com',
    role: SystemRole.USER,
    department: Department.ENGINEERING
  },
  {
    firstName: 'Charlie',
    lastName: 'Brown',
    email: 'charlie@crgp.com',
    role: SystemRole.USER,
    department: Department.SECURITY
  },
  {
    firstName: 'David',
    lastName: 'Lee',
    email: 'david@crgp.com',
    role: SystemRole.USER,
    department: Department.OPERATIONS
  },
  {
    firstName: 'Emma',
    lastName: 'Wilson',
    email: 'emma@crgp.com',
    role: SystemRole.USER,
    department: Department.FINANCE
  }
];
