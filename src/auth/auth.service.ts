import { AccessTokenService } from '@/infrastructure/jwt/access-token.service';
import { LoginDto } from '@/auth/dto/login.dto';
import { LoginResponseDto } from '@/auth/dto/login-response.dto';
import { RegisterDto } from '@/auth/dto/register.dto';
import { BcryptService } from '@/infrastructure/hash/bcrypt.service';
import { UserService } from '@/user/user.service';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { EnvVariableType } from '@/config/env.validate';
import { isDemoEmail } from '@/common/constant/demo.constants';
import { LoginRateLimiterService } from '@/auth/login-rate-limiter.service';
import { UserResponseDto } from '@/user/types/user.response.dto';
import { ActivityLogsService } from '@/activity-logs/activity-logs.service';
import {
  ActivityAction,
  ActivityEntityType,
  UserStatus
} from '@/database/generated/prisma/enums';

@Injectable()
export class AuthService {
  /* hash of a random secret, compared when the email is unknown */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly userService: UserService,
    private readonly bcrypt: BcryptService,
    private readonly jwt: AccessTokenService,
    private readonly activity: ActivityLogsService,
    private readonly loginLimiter: LoginRateLimiterService,
    private readonly config: ConfigService<EnvVariableType, true>
  ) {}
  async register(data: RegisterDto) {
    const user = await this.userService.createUser(data);

    await this.activity.createActivityLog(user.id, {
      action: ActivityAction.CREATE,
      entityType: ActivityEntityType.USER,
      entityId: user.id,
      description: 'User registered',
      newValues: {
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        department: user.department
      }
    });

    return user;
  }

  async login(data: LoginDto): Promise<LoginResponseDto> {
    //console.log('login dto:', data);

    // นับ attempt ก่อนตรวจรหัสผ่าน (429 เมื่อเกินกำหนด) เหมือนกันทุก email ไม่ว่าจะมีบัญชีหรือไม่
    this.loginLimiter.consume(data.email);

    const user = await this.userService.getUserByEmail(data.email);

    // รหัสผ่านบัญชี demo เป็นสาธารณะ จึงใช้ได้เฉพาะตอน DEMO_MODE เปิด (read-only)
    const isDemoDisabled =
      !this.config.get('DEMO_MODE', { infer: true }) &&
      (isDemoEmail(data.email) || (!!user && isDemoEmail(user.email)));

    if (!user || isDemoDisabled) {
      // ใช้ bcrypt เหมือนกรณีมีบัญชี เพื่อไม่ให้เวลาตอบกลับบอกว่า email มีอยู่จริงหรือไม่
      this.dummyHash ??= this.bcrypt.hash(randomBytes(32).toString('hex'));
      await this.bcrypt.compare(data.password, await this.dummyHash);
      throw new UnauthorizedException('Invalid Email or Password');
    }
    const isMatch = await this.bcrypt.compare(data.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid Email or Password');
    }
    // ตรวจหลังยืนยันรหัสผ่าน เพื่อไม่เปิดเผยสถานะบัญชีให้คนที่ไม่รู้รหัสผ่าน
    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive');
    }
    this.loginLimiter.reset(data.email);
    const access_token = await this.jwt.sign({
      sub: user.id,
      email: user.email,
      role: user.role
    });

    await this.activity.createActivityLog(user.id, {
      action: ActivityAction.LOGIN,
      entityType: ActivityEntityType.USER,
      entityId: user.id,
      description: `User ${user.email} logged in`
    });
    return {
      access_token,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        avatarUrl: user.avatarUrl,
        role: user.role,
        department: user.department,
        status: user.status,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      }
    };
  }

  async getProfile(id: string): Promise<UserResponseDto> {
    const user = await this.userService.getUserById(id);
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}
