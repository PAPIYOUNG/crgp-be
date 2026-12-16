import {
  Department,
  ProjectMemberRole,
  ProjectStatus
} from '@/database/generated/prisma/enums';
import { demoProjectCode } from '../keys';
import type { DemoAccountKey } from './aws-accounts';
import type { DemoUserKey } from './users';

export type DemoProjectKey =
  | 'storefront'
  | 'fulfillment'
  | 'dataLake'
  | 'marketingWeb'
  | 'securityMonitoring'
  | 'mobilePilot'
  | 'legacyPos';

export type DemoProject = {
  key: DemoProjectKey;
  projectCode: string;
  projectName: string;
  description: string;
  businessDepartment: Department;
  technicalDepartment: Department;
  monthlyBudget: number | null;
  budgetCurrency: 'USD';
  status: ProjectStatus;
  startDate: Date;
  endDate: Date | null;
  /* CostCenter / Application tag values used on the project's resources */
  costCenter: string;
  application: string;
};

export const demoProjects: DemoProject[] = [
  {
    key: 'storefront',
    projectCode: demoProjectCode(1),
    projectName: 'Storefront Platform',
    description:
      'Customer-facing web and mobile storefront: catalog, cart, checkout and the public commerce API.',
    businessDepartment: Department.SALES,
    technicalDepartment: Department.ENGINEERING,
    monthlyBudget: 18000,
    budgetCurrency: 'USD',
    status: ProjectStatus.ACTIVE,
    startDate: new Date('2025-03-01'),
    endDate: null,
    costCenter: 'CC-4100',
    application: 'storefront'
  },
  {
    key: 'fulfillment',
    projectCode: demoProjectCode(2),
    projectName: 'Order & Fulfillment Services',
    description:
      'Order orchestration, warehouse integration and shipment labelling services.',
    businessDepartment: Department.OPERATIONS,
    technicalDepartment: Department.ENGINEERING,
    monthlyBudget: 12000,
    budgetCurrency: 'USD',
    status: ProjectStatus.ACTIVE,
    startDate: new Date('2025-05-15'),
    endDate: null,
    costCenter: 'CC-4200',
    application: 'fulfillment'
  },
  {
    key: 'dataLake',
    projectCode: demoProjectCode(3),
    projectName: 'Data Lake & Analytics',
    description:
      'Central data lake, warehouse and reporting for finance and merchandising analytics.',
    businessDepartment: Department.FINANCE,
    technicalDepartment: Department.IT,
    monthlyBudget: 9500,
    budgetCurrency: 'USD',
    status: ProjectStatus.ACTIVE,
    startDate: new Date('2025-08-01'),
    endDate: null,
    costCenter: 'CC-5100',
    application: 'data-platform'
  },
  {
    key: 'marketingWeb',
    projectCode: demoProjectCode(4),
    projectName: 'Marketing Web & CDN',
    description:
      'Brand website, campaign landing pages and global content delivery.',
    businessDepartment: Department.MARKETING,
    technicalDepartment: Department.IT,
    monthlyBudget: 2500,
    budgetCurrency: 'USD',
    status: ProjectStatus.ACTIVE,
    startDate: new Date('2025-10-01'),
    endDate: null,
    costCenter: 'CC-6100',
    application: 'marketing-web'
  },
  {
    key: 'securityMonitoring',
    projectCode: demoProjectCode(5),
    projectName: 'Security Monitoring',
    description:
      'Threat detection, audit trail retention and security findings aggregation.',
    businessDepartment: Department.SECURITY,
    technicalDepartment: Department.SECURITY,
    monthlyBudget: 4000,
    budgetCurrency: 'USD',
    status: ProjectStatus.ACTIVE,
    startDate: new Date('2025-06-01'),
    endDate: null,
    costCenter: 'CC-7100',
    application: 'security-monitoring'
  },
  {
    key: 'mobilePilot',
    projectCode: demoProjectCode(6),
    projectName: 'Mobile App Pilot',
    description:
      'Paused pilot for a native shopping app; sandbox account pending a new IAM role.',
    businessDepartment: Department.SALES,
    technicalDepartment: Department.ENGINEERING,
    monthlyBudget: null,
    budgetCurrency: 'USD',
    status: ProjectStatus.INACTIVE,
    startDate: new Date('2026-04-01'),
    endDate: null,
    costCenter: 'CC-4300',
    application: 'mobile-pilot'
  },
  {
    key: 'legacyPos',
    projectCode: demoProjectCode(7),
    projectName: 'Legacy POS Migration',
    description:
      'Completed migration of in-store point-of-sale systems off the legacy retail account.',
    businessDepartment: Department.OPERATIONS,
    technicalDepartment: Department.IT,
    monthlyBudget: 1500,
    budgetCurrency: 'USD',
    status: ProjectStatus.ARCHIVED,
    startDate: new Date('2024-09-01'),
    endDate: new Date('2026-06-30'),
    costCenter: 'CC-4900',
    application: 'legacy-pos'
  }
];

