/*
 * Shared database-target checks for seed scripts.
 * Never prints credentials: only host, port and database name.
 */

export type DbTarget = {
  host: string;
  port: string;
  database: string;
};

export class SeedGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SeedGuardError';
  }
}

export function parseDatabaseUrl(url: string | undefined): DbTarget {
  if (!url) {
    throw new SeedGuardError('DATABASE_URL is not set');
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    // ห้าม echo ค่า URL เพราะมี credential อยู่
    throw new SeedGuardError('DATABASE_URL is not a valid URL');
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new SeedGuardError('DATABASE_URL must be a PostgreSQL URL');
  }
  if (parsed.searchParams.has('host')) {
    // ?host= override (เช่น unix socket) ทำให้ host ที่ตรวจไม่ตรงกับที่เชื่อมต่อจริง
    throw new SeedGuardError(
      'DATABASE_URL must not override the host via ?host='
    );
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!parsed.hostname || !database) {
    throw new SeedGuardError(
      'DATABASE_URL must include a host and database name'
    );
  }
  return {
    host: parsed.hostname.toLowerCase(),
    port: parsed.port || '5432',
    database
  };
}

/*
 * Loopback = localhost (and *.localhost), 127.0.0.0/8, ::1 and IPv4-mapped
 * ::ffff:127.x. Trailing dots and IPv6 brackets are normalised so variants
 * such as "localhost." cannot bypass the check.
 */
export function isLoopbackHost(host: string): boolean {
  const h = host
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/^127(\.\d{1,3}){3}$/.test(h)) return true;
  if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
  if (
    /^::ffff:127(\.\d{1,3}){3}$/.test(h) ||
    /^::ffff:7f[0-9a-f]{2}:[0-9a-f]{1,4}$/.test(h)
  )
    return true;
  return false;
}

export function describeTarget(target: DbTarget): string {
  return `${target.host}:${target.port}/${target.database}`;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === '') {
    throw new SeedGuardError(`${name} is required`);
  }
  return value;
}

export type ServerIdentity = {
  serverAddress: string | null;
  database: string;
  /* version() output, e.g. "PostgreSQL 18.1 on x86_64-pc-linux-gnu, ..." */
  version: string;
  systemId: string;
};

/*
 * ตรวจหลังเชื่อมต่อ: ผ่าน SSH tunnel / proxy ที่ map เข้ามาที่ localhost
 * ค่า inet_server_addr() จะเป็น address ของเครื่องปลายทาง ไม่ใช่ loopback
 * (NULL = เชื่อมต่อผ่าน unix socket ซึ่งเป็น local แน่นอน)
 */
export function assertLocalServer(
  identity: ServerIdentity,
  expectedDatabase: string,
  allowedServerAddress: string | undefined,
  clientPlatform: string = process.platform
): void {
  if (identity.database !== expectedDatabase) {
    throw new SeedGuardError(
      `Connected database "${identity.database}" does not match expected "${expectedDatabase}"`
    );
  }
  const address = identity.serverAddress;
  if (address !== null && allowedServerAddress === address) {
    return;
  }
  if (address === null || isLoopbackHost(address)) {
    // An SSH tunnel that ends inside the database container also reports a
    // loopback address, but then a Linux server answers a non-Linux machine
    if (clientPlatform !== 'linux' && /linux/i.test(identity.version)) {
      throw new SeedGuardError(
        'A Linux PostgreSQL server answered on loopback, but this machine is not Linux: this looks like an SSH tunnel to a remote database. ' +
          'If it is a local container, set SEED_ALLOW_SERVER_ADDR to the address it reports.'
      );
    }
    return;
  }
  throw new SeedGuardError(
    `Server reports non-loopback address ${address}; the loopback URL may be a tunnel or proxy to a remote database. ` +
      'If this is a local container, set SEED_ALLOW_SERVER_ADDR to that exact address.'
  );
}
