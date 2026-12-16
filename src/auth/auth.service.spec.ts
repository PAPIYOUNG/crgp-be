/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/unbound-method -- test doubles, supertest bodies and Express router internals are untyped */
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  UnauthorizedException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '@/auth/auth.service';
import {
  LOGIN_RATE_LIMIT,
  LOGIN_RATE_LIMIT_MESSAGE,
  LoginRateLimiterService,
  PUBLIC_LOGIN_RATE_LIMIT
} from '@/auth/login-rate-limiter.service';
import { ActivityLogsService } from '@/activity-logs/activity-logs.service';
import { BcryptService } from '@/infrastructure/hash/bcrypt.service';
import { AccessTokenService } from '@/infrastructure/jwt/access-token.service';
import { PrismaService } from '@/database/prisma.service';
import { UserService } from '@/user/user.service';

const EMAIL = 'daniel@example.com';
const CORRECT = 'correct-password';

type Options = {
  demoMode?: boolean;
  status?: 'ACTIVE' | 'INACTIVE';
  role?: 'USER' | 'ADMIN';
  publicEmail?: string;
  userExists?: boolean;
  email?: string;
};

const limiters: LoginRateLimiterService[] = [];
afterEach(() => limiters.splice(0).forEach((l) => l.onModuleDestroy()));

function setup(options: Options = {}) {
  const {
    demoMode = false,
    status = 'ACTIVE',
    role = 'USER',
    publicEmail,
    userExists = true,
    email = EMAIL
  } = options;
  const user = {
    id: 'user-1',
    email,
    firstName: 'Daniel',
    lastName: 'Reyes',
    passwordHash: 'real-hash',
    avatarUrl: null,
    role,
    department: 'FINANCE',
    status,
    createdAt: new Date(),
    updatedAt: new Date()
  };
  const userService = {
    getUserByEmail: jest.fn().mockResolvedValue(userExists ? user : null)
  } as unknown as UserService;
  const bcrypt = {
    compare: jest.fn((plain: string, hash: string) =>
      Promise.resolve(hash === 'real-hash' && plain === CORRECT)
    ),
    hash: jest.fn().mockResolvedValue('dummy-hash')
  } as unknown as BcryptService;
  const jwt = {
    sign: jest.fn().mockResolvedValue('signed-token')
  } as unknown as AccessTokenService;
  const create = jest.fn().mockResolvedValue({});
  const prisma = { activityLog: { create } } as unknown as PrismaService;
  const values: Record<string, unknown> = {
    DEMO_MODE: demoMode,
    DEMO_PUBLIC_LOGIN_EMAIL: publicEmail
  };
  const config = {
    get: jest.fn((key: string) => values[key])
  } as unknown as ConfigService<any, true>;
  // ใช้ ActivityLogsService จริง เพื่อพิสูจน์ว่าไม่มีการเขียน DB ตอน demo
  const activity = new ActivityLogsService(prisma, config);
  const limiter = new LoginRateLimiterService(config);
  limiters.push(limiter);
  let clock = 1_000_000;
  limiter.now = () => clock;

  return {
    service: new AuthService(
      userService,
      bcrypt,
      jwt,
      activity,
      limiter,
      config
    ),
    create,
    jwt,
    bcrypt,
    limiter,
    advance: (ms: number) => {
      clock += ms;
    }
  };
}

/* resolves to the HTTP status of one login attempt */
async function attempt(
  service: AuthService,
  password: string,
  email = EMAIL
): Promise<number> {
  try {
    await service.login({ email, password });
    return 200;
  } catch (error) {
    if (error instanceof HttpException) return error.getStatus();
    throw error;
  }
}

