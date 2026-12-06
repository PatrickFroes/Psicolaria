import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OAuthPurpose, RelationshipOrigin, User, UserRole } from '@prisma/client';
import {
  AdminResetPasswordInput,
  ChangePasswordInput,
  CompleteGoogleOnboardingInput,
  LoginInput,
  RegisterInput,
} from '@psicolaria/shared';
import * as argon2 from 'argon2';
import { google } from 'googleapis';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuditService } from '../../common/security/audit.service';

export interface AuthTokenBundle {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  user: {
    id: string;
    name: string;
    email: string;
    birthDate: string | null;
    role: UserRole;
    onboardingComplete: boolean;
    psychologistProfileId: string | null;
    patientProfileId: string | null;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  isGoogleConfigured(): boolean {
    return Boolean(
      this.config.get<string>('GOOGLE_CLIENT_ID') &&
        this.config.get<string>('GOOGLE_CLIENT_SECRET'),
    );
  }

  private resolveGoogleCallbackUrl(): string {
    const explicit = this.config.get<string>('GOOGLE_CALLBACK_URL')?.trim();
    if (explicit) return explicit;
    const apiBase = (
      this.config.get<string>('RENDER_EXTERNAL_URL') ||
      this.config.get<string>('PUBLIC_API_URL') ||
      'http://localhost:3333'
    ).replace(/\/+$/, '');
    return `${apiBase}/api/v1/auth/google/callback`;
  }

  private slugify(name: string): string {
    const base = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const suffix = this.encryption.generateSecureToken(4).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6);
    return `${base || 'psi'}-${suffix}`;
  }

  private generateInviteCode(): string {
    return `PSI-${this.encryption.generateSecureToken(6).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`;
  }

