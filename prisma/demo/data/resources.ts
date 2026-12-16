import {
  Environment,
  ResourceProvider,
  ResourceSource
} from '@/database/generated/prisma/enums';
import { DEMO_MANUAL_ID_PREFIX } from '../keys';
import type { DemoAccountKey } from './aws-accounts';
import type { DemoProjectKey } from './projects';
import type { DemoUserKey } from './users';

/*
 * 55 fictional resources:
 *   51 AWS resources (source AWS_CONFIG) across 7 accounts
 *    4 manual resources (ON_PREM ×2, GCP ×1, AZURE ×1) without an AWS account
 * of which 2 are unassigned (projectId null) and 2 are soft-deleted.
 *
 * `arn` may contain {acct} and {region}; the seed substitutes the demo
 * account ID and resource region.
 */
export type DemoResource = {
  account: DemoAccountKey | null;
  project: DemoProjectKey | null;
  resourceType: string;
  resourceIdentifier: string;
  resourceName: string;
  arn: string | null;
  region: string;
  availabilityZone?: string;
  resourceStatus: string | null;
  source: ResourceSource;
  provider: ResourceProvider;
  environment: Environment | null;
  owner: DemoUserKey | null;
  description?: string;
  configuration?: Record<string, string>;
  isDeleted: boolean;
  /* when true the seed adds no project-derived tags (untagged resource) */
  untagged?: boolean;
  dataClassification?: 'Internal' | 'Confidential' | 'Restricted';
};

const { PROD, STAGING, DEV } = Environment;

type Base = Pick<DemoResource, 'account' | 'project' | 'region' | 'owner'> & {
  environment?: Environment | null;
};

function aws(
  base: Base,
  resourceType: string,
  resourceIdentifier: string,
  resourceName: string,
  arn: string,
  extra: Partial<DemoResource> = {}
): DemoResource {
  return {
    resourceType,
    resourceIdentifier,
    resourceName,
    arn,
    resourceStatus: null,
    source: ResourceSource.AWS_CONFIG,
    provider: ResourceProvider.AWS,
    isDeleted: false,
    ...base,
    environment: base.environment ?? null,
    ...extra
  };
}

const ec2 = (
  b: Base,
  id: string,
  name: string,
  type: string,
  az: string,
  extra: Partial<DemoResource> = {}
) =>
  aws(
    b,
    'AWS::EC2::Instance',
    id,
    name,
    `arn:aws:ec2:{region}:{acct}:instance/${id}`,
    {
      availabilityZone: az,
      resourceStatus: 'RUNNING',
      configuration: { instanceType: type },
      ...extra
    }
  );
const s3 = (b: Base, bucket: string, extra: Partial<DemoResource> = {}) =>
  aws(b, 'AWS::S3::Bucket', bucket, bucket, `arn:aws:s3:::${bucket}`, extra);
const lambda = (b: Base, name: string, extra: Partial<DemoResource> = {}) =>
  aws(
    b,
    'AWS::Lambda::Function',
    name,
    name,
    `arn:aws:lambda:{region}:{acct}:function:${name}`,
    {
      resourceStatus: 'RUNNING',
      ...extra
    }
  );
const rdsInstance = (b: Base, resourceId: string, name: string, cls: string) =>
  aws(
    b,
    'AWS::RDS::DBInstance',
    resourceId,
    name,
    `arn:aws:rds:{region}:{acct}:db:${name}`,
    {
      resourceStatus: 'RUNNING',
      configuration: { instanceClass: cls },
      dataClassification: 'Confidential'
    }
  );
const eksCluster = (b: Base, name: string, version: string) =>
  aws(
    b,
    'AWS::EKS::Cluster',
    name,
    name,
    `arn:aws:eks:{region}:{acct}:cluster/${name}`,
    {
      resourceStatus: 'RUNNING',
      configuration: { kubernetesVersion: version }
    }
  );
const eksNodegroup = (
  b: Base,
  cluster: string,
  name: string,
  type: string,
  uid: string
) =>
  aws(
    b,
    'AWS::EKS::Nodegroup',
    `${cluster}/${name}`,
    name,
    `arn:aws:eks:{region}:{acct}:nodegroup/${cluster}/${name}/${uid}`,
    { resourceStatus: 'RUNNING', configuration: { instanceType: type } }
  );
