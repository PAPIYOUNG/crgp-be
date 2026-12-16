import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateTarget } from '../prisma/demo/guards';
import {
  APP_TABLES,
  assertConfirmed,
  assertExpectedTables,
  confirmationPhrase,
  fingerprintOf,
  parseResetArgs
} from '../prisma/demo/reset-guards';
import {
  assertServerIdentity,
  resolveDemoTarget
} from '../prisma/lib/demo-target';
import { assertLocalServer } from '../prisma/lib/target-guard';

const STAGING_ID = '7400000000000000001';
const PRODUCTION_ID = '7400000000000000002';
const original = process.env;

/* Staging through an SSH tunnel, unless overridden */
const setEnv = (
  overrides: Record<string, string | undefined> = {},
  url = 'postgresql://u:s3cret@127.0.0.1:55433/railway'
) => {
  process.env = {
    DATABASE_URL: url,
    DEMO_SEED_ENV: 'staging-demo',
    DEMO_SEED_TARGET_HOST: '127.0.0.1',
    DEMO_SEED_TARGET_PORT: '55433',
    DEMO_SEED_TARGET_DB: 'railway',
    DEMO_SEED_TUNNEL: 'ssh',
    DEMO_STAGING_SYSTEM_ID: STAGING_ID,
    DEMO_PRODUCTION_SYSTEM_ID: PRODUCTION_ID,
    ...overrides
  };
};
const server = (systemId: string, extra = {}) => ({
  serverAddress: '127.0.0.1',
  database: 'railway',
  version: 'PostgreSQL 18.1 on x86_64-pc-linux-gnu',
  systemId,
  ...extra
});

afterEach(() => {
  process.env = original;
});

describe('demo target declaration', () => {
  it('accepts staging and production through a declared tunnel', () => {
    setEnv();
    expect(resolveDemoTarget()).toMatchObject({
      env: 'staging-demo',
      systemId: STAGING_ID
    });
    setEnv({ DEMO_SEED_ENV: 'production-demo' });
    expect(resolveDemoTarget().systemId).toBe(PRODUCTION_ID);
  });

  it.each([
    ['DEMO_SEED_ENV', undefined],
    ['DEMO_SEED_ENV', 'staging'],
    ['DEMO_SEED_ENV', 'local'],
    ['DEMO_SEED_TARGET_HOST', 'other.example.net'],
    ['DEMO_SEED_TARGET_PORT', '55434'],
    ['DEMO_SEED_TARGET_PORT', undefined],
    ['DEMO_SEED_TARGET_DB', 'other'],
    ['DEMO_SEED_TUNNEL', undefined],
    ['DEMO_SEED_TUNNEL', 'yes'],
    ['DEMO_STAGING_SYSTEM_ID', undefined],
    ['DEMO_STAGING_SYSTEM_ID', 'abc'],
    ['DEMO_PRODUCTION_SYSTEM_ID', undefined],
    ['DEMO_PRODUCTION_SYSTEM_ID', STAGING_ID]
  ])('refuses %s=%s', (name, value) => {
    setEnv({ [name]: value });
    expect(() => resolveDemoTarget()).toThrow();
  });

  it('refuses a tunnel flag on a direct remote host', () => {
    const url = 'postgresql://u:s3cret@proxy.example.net:55433/railway';
    const host = { DEMO_SEED_TARGET_HOST: 'proxy.example.net' };
    setEnv(host, url);
    expect(() => resolveDemoTarget()).toThrow('loopback');
    setEnv({ ...host, DEMO_SEED_TUNNEL: undefined }, url);
    expect(resolveDemoTarget().viaTunnel).toBe(false);
  });

  it('requires an --apply phrase naming environment, port and system id', () => {
    setEnv();
    expect(() => validateTarget({ apply: false })).not.toThrow();
    expect(() => validateTarget({ apply: true })).toThrow('CONFIRM_APPLY');
    const phrase = `apply:staging-demo:railway@127.0.0.1:55433:${STAGING_ID}`;
    setEnv({ DEMO_SEED_CONFIRM_APPLY: phrase });
    expect(() => validateTarget({ apply: true })).not.toThrow();
    setEnv({
      DEMO_SEED_CONFIRM_APPLY: phrase,
      DEMO_SEED_ENV: 'production-demo'
    });
    expect(() => validateTarget({ apply: true })).toThrow('CONFIRM_APPLY');
  });
});