  async register(
    input: RegisterInput,
    meta: { ip?: string; userAgent?: string },
  ): Promise<AuthTokenBundle> {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new ConflictException('Já existe uma conta cadastrada com este e-mail.');
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const now = new Date();
    const termsVersion = this.config.get<string>('CURRENT_TERMS_VERSION') || '2026.1';
    const privacyVersion = this.config.get<string>('CURRENT_PRIVACY_VERSION') || '2026.1';

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          birthDate: new Date(`${input.birthDate}T00:00:00.000Z`),
          passwordHash,
          role: input.role,
          onboardingComplete: true,
          termsVersion,
          termsAcceptedAt: now,
          privacyVersion,
          privacyAcceptedAt: now,
          ...(input.role === 'PSYCHOLOGIST'
            ? {
                psychologistProfile: {
                  create: {
                    slug: this.slugify(input.name),
                    inviteCode: this.generateInviteCode(),
                    crpNumber: input.crpNumber ?? null,
                    crpStatus: input.crpNumber ? 'PENDING' : 'NOT_SUBMITTED',
                  },
                },
              }
            : {
                patientProfile: {
                  create: {},
                },
              }),
        },
        include: {
          psychologistProfile: { select: { id: true } },
          patientProfile: { select: { id: true } },
        },
      });

      // Estratégia "Traga seus Pacientes": se veio com inviteCode válido, cria vínculo direto
      if (input.role === 'PATIENT' && input.inviteCode && created.patientProfile) {
        const invitingPsychologist = await tx.psychologistProfile.findUnique({
          where: { inviteCode: input.inviteCode.trim().toUpperCase() },
          select: { id: true },
        });
        if (invitingPsychologist) {
          await tx.careRelationship.upsert({
            where: {
              psychologistId_patientId: {
                psychologistId: invitingPsychologist.id,
                patientId: created.patientProfile.id,
              },
            },
            create: {
              psychologistId: invitingPsychologist.id,
              patientId: created.patientProfile.id,
              origin: RelationshipOrigin.DIRECT_INVITE,
            },
            update: { status: 'ACTIVE' },
          });

          await tx.conversation.upsert({
            where: {
              psychologistId_patientId: {
                psychologistId: invitingPsychologist.id,
                patientId: created.patientProfile.id,
              },
            },
            create: {
              psychologistId: invitingPsychologist.id,
              patientId: created.patientProfile.id,
              category: 'ACTIVE_PATIENT',
            },
            update: { category: 'ACTIVE_PATIENT' },
          });
        }
      }

      return created;
    });

    await this.audit.log({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_REGISTER_LOCAL',
      resourceType: 'User',
      resourceId: user.id,
      ip: meta.ip,
      metadata: { role: user.role, hadInviteCode: Boolean(input.inviteCode) },
    });

    return this.issueTokens(user, meta);
  }

  async login(
    input: LoginInput,
    meta: { ip?: string; userAgent?: string },
  ): Promise<AuthTokenBundle> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: {
        psychologistProfile: { select: { id: true } },
        patientProfile: { select: { id: true } },
      },
    });

    if (!user || !user.passwordHash || !user.isActive || user.deletedAt) {
      await this.audit.log({
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        ip: meta.ip,
        metadata: { reason: 'invalid_credentials_or_inactive' },
      });
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    const valid = await argon2.verify(user.passwordHash, input.password);
    if (!valid) {
      await this.audit.log({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'AUTH_LOGIN_FAILED',
        resourceType: 'User',
        resourceId: user.id,
        ip: meta.ip,
        metadata: { reason: 'wrong_password' },
      });
      throw new UnauthorizedException('E-mail ou senha inválidos.');
    }

    await this.audit.log({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_LOCAL',
      resourceType: 'User',
      resourceId: user.id,
      ip: meta.ip,
    });

    return this.issueTokens(user, meta);
  }

  /**
   * Rotação estrita de Refresh Token com detecção de reuso (OWASP):
   * Se um refresh token já revogado for reutilizado, toda a família de sessões é imediatamente revogada.
   */
  async refresh(
    rawRefreshToken: string | undefined,
    meta: { ip?: string; userAgent?: string },
  ): Promise<AuthTokenBundle> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token ausente.');
    }

    const tokenHash = this.encryption.hashSha256(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            psychologistProfile: { select: { id: true } },
            patientProfile: { select: { id: true } },
          },
        },
      },
    });

    if (!session) {
      throw new UnauthorizedException('Sessão inválida.');
    }

    // Detecção de reuso de token comprometido!
    if (session.revokedAt) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.audit.log({
        actorUserId: session.userId,
        actorRole: session.user.role,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        resourceType: 'RefreshSession',
        resourceId: session.familyId,
        ip: meta.ip,
        metadata: { severity: 'CRITICAL' },
      });

      throw new UnauthorizedException(
        'Sessão revogada por segurança devido a reutilização indevida de credencial.',
      );
    }

    if (session.expiresAt < new Date() || !session.user.isActive || session.user.deletedAt) {
      await this.prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Sessão expirada.');
    }

    return this.issueTokens(session.user, meta, {
      familyId: session.familyId,
      previousSessionId: session.id,
    });
  }

  async logout(rawRefreshToken: string | undefined, userId?: string, ip?: string): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = this.encryption.hashSha256(rawRefreshToken);
      await this.prisma.refreshSession.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (userId) {
      await this.audit.log({
        actorUserId: userId,
        action: 'AUTH_LOGOUT',
        resourceType: 'User',
        resourceId: userId,
        ip,
      });
    }
  }

  async logoutAll(userId: string, ip?: string): Promise<void> {
    await this.prisma.refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.audit.log({
      actorUserId: userId,
      action: 'AUTH_LOGOUT_ALL_DEVICES',
      resourceType: 'User',
      resourceId: userId,
      ip,
    });
  }

  // =========================================================================
  // GOOGLE OAUTH 2.0 COM PKCE (Escopos mínimos: openid email profile)
  // =========================================================================

  async createGoogleLoginUrl(params: {
    clientType?: 'WEB' | 'MOBILE';
    roleHint?: 'PATIENT' | 'PSYCHOLOGIST';
    inviteCode?: string;
  }): Promise<{ url: string; state: string; configured: boolean }> {
    if (!this.isGoogleConfigured()) {
      throw new BadRequestException(
        'Credenciais GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET ainda não configuradas no .env. Utilize o cadastro tradicional ou configure o Google Cloud Console.',
      );
    }

    const state = this.encryption.generateSecureToken(24);
    const codeVerifier = this.encryption.generateSecureToken(48);
    const codeChallenge = this.encryption.createPkceChallenge(codeVerifier);

    await this.prisma.oAuthPkceState.create({
      data: {
        state,
        codeVerifierEnc: this.encryption.encrypt(codeVerifier),
        purpose: OAuthPurpose.LOGIN,
        clientType: params.clientType ?? 'WEB',
        roleHint: params.roleHint ?? null,
        inviteCode: params.inviteCode ?? null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const oauth2Client = new google.auth.OAuth2(
      this.config.get<string>('GOOGLE_CLIENT_ID'),
      this.config.get<string>('GOOGLE_CLIENT_SECRET'),
      this.resolveGoogleCallbackUrl(),
    );

    const url = oauth2Client.generateAuthUrl({
      access_type: 'online',
      prompt: 'select_account',
      scope: ['openid', 'email', 'profile'],
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256' as never,
    });

    return { url, state, configured: true };
  }

  async handleGoogleCallback(
    code: string,
    state: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<{
    bundle: AuthTokenBundle;
    clientType: string;
    roleHint: UserRole | null;
    inviteCode: string | null;
  }> {
    if (!this.isGoogleConfigured()) {
      throw new BadRequestException('Google OAuth não configurado.');
    }

    const pkceRecord = await this.prisma.oAuthPkceState.findUnique({ where: { state } });
    if (
      !pkceRecord ||
      pkceRecord.purpose !== OAuthPurpose.LOGIN ||
      pkceRecord.consumedAt ||
      pkceRecord.expiresAt < new Date()
    ) {
      throw new UnauthorizedException('Estado OAuth inválido ou expirado.');
    }

    await this.prisma.oAuthPkceState.update({
      where: { id: pkceRecord.id },
      data: { consumedAt: new Date() },
    });

    const codeVerifier = this.encryption.decrypt(pkceRecord.codeVerifierEnc);
    const oauth2Client = new google.auth.OAuth2(
      this.config.get<string>('GOOGLE_CLIENT_ID'),
      this.config.get<string>('GOOGLE_CLIENT_SECRET'),
      this.resolveGoogleCallbackUrl(),
    );

    const { tokens } = await oauth2Client.getToken({ code, codeVerifier });
    if (!tokens.id_token) {
      throw new UnauthorizedException('Google não retornou ID token válido.');
    }

    const ticket = await oauth2Client.verifyIdToken({
      idToken: tokens.id_token,
      audience: this.config.get<string>('GOOGLE_CLIENT_ID'),
    });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      throw new UnauthorizedException('Conta Google sem e-mail verificado.');
    }

    const googleId = payload.sub;
    const email = payload.email.toLowerCase();
    const displayName = payload.name || email.split('@')[0];

    let user = await this.prisma.user.findFirst({
      where: { OR: [{ googleId }, { email }] },
      include: {
        psychologistProfile: { select: { id: true } },
        patientProfile: { select: { id: true } },
      },
    });

    if (user) {
      if (!user.isActive || user.deletedAt) {
        throw new ForbiddenException('Conta desativada.');
      }
      if (!user.googleId) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { googleId },
          include: {
            psychologistProfile: { select: { id: true } },
            patientProfile: { select: { id: true } },
          },
        });
      }
    } else {
      const role: UserRole = pkceRecord.roleHint ?? 'PATIENT';
      user = await this.prisma.user.create({
        data: {
          name: displayName,
          email,
          googleId,
          role,
          onboardingComplete: false,
          ...(role === 'PSYCHOLOGIST'
            ? {
                psychologistProfile: {
                  create: {
                    slug: this.slugify(displayName),
                    inviteCode: this.generateInviteCode(),
                    avatarUrl: payload.picture ?? null,
                  },
                },
              }
            : {
                patientProfile: {
                  create: {},
                },
              }),
        },
        include: {
          psychologistProfile: { select: { id: true } },
          patientProfile: { select: { id: true } },
        },
      });
    }

    await this.audit.log({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_LOGIN_GOOGLE',
      resourceType: 'User',
      resourceId: user.id,
      ip: meta.ip,
    });

    const bundle = await this.issueTokens(user, meta);
    return {
      bundle,
      clientType: pkceRecord.clientType,
      roleHint: pkceRecord.roleHint ?? null,
      inviteCode: pkceRecord.inviteCode ?? null,
    };
  }

  async completeGoogleOnboarding(
    userId: string,
    input: CompleteGoogleOnboardingInput,
    ip?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { psychologistProfile: true, patientProfile: true },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado.');

    const now = new Date();
    const termsVersion = this.config.get<string>('CURRENT_TERMS_VERSION') || '2026.1';
    const privacyVersion = this.config.get<string>('CURRENT_PRIVACY_VERSION') || '2026.1';

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.role === 'PSYCHOLOGIST' && !user.psychologistProfile) {
        if (user.patientProfile) {
          await tx.patientProfile.delete({ where: { id: user.patientProfile.id } });
        }
        await tx.psychologistProfile.create({
          data: {
            userId: user.id,
            slug: this.slugify(user.name),
            inviteCode: this.generateInviteCode(),
            crpNumber: input.crpNumber ?? null,
            crpStatus: input.crpNumber ? 'PENDING' : 'NOT_SUBMITTED',
          },
        });
      } else if (input.role === 'PATIENT' && !user.patientProfile) {
        if (user.psychologistProfile) {
          await tx.psychologistProfile.delete({ where: { id: user.psychologistProfile.id } });
        }
        await tx.patientProfile.create({ data: { userId: user.id } });
      } else if (input.role === 'PSYCHOLOGIST' && user.psychologistProfile && input.crpNumber) {
        await tx.psychologistProfile.update({
          where: { id: user.psychologistProfile.id },
          data: { crpNumber: input.crpNumber, crpStatus: 'PENDING' },
        });
      }

      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: {
          role: input.role,
          birthDate: new Date(`${input.birthDate}T00:00:00.000Z`),
          onboardingComplete: true,
          termsVersion,
          termsAcceptedAt: now,
          privacyVersion,
          privacyAcceptedAt: now,
        },
        include: {
          psychologistProfile: { select: { id: true } },
          patientProfile: { select: { id: true } },
        },
      });

      if (input.role === 'PATIENT' && input.inviteCode && updatedUser.patientProfile) {
        const invitedPsi = await tx.psychologistProfile.findUnique({
          where: { inviteCode: input.inviteCode.trim().toUpperCase() },
          include: { user: { select: { isActive: true, deletedAt: true } } },
        });
        if (invitedPsi && invitedPsi.user.isActive && !invitedPsi.user.deletedAt) {
          await tx.careRelationship.upsert({
            where: {
              psychologistId_patientId: {
                psychologistId: invitedPsi.id,
                patientId: updatedUser.patientProfile.id,
              },
            },
            create: {
              psychologistId: invitedPsi.id,
              patientId: updatedUser.patientProfile.id,
              origin: RelationshipOrigin.DIRECT_INVITE,
            },
            update: { status: 'ACTIVE' },
          });
          await tx.conversation.upsert({
            where: {
              psychologistId_patientId: {
                psychologistId: invitedPsi.id,
                patientId: updatedUser.patientProfile.id,
              },
            },
            create: {
              psychologistId: invitedPsi.id,
              patientId: updatedUser.patientProfile.id,
              category: 'ACTIVE_PATIENT',
            },
            update: { category: 'ACTIVE_PATIENT' },
          });
        }
      }

      return updatedUser;
    });

    await this.audit.log({
      actorUserId: updated.id,
      actorRole: updated.role,
      action: 'AUTH_GOOGLE_ONBOARDING_COMPLETED',
      resourceType: 'User',
      resourceId: updated.id,
      ip,
    });

    return {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      birthDate: updated.birthDate?.toISOString().slice(0, 10) ?? null,
      role: updated.role,
      onboardingComplete: updated.onboardingComplete,
      psychologistProfileId: updated.psychologistProfile?.id ?? null,
      patientProfileId: updated.patientProfile?.id ?? null,
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        birthDate: true,
        role: true,
        onboardingComplete: true,
        termsVersion: true,
        termsAcceptedAt: true,
        createdAt: true,
        googleIntegration: {
          select: {
            googleEmail: true,
            calendarSyncEnabled: true,
            privacyMode: true,
            dedicatedCalendarId: true,
          },
        },
        psychologistProfile: {
          select: {
            id: true,
            slug: true,
            crpNumber: true,
            crpStatus: true,
            headline: true,
            specialties: true,
            approaches: true,
            inviteCode: true,
            avatarUrl: true,
            taxRegime: true,
          },
        },
        patientProfile: {
          select: {
            id: true,
            preferredApproaches: true,
            mainGoals: true,
            shareMoodWithPsychologist: true,
            calendarPrivacyMode: true,
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    return {
      ...user,
      birthDate: user.birthDate?.toISOString().slice(0, 10) ?? null,
      googleOAuthConfigured: this.isGoogleConfigured(),
    };
  }

  /**
   * Exclusão/Anonimização de conta respeitando LGPD (Art. 16) + CFP nº 01/2009 (retenção mínima 5 anos de registros clínicos).
   */
  async deleteAccountLgpd(userId: string, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        patientProfile: { select: { id: true } },
        psychologistProfile: { select: { id: true } },
      },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado.');

    const clinicalNotesCount = await this.prisma.clinicalNote.count({
      where: {
        OR: [
          ...(user.patientProfile ? [{ patientId: user.patientProfile.id }] : []),
          ...(user.psychologistProfile ? [{ psychologistId: user.psychologistProfile.id }] : []),
        ],
      },
    });

    const hasLegalRetention = clinicalNotesCount > 0;
    const anonymizedEmail = `anon-${user.id}@deleted.psicolaria.local`;

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.googleIntegration.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: {
          name: 'Conta Anonimizada (LGPD)',
          email: anonymizedEmail,
          passwordHash: null,
          googleId: null,
          isActive: false,
          deletedAt: new Date(),
          retentionLocked: hasLegalRetention,
        },
      });
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: user.role,
      action: 'LGPD_ACCOUNT_ANONYMIZED',
      resourceType: 'User',
      resourceId: userId,
      ip,
      metadata: { retentionLockedCfp5Years: hasLegalRetention },
    });

    return {
      anonymized: true,
      retentionLockedCfp: hasLegalRetention,
      message: hasLegalRetention
        ? 'Sua conta foi anonimizada e desconectada. Registros clínicos obrigatórios permanecem em retenção legal bloqueada (CFP nº 01/2009 / LGPD Art. 16).'
        : 'Sua conta foi anonimizada e desconectada com sucesso.',
    };
  }

  async changePassword(userId: string, input: ChangePasswordInput, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, passwordHash: true, isActive: true, deletedAt: true },
    });
    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Conta indisponível.');
    }

    if (user.passwordHash) {
      if (!input.currentPassword) {
        throw new BadRequestException('Informe sua senha atual para alterá-la.');
      }
      const valid = await argon2.verify(user.passwordHash, input.currentPassword);
      if (!valid) {
        throw new UnauthorizedException('Senha atual incorreta.');
      }
      if (input.currentPassword === input.newPassword) {
        throw new BadRequestException('A nova senha deve ser diferente da senha atual.');
      }
    }

    const newHash = await argon2.hash(input.newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      }),
      this.prisma.refreshSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_PASSWORD_CHANGED',
      resourceType: 'User',
      resourceId: user.id,
      ip,
    });

    return { changed: true, message: 'Senha alterada com sucesso! Outras sessões foram encerradas.' };
  }

  async adminResetPassword(
    adminUserId: string,
    input: AdminResetPasswordInput,
    ip?: string,
  ) {
    const target = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, name: true, email: true, role: true, isActive: true, deletedAt: true },
    });
    if (!target || !target.isActive || target.deletedAt) {
      throw new NotFoundException('Usuário ativo não encontrado com este e-mail.');
    }
    if (target.role === UserRole.ADMIN && target.id !== adminUserId) {
      throw new ForbiddenException('Não é permitido redefinir senha de outro administrador.');
    }

    const tokenA = this.encryption
      .generateSecureToken(4)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);
    const tokenB = this.encryption
      .generateSecureToken(4)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 4);
    const temporaryPassword = `Psi-${tokenA || 'A9K2'}-${tokenB || 'm4x7'}9`;

    const passwordHash = await argon2.hash(temporaryPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: target.id },
        data: { passwordHash },
      }),
      this.prisma.refreshSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorUserId: adminUserId,
      actorRole: UserRole.ADMIN,
      action: 'ADMIN_PASSWORD_RESET',
      resourceType: 'User',
      resourceId: target.id,
      ip,
    });

    return {
      userId: target.id,
      name: target.name,
      email: target.email,
      temporaryPassword,
      message:
        'Senha temporária gerada e sessões anteriores revogadas. Envie em privado e oriente a pessoa a alterar em Minha Conta.',
    };
  }

  private async issueTokens(
    user: User & {
      psychologistProfile?: { id: string } | null;
      patientProfile?: { id: string } | null;
    },
    meta: { ip?: string; userAgent?: string },
    rotation?: { familyId: string; previousSessionId: string },
  ): Promise<AuthTokenBundle> {
    const accessTtl = this.config.get<string>('JWT_ACCESS_TTL') || '15m';
    const refreshDays = Number(this.config.get<string>('JWT_REFRESH_TTL_DAYS') || 14);

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
      },
      {
        secret: this.config.get<string>('JWT_ACCESS_SECRET'),
        expiresIn: accessTtl as never,
      },
    );

    const rawRefreshToken = this.encryption.generateSecureToken(48);
    const tokenHash = this.encryption.hashSha256(rawRefreshToken);
    const familyId = rotation?.familyId ?? this.encryption.generateSecureToken(16);
    const expiresAt = new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000);

    const createdSession = await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash,
        userAgent: meta.userAgent?.slice(0, 200) ?? null,
        ipHash: this.encryption.hashIp(meta.ip),
        expiresAt,
      },
    });

    if (rotation?.previousSessionId) {
      await this.prisma.refreshSession.update({
        where: { id: rotation.previousSessionId },
        data: {
          revokedAt: new Date(),
          replacedBySessionId: createdSession.id,
        },
      });
    }

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: 900,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        birthDate: user.birthDate?.toISOString().slice(0, 10) ?? null,
        role: user.role,
        onboardingComplete: user.onboardingComplete,
        psychologistProfileId: user.psychologistProfile?.id ?? null,
        patientProfileId: user.patientProfile?.id ?? null,
      },
    };
  }
}
