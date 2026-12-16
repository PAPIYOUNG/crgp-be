import { CreateActivityLogsDto } from '@/activity-logs/dto/create-activity-log.dto';
import { EnvVariableType } from '@/config/env.validate';
import { PrismaService } from '@/database/prisma.service';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class ActivityLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<EnvVariableType, true>
  ) {}

  async createActivityLog(currentUserId: string, data: CreateActivityLogsDto) {
    // Public demo เป็น read-only: ไม่บันทึก activity log (รวมถึง LOGIN)
    if (this.configService.get('DEMO_MODE', { infer: true })) {
      return null;
    }

    return this.prisma.activityLog.create({
      data: {
        ...data,
        userId: currentUserId
      }
    });
  }
}
