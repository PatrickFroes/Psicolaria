import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import {
  AdminResetPasswordInput,
  adminResetPasswordSchema,
  ChangePasswordInput,
  changePasswordSchema,
  CompleteGoogleOnboardingInput,
  completeGoogleOnboardingSchema,
  LoginInput,
  loginSchema,
  RefreshTokenInput,
  refreshTokenSchema,
  RegisterInput,
  registerSchema,
} from '@psicolaria/shared';
import { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuthService } from './auth.service';

const REFRESH_COOKIE_NAME = 'psicolaria_rt';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private getRefreshCookieOptions() {
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    return {
      httpOnly: true,
      secure: isProd,
      sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
      path: '/api/v1/auth',
    };
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    const days = Number(this.config.get<string>('JWT_REFRESH_TTL_DAYS') || 14);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...this.getRefreshCookieOptions(),
      maxAge: days * 24 * 60 * 60 * 1000,
    });
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const bundle = await this.authService.register(body, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setRefreshCookie(res, bundle.refreshToken);
    return bundle;
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const bundle = await this.authService.login(body, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setRefreshCookie(res, bundle.refreshToken);
    return bundle;
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @Post('refresh')
  async refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawToken = body.refreshToken || (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    const bundle = await this.authService.refresh(rawToken, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setRefreshCookie(res, bundle.refreshToken);
    return bundle;
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout')
  async logout(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const rawToken = body.refreshToken || (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined);
    await this.authService.logout(rawToken, user.sub, req.ip);
    res.clearCookie(REFRESH_COOKIE_NAME, this.getRefreshCookieOptions());
    return { ok: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('logout-all')
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logoutAll(user.sub, req.ip);
    res.clearCookie(REFRESH_COOKIE_NAME, this.getRefreshCookieOptions());
    return { ok: true };
  }

  @Public()
  @Get('google/status')
  googleStatus() {
    return { configured: this.authService.isGoogleConfigured() };
  }

  @Public()
  @Get('google/url')
  async getGoogleUrl(
    @Query('client') client?: 'WEB' | 'MOBILE',
    @Query('role') role?: 'PATIENT' | 'PSYCHOLOGIST',
    @Query('inviteCode') inviteCode?: string,
  ) {
    return this.authService.createGoogleLoginUrl({
      clientType: client === 'MOBILE' ? 'MOBILE' : 'WEB',
      roleHint: role === 'PSYCHOLOGIST' ? 'PSYCHOLOGIST' : role === 'PATIENT' ? 'PATIENT' : undefined,
      inviteCode,
    });
  }

  @Public()
  @Get('google/callback')
  async googleCallback(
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
      res.redirect(`${webUrl}/login?oauthError=${encodeURIComponent(oauthError || 'cancelled')}`);
      return;
    }

    try {
      const { bundle, clientType, roleHint, inviteCode } =
        await this.authService.handleGoogleCallback(code, state, {
          ip: req.ip,
          userAgent: req.headers['user-agent'],
        });

      this.setRefreshCookie(res, bundle.refreshToken);

      if (clientType === 'MOBILE') {
        const mobileScheme =
          this.config.get<string>('MOBILE_REDIRECT_SCHEME') || 'psicolaria://auth/callback';
        const url = new URL(mobileScheme);
        url.searchParams.set('accessToken', bundle.accessToken);
        url.searchParams.set('refreshToken', bundle.refreshToken);
        url.searchParams.set('onboardingComplete', String(bundle.user.onboardingComplete));
        res.redirect(url.toString());
        return;
      }

      // Redireciona usando fragment (#) para que o accessToken nunca vá em logs de servidor/referrer
      const frag = new URLSearchParams({
        accessToken: bundle.accessToken,
        onboardingComplete: String(bundle.user.onboardingComplete),
      });
      if (roleHint) frag.set('roleHint', roleHint);
      if (inviteCode) frag.set('inviteCode', inviteCode);
      res.redirect(`${webUrl}/auth/callback#${frag.toString()}`);
    } catch {
      res.redirect(`${webUrl}/login?oauthError=failed`);
    }
  }

  @Post('google/complete-onboarding')
  async completeGoogleOnboarding(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(completeGoogleOnboardingSchema))
    body: CompleteGoogleOnboardingInput,
    @Req() req: Request,
  ) {
    return this.authService.completeGoogleOnboarding(user.sub, body, req.ip);
  }

  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.sub);
  }

  @HttpCode(HttpStatus.OK)
  @Post('change-password')
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Req() req: Request,
  ) {
    return this.authService.changePassword(user.sub, body, req.ip);
  }

  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @Post('admin/reset-password')
  async adminResetPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(adminResetPasswordSchema)) body: AdminResetPasswordInput,
    @Req() req: Request,
  ) {
    return this.authService.adminResetPassword(user.sub, body, req.ip);
  }

  @Delete('account')
  async deleteAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.deleteAccountLgpd(user.sub, req.ip);
    res.clearCookie(REFRESH_COOKIE_NAME, this.getRefreshCookieOptions());
    return result;
  }
}
