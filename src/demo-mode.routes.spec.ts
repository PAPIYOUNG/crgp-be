/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access -- test doubles, supertest bodies and Express router internals are untyped */
/*
 * R-3 route sweep: boots the real AppModule with DEMO_MODE=true, enumerates
 * every registered route and calls every non-GET route. All must be rejected
 * by DemoModeGuard (403) except POST /auth/login, without any database write,
 * Cloudinary upload, AWS credential resolution or AWS SDK client creation.
 * The database is replaced by a recording stand-in; no network is used.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';

jest.mock('@aws-sdk/credential-providers', () => ({
  fromNodeProviderChain: jest.fn(),
  fromTemporaryCredentials: jest.fn()
}));
jest.mock('@aws-sdk/client-sts', () => ({
  STSClient: jest.fn(),
  GetCallerIdentityCommand: jest.fn()
}));
jest.mock('@aws-sdk/client-config-service', () => ({
  ConfigServiceClient: jest.fn(),
  SelectResourceConfigCommand: jest.fn()
}));
jest.mock('@aws-sdk/client-cost-explorer', () => ({
  CostExplorerClient: jest.fn(),
  GetCostAndUsageCommand: jest.fn()
}));
jest.mock('@aws-sdk/client-resource-groups-tagging-api', () => ({
  ResourceGroupsTaggingAPIClient: jest.fn(),
  GetResourcesCommand: jest.fn()
}));
jest.mock('cloudinary', () => ({
  v2: {
    config: jest.fn(),
    uploader: { upload_stream: jest.fn() }
  }
}));

const WRITE_METHODS = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
  '$transaction',
  '$executeRaw',
  '$executeRawUnsafe'
]);

const prismaCalls: string[] = [];
const prismaStub = new Proxy(
  {},
  {
    get: (_target, prop: string) => {
      if (prop.startsWith('$')) {
        return jest.fn(() => {
          prismaCalls.push(prop);
          return Promise.resolve(null);
        });
      }
      if (prop === 'then') {
        return undefined;
      }
      return new Proxy(
        {},
        {
          get: (_t, method: string) =>
            jest.fn(() => {
              prismaCalls.push(`${prop}.${method}`);
              return Promise.resolve(null);
            })
        }
      );
    }
  }
);

type RouteEntry = { method: string; path: string };

function listRoutes(app: INestApplication): RouteEntry[] {
  const express = app.getHttpAdapter().getInstance();
  const stack: any[] = (express.router ?? express._router)?.stack ?? [];
  const routes: RouteEntry[] = [];
  for (const layer of stack) {
    if (!layer.route) continue;
    for (const method of Object.keys(layer.route.methods)) {
      routes.push({ method: method.toUpperCase(), path: layer.route.path });
    }
  }
  return routes;
}

const SAMPLE_UUID = '00000000-0000-4000-8000-000000000000';

describe('DEMO_MODE route sweep', () => {
  let app: INestApplication;
  let routes: RouteEntry[];
  const originalCwd = process.cwd();
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    // ไม่ให้ ConfigModule อ่าน .env ของเครื่อง
    process.chdir(mkdtempSync(join(tmpdir(), 'crgp-demo-spec-')));
    for (const key of Object.keys(process.env)) {
      if (key.startsWith('AWS_')) delete process.env[key];
    }
    Object.assign(process.env, {
      PORT: '3999',
      DATABASE_URL: 'postgresql://stub@127.0.0.1:1/stub',
      JWT_SECRET: 'route-sweep-test-secret-'.padEnd(48, 'x'),
      JWT_EXPIRE_IN: '3600',
      CLOUDINARY_CLOUD_NAME: 'stub',
      CLOUDINARY_API_KEY: 'stub',
      CLOUDINARY_API_SECRET: 'stub',
      AWS_REGION: 'ap-southeast-1',
      DEMO_MODE: 'true'
    });

    // import หลังตั้ง env เพราะ ConfigModule.forRoot ทำงานตอน import
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppModule } = require('@/app.module');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PrismaService } = require('@/database/prisma.service');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ValidationPipe } = require('@nestjs/common');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaStub)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true
      })
    );
    await app.init();
    routes = listRoutes(app);
  });

  afterAll(async () => {
    await app?.close();
    process.chdir(originalCwd);
    process.env = originalEnv;
  });

  it('discovers the full route table', () => {
    expect(routes.length).toBeGreaterThanOrEqual(40);
    expect(routes).toContainEqual({ method: 'POST', path: '/auth/login' });
    expect(routes).toContainEqual({ method: 'POST', path: '/aws/:id/verify' });
  });

  it('rejects every non-GET route except login with 403, before any side effect', async () => {
    const mutations = routes.filter(
      (route) => !['GET', 'HEAD', 'OPTIONS'].includes(route.method)
    );
    const failures: string[] = [];

    for (const route of mutations) {
      if (route.method === 'POST' && route.path === '/auth/login') continue;
      const path = route.path.replace(/:[A-Za-z]+/g, SAMPLE_UUID);
      const response = await request(app.getHttpServer())
        [route.method.toLowerCase() as 'post'](path)
        .send({});
      if (
        response.status !== 403 ||
        response.body?.message !== 'This action is disabled in the public demo'
      ) {
        failures.push(`${route.method} ${route.path} -> ${response.status}`);
      }
    }

    expect(mutations.length).toBeGreaterThanOrEqual(25);
    expect(failures).toEqual([]);
  });

  it('lets POST /auth/login through the demo guard (reaches credential check)', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'nobody@aster-demo.example',
        password: 'not-a-real-password'
      });
    // stub คืน null = ไม่พบ user -> 401 จาก AuthService ไม่ใช่ 403 จาก DemoModeGuard
    expect(response.status).toBe(401);
  });

  it('performed no database write, upload or AWS interaction during the sweep', () => {
    const writes = prismaCalls.filter((call) =>
      WRITE_METHODS.has(call.includes('.') ? call.split('.')[1] : call)
    );
    expect(writes).toEqual([]);

    /* eslint-disable @typescript-eslint/no-require-imports */
    const providers = require('@aws-sdk/credential-providers');
    const sdkClients = [
      require('@aws-sdk/client-sts').STSClient,
      require('@aws-sdk/client-config-service').ConfigServiceClient,
      require('@aws-sdk/client-cost-explorer').CostExplorerClient,
      require('@aws-sdk/client-resource-groups-tagging-api')
        .ResourceGroupsTaggingAPIClient
    ];
    const cloudinary = require('cloudinary').v2;
    /* eslint-enable @typescript-eslint/no-require-imports */

    expect(providers.fromNodeProviderChain).not.toHaveBeenCalled();
    expect(providers.fromTemporaryCredentials).not.toHaveBeenCalled();
    for (const client of sdkClients) {
      expect(client).not.toHaveBeenCalled();
    }
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });
});
