import { HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvVariableType } from '@/config/env.validate';
import {
  LOGIN_RATE_LIMIT,
  LoginRateLimiterService,
  PUBLIC_LOGIN_RATE_LIMIT
} from '@/auth/login-rate-limiter.service';

function create(values: Record<string, unknown> = {}) {
  const config = {
    get: jest.fn((key: string) => values[key])
  } as unknown as ConfigService<EnvVariableType, true>;
  const limiter = new LoginRateLimiterService(config);
  let clock = 5_000_000;
  limiter.now = () => clock;
  return {
    limiter,
    advance: (ms: number) => {
      clock += ms;
    }
  };
}

function statusOf(fn: () => void): number {
  try {
    fn();
    return 200;
  } catch (error) {
    return (error as { getStatus(): number }).getStatus();
  }
}

const block = (limiter: LoginRateLimiterService, email: string) => {
  for (let i = 0; i <= LOGIN_RATE_LIMIT.maxAttempts; i++) {
    statusOf(() => limiter.consume(email));
  }
};

describe('LoginRateLimiterService', () => {
  let current: LoginRateLimiterService | undefined;
  afterEach(() => current?.onModuleDestroy());

  it('returns HTTP 429 once the limit is exceeded', () => {
    const { limiter } = create();
    current = limiter;
    for (let i = 0; i < LOGIN_RATE_LIMIT.maxAttempts; i++) {
      expect(statusOf(() => limiter.consume('a@example.com'))).toBe(200);
    }
    expect(statusOf(() => limiter.consume('a@example.com'))).toBe(
      HttpStatus.TOO_MANY_REQUESTS
    );
  });

  it('does not extend the block while blocked attempts continue', () => {
    const { limiter, advance } = create();
    current = limiter;
    block(limiter, 'a@example.com');
    for (let i = 0; i < 50; i++) {
      advance(LOGIN_RATE_LIMIT.blockMs / 100);
      statusOf(() => limiter.consume('a@example.com'));
    }
    advance(LOGIN_RATE_LIMIT.blockMs / 2);
    expect(statusOf(() => limiter.consume('a@example.com'))).toBe(200);
  });

  it('sweep removes expired entries and keeps active ones', () => {
    const { limiter, advance } = create();
    current = limiter;
    limiter.consume('old@example.com');
    advance(LOGIN_RATE_LIMIT.windowMs - 1);
    limiter.consume('recent@example.com');
    block(limiter, 'blocked@example.com');
    advance(1);

    limiter.sweep();
    // old expired; blocked has blockedUntil in the future; recent is in window
    expect(limiter.size).toBe(2);

    advance(LOGIN_RATE_LIMIT.windowMs);
    limiter.sweep();
    expect(limiter.size).toBe(0);
  });

  it('reset removes the entry immediately', () => {
    const { limiter } = create();
    current = limiter;
    limiter.consume('a@example.com');
    limiter.reset(' A@Example.com');
    expect(limiter.size).toBe(0);
  });

  it('never tracks more than maxEntries emails under a flood', () => {
    const { limiter } = create();
    current = limiter;
    for (let i = 0; i < LOGIN_RATE_LIMIT.maxEntries * 2; i++) {
      limiter.consume(`flood-${i}@example.com`);
    }
    expect(limiter.size).toBe(LOGIN_RATE_LIMIT.maxEntries);
  });

  it('keeps an active block when a flood of new emails fills the table', () => {
    const { limiter } = create();
    current = limiter;
    block(limiter, 'admin@example.com');
    for (let i = 0; i < LOGIN_RATE_LIMIT.maxEntries * 2; i++) {
      limiter.consume(`flood-${i}@example.com`);
    }
    expect(statusOf(() => limiter.consume('admin@example.com'))).toBe(
      HttpStatus.TOO_MANY_REQUESTS
    );
  });

  it('frees space by sweeping expired entries before evicting', () => {
    const { limiter, advance } = create();
    current = limiter;
    for (let i = 0; i < LOGIN_RATE_LIMIT.maxEntries; i++) {
      limiter.consume(`old-${i}@example.com`);
    }
    advance(LOGIN_RATE_LIMIT.windowMs);
    limiter.consume('new@example.com');
    expect(limiter.size).toBe(1);
  });

  it('runs a periodic, unref-ed sweep that is cleared on shutdown', () => {
    jest.useFakeTimers();
    try {
      const { limiter, advance } = create();
      limiter.consume('a@example.com');
      advance(LOGIN_RATE_LIMIT.windowMs);
      jest.advanceTimersByTime(LOGIN_RATE_LIMIT.sweepIntervalMs);
      expect(limiter.size).toBe(0);

      limiter.onModuleDestroy();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('applies the public budget only to the configured email in DEMO_MODE', () => {
    const on = create({
      DEMO_MODE: true,
      DEMO_PUBLIC_LOGIN_EMAIL: 'Public@Example.com'
    });
    const off = create({
      DEMO_MODE: false,
      DEMO_PUBLIC_LOGIN_EMAIL: 'public@example.com'
    });
    try {
      expect(on.limiter.isPublicDemoLogin(' public@example.com ')).toBe(true);
      expect(on.limiter.isPublicDemoLogin('other@example.com')).toBe(false);
      expect(off.limiter.isPublicDemoLogin('public@example.com')).toBe(false);

      const { maxAttempts, windowMs } = PUBLIC_LOGIN_RATE_LIMIT;
      for (let i = 0; i < maxAttempts; i++) {
        on.limiter.consume('public@example.com');
      }
      on.limiter.reset('public@example.com');
      expect(statusOf(() => on.limiter.consume('public@example.com'))).toBe(
        429
      );
      on.advance(windowMs);
      expect(statusOf(() => on.limiter.consume('public@example.com'))).toBe(
        200
      );
    } finally {
      on.limiter.onModuleDestroy();
      off.limiter.onModuleDestroy();
    }
  });
});
