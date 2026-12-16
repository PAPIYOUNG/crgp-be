import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleDestroy
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvVariableType } from '@/config/env.validate';

export const LOGIN_RATE_LIMIT_MESSAGE =
  'Too many login attempts. Please try again later.';

export const LOGIN_RATE_LIMIT = {
  /* attempts allowed per email within one window */
  maxAttempts: 5,
  windowMs: 15 * 60 * 1000,
  /* how long an email stays blocked after exceeding maxAttempts */
  blockMs: 15 * 60 * 1000,
  /* hard cap on tracked emails, so memory cannot grow without bound */
  maxEntries: 10_000,
  sweepIntervalMs: 60 * 1000
} as const;

/*
 * The published demo account is shared by every visitor, so failed attempts
 * by one person must not lock the others out for 15 minutes. It gets a larger
 * budget that refills every minute; correct logins count too, because anyone
 * can produce one. This still caps the bcrypt work an attacker can trigger.
 */
export const PUBLIC_LOGIN_RATE_LIMIT = {
  maxAttempts: 120,
  windowMs: 60 * 1000
} as const;

type Entry = { windowStart: number; attempts: number; blockedUntil: number };

/**
 * In-memory, per-email login attempt limiter (single backend instance).
 *
 * - Keyed by the normalized email string only, whether or not an account
 *   exists, so the response never reveals account existence.
 * - An attempt is counted before the password is checked, so concurrent
 *   requests cannot exceed the limit; a successful login clears the count.
 * - Entries expire lazily, are swept periodically and on capacity; when the
 *   cap is still reached, the oldest non-blocked entry is evicted first.
 * - The published demo account (DEMO_PUBLIC_LOGIN_EMAIL, honoured only while
 *   DEMO_MODE is on) uses PUBLIC_LOGIN_RATE_LIMIT instead; it is never exempt.
 */
@Injectable()
export class LoginRateLimiterService implements OnModuleDestroy {
  private readonly entries = new Map<string, Entry>();
  private readonly sweepTimer: NodeJS.Timeout;
  private readonly publicEmail: string | null;
  private publicWindow = { start: 0, attempts: 0 };
  /* clock, replaceable in tests */
  now: () => number = Date.now;

  constructor(config: ConfigService<EnvVariableType, true>) {
    const publicEmail = config.get('DEMO_PUBLIC_LOGIN_EMAIL', { infer: true });
    this.publicEmail =
      config.get('DEMO_MODE', { infer: true }) && publicEmail
        ? LoginRateLimiterService.normalize(publicEmail)
        : null;

    this.sweepTimer = setInterval(
      () => this.sweep(),
      LOGIN_RATE_LIMIT.sweepIntervalMs
    );
    this.sweepTimer.unref();
  }

  static normalize(email: string): string {
    return email.trim().toLowerCase();
  }

  isPublicDemoLogin(email: string): boolean {
    return (
      this.publicEmail !== null &&
      LoginRateLimiterService.normalize(email) === this.publicEmail
    );
  }

  /** Counts one attempt; throws 429 while the email is blocked. */
  consume(email: string): void {
    if (this.isPublicDemoLogin(email)) return this.consumePublic();

    const key = LoginRateLimiterService.normalize(email);
    const now = this.now();
    let entry = this.entries.get(key);

    if (entry && entry.blockedUntil > now) {
      throw new HttpException(
        LOGIN_RATE_LIMIT_MESSAGE,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    if (!entry || this.isExpired(entry, now)) {
      if (entry) this.entries.delete(key);
      this.makeRoom(now);
      entry = { windowStart: now, attempts: 0, blockedUntil: 0 };
      this.entries.set(key, entry);
    }

    entry.attempts += 1;
    if (entry.attempts > LOGIN_RATE_LIMIT.maxAttempts) {
      entry.blockedUntil = now + LOGIN_RATE_LIMIT.blockMs;
      throw new HttpException(
        LOGIN_RATE_LIMIT_MESSAGE,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
  }

  private consumePublic(): void {
    const now = this.now();
    if (now - this.publicWindow.start >= PUBLIC_LOGIN_RATE_LIMIT.windowMs) {
      this.publicWindow = { start: now, attempts: 0 };
    }
    if (this.publicWindow.attempts >= PUBLIC_LOGIN_RATE_LIMIT.maxAttempts) {
      throw new HttpException(
        LOGIN_RATE_LIMIT_MESSAGE,
        HttpStatus.TOO_MANY_REQUESTS
      );
    }
    this.publicWindow.attempts += 1;
  }

  /**
   * Clears the count after a successful login. No effect on the public demo
   * budget: its password is known to everyone, so anyone could reset it.
   */
  reset(email: string): void {
    this.entries.delete(LoginRateLimiterService.normalize(email));
  }

  /** Removes every expired entry. */
  sweep(): void {
    const now = this.now();
    for (const [key, entry] of this.entries) {
      if (this.isExpired(entry, now)) this.entries.delete(key);
    }
  }

  get size(): number {
    return this.entries.size;
  }

  onModuleDestroy(): void {
    clearInterval(this.sweepTimer);
  }

  private isExpired(entry: Entry, now: number): boolean {
    return (
      entry.blockedUntil <= now &&
      now - entry.windowStart >= LOGIN_RATE_LIMIT.windowMs
    );
  }

  private makeRoom(now: number): void {
    if (this.entries.size < LOGIN_RATE_LIMIT.maxEntries) return;
    this.sweep();
    if (this.entries.size < LOGIN_RATE_LIMIT.maxEntries) return;

    // Map iterates in insertion order: evict the oldest non-blocked entry,
    // so flooding with new emails cannot cheaply clear an active block
    for (const [key, entry] of this.entries) {
      if (entry.blockedUntil <= now) {
        this.entries.delete(key);
        return;
      }
    }
    const oldest = this.entries.keys().next();
    if (!oldest.done) this.entries.delete(oldest.value);
  }
}
