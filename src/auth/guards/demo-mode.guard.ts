import { DEMO_ALLOWED_KEY } from '@/common/decorators/demo-allowed.decorator';
import { EnvVariableType } from '@/config/env.validate';
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';

export const DEMO_MODE_BLOCKED_MESSAGE =
  'This action is disabled in the public demo';

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/*
 * ทำงานเป็น Guard ตัวแรก เมื่อ DEMO_MODE=true
 * - อนุญาตเฉพาะ GET/HEAD/OPTIONS และ handler ที่ติด @DemoAllowed()
 * - endpoint ที่เพิ่มในอนาคตจะถูก block โดยอัตโนมัติ (fail closed)
 * ทำงานก่อน AuthGuard จึงครอบคลุม @Public() routes เช่น register ด้วย
 */
@Injectable()
export class DemoModeGuard implements CanActivate {
  constructor(
    private readonly configService: ConfigService<EnvVariableType, true>,
    private readonly reflector: Reflector
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.configService.get('DEMO_MODE', { infer: true })) {
      return true;
    }

    if (context.getType() !== 'http') {
      throw new ForbiddenException(DEMO_MODE_BLOCKED_MESSAGE);
    }

    const request = context.switchToHttp().getRequest<Request>();
    if (READ_ONLY_METHODS.has(request.method.toUpperCase())) {
      return true;
    }

    const isDemoAllowed = this.reflector.getAllAndOverride<boolean>(
      DEMO_ALLOWED_KEY,
      [context.getHandler(), context.getClass()]
    );
    if (isDemoAllowed) {
      return true;
    }

    throw new ForbiddenException(DEMO_MODE_BLOCKED_MESSAGE);
  }
}
