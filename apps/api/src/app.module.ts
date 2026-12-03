import { Controller, Get, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { SecurityModule } from './common/security/security.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { Public } from './common/decorators/public.decorator';
import { AuthModule } from './modules/auth/auth.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { SchedulingModule } from './modules/scheduling/scheduling.module';
import { MessagingModule } from './modules/messaging/messaging.module';
import { AftercareModule } from './modules/aftercare/aftercare.module';
import { ClinicalModule } from './modules/clinical/clinical.module';

@Controller('health')
class HealthController {
  @Public()
  @Get()
  check() {
    return {
      status: 'ok',
      service: 'psicolaria-api',
      timestamp: new Date().toISOString(),
    };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 120,
      },
    ]),
    PrismaModule,
    SecurityModule,
    AuthModule,
    IntegrationsModule,
    ProfilesModule,
    SchedulingModule,
    MessagingModule,
    AftercareModule,
    ClinicalModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule {}
