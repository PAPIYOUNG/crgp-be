import { demoUsers } from '../prisma/demo/data/users';
import { Db, assertWriteAllowed, inspectDatabase } from '../prisma/demo/guards';
import { runSelfTest } from '../prisma/demo/self-test';

/* A database that holds only these users; every other table is empty */
function databaseWith(emails: string[]): Db {
  const rows = emails.map((email, i) => ({
    id: `user-${i}`,
    email,
    role: 'ADMIN'
  }));
  const empty = {
    findMany: () => Promise.resolve([]),
    groupBy: () => Promise.resolve([]),
    count: () => Promise.resolve(0)
  };
  const user = {
    findMany: (args: { where?: { email?: { in?: string[] } } }) => {
      const wanted = args.where?.email?.in;
      return Promise.resolve(
        wanted ? rows.filter((r) => wanted.includes(r.email)) : rows
      );
    }
  };
  return new Proxy(
    {},
    { get: (_, model) => (model === 'user' ? user : empty) }
  ) as unknown as Db;
}

describe('demo seed administrator', () => {
  it('is demo@crgp.com, the only ADMIN among eight users', () => {
    expect(demoUsers).toHaveLength(8);
    expect(
      demoUsers.filter((u) => u.role === 'ADMIN').map((u) => u.email)
    ).toEqual(['demo@crgp.com']);
  });

  it('passes the dataset self-test', () => {
    expect(runSelfTest()).toEqual([]);
  });

  it('refuses, with no bypass, to seed a second ADMIN before the rename', async () => {
    const report = await inspectDatabase(
      databaseWith(['olivia.hart@aster-demo.example'])
    );
    expect(report.collisions).toHaveLength(1);
    for (const env of ['local', 'staging-demo', 'production-demo'] as const) {
      expect(() => assertWriteAllowed(env, report, true)).toThrow(
        'collisions detected'
      );
    }
  });

  it('accepts the renamed administrator as demo-owned', async () => {
    const report = await inspectDatabase(
      databaseWith(demoUsers.map((u) => u.email))
    );
    expect(report.collisions).toEqual([]);
    expect(report.blocking).toEqual([]);
  });
});