export type DemoMembership = {
  project: DemoProjectKey;
  user: DemoUserKey;
  role: ProjectMemberRole;
};

const { BUSINESS_OWNER, TECHNICAL_OWNER, MEMBER } = ProjectMemberRole;

/* Daniel (public demo user) is a member of every project (D-2). */
export const demoMemberships: DemoMembership[] = [
  { project: 'storefront', user: 'sofia', role: BUSINESS_OWNER },
  { project: 'storefront', user: 'priya', role: TECHNICAL_OWNER },
  { project: 'storefront', user: 'liam', role: MEMBER },
  { project: 'storefront', user: 'daniel', role: MEMBER },

  { project: 'fulfillment', user: 'hannah', role: BUSINESS_OWNER },
  { project: 'fulfillment', user: 'priya', role: TECHNICAL_OWNER },
  { project: 'fulfillment', user: 'daniel', role: MEMBER },

  { project: 'dataLake', user: 'daniel', role: BUSINESS_OWNER },
  { project: 'dataLake', user: 'marcus', role: TECHNICAL_OWNER },
  { project: 'dataLake', user: 'liam', role: MEMBER },

  { project: 'marketingWeb', user: 'sofia', role: BUSINESS_OWNER },
  { project: 'marketingWeb', user: 'marcus', role: TECHNICAL_OWNER },
  { project: 'marketingWeb', user: 'daniel', role: MEMBER },

  { project: 'securityMonitoring', user: 'olivia', role: BUSINESS_OWNER },
  { project: 'securityMonitoring', user: 'kenji', role: TECHNICAL_OWNER },
  { project: 'securityMonitoring', user: 'daniel', role: MEMBER },

  { project: 'mobilePilot', user: 'sofia', role: BUSINESS_OWNER },
  { project: 'mobilePilot', user: 'priya', role: TECHNICAL_OWNER },
  { project: 'mobilePilot', user: 'daniel', role: MEMBER },

  { project: 'legacyPos', user: 'hannah', role: BUSINESS_OWNER },
  { project: 'legacyPos', user: 'marcus', role: TECHNICAL_OWNER },
  { project: 'legacyPos', user: 'daniel', role: MEMBER }
];

/*
 * Each account is linked to exactly one project, so account-level cost is
 * never counted twice across projects.
 */
export const demoProjectAccounts: {
  project: DemoProjectKey;
  account: DemoAccountKey;
}[] = [
  { project: 'storefront', account: 'commerceProd' },
  { project: 'storefront', account: 'commerceStaging' },
  { project: 'fulfillment', account: 'fulfillmentProd' },
  { project: 'dataLake', account: 'dataPlatform' },
  { project: 'marketingWeb', account: 'marketingWeb' },
  { project: 'securityMonitoring', account: 'securityTooling' },
  { project: 'mobilePilot', account: 'sandbox' },
  { project: 'legacyPos', account: 'legacyRetail' }
];
