import { Logger } from '@nestjs/common';
import z from 'zod';
import {
  DEMO_EMAIL_DOMAIN,
  DEMO_PUBLIC_ADMIN_EMAIL,
  isDemoEmail
} from '@/common/constant/demo.constants';

const envSchema = z.object({
  PORT: z.coerce.number().int().max(65535).positive(),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRE_IN: z.coerce.number().int().positive(),
  CLOUDINARY_CLOUD_NAME: z.string().min(1),
  CLOUDINARY_API_KEY: z.string().min(1),
  CLOUDINARY_API_SECRET: z.string().min(1),
  AWS_PROFILE: z.string().min(1).optional(),
  AWS_ACCESS_KEY_ID: z.string().min(1).optional(),
  AWS_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  AWS_REGION: z.string().min(1),
  // Public read-only demo: blocks every mutation and every AWS interaction
  DEMO_MODE: z.stringbool().default(false),
  /*
   * The published demo login (an ADMIN that DEMO_MODE keeps read-only). It
   * gets a shared, larger login budget; honoured only while DEMO_MODE=true.
   * Limited to demo accounts so no private account can get that budget.
   */
  DEMO_PUBLIC_LOGIN_EMAIL: z
    .email()
    .refine(
      isDemoEmail,
      `must be ${DEMO_PUBLIC_ADMIN_EMAIL} or end with ${DEMO_EMAIL_DOMAIN}`
    )
    .optional()
});

/*
 * Environment variables the AWS SDK default credential chain can resolve
 * credentials from. None of them may be present while DEMO_MODE is enabled,
 * so the public demo has no path to real AWS credentials.
 */
export const DEMO_MODE_FORBIDDEN_AWS_ENV = [
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_SESSION_TOKEN',
  'AWS_PROFILE',
  'AWS_ROLE_ARN',
  'AWS_WEB_IDENTITY_TOKEN_FILE',
  'AWS_CONTAINER_CREDENTIALS_RELATIVE_URI',
  'AWS_CONTAINER_CREDENTIALS_FULL_URI',
  'AWS_CONTAINER_AUTHORIZATION_TOKEN',
  'AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE',
  'AWS_SHARED_CREDENTIALS_FILE',
  'AWS_CONFIG_FILE'
] as const;

export function validate(config: Record<string, any>) {
  const logger = new Logger('ENV Validation');
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    logger.error('ENV validation fail', z.prettifyError(parsed.error));
    throw new Error('ENV Validation failed');
  }

  if (parsed.data.DEMO_MODE) {
    // ตรวจจาก config ดิบ เพราะ zod ตัด key ที่ไม่อยู่ใน schema ทิ้ง
    const present = DEMO_MODE_FORBIDDEN_AWS_ENV.filter((key) => {
      const value: unknown = config[key];
      return typeof value === 'string' && value.trim() !== '';
    });

    if (present.length > 0) {
      // แสดงเฉพาะชื่อตัวแปร ห้ามแสดงค่า
      logger.error(
        `DEMO_MODE forbids AWS credential sources. Remove: ${present.join(', ')}`
      );
      throw new Error('ENV Validation failed');
    }
  }

  return parsed.data;
}

export type EnvVariableType = z.infer<typeof envSchema>;
