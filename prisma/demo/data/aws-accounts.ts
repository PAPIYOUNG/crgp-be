import {
  AwsConnectionStatus,
  Department
} from '@/database/generated/prisma/enums';
import { DEMO_EXTERNAL_ID_PREFIX } from '../keys';

/*
 * Account IDs use AWS documentation example IDs and repeated-digit patterns.
 * roleArn is always null (D-5): verify and sync are rejected before any AWS
 * call even if DEMO_MODE were disabled.
 */
export type DemoAccountKey =
  | 'commerceProd'
  | 'commerceStaging'
  | 'fulfillmentProd'
  | 'dataPlatform'
  | 'marketingWeb'
  | 'securityTooling'
  | 'sandbox'
  | 'legacyRetail';

export type DemoAwsAccount = {
  key: DemoAccountKey;
  awsAccountId: string;
  accountName: string;
  ownerDepartment: Department;
  defaultRegion: string;
  connectionStatus: AwsConnectionStatus;
  isActive: boolean;
  externalId: string;
  verifiedAt: Date | null;
  connectionError: string | null;
  /* CONNECTED accounts get fresh last*SyncedAt timestamps at seed time */
  synced: boolean;
};

const VERIFIED_AT = new Date('2026-11-03T02:15:00.000Z');

function externalId(suffix: string): string {
  return `${DEMO_EXTERNAL_ID_PREFIX}${suffix}`;
}

export const demoAwsAccounts: DemoAwsAccount[] = [
  {
    key: 'commerceProd',
    awsAccountId: '111122223333',
    accountName: 'commerce-prod',
    ownerDepartment: Department.ENGINEERING,
    defaultRegion: 'ap-southeast-1',
    connectionStatus: AwsConnectionStatus.CONNECTED,
    isActive: true,
    externalId: externalId('7d3f2a10-0001-4c1e-9a51-6f0b2c8e1a01'),
    verifiedAt: VERIFIED_AT,
    connectionError: null,
    synced: true
  },
  {
    key: 'commerceStaging',
    awsAccountId: '444455556666',
    accountName: 'commerce-staging',
    ownerDepartment: Department.ENGINEERING,
    defaultRegion: 'ap-southeast-1',
    connectionStatus: AwsConnectionStatus.CONNECTED,
    isActive: true,
    externalId: externalId('7d3f2a10-0002-4c1e-9a51-6f0b2c8e1a02'),
    verifiedAt: VERIFIED_AT,
    connectionError: null,
    synced: true
  },
  {
    key: 'fulfillmentProd',
    awsAccountId: '777788889999',
    accountName: 'fulfillment-prod',
    ownerDepartment: Department.OPERATIONS,
    defaultRegion: 'ap-southeast-1',
    connectionStatus: AwsConnectionStatus.CONNECTED,
    isActive: true,
    externalId: externalId('7d3f2a10-0003-4c1e-9a51-6f0b2c8e1a03'),
    verifiedAt: VERIFIED_AT,
    connectionError: null,
    synced: true
  },
  {
    key: 'dataPlatform',
    awsAccountId: '123456789012',
    accountName: 'data-platform',
    ownerDepartment: Department.FINANCE,
    defaultRegion: 'us-east-1',
    connectionStatus: AwsConnectionStatus.CONNECTED,
    isActive: true,
    externalId: externalId('7d3f2a10-0004-4c1e-9a51-6f0b2c8e1a04'),
    verifiedAt: VERIFIED_AT,
    connectionError: null,
    synced: true
  },
  {
    key: 'marketingWeb',
    awsAccountId: '222233334444',
    accountName: 'marketing-web',
    ownerDepartment: Department.MARKETING,
    defaultRegion: 'us-east-1',
    connectionStatus: AwsConnectionStatus.CONNECTED,
    isActive: true,
    externalId: externalId('7d3f2a10-0005-4c1e-9a51-6f0b2c8e1a05'),
    verifiedAt: VERIFIED_AT,
    connectionError: null,
    synced: true
  },
  {
    key: 'securityTooling',
    awsAccountId: '555566667777',
    accountName: 'security-tooling',
    ownerDepartment: Department.SECURITY,
    defaultRegion: 'ap-southeast-1',
    connectionStatus: AwsConnectionStatus.CONNECTED,
    isActive: true,
    externalId: externalId('7d3f2a10-0006-4c1e-9a51-6f0b2c8e1a06'),
    verifiedAt: VERIFIED_AT,
    connectionError: null,
    synced: true
  },
  {
    key: 'sandbox',
    awsAccountId: '888899990000',
    accountName: 'sandbox',
    ownerDepartment: Department.ENGINEERING,
    defaultRegion: 'ap-southeast-1',
    connectionStatus: AwsConnectionStatus.FAILED,
    isActive: true,
    externalId: externalId('7d3f2a10-0007-4c1e-9a51-6f0b2c8e1a07'),
    verifiedAt: null,
    connectionError:
      'AccessDenied: sts:AssumeRole was denied for role "CRGPReadOnly" in account 888899990000 (fictional demo error)',
    synced: false
  },
  {
    key: 'legacyRetail',
    awsAccountId: '999900001111',
    accountName: 'legacy-retail',
    ownerDepartment: Department.IT,
    defaultRegion: 'ap-southeast-1',
    connectionStatus: AwsConnectionStatus.PENDING,
    isActive: false,
    externalId: externalId('7d3f2a10-0008-4c1e-9a51-6f0b2c8e1a08'),
    verifiedAt: null,
    connectionError: null,
    synced: false
  }
];
