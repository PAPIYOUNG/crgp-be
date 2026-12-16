import type { DemoAccountKey } from './aws-accounts';

/*
 * Account-level monthly run-rates (USD) at the anchor month 2026-12, split by
 * Cost Explorer SERVICE dimension. The app aggregates cost per AWS account;
 * a project's cost is the sum of its linked accounts (each demo account is
 * linked to exactly one project).
 *
 * Budget ratio at anchor (run-rate / project budget):
 *   Storefront 15,500 / 18,000 = 0.86   Fulfillment 8,000 / 12,000 = 0.67
 *   Data Lake  11,000 /  9,500 = 1.16   Marketing   5,000 /  2,500 = 2.00
 *   Security    3,000 /  4,000 = 0.75
 * sandbox and legacy-retail have no cost.
 */
export type CostLine = {
  service: string;
  region: string;
  monthlyUsd: number;
};

export const demoCostProfiles: Partial<Record<DemoAccountKey, CostLine[]>> = {
  commerceProd: [
    {
      service: 'Amazon Elastic Compute Cloud - Compute',
      region: 'ap-southeast-1',
      monthlyUsd: 4600
    },
    { service: 'EC2 - Other', region: 'ap-southeast-1', monthlyUsd: 900 },
    {
      service: 'Amazon Elastic Container Service for Kubernetes',
      region: 'ap-southeast-1',
      monthlyUsd: 146
    },
    {
      service: 'Amazon Relational Database Service',
      region: 'ap-southeast-1',
      monthlyUsd: 3300
    },
    {
      service: 'Amazon Simple Storage Service',
      region: 'ap-southeast-1',
      monthlyUsd: 620
    },
    { service: 'Amazon CloudFront', region: 'global', monthlyUsd: 1350 },
    {
      service: 'Amazon Elastic Load Balancing',
      region: 'ap-southeast-1',
      monthlyUsd: 520
    },
    { service: 'AWS WAF', region: 'ap-southeast-1', monthlyUsd: 380 },
    {
      service: 'Amazon Virtual Private Cloud',
      region: 'ap-southeast-1',
      monthlyUsd: 640
    },
    { service: 'AmazonCloudWatch', region: 'ap-southeast-1', monthlyUsd: 544 }
  ],
  commerceStaging: [
    {
      service: 'Amazon Elastic Compute Cloud - Compute',
      region: 'ap-southeast-1',
      monthlyUsd: 1050
    },
    { service: 'EC2 - Other', region: 'ap-southeast-1', monthlyUsd: 180 },
    {
      service: 'Amazon Relational Database Service',
      region: 'ap-southeast-1',
      monthlyUsd: 760
    },
    {
      service: 'Amazon Simple Storage Service',
      region: 'ap-southeast-1',
      monthlyUsd: 120
    },
    { service: 'AWS Lambda', region: 'ap-southeast-1', monthlyUsd: 40 },
    {
      service: 'Amazon Virtual Private Cloud',
      region: 'ap-southeast-1',
      monthlyUsd: 230
    },
    { service: 'AmazonCloudWatch', region: 'ap-southeast-1', monthlyUsd: 120 }
  ],
  fulfillmentProd: [
    {
      service: 'Amazon Elastic Compute Cloud - Compute',
      region: 'ap-southeast-1',
      monthlyUsd: 3200
    },
    {
      service: 'Amazon Elastic Container Service for Kubernetes',
      region: 'ap-southeast-1',
      monthlyUsd: 146
    },
    {
      service: 'Amazon Relational Database Service',
      region: 'ap-southeast-1',
      monthlyUsd: 2150
    },
    { service: 'AWS Lambda', region: 'ap-southeast-1', monthlyUsd: 610 },
    {
      service: 'Amazon Simple Storage Service',
      region: 'ap-southeast-1',
      monthlyUsd: 340
    },
    {
      service: 'Amazon Elastic Load Balancing',
      region: 'ap-southeast-1',
      monthlyUsd: 410
    },
    {
      service: 'Amazon Virtual Private Cloud',
      region: 'ap-southeast-1',
      monthlyUsd: 704
    },
    { service: 'AmazonCloudWatch', region: 'ap-southeast-1', monthlyUsd: 440 }
  ],
  dataPlatform: [
    { service: 'Amazon Redshift', region: 'us-east-1', monthlyUsd: 4700 },
    { service: 'AWS Glue', region: 'us-east-1', monthlyUsd: 1850 },
    { service: 'Amazon Athena', region: 'us-east-1', monthlyUsd: 760 },
    {
      service: 'Amazon Simple Storage Service',
      region: 'us-east-1',
      monthlyUsd: 1420
    },
    {
      service: 'Amazon Relational Database Service',
      region: 'us-east-1',
      monthlyUsd: 980
    },
    { service: 'AWS Lambda', region: 'us-east-1', monthlyUsd: 390 },
    {
      service: 'Amazon Elastic Compute Cloud - Compute',
      region: 'us-east-1',
      monthlyUsd: 520
    },
    { service: 'AmazonCloudWatch', region: 'us-east-1', monthlyUsd: 380 }
  ],
  marketingWeb: [
    { service: 'Amazon CloudFront', region: 'global', monthlyUsd: 3650 },
    { service: 'AWS WAF', region: 'global', monthlyUsd: 520 },
    {
      service: 'Amazon Simple Storage Service',
      region: 'us-east-1',
      monthlyUsd: 610
    },
    { service: 'AWS Lambda', region: 'us-east-1', monthlyUsd: 140 },
    { service: 'AmazonCloudWatch', region: 'us-east-1', monthlyUsd: 80 }
  ],
  securityTooling: [
    { service: 'Amazon GuardDuty', region: 'ap-southeast-1', monthlyUsd: 1120 },
    { service: 'AWS Security Hub', region: 'ap-southeast-1', monthlyUsd: 640 },
    { service: 'AWS CloudTrail', region: 'ap-southeast-1', monthlyUsd: 410 },
    {
      service: 'Amazon Simple Storage Service',
      region: 'ap-southeast-1',
      monthlyUsd: 380
    },
    { service: 'AWS Lambda', region: 'ap-southeast-1', monthlyUsd: 90 },
    {
      service: 'AWS Key Management Service',
      region: 'ap-southeast-1',
      monthlyUsd: 120
    },
    { service: 'AmazonCloudWatch', region: 'ap-southeast-1', monthlyUsd: 240 }
  ]
};
