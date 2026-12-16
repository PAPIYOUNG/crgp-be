import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { EnvVariableType } from '@/config/env.validate';
import { AuthGuard } from '@/auth/guards/auth.guard';
import { RoleGuard } from '@/auth/guards/role.guard';
import { AccessTokenService } from '@/infrastructure/jwt/access-token.service';
import { PrismaService } from '@/database/prisma.service';

type TokenRole = 'USER' | 'ADMIN';

function setup(
  userRecord: { status: string; role: TokenRole } | null,
  options: {
    isPublic?: boolean;
    tokenRole?: TokenRole;
    email?: string;
    tokenEmail?: string;
    demoMode?: boolean;
  } = {}
) {
  const payload = {
    sub: 'user-1',
    email: options.tokenEmail ?? 'user@example.com',
    role: options.tokenRole ?? 'USER'
  };
  const tokens = {
    verify: jest.fn().mockResolvedValue(payload)
  } as unknown as AccessTokenService;
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(options.isPublic ?? false)
  } as unknown as Reflector;
  const findUnique = jest.fn().mockResolvedValue(
    userRecord && {
      email: options.email ?? 'user@example.com',
      ...userRecord
    }
  );
  const config = {
    get: () => options.demoMode ?? false
  } as unknown as ConfigService<EnvVariableType, true>;
  const prisma = { user: { findUnique } } as unknown as PrismaService;
  const request: {
    headers: Record<string, string>;
    user?: { sub: string; email: string; role: string };
  } = {
    headers: { authorization: 'Bearer token-value' }
  };
  const context = {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => request })
  } as unknown as ExecutionContext;

  return {
    guard: new AuthGuard(tokens, reflector, prisma, config),
    context,
    findUnique,
    request,
    payload
  };
}

/* RoleGuard as it runs after AuthGuard on an @Roles(ADMIN) route */
function adminOnlyRoleGuard() {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(['ADMIN'])
  } as unknown as Reflector;
  return new RoleGuard(reflector);
}

describe('AuthGuard user status enforcement', () => {
  it('allows an ACTIVE user and attaches the token payload', async () => {
    const { guard, context, findUnique, request, payload } = setup({
      status: 'ACTIVE',
      role: 'USER'
    });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual(payload);
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { status: true, role: true, email: true }
    });
  });

  it('rejects a valid token of an INACTIVE user', async () => {
    const { guard, context } = setup({ status: 'INACTIVE', role: 'USER' });
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException
    );
  });

  it('rejects a valid token of a user that no longer exists', async () => {
    const { guard, context } = setup(null);
    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException
    );
  });

  it('does not query the user for @Public() routes', async () => {
    const { guard, context, findUnique } = setup(null, { isPublic: true });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });
});

describe('AuthGuard current-role enforcement (stale JWT role claims)', () => {
  it('replaces a stale ADMIN claim with the current USER role', async () => {
    const { guard, context, request } = setup(
      { status: 'ACTIVE', role: 'USER' },
      { tokenRole: 'ADMIN' }
    );
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user?.role).toBe('USER');
    expect(request.user?.sub).toBe('user-1');
  });

  it('denies an @Roles(ADMIN) route to a demoted user holding an ADMIN token', async () => {
    const { guard, context } = setup(
      { status: 'ACTIVE', role: 'USER' },
      { tokenRole: 'ADMIN' }
    );
    await guard.canActivate(context);
    expect(() => adminOnlyRoleGuard().canActivate(context)).toThrow(
      new ForbiddenException('Role insufficient')
    );
  });

  it('allows an @Roles(ADMIN) route to a promoted user holding a USER token', async () => {
    const { guard, context, request } = setup(
      { status: 'ACTIVE', role: 'ADMIN' },
      { tokenRole: 'USER' }
    );
    await guard.canActivate(context);
    expect(request.user?.role).toBe('ADMIN');
    expect(adminOnlyRoleGuard().canActivate(context)).toBe(true);
  });
});

describe.each(['demo@crgp.com', 'olivia.hart@aster-demo.example'])(
  'AuthGuard demo account %s',
  (email) => {
    const admin = { status: 'ACTIVE', role: 'ADMIN' } as const;

    it('accepts a demo account while DEMO_MODE is on', async () => {
      const { guard, context } = setup(admin, { email, demoMode: true });
      await expect(guard.canActivate(context)).resolves.toBe(true);
    });

    it('rejects its existing token as soon as DEMO_MODE is off', async () => {
      const { guard, context } = setup(admin, { email, demoMode: false });
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException
      );
    });

    it('rejects its token after the account was renamed', async () => {
      const { guard, context } = setup(admin, {
        tokenEmail: email,
        demoMode: false
      });
      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException
      );
    });
  }
);
