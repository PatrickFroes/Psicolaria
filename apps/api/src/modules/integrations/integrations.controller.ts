import { Body, Controller, Delete, Get, Patch, Query, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CalendarPrivacyMode } from '@prisma/client';
import { CALENDAR_PRIVACY_MODES } from '@psicolaria/shared';
import { Request, Response } from 'express';
import { z } from 'zod';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { GoogleCalendarService } from './google-calendar.service';

const privacyModeSchema = z
  .object({
    privacyMode: z.enum(CALENDAR_PRIVACY_MODES),
  })
  .strict();

@Controller('integrations/google-calendar')
export class IntegrationsController {
  constructor(
    private readonly googleCalendar: GoogleCalendarService,
    private readonly config: ConfigService,
  ) {}

  @Get('status')
  getStatus() {
    return { configured: this.googleCalendar.isConfigured() };
  }

  @Get('connect-url')
  async getConnectUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Query('client') client?: 'WEB' | 'MOBILE',
  ) {
    return this.googleCalendar.createConnectUrl(
      user.sub,
      user.role,
      client === 'MOBILE' ? 'MOBILE' : 'WEB',
    );
  }

  @Public()
  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const webUrl = (this.config.get<string>('WEB_URL') || 'http://localhost:3000').replace(
      /\/+$/,
      '',
    );

    if (oauthError || !code || !state) {
      res.redirect(
        `${webUrl}/dashboard?calendarError=${encodeURIComponent(oauthError || 'cancelled')}`,
      );
      return;
    }

    try {
      const { clientType } = await this.googleCalendar.handleCallback(code, state, req.ip);
      if (clientType === 'MOBILE') {
        res.redirect('psicolaria://calendar/connected');
        return;
      }
      res.redirect(`${webUrl}/dashboard?calendarConnected=true`);
    } catch {
      res.redirect(`${webUrl}/dashboard?calendarError=failed`);
    }
  }

  @Patch('privacy')
  async updatePrivacy(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(privacyModeSchema)) body: { privacyMode: CalendarPrivacyMode },
  ) {
    return this.googleCalendar.updatePrivacyMode(user.sub, body.privacyMode);
  }

  @Delete('disconnect')
  async disconnect(@CurrentUser() user: AuthenticatedUser, @Req() req: Request) {
    return this.googleCalendar.disconnect(user.sub, user.role, req.ip);
  }
}