describe('AuthService.login', () => {
  it('logs in an ACTIVE user and persists a LOGIN activity when demo mode is off', async () => {
    const { service, create } = setup();
    const result = await service.login({ email: EMAIL, password: CORRECT });
    expect(result.access_token).toBe('signed-token');
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data.action).toBe('LOGIN');
  });

  it('logs in normally but persists nothing when DEMO_MODE is on', async () => {
    const { service, create } = setup({ demoMode: true });
    const result = await service.login({ email: EMAIL, password: CORRECT });
    expect(result.access_token).toBe('signed-token');
    expect(result.user.email).toBe(EMAIL);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'rejects an INACTIVE user with a correct password (demo=%s)',
    async (demoMode) => {
      const { service, jwt, create } = setup({ demoMode, status: 'INACTIVE' });
      await expect(
        service.login({ email: EMAIL, password: CORRECT })
      ).rejects.toThrow(new ForbiddenException('Account is inactive'));
      expect(jwt.sign).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    }
  );

  it('does not reveal INACTIVE status to a wrong password', async () => {
    const { service } = setup({ status: 'INACTIVE' });
    await expect(
      service.login({ email: EMAIL, password: 'wrong' })
    ).rejects.toThrow(UnauthorizedException);
  });

  it('runs a bcrypt comparison for an unknown email and returns the same 401', async () => {
    const { service, bcrypt } = setup({ userExists: false });
    await expect(
      service.login({ email: 'nobody@example.com', password: CORRECT })
    ).rejects.toThrow(new UnauthorizedException('Invalid Email or Password'));
    await expect(
      service.login({ email: 'nobody@example.com', password: CORRECT })
    ).rejects.toThrow(new UnauthorizedException('Invalid Email or Password'));
    expect(bcrypt.compare).toHaveBeenCalledTimes(2);
    expect(bcrypt.compare).toHaveBeenCalledWith(CORRECT, 'dummy-hash');
    // the dummy hash is computed once and reused
    expect(bcrypt.hash).toHaveBeenCalledTimes(1);
  });
});

describe('AuthService.login rate limiting', () => {
  const max = LOGIN_RATE_LIMIT.maxAttempts;

  it(`allows ${max} attempts, then returns 429 even for the correct password`, async () => {
    const { service, jwt, bcrypt } = setup();
    for (let i = 0; i < max; i++) {
      expect(await attempt(service, 'wrong')).toBe(401);
    }
    await expect(
      service.login({ email: EMAIL, password: CORRECT })
    ).rejects.toThrow(
      new HttpException(LOGIN_RATE_LIMIT_MESSAGE, HttpStatus.TOO_MANY_REQUESTS)
    );
    expect(jwt.sign).not.toHaveBeenCalled();
    // blocked attempts do not reach bcrypt
    expect(bcrypt.compare).toHaveBeenCalledTimes(max);
  });

  it('responds identically for existing and unknown emails', async () => {
    const existing = setup({ userExists: true });
    const unknown = setup({ userExists: false });
    const seqExisting: number[] = [];
    const seqUnknown: number[] = [];
    for (let i = 0; i < max + 2; i++) {
      seqExisting.push(await attempt(existing.service, 'wrong'));
      seqUnknown.push(await attempt(unknown.service, 'wrong'));
    }
    expect(seqExisting).toEqual(seqUnknown);
    expect(seqExisting).toEqual([...Array(max).fill(401), 429, 429]);
  });

  it('treats case and surrounding whitespace as the same email', async () => {
    const { service } = setup();
    for (let i = 0; i < max; i++) {
      await attempt(service, 'wrong', i % 2 ? ' DANIEL@Example.com ' : EMAIL);
    }
    expect(await attempt(service, CORRECT)).toBe(429);
  });

  it('recovers after the block expires and the correct password works', async () => {
    const { service, advance } = setup();
    for (let i = 0; i <= max; i++) await attempt(service, 'wrong');
    expect(await attempt(service, CORRECT)).toBe(429);

    advance(LOGIN_RATE_LIMIT.blockMs - 1);
    expect(await attempt(service, CORRECT)).toBe(429);

    advance(1);
    expect(await attempt(service, CORRECT)).toBe(200);
  });

  it('starts a fresh window once the previous window expires', async () => {
    const { service, advance } = setup();
    for (let i = 0; i < max; i++) await attempt(service, 'wrong');
    advance(LOGIN_RATE_LIMIT.windowMs);
    for (let i = 0; i < max; i++) {
      expect(await attempt(service, 'wrong')).toBe(401);
    }
    expect(await attempt(service, 'wrong')).toBe(429);
  });

  it('clears the count after a successful login', async () => {
    const { service } = setup();
    for (let i = 0; i < max - 1; i++) await attempt(service, 'wrong');
    expect(await attempt(service, CORRECT)).toBe(200);
    for (let i = 0; i < max; i++) {
      expect(await attempt(service, 'wrong')).toBe(401);
    }
  });

  it('counts concurrent attempts before the password check', async () => {
    const { service, bcrypt } = setup();
    const results = await Promise.all(
      Array.from({ length: max + 5 }, () => attempt(service, 'wrong'))
    );
    expect(results.filter((s) => s === 401)).toHaveLength(max);
    expect(results.filter((s) => s === 429)).toHaveLength(5);
    expect(bcrypt.compare).toHaveBeenCalledTimes(max);
  });

  it('does not let one email block another', async () => {
    const { service } = setup();
    for (let i = 0; i <= max; i++) {
      await attempt(service, 'wrong', 'attacker-target@example.com');
    }
    expect(await attempt(service, CORRECT)).toBe(200);
  });
});

