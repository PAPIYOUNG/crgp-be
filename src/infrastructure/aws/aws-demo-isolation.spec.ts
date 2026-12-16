/* eslint-disable @typescript-eslint/no-unsafe-argument -- test doubles, supertest bodies and Express router internals are untyped */
/*
 * R-6: prove that with DEMO_MODE=true no code path can resolve AWS credentials
 * or construct an AWS SDK client, and that AWS-related services fail before
 * touching the database. Every AWS SDK entry point used by the app is mocked
 * with spies; a positive control (DEMO_MODE=false) proves the spies sit on the
 * real code path, so "not called" in demo mode is meaningful.
 */
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

jest.mock('@aws-sdk/credential-providers', () => ({
  fromNodeProviderChain: jest.fn(() => jest.fn()),
  fromTemporaryCredentials: jest.fn(() => jest.fn())
}));

const send = jest.fn();
const destroy = jest.fn();
const clientImpl = () => ({ send, destroy });

jest.mock('@aws-sdk/client-sts', () => ({
  STSClient: jest.fn(clientImpl),
  GetCallerIdentityCommand: jest.fn()
}));
jest.mock('@aws-sdk/client-config-service', () => ({
  ConfigServiceClient: jest.fn(clientImpl),
  SelectResourceConfigCommand: jest.fn()
}));
jest.mock('@aws-sdk/client-cost-explorer', () => ({
  CostExplorerClient: jest.fn(clientImpl),
  GetCostAndUsageCommand: jest.fn()
}));
jest.mock('@aws-sdk/client-resource-groups-tagging-api', () => ({
  ResourceGroupsTaggingAPIClient: jest.fn(clientImpl),
  GetResourcesCommand: jest.fn()
}));

import {
  fromNodeProviderChain,
  fromTemporaryCredentials
} from '@aws-sdk/credential-providers';
import { STSClient } from '@aws-sdk/client-sts';
import { ConfigServiceClient } from '@aws-sdk/client-config-service';
import { CostExplorerClient } from '@aws-sdk/client-cost-explorer';
import { ResourceGroupsTaggingAPIClient } from '@aws-sdk/client-resource-groups-tagging-api';
import {
  AWS_DISABLED_IN_DEMO_MESSAGE,
  AwsCredentialsService
} from '@/infrastructure/aws/aws-credentials.service';
import { AwsConnectionService } from '@/infrastructure/aws/aws-connection.service';
import { AwsConfigService } from '@/infrastructure/aws/aws-config.service';
import { CostExplorerService } from '@/infrastructure/aws/aws-cost-explorer.service';
import { TagService } from '@/infrastructure/aws/aws-tag.service';
import { AwsService } from '@/aws/aws.service';
import { AwsSyncService } from '@/aws-sync/aws-sync.service';
import { CloudResourceService } from '@/cloud-resource/cloud-resource.service';
import { PrismaService } from '@/database/prisma.service';

const sdkSpies = [
  fromNodeProviderChain,
  fromTemporaryCredentials,
  STSClient,
  ConfigServiceClient,
  CostExplorerClient,
  ResourceGroupsTaggingAPIClient
] as unknown as jest.Mock[];

/* Prisma stand-in that records every model method call. */
function recordingPrisma() {
  const calls: string[] = [];
  const prisma = new Proxy(
    {},
    {
      get: (_target, model: string) => {
        if (model === '$transaction') {
          return jest.fn((...args) => {
            calls.push('$transaction');
            return Promise.resolve(args);
          });
        }
        return new Proxy(
          {},
          {
            get: (_t, method: string) =>
              jest.fn(() => {
                calls.push(`${model}.${method}`);
                return Promise.resolve(null);
              })
          }
        );
      }
    }
  ) as unknown as PrismaService;
  return { prisma, calls };
}

function build(demoMode: boolean) {
  const config = {
    get: jest.fn((key: string) => (key === 'DEMO_MODE' ? demoMode : undefined))
  } as unknown as ConfigService<any, true>;
  const { prisma, calls } = recordingPrisma();
  const credentials = new AwsCredentialsService(config);
  const connection = new AwsConnectionService(credentials);
  const awsConfig = new AwsConfigService(credentials);
  const costExplorer = new CostExplorerService(credentials);
  const tags = new TagService(prisma, credentials);
  const awsService = new AwsService(prisma, connection, credentials);
  const syncService = new AwsSyncService(
    prisma,
    awsConfig,
    new CloudResourceService(prisma),
    costExplorer,
    tags,
    credentials
  );
  return {
    credentials,
    connection,
    awsConfig,
    costExplorer,
    tags,
    awsService,
    syncService,
    calls
  };
}

