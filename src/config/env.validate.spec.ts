import { Logger } from '@nestjs/common';
import { DEMO_MODE_FORBIDDEN_AWS_ENV, validate } from '@/config/env.validate';

const baseEnv = {
  PORT: '3000',
  DATABASE_URL: 'postgresql://demo@127.0.0.1:5432/demo',
  JWT_SECRET: 'x'.repeat(40),
  JWT_EXPIRE_IN: '3600',
  CLOUDINARY_CLOUD_NAME: 'demo',
  CLOUDINARY_API_KEY: 'demo',
  CLOUDINARY_API_SECRET: 'demo',
  AWS_REGION: 'ap-southeast-1'
};

describe('env validation', () => {
  beforeAll(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterAll(() => jest.restoreAllMocks());

  it('defaults DEMO_MODE to false', () => {
    expect(validate(baseEnv).DEMO_MODE).toBe(false);
  });

  it.each([
    ['true', true],
    ['false', false],
    ['1', true],
    ['0', false]
  ])('parses DEMO_MODE=%s', (raw, expected) => {
    expect(validate({ ...baseEnv, DEMO_MODE: raw }).DEMO_MODE).toBe(expected);
  });

  it('rejects a non-boolean DEMO_MODE value', () => {
    expect(() => validate({ ...baseEnv, DEMO_MODE: 'maybe' })).toThrow();
  });

  it('leaves DEMO_PUBLIC_LOGIN_EMAIL unset by default', () => {
    expect(validate(baseEnv).DEMO_PUBLIC_LOGIN_EMAIL).toBeUndefined();
  });

  it.each(['demo@crgp.com', 'olivia.hart@aster-demo.example'])(
    'accepts %s as DEMO_PUBLIC_LOGIN_EMAIL',
    (email) => {
      expect(
        validate({
          ...baseEnv,
          DEMO_MODE: 'true',
          DEMO_PUBLIC_LOGIN_EMAIL: email
        }).DEMO_PUBLIC_LOGIN_EMAIL
      ).toBe(email);
    }
  );

  it('rejects an invalid DEMO_PUBLIC_LOGIN_EMAIL', () => {
    expect(() =>
      validate({ ...baseEnv, DEMO_PUBLIC_LOGIN_EMAIL: 'not-an-email' })
    ).toThrow('ENV Validation failed');
  });

  it.each(['owner@example.com', 'admin@crgp.com', 'demo@crgp.com.example.com'])(
    'rejects %s, which is not a demo account, as DEMO_PUBLIC_LOGIN_EMAIL',
    (email) => {
      expect(() =>
        validate({ ...baseEnv, DEMO_PUBLIC_LOGIN_EMAIL: email })
      ).toThrow('ENV Validation failed');
    }
  );

  it('accepts a demo-mode environment without AWS credential sources', () => {
    expect(validate({ ...baseEnv, DEMO_MODE: 'true' }).DEMO_MODE).toBe(true);
  });

  it.each(DEMO_MODE_FORBIDDEN_AWS_ENV)(
    'refuses to start in DEMO_MODE when %s is set',
    (key) => {
      expect(() =>
        validate({ ...baseEnv, DEMO_MODE: 'true', [key]: 'present' })
      ).toThrow('ENV Validation failed');
    }
  );

  it('ignores empty AWS variables in DEMO_MODE', () => {
    expect(
      validate({ ...baseEnv, DEMO_MODE: 'true', AWS_SESSION_TOKEN: '  ' })
        .DEMO_MODE
    ).toBe(true);
  });

  it('keeps AWS credentials usable when DEMO_MODE is disabled', () => {
    const env = validate({
      ...baseEnv,
      AWS_ACCESS_KEY_ID: 'id',
      AWS_SECRET_ACCESS_KEY: 'secret'
    });
    expect(env.AWS_ACCESS_KEY_ID).toBe('id');
  });

  it('never logs the value of a forbidden variable', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error');
    errorSpy.mockClear();
    expect(() =>
      validate({
        ...baseEnv,
        DEMO_MODE: 'true',
        AWS_SECRET_ACCESS_KEY: 'TOPSECRETVALUE'
      })
    ).toThrow();
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).toContain('AWS_SECRET_ACCESS_KEY');
    expect(logged).not.toContain('TOPSECRETVALUE');
  });
});
