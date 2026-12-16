import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { Request } from 'express';

import { JsonWebTokenError, TokenExpiredError } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { EnvVariableType } from '@/config/env.validate';
import { isDemoEmail } from '@/common/constant/demo.constants';
import { AccessTokenService } from '@/infrastructure/jwt/access-token.service';
import { IS_PUBLIC_KEY } from '@/common/decorators/public.decorator';
import { PrismaService } from '@/database/prisma.service';
import { UserStatus } from '@/database/generated/prisma/enums';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly accessTokenService: AccessTokenService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVariableType, true>
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const [bearer, token] = request.headers.authorization?.split(' ') ?? [];
    if (bearer !== 'Bearer' || !token) {
      throw new BadRequestException('Invalid authorization header');
    }
    try {
      const payload = await this.accessTokenService.verify(token); //payload=sub+email+role
      request.user = payload;
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        throw new UnauthorizedException('Token has been expired');
      }
      if (error instanceof JsonWebTokenError) {
        throw new UnauthorizedException('Token is invalid');
      }
      throw error;
    }

    // token ที่ยังไม่หมดอายุของ user ที่ถูกปิดใช้งานหรือถูกลบ ต้องใช้ไม่ได้ทันที
    const user = await this.prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { status: true, role: true, email: true }
    });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException(
        'Account is inactive or no longer exists'
      );
    }
    // token ของบัญชี demo ที่ออกไว้ต้องใช้ไม่ได้ทันทีเมื่อปิด DEMO_MODE
    // ตรวจ email ใน token ด้วย เผื่อบัญชีถูกเปลี่ยน email หลังออก token
    if (
      !this.config.get('DEMO_MODE', { infer: true }) &&
      (isDemoEmail(user.email) || isDemoEmail(request.user.email))
    ) {
      throw new UnauthorizedException(
        'Account is inactive or no longer exists'
      );
    }
    // ใช้ role ปัจจุบันจาก DB แทน role ที่ฝังใน token (อาจล้าสมัย)
    request.user = { ...request.user, role: user.role };
    return true;
  }
}