const alb = (b: Base, name: string, id: string) =>
  aws(
    b,
    'AWS::ElasticLoadBalancingV2::LoadBalancer',
    `app/${name}/${id}`,
    name,
    `arn:aws:elasticloadbalancing:{region}:{acct}:loadbalancer/app/${name}/${id}`,
    { resourceStatus: 'RUNNING' }
  );
const wafv2 = (
  b: Base,
  name: string,
  id: string,
  scope: 'regional' | 'global'
) =>
  aws(
    b,
    'AWS::WAFv2::WebACL',
    id,
    name,
    `arn:aws:wafv2:{region}:{acct}:${scope}/webacl/${name}/${id}`
  );
const cloudfront = (b: Base, id: string, name: string) =>
  aws(
    b,
    'AWS::CloudFront::Distribution',
    id,
    name,
    `arn:aws:cloudfront::{acct}:distribution/${id}`,
    {
      resourceStatus: 'RUNNING'
    }
  );
const ec2Network = (
  b: Base,
  kind: 'vpc' | 'subnet' | 'security-group',
  type: string,
  id: string,
  name: string
) => aws(b, type, id, name, `arn:aws:ec2:{region}:{acct}:${kind}/${id}`);

function manual(
  project: DemoProjectKey,
  provider: ResourceProvider,
  slug: string,
  name: string,
  region: string,
  status: string,
  environment: Environment,
  owner: DemoUserKey,
  description: string,
  configuration: Record<string, string>
): DemoResource {
  return {
    account: null,
    project,
    resourceType: 'Manual::Other::Resource',
    resourceIdentifier: `${DEMO_MANUAL_ID_PREFIX}${slug}`,
    resourceName: name,
    arn: null,
    region,
    resourceStatus: status,
    source: ResourceSource.MANUAL,
    provider,
    environment,
    owner,
    description,
    configuration,
    isDeleted: false
  };
}

/* ---------- commerce-prod → Storefront Platform ---------- */
const cp: Base = {
  account: 'commerceProd',
  project: 'storefront',
  region: 'ap-southeast-1',
  owner: 'priya',
  environment: PROD
};
const cpUnassigned: Base = {
  account: 'commerceProd',
  project: null,
  region: 'ap-southeast-1',
  owner: null,
  environment: null
};

/* ---------- commerce-staging → Storefront Platform ---------- */
const cs: Base = {
  account: 'commerceStaging',
  project: 'storefront',
  region: 'ap-southeast-1',
  owner: 'priya',
  environment: STAGING
};

/* ---------- fulfillment-prod → Order & Fulfillment ---------- */
const fp: Base = {
  account: 'fulfillmentProd',
  project: 'fulfillment',
  region: 'ap-southeast-1',
  owner: 'priya',
  environment: PROD
};

/* ---------- data-platform → Data Lake & Analytics ---------- */
const dp: Base = {
  account: 'dataPlatform',
  project: 'dataLake',
  region: 'us-east-1',
  owner: 'marcus',
  environment: PROD
};

/* ---------- marketing-web → Marketing Web & CDN ---------- */
const mw: Base = {
  account: 'marketingWeb',
  project: 'marketingWeb',
  region: 'us-east-1',
  owner: 'marcus',
  environment: PROD
};

/* ---------- security-tooling → Security Monitoring ---------- */
const st: Base = {
  account: 'securityTooling',
  project: 'securityMonitoring',
  region: 'ap-southeast-1',
  owner: 'kenji',
  environment: PROD
};

/* ---------- legacy-retail → Legacy POS Migration ---------- */
const lr: Base = {
  account: 'legacyRetail',
  project: 'legacyPos',
  region: 'ap-southeast-1',
  owner: 'marcus',
  environment: PROD
};

