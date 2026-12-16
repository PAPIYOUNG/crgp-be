/* eslint-disable @typescript-eslint/no-unsafe-argument -- test doubles, supertest bodies and Express router internals are untyped */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  DEMO_MODE_BLOCKED_MESSAGE,
  DemoModeGuard
} from '@/auth/guards/demo-mode.guard';
import { DEMO_ALLOWED_KEY } from '@/common/decorators/demo-allowed.decorator';

function createGuard(demoMode: boolean, demoAllowed = false) {
  const config = {
    get: jest.fn().mockReturnValue(demoMode)
  } as unknown as ConfigService<any, true>;
  const reflector = {
    getAllAndOverride: jest.fn((key: string) =>
      key === DEMO_ALLOWED_KEY ? demoAllowed : undefined
    )
  } as unknown as Reflector;
  return new DemoModeGuard(config, reflector);
}

function httpContext(method: string): ExecutionContext {
  return {
    getType: () => 'http',
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => ({ method }) })
  } as unknown as ExecutionContext;
}

describe('DemoModeGuard', () => {
  const allMethods = [
    'GET',
    'HEAD',
    'OPTIONS',
    'POST',
    'PUT',
    'PATCH',
    'DELETE'
  ];

  it.each(allMethods)('allows %s when DEMO_MODE is disabled', (method) => {
    expect(createGuard(false).canActivate(httpContext(method))).toBe(true);
  });

  it.each(['GET', 'HEAD', 'OPTIONS', 'get'])(
    'allows read-only %s when DEMO_MODE is enabled',
    (method) => {
      expect(createGuard(true).canActivate(httpContext(method))).toBe(true);
    }
  );

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'patch'])(
    'blocks %s when DEMO_MODE is enabled',
    (method) => {
      const guard = createGuard(true);
      expect(() => guard.canActivate(httpContext(method))).toThrow(
        new ForbiddenException(DEMO_MODE_BLOCKED_MESSAGE)
      );
    }
  );

  it('allows a @DemoAllowed() mutation handler when DEMO_MODE is enabled', () => {
    expect(createGuard(true, true).canActivate(httpContext('POST'))).toBe(true);
  });

  it('fails closed for non-HTTP contexts when DEMO_MODE is enabled', () => {
    const context = {
      ...httpContext('GET'),
      getType: () => 'rpc'
    } as unknown as ExecutionContext;
    expect(() => createGuard(true).canActivate(context)).toThrow(
      ForbiddenException
    );
  });
});
