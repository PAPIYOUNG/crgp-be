import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginRateLimiterService } from './login-rate-limiter.service';
import { UserModule } from '@/user/user.module';
import { HashModule } from '@/infrastructure/hash/hash.module';
import { JwtModule } from '@/infrastructure/jwt/jwt.module';

@Module({
  controllers: [AuthController],
  providers: [AuthService, LoginRateLimiterService],
  imports: [UserModule, HashModule, JwtModule]
})
export class AuthModule {}