const connectionInput = {
  roleArn: 'arn:aws:iam::111122223333:role/demo',
  externalId: 'crgp-demo-external',
  region: 'ap-southeast-1'
};

function expectNoAwsInteraction() {
  for (const spy of sdkSpies) {
    expect(spy).not.toHaveBeenCalled();
  }
  expect(send).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('AWS isolation with DEMO_MODE=true', () => {
  it('credential creation throws before any credential provider is created', () => {
    const { credentials } = build(true);
    expect(() =>
      credentials.createAssumeRoleCredentials(connectionInput)
    ).toThrow(new ServiceUnavailableException(AWS_DISABLED_IN_DEMO_MESSAGE));
    expectNoAwsInteraction();
  });

  it('STS verification cannot create a client', async () => {
    const { connection } = build(true);
    await expect(
      connection.verifyConnection({
        ...connectionInput,
        expectedAwsAccountId: '111122223333'
      })
    ).rejects.toThrow(ServiceUnavailableException);
    expectNoAwsInteraction();
  });

  it('AWS Config resource fetch cannot create a client', async () => {
    const { awsConfig } = build(true);
    await expect(awsConfig.getResources(connectionInput)).rejects.toThrow(
      ServiceUnavailableException
    );
    expectNoAwsInteraction();
  });

  it('Cost Explorer fetch cannot create a client', async () => {
    const { costExplorer } = build(true);
    await expect(
      costExplorer.getCost({
        roleArn: connectionInput.roleArn,
        externalId: connectionInput.externalId,
        startDate: '2026-12-01',
        endDate: '2026-12-02'
      })
    ).rejects.toThrow(ServiceUnavailableException);
    expectNoAwsInteraction();
  });

  it('tag fetch cannot create a client or read the database', async () => {
    const { tags, calls } = build(true);
    await expect(
      tags.getTags({ ...connectionInput, awsAccountId: 'account-uuid' })
    ).rejects.toThrow(ServiceUnavailableException);
    expectNoAwsInteraction();
    expect(calls).toEqual([]);
  });

  it('AWS account verification fails before any database access', async () => {
    const { awsService, calls } = build(true);
    await expect(awsService.verifyAwsAccount('account-uuid')).rejects.toThrow(
      ServiceUnavailableException
    );
    expectNoAwsInteraction();
    expect(calls).toEqual([]);
  });

  it.each(['syncConfig', 'syncCost', 'syncTags', 'syncAll'] as const)(
    '%s fails before creating a SyncJob or touching the database',
    async (method) => {
      const { syncService, calls } = build(true);
      await expect(
        syncService[method]('account-uuid', 'user-uuid')
      ).rejects.toThrow(ServiceUnavailableException);
      expectNoAwsInteraction();
      expect(calls).toEqual([]);
    }
  );
});

describe('positive control with DEMO_MODE=false', () => {
  it('the mocked providers and SDK client are on the real verification path', async () => {
    send.mockResolvedValueOnce({
      Account: '111122223333',
      Arn: 'arn:aws:sts::111122223333:assumed-role/demo/session',
      UserId: 'user'
    });
    const { connection } = build(false);
    await expect(
      connection.verifyConnection({
        ...connectionInput,
        expectedAwsAccountId: '111122223333'
      })
    ).resolves.toMatchObject({ accountId: '111122223333' });
    expect(fromNodeProviderChain).toHaveBeenCalledTimes(1);
    expect(fromTemporaryCredentials).toHaveBeenCalledTimes(1);
    expect(STSClient).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('the mocked Config client is on the real resource fetch path', async () => {
    send.mockResolvedValueOnce({ Results: [], NextToken: undefined });
    const { awsConfig } = build(false);
    await expect(awsConfig.getResources(connectionInput)).resolves.toEqual([]);
    expect(ConfigServiceClient).toHaveBeenCalledTimes(1);
  });
});