describe.each(['demo@crgp.com', 'olivia.hart@aster-demo.example'])(
  'AuthService.login public demo ADMIN %s',
  (DEMO) => {
    const demo = {
      demoMode: true,
      publicEmail: DEMO,
      email: DEMO,
      role: 'ADMIN'
    } as const;

    it('signs in as ADMIN with the correct password only', async () => {
      const { service, jwt } = setup(demo);
      expect(await attempt(service, 'wrong', DEMO)).toBe(401);
      expect(jwt.sign).not.toHaveBeenCalled();
      expect(await attempt(service, CORRECT, DEMO)).toBe(200);
    });

    it('is not locked out for 15 minutes by a few wrong attempts', async () => {
      const { service } = setup(demo);
      for (let i = 0; i < LOGIN_RATE_LIMIT.maxAttempts * 4; i++) {
        expect(await attempt(service, 'wrong', DEMO)).toBe(401);
      }
      expect(await attempt(service, CORRECT, DEMO)).toBe(200);
    });

    it('is still limited, and the budget refills every minute', async () => {
      const { service, bcrypt, advance } = setup(demo);
      const max = PUBLIC_LOGIN_RATE_LIMIT.maxAttempts;
      for (let i = 0; i < max; i++) {
        // correct logins must not refill the shared budget
        await attempt(service, i % 2 ? CORRECT : 'wrong', DEMO);
      }
      expect(await attempt(service, CORRECT, DEMO)).toBe(429);
      expect(bcrypt.compare).toHaveBeenCalledTimes(max);

      advance(PUBLIC_LOGIN_RATE_LIMIT.windowMs);
      expect(await attempt(service, CORRECT, DEMO)).toBe(200);
    });

    it('keeps the strict limit for every other account in demo mode', async () => {
      const { service } = setup({ demoMode: true, publicEmail: DEMO });
      for (let i = 0; i < LOGIN_RATE_LIMIT.maxAttempts; i++) {
        await attempt(service, 'wrong');
      }
      expect(await attempt(service, CORRECT)).toBe(429);
    });

    it('cannot sign in while DEMO_MODE is off, like an unknown email', async () => {
      const { service, jwt, bcrypt } = setup({ ...demo, demoMode: false });
      await expect(
        service.login({ email: DEMO, password: CORRECT })
      ).rejects.toThrow(new UnauthorizedException('Invalid Email or Password'));
      expect(jwt.sign).not.toHaveBeenCalled();
      expect(bcrypt.compare).toHaveBeenCalledWith(CORRECT, 'dummy-hash');
    });

    it('checks the stored email too while DEMO_MODE is off', async () => {
      const { service, jwt } = setup({ ...demo, demoMode: false });
      expect(await attempt(service, CORRECT, 'alias@example.com')).toBe(401);
      expect(jwt.sign).not.toHaveBeenCalled();
    });
  }
);

it('keeps other crgp.com accounts usable while DEMO_MODE is off', async () => {
  const email = 'someone@crgp.com';
  const { service } = setup({ email });
  expect(await attempt(service, CORRECT, email)).toBe(200);
});