export const demoResources: DemoResource[] = [
  // commerce-prod (18)
  ec2(
    cp,
    'i-0a1c3e5f7b9d10001',
    'storefront-web-01',
    'm6i.xlarge',
    'ap-southeast-1a'
  ),
  ec2(
    cp,
    'i-0a1c3e5f7b9d10002',
    'storefront-web-02',
    'm6i.xlarge',
    'ap-southeast-1b'
  ),
  ec2(
    cp,
    'i-0a1c3e5f7b9d10003',
    'storefront-api-01',
    'c6i.2xlarge',
    'ap-southeast-1a'
  ),
  ec2(
    cp,
    'i-0a1c3e5f7b9d10004',
    'storefront-api-02',
    'c6i.2xlarge',
    'ap-southeast-1b'
  ),
  eksCluster(cp, 'storefront-prod-eks', '1.31'),
  eksNodegroup(
    cp,
    'storefront-prod-eks',
    'general-ng',
    'm6i.large',
    '5ac9a7e2-1b3d-4f60-8e21-0d4c6b8a0001'
  ),
  aws(
    cp,
    'AWS::RDS::DBCluster',
    'cluster-ASTERSTOREFRONT01',
    'storefront-aurora-pg',
    'arn:aws:rds:{region}:{acct}:cluster:storefront-aurora-pg',
    {
      resourceStatus: 'RUNNING',
      configuration: {
        engine: 'aurora-postgresql',
        instanceClass: 'db.r6g.xlarge'
      },
      dataClassification: 'Confidential'
    }
  ),
  s3(cp, 'aster-storefront-media-prod', { dataClassification: 'Internal' }),
  s3(cp, 'aster-storefront-logs-prod', { dataClassification: 'Internal' }),
  alb(cp, 'storefront-prod-alb', '6f1e2d3c4b5a6978'),
  wafv2(
    cp,
    'storefront-prod-waf',
    '0c7d1e2f-3a4b-4c5d-8e6f-7a8b9c0d0001',
    'regional'
  ),
  cloudfront(
    { ...cp, region: 'us-east-1' },
    'E2STOREFRONT01',
    'storefront-cdn'
  ),
  ec2Network(
    cp,
    'vpc',
    'AWS::EC2::VPC',
    'vpc-0a1c3e5f7b9d1a001',
    'storefront-prod-vpc'
  ),
  ec2Network(
    cp,
    'subnet',
    'AWS::EC2::Subnet',
    'subnet-0a1c3e5f7b9d1b001',
    'storefront-prod-private-1a'
  ),
  ec2Network(
    cp,
    'security-group',
    'AWS::EC2::SecurityGroup',
    'sg-0a1c3e5f7b9d1c001',
    'storefront-prod-app-sg'
  ),
  ec2(
    cpUnassigned,
    'i-0a1c3e5f7b9d10009',
    'bastion-legacy',
    't3.micro',
    'ap-southeast-1a',
    {
      untagged: true,
      description: 'Untagged instance discovered by AWS Config; owner unknown.'
    }
  ),
  s3(cpUnassigned, 'aster-commerce-exports-archive', { untagged: true }),
  ec2(
    cp,
    'i-0a1c3e5f7b9d10005',
    'storefront-web-canary',
    'm6i.large',
    'ap-southeast-1c',
    {
      resourceStatus: 'TERMINATED',
      isDeleted: true
    }
  ),

  // commerce-staging (6)
  ec2(
    cs,
    'i-0b2d4f6a8c0e20001',
    'storefront-web-stg',
    't3.large',
    'ap-southeast-1a'
  ),
  ec2(
    cs,
    'i-0b2d4f6a8c0e20002',
    'storefront-api-stg',
    't3.xlarge',
    'ap-southeast-1b'
  ),
  rdsInstance(cs, 'db-ASTERSTGPG01', 'storefront-stg-pg', 'db.t4g.large'),
  s3(cs, 'aster-storefront-media-stg', { dataClassification: 'Internal' }),
  lambda(cs, 'storefront-stg-image-resize'),
  lambda(cs, 'storefront-stg-legacy-webhook', {
    resourceStatus: 'TERMINATED',
    isDeleted: true
  }),

  // fulfillment-prod (8)
  eksCluster(fp, 'fulfillment-prod-eks', '1.31'),
  eksNodegroup(
    fp,
    'fulfillment-prod-eks',
    'workers',
    'c6i.xlarge',
    '5ac9a7e2-1b3d-4f60-8e21-0d4c6b8a0002'
  ),
  rdsInstance(fp, 'db-ASTERORDERS01', 'orders-pg-prod', 'db.r6g.large'),
  lambda(fp, 'order-events-dispatcher'),
  lambda(fp, 'shipment-label-generator'),
  s3(fp, 'aster-fulfillment-documents-prod', {
    dataClassification: 'Confidential'
  }),
  alb(fp, 'fulfillment-prod-alb', '1a2b3c4d5e6f7081'),
  ec2Network(
    fp,
    'vpc',
    'AWS::EC2::VPC',
    'vpc-0c3e5a7b9d1f2a001',
    'fulfillment-prod-vpc'
  ),

  // data-platform (8)
  s3(dp, 'aster-datalake-raw', { dataClassification: 'Confidential' }),
  s3(dp, 'aster-datalake-curated', { dataClassification: 'Confidential' }),
  lambda(dp, 'datalake-ingest-orders'),
  lambda(dp, 'datalake-ingest-clickstream'),
  rdsInstance(
    dp,
    'db-ASTERMETASTORE01',
    'datalake-metastore-pg',
    'db.m6g.large'
  ),
  ec2(
    { ...dp, environment: DEV },
    'i-0c3e5a7b9d1f30001',
    'analytics-notebook-dev',
    'r6i.large',
    'us-east-1a'
  ),
  aws(
    dp,
    'AWS::Glue::Job',
    'datalake-curate-daily',
    'datalake-curate-daily',
    'arn:aws:glue:{region}:{acct}:job/datalake-curate-daily'
  ),
  aws(
    dp,
    'AWS::Redshift::Cluster',
    'aster-analytics-rs',
    'aster-analytics-rs',
    'arn:aws:redshift:{region}:{acct}:cluster:aster-analytics-rs',
    {
      resourceStatus: 'RUNNING',
      configuration: { nodeType: 'ra3.xlplus', nodes: '2' },
      dataClassification: 'Confidential'
    }
  ),

  // marketing-web (5)
  cloudfront(mw, 'E2MARKETING01', 'aster-marketing-cdn'),
  s3(mw, 'aster-marketing-site-prod', { dataClassification: 'Internal' }),
  s3(mw, 'aster-marketing-assets-prod', { dataClassification: 'Internal' }),
  lambda(mw, 'marketing-lead-form-handler'),
  wafv2(
    mw,
    'marketing-cdn-waf',
    '0c7d1e2f-3a4b-4c5d-8e6f-7a8b9c0d0002',
    'global'
  ),

  // security-tooling (5)
  aws(
    st,
    'AWS::GuardDuty::Detector',
    '8ec2a0b1c4d5e6f708192a3b4c5d6e7f',
    'guardduty-detector',
    'arn:aws:guardduty:{region}:{acct}:detector/8ec2a0b1c4d5e6f708192a3b4c5d6e7f',
    {
      resourceStatus: 'RUNNING'
    }
  ),
  aws(
    st,
    'AWS::SecurityHub::Hub',
    'securityhub-default',
    'security-hub',
    'arn:aws:securityhub:{region}:{acct}:hub/default'
  ),
  aws(
    st,
    'AWS::CloudTrail::Trail',
    'aster-org-trail',
    'aster-org-trail',
    'arn:aws:cloudtrail:{region}:{acct}:trail/aster-org-trail'
  ),
  s3(st, 'aster-security-log-archive', { dataClassification: 'Restricted' }),
  lambda(st, 'guardduty-findings-notifier'),

  // legacy-retail (1)
  ec2(
    lr,
    'i-0d4f6b8c0e2a40001',
    'legacy-pos-sync-01',
    'm5.large',
    'ap-southeast-1a',
    {
      resourceStatus: 'STOPPED'
    }
  ),

  // manual, no AWS account (4)
  manual(
    'legacyPos',
    ResourceProvider.ON_PREM,
    'pos-server-bkk-01',
    'pos-server-bkk-01',
    'on-prem-bangkok',
    'RUNNING',
    PROD,
    'hannah',
    'In-store POS server, Bangkok flagship. Scheduled for decommission.',
    { hardware: 'Dell PowerEdge R650' }
  ),
  manual(
    'legacyPos',
    ResourceProvider.ON_PREM,
    'pos-server-cnx-01',
    'pos-server-cnx-01',
    'on-prem-chiang-mai',
    'STOPPED',
    PROD,
    'hannah',
    'In-store POS server, Chiang Mai. Powered off after migration.',
    { hardware: 'Dell PowerEdge R640' }
  ),
  manual(
    'dataLake',
    ResourceProvider.GCP,
    'gcp-bq-attribution',
    'bq-marketing-attribution',
    'us-central1',
    'RUNNING',
    PROD,
    'marcus',
    'BigQuery dataset used by the marketing attribution model. Tracked manually.',
    { monthlyCost: '420.00' }
  ),
  manual(
    'mobilePilot',
    ResourceProvider.AZURE,
    'azure-notification-hub',
    'mobile-push-notification-hub',
    'southeastasia',
    'PENDING',
    DEV,
    'priya',
    'Azure Notification Hub evaluated for the paused mobile pilot.',
    { monthlyCost: '35.00' }
  )
];

export const DEMO_RESOURCE_EXPECTED = {
  total: 55,
  aws: 51,
  manual: 4,
  unassigned: 2,
  softDeleted: 2
};
