import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  fromNodeProviderChain, //โหลด credentials จาก env (AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY) ก่อน ถ้าไม่มีค่อยใช้ ~/.aws ตาม AWS_PROFILE
  fromTemporaryCredentials //ใช้สร้าง credential provider ที่จะไปขอ Temporary Credentials ผ่าน STS AssumeRole
} from '@aws-sdk/credential-providers';
import type { RuntimeConfigAwsCredentialIdentityProvider } from '@aws-sdk/types';
import { EnvVariableType } from '@/config/env.validate';

export const AWS_DISABLED_IN_DEMO_MESSAGE =
  'AWS integration is disabled in the public demo';

export type AssumeRoleConnection = {
  roleArn: string;
  externalId?: string | null;
  region: string;
};

@Injectable()
export class AwsCredentialsService {
  constructor(
    private readonly configService: ConfigService<EnvVariableType, true>
  ) {}

  /*
   * จุดเดียวที่ทุก AWS service ใช้ขอ credentials และถูกเรียกก่อนสร้าง SDK client เสมอ
   * เมื่อ DEMO_MODE=true ต้อง throw ก่อนแตะ credential provider ใดๆ
   */
  assertAwsAllowed(): void {
    if (this.configService.get('DEMO_MODE', { infer: true })) {
      throw new ServiceUnavailableException(AWS_DISABLED_IN_DEMO_MESSAGE);
    }
  }

  createAssumeRoleCredentials(
    connection: AssumeRoleConnection
  ): RuntimeConfigAwsCredentialIdentityProvider {
    this.assertAwsAllowed();

    const baseCredentials = fromNodeProviderChain();

    return fromTemporaryCredentials({
      masterCredentials: baseCredentials,

      clientConfig: {
        region: connection.region
      },

      params: {
        RoleArn: connection.roleArn,
        RoleSessionName: `crgp-${Date.now()}`, //การเข้าใช้ Role ครั้งนี้ชื่ออะไร
        ExternalId: connection.externalId ?? undefined,
        DurationSeconds: 3600 //1hr
      }
    });
  }
}

// Base Credentials (Access Key + Secret Key)
//       ↓
// STS AssumeRole
//        ↓
// AWS ตรวจ Trust Policy
//           ↓
// ออก Temporary Credentials
// {
//   accessKeyId: '...',
//   secretAccessKey: '...',
//   sessionToken: '...',
//   expiration: ...
// }