describe('demo target server identity', () => {
  it('accepts only the declared database', () => {
    setEnv();
    const declared = resolveDemoTarget();
    expect(() =>
      assertServerIdentity(declared, server(STAGING_ID))
    ).not.toThrow();
    expect(() =>
      assertServerIdentity(declared, server(STAGING_ID, { database: 'x' }))
    ).toThrow('DEMO_SEED_TARGET_DB');
    expect(() =>
      assertServerIdentity(declared, server('7400000000000000009'))
    ).toThrow('DEMO_STAGING_SYSTEM_ID');
  });

  it('refuses a tunnel that leads to the other environment', () => {
    setEnv();
    expect(() =>
      assertServerIdentity(resolveDemoTarget(), server(PRODUCTION_ID))
    ).toThrow('Connected to the production-demo database');
    setEnv({ DEMO_SEED_ENV: 'production-demo' });
    expect(() =>
      assertServerIdentity(resolveDemoTarget(), server(STAGING_ID))
    ).toThrow('Connected to the staging-demo database');
  });

  it('refuses a known remote database declared as local', () => {
    setEnv({ DEMO_SEED_ENV: 'local', DEMO_SEED_TUNNEL: undefined });
    const declared = resolveDemoTarget();
    const mac = { version: 'PostgreSQL 18.1 on aarch64-apple-darwin' };
    expect(() =>
      assertServerIdentity(declared, server(PRODUCTION_ID, mac))
    ).toThrow('DEMO_PRODUCTION_SYSTEM_ID');
    expect(() =>
      assertServerIdentity(declared, server('7400000000000000009', mac))
    ).not.toThrow();
  });

  it('refuses a Linux server on loopback of a non-Linux machine', () => {
    const tunnelled = server('1');
    const check = (allowed: string | undefined, platform: string) => () =>
      assertLocalServer(tunnelled, 'railway', allowed, platform);
    expect(check(undefined, 'darwin')).toThrow('SSH tunnel');
    expect(check('127.0.0.1', 'darwin')).not.toThrow();
    expect(check(undefined, 'linux')).not.toThrow();
  });
});

describe('demo reset guards', () => {
  it('voids the phrase for another environment or changed data', () => {
    setEnv();
    const staging = resolveDemoTarget();
    const print = fingerprintOf(staging, ['users:1:a']);
    const phrase = confirmationPhrase(staging, print);
    setEnv({ DEMO_RESET_CONFIRM: phrase });
    expect(() => assertConfirmed(staging, print)).not.toThrow();
    expect(() =>
      assertConfirmed(staging, fingerprintOf(staging, ['users:2:b']))
    ).toThrow();

    setEnv({ DEMO_RESET_CONFIRM: phrase, DEMO_SEED_ENV: 'production-demo' });
    expect(() => assertConfirmed(resolveDemoTarget(), print)).toThrow();
  });

  it('covers exactly the tables mapped in schema.prisma', () => {
    const schema = readFileSync(
      join(__dirname, '../prisma/schema.prisma'),
      'utf8'
    );
    const mapped = [...schema.matchAll(/@@map\("([^"]+)"\)/g)].map((m) => m[1]);
    expect([...APP_TABLES].sort()).toEqual(mapped.sort());
  });

  it('refuses missing or unknown tables but tolerates Prisma migrations', () => {
    const all = [...APP_TABLES];
    expect(() =>
      assertExpectedTables([...all, '_prisma_migrations'])
    ).not.toThrow();
    expect(() => assertExpectedTables([...all, 'payments'])).toThrow(
      'payments'
    );
    expect(() => assertExpectedTables(all.slice(1))).toThrow('activity_logs');
  });

  it('rejects unknown options', () => {
    expect(() => parseResetArgs(['--force'])).toThrow('Unknown option');
  });
});
