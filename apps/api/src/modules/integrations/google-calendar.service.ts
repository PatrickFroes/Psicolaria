import { BadRequestException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CalendarPrivacyMode, OAuthPurpose, UserRole } from '@prisma/client';
import { google } from 'googleapis';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuditService } from '../../common/security/audit.service';

export interface BusyTimeRange {
  start: Date;
  end: Date;
}

export interface CalendarSyncResult {
  googleMeetUrl: string | null;
  psychologistCalendarEventId: string | null;
  patientCalendarEventId: string | null;
}

/**
 * Adaptador real para Google Calendar API + Google Meet + FreeBusy.
 * Usa Autorização Incremental (opt-in separado do login) e criptografia AES-256-GCM nos tokens.
 */
@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  isConfigured(): boolean {
    return Boolean(
      this.config.get<string>('GOOGLE_CLIENT_ID') &&
        this.config.get<string>('GOOGLE_CLIENT_SECRET'),
    );
  }

  private resolveCalendarCallbackUrl(): string {
    const explicit = this.config.get<string>('GOOGLE_CALENDAR_CALLBACK_URL')?.trim();
    if (explicit) return explicit;
    const apiBase = (
      this.config.get<string>('RENDER_EXTERNAL_URL') ||
      this.config.get<string>('PUBLIC_API_URL') ||
      'http://localhost:3333'
    ).replace(/\/+$/, '');
    return `${apiBase}/api/v1/integrations/google-calendar/callback`;
  }

  private createOAuthClient() {
    return new google.auth.OAuth2(
      this.config.get<string>('GOOGLE_CLIENT_ID'),
      this.config.get<string>('GOOGLE_CLIENT_SECRET'),
      this.resolveCalendarCallbackUrl(),
    );
  }

  async createConnectUrl(userId: string, role: UserRole, clientType: 'WEB' | 'MOBILE' = 'WEB') {
    if (!this.isConfigured()) {
      throw new BadRequestException(
        'Credenciais Google ainda não configuradas no .env. Adicione GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET para sincronizar com o Google Agenda.',
      );
    }

    const state = this.encryption.generateSecureToken(24);
    const codeVerifier = this.encryption.generateSecureToken(48);
    const codeChallenge = this.encryption.createPkceChallenge(codeVerifier);

    await this.prisma.oAuthPkceState.create({
      data: {
        state,
        codeVerifierEnc: this.encryption.encrypt(codeVerifier),
        purpose: OAuthPurpose.GOOGLE_CALENDAR,
        userId,
        clientType,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    // Princípio do menor privilégio:
    // Paciente: apenas criar/gerenciar eventos da Psicolaria (calendar.events).
    // Psicólogo: eventos + leitura de FreeBusy/calendário dedicado Psicolaria.
    const scopes =
      role === 'PSYCHOLOGIST'
        ? [
            'openid',
            'email',
            'https://www.googleapis.com/auth/calendar.events',
            'https://www.googleapis.com/auth/calendar',
          ]
        : ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];

    const oauth2Client = this.createOAuthClient();
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: scopes,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256' as never,
    });

    return { url, state };
  }

  async handleCallback(code: string, state: string, ip?: string) {
    const pkce = await this.prisma.oAuthPkceState.findUnique({ where: { state } });
    if (
      !pkce ||
      pkce.purpose !== OAuthPurpose.GOOGLE_CALENDAR ||
      !pkce.userId ||
      pkce.consumedAt ||
      pkce.expiresAt < new Date()
    ) {
      throw new UnauthorizedException('Estado OAuth do Google Agenda inválido ou expirado.');
    }

    await this.prisma.oAuthPkceState.update({
      where: { id: pkce.id },
      data: { consumedAt: new Date() },
    });

    const user = await this.prisma.user.findUnique({ where: { id: pkce.userId } });
    if (!user) throw new UnauthorizedException('Usuário não encontrado.');

    const oauth2Client = this.createOAuthClient();
    const codeVerifier = this.encryption.decrypt(pkce.codeVerifierEnc);
    const { tokens } = await oauth2Client.getToken({ code, codeVerifier });

    if (!tokens.access_token) {
      throw new UnauthorizedException('Google não retornou token de acesso para o calendário.');
    }

    oauth2Client.setCredentials(tokens);

    let googleEmail = user.email;
    if (tokens.id_token) {
      const ticket = await oauth2Client.verifyIdToken({
        idToken: tokens.id_token,
        audience: this.config.get<string>('GOOGLE_CLIENT_ID'),
      });
      googleEmail = ticket.getPayload()?.email ?? user.email;
    }

    // Para psicólogos, cria ou encontra um calendário secundário dedicado "Psicolaria"
    let dedicatedCalendarId: string | null = null;
    if (user.role === 'PSYCHOLOGIST') {
      try {
        const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
        const list = await calendar.calendarList.list();
        const existing = list.data.items?.find((c) => c.summary === 'Psicolaria');
        if (existing?.id) {
          dedicatedCalendarId = existing.id;
        } else {
          const created = await calendar.calendars.insert({
            requestBody: {
              summary: 'Psicolaria',
              description: 'Atendimentos sincronizados pela plataforma Psicolaria',
              timeZone: 'America/Sao_Paulo',
            },
          });
          dedicatedCalendarId = created.data.id ?? null;
        }
      } catch {
        this.logger.warn('Não foi possível criar calendário dedicado; usando primary.');
        dedicatedCalendarId = 'primary';
      }
    }

    const existingIntegration = await this.prisma.googleIntegration.findUnique({
      where: { userId: user.id },
    });

    const refreshTokenEnc = tokens.refresh_token
      ? this.encryption.encrypt(tokens.refresh_token)
      : existingIntegration?.refreshTokenEnc ?? null;

    await this.prisma.googleIntegration.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        googleEmail,
        scopes: (tokens.scope ?? '').split(' ').filter(Boolean),
        accessTokenEnc: this.encryption.encrypt(tokens.access_token),
        refreshTokenEnc,
        tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        dedicatedCalendarId,
        calendarSyncEnabled: true,
        privacyMode: user.role === 'PATIENT' ? CalendarPrivacyMode.DISCREET : CalendarPrivacyMode.STANDARD,
      },
      update: {
        googleEmail,
        scopes: (tokens.scope ?? '').split(' ').filter(Boolean),
        accessTokenEnc: this.encryption.encrypt(tokens.access_token),
        refreshTokenEnc,
        tokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
        dedicatedCalendarId: dedicatedCalendarId ?? existingIntegration?.dedicatedCalendarId,
        calendarSyncEnabled: true,
      },
    });

    await this.audit.log({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'GOOGLE_CALENDAR_CONNECTED',
      resourceType: 'GoogleIntegration',
      resourceId: user.id,
      ip,
    });

    return { clientType: pkce.clientType };
  }

  async disconnect(userId: string, role: UserRole, ip?: string) {
    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (integration) {
      try {
        const oauth2Client = this.createOAuthClient();
        const accessToken = this.encryption.decrypt(integration.accessTokenEnc);
        await oauth2Client.revokeToken(accessToken);
      } catch {
        // Mesmo que o token já esteja expirado no Google, removemos localmente.
      }
      await this.prisma.googleIntegration.delete({ where: { userId } });
    }

    await this.audit.log({
      actorUserId: userId,
      actorRole: role,
      action: 'GOOGLE_CALENDAR_DISCONNECTED',
      resourceType: 'GoogleIntegration',
      resourceId: userId,
      ip,
    });
    return { disconnected: true };
  }

  async updatePrivacyMode(userId: string, privacyMode: CalendarPrivacyMode) {
    await this.prisma.googleIntegration.updateMany({
      where: { userId },
      data: { privacyMode },
    });
    return { privacyMode };
  }

  private async getAuthorizedClientForUser(userId: string) {
    if (!this.isConfigured()) return null;

    const integration = await this.prisma.googleIntegration.findUnique({ where: { userId } });
    if (!integration || !integration.calendarSyncEnabled) return null;

    const oauth2Client = this.createOAuthClient();
    const accessToken = this.encryption.decrypt(integration.accessTokenEnc);
    const refreshToken = integration.refreshTokenEnc
      ? this.encryption.decrypt(integration.refreshTokenEnc)
      : undefined;

    oauth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
      expiry_date: integration.tokenExpiresAt?.getTime(),
    });

    oauth2Client.on('tokens', async (newTokens) => {
      if (newTokens.access_token) {
        await this.prisma.googleIntegration.update({
          where: { userId },
          data: {
            accessTokenEnc: this.encryption.encrypt(newTokens.access_token),
            ...(newTokens.refresh_token
              ? { refreshTokenEnc: this.encryption.encrypt(newTokens.refresh_token) }
              : {}),
            tokenExpiresAt: newTokens.expiry_date ? new Date(newTokens.expiry_date) : undefined,
          },
        });
      }
    });

    return { oauth2Client, integration };
  }

  /**
   * Consulta apenas blocos ocupados (FreeBusy) na agenda do psicólogo — nunca lê títulos privados!
   */
  async getPsychologistBusyRanges(
    psychologistUserId: string,
    timeMin: Date,
    timeMax: Date,
  ): Promise<BusyTimeRange[]> {
    try {
      const auth = await this.getAuthorizedClientForUser(psychologistUserId);
      if (!auth) return [];

      const calendar = google.calendar({ version: 'v3', auth: auth.oauth2Client });
      const items = [{ id: 'primary' }];
      if (auth.integration.dedicatedCalendarId && auth.integration.dedicatedCalendarId !== 'primary') {
        items.push({ id: auth.integration.dedicatedCalendarId });
      }

      const res = await calendar.freebusy.query({
        requestBody: {
          timeMin: timeMin.toISOString(),
          timeMax: timeMax.toISOString(),
          timeZone: 'America/Sao_Paulo',
          items,
        },
      });

      const ranges: BusyTimeRange[] = [];
      const calendars = res.data.calendars ?? {};
      for (const cal of Object.values(calendars)) {
        for (const busy of cal.busy ?? []) {
          if (busy.start && busy.end) {
            ranges.push({ start: new Date(busy.start), end: new Date(busy.end) });
          }
        }
      }
      return ranges;
    } catch {
      this.logger.warn('Falha ao consultar FreeBusy do Google Calendar; seguindo com agenda interna.');
      return [];
    }
  }

  /**
   * Cria evento no Google Agenda do psicólogo (com Google Meet único por sessão)
   * e no Google Agenda do paciente (com título discreto respeitando LGPD).
   */
  async syncSessionCreated(params: {
    sessionId: string;
    psychologistUserId: string;
    psychologistName: string;
    patientUserId: string;
    patientName: string;
    startsAt: Date;
    endsAt: Date;
    isOnline: boolean;
  }): Promise<CalendarSyncResult> {
    let googleMeetUrl: string | null = null;
    let psychologistCalendarEventId: string | null = null;
    let patientCalendarEventId: string | null = null;

    // 1. Agenda do Psicólogo (gera sala exclusiva do Google Meet se online)
    try {
      const psychAuth = await this.getAuthorizedClientForUser(params.psychologistUserId);
      if (psychAuth) {
        const calendar = google.calendar({ version: 'v3', auth: psychAuth.oauth2Client });
        const calendarId = psychAuth.integration.dedicatedCalendarId || 'primary';
        const summary =
          psychAuth.integration.privacyMode === 'DISCREET'
            ? 'Atendimento Psicolaria'
            : `Sessão Psicolaria — ${params.patientName}`;

        const created = await calendar.events.insert({
          calendarId,
          conferenceDataVersion: params.isOnline ? 1 : 0,
          requestBody: {
            summary,
            description:
              'Atendimento agendado pela Psicolaria. Detalhes clínicos e Aftercare ficam protegidos exclusivamente dentro da plataforma.',
            start: { dateTime: params.startsAt.toISOString(), timeZone: 'America/Sao_Paulo' },
            end: { dateTime: params.endsAt.toISOString(), timeZone: 'America/Sao_Paulo' },
            ...(params.isOnline
              ? {
                  conferenceData: {
                    createRequest: {
                      requestId: `psicolaria-${params.sessionId}`,
                      conferenceSolutionKey: { type: 'hangoutsMeet' },
                    },
                  },
                }
              : {}),
          },
        });

        psychologistCalendarEventId = created.data.id ?? null;
        googleMeetUrl =
          created.data.hangoutLink ??
          created.data.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ??
          null;
      }
    } catch {
      this.logger.warn('Falha ao criar evento na agenda Google do psicólogo.');
    }

    // 2. Agenda do Paciente (título discreto padrão LGPD)
    try {
      const patientAuth = await this.getAuthorizedClientForUser(params.patientUserId);
      if (patientAuth) {
        const calendar = google.calendar({ version: 'v3', auth: patientAuth.oauth2Client });
        const summary =
          patientAuth.integration.privacyMode === 'DISCREET'
            ? 'Compromisso Privado'
            : `Sessão Psicolaria — ${params.psychologistName}`;

        const created = await calendar.events.insert({
          calendarId: 'primary',
          conferenceDataVersion: params.isOnline && !googleMeetUrl ? 1 : 0,
          requestBody: {
            summary,
            description: googleMeetUrl
              ? `Link do Google Meet: ${googleMeetUrl}\nGerenciado pela Psicolaria.`
              : 'Compromisso gerenciado pela Psicolaria.',
            location: googleMeetUrl ?? undefined,
            start: { dateTime: params.startsAt.toISOString(), timeZone: 'America/Sao_Paulo' },
            end: { dateTime: params.endsAt.toISOString(), timeZone: 'America/Sao_Paulo' },
            ...(params.isOnline && !googleMeetUrl
              ? {
                  conferenceData: {
                    createRequest: {
                      requestId: `psicolaria-pat-${params.sessionId}`,
                      conferenceSolutionKey: { type: 'hangoutsMeet' },
                    },
                  },
                }
              : {}),
          },
        });

        patientCalendarEventId = created.data.id ?? null;
        if (!googleMeetUrl) {
          googleMeetUrl = created.data.hangoutLink ?? null;
        }
      }
    } catch {
      this.logger.warn('Falha ao criar evento na agenda Google do paciente.');
    }

    return { googleMeetUrl, psychologistCalendarEventId, patientCalendarEventId };
  }

  async syncSessionCancelled(params: {
    psychologistUserId: string;
    psychologistCalendarEventId?: string | null;
    patientUserId: string;
    patientCalendarEventId?: string | null;
  }): Promise<void> {
    if (params.psychologistCalendarEventId) {
      try {
        const psychAuth = await this.getAuthorizedClientForUser(params.psychologistUserId);
        if (psychAuth) {
          const calendar = google.calendar({ version: 'v3', auth: psychAuth.oauth2Client });
          await calendar.events.delete({
            calendarId: psychAuth.integration.dedicatedCalendarId || 'primary',
            eventId: params.psychologistCalendarEventId,
          });
        }
      } catch {
        this.logger.warn('Falha ao remover evento cancelado da agenda do psicólogo.');
      }
    }

    if (params.patientCalendarEventId) {
      try {
        const patientAuth = await this.getAuthorizedClientForUser(params.patientUserId);
        if (patientAuth) {
          const calendar = google.calendar({ version: 'v3', auth: patientAuth.oauth2Client });
          await calendar.events.delete({
            calendarId: 'primary',
            eventId: params.patientCalendarEventId,
          });
        }
      } catch {
        this.logger.warn('Falha ao remover evento cancelado da agenda do paciente.');
      }
    }
  }
}
