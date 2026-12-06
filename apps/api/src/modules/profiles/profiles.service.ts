import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CrpStatus, Prisma, RelationshipOrigin, UserRole } from '@prisma/client';
import {
  APPROACHES,
  EMERGENCY_RESOURCES,
  LANGUAGE_SUGGESTIONS,
  SearchPsychologistsQuery,
  SPECIALTIES,
  TARGET_AUDIENCE_SUGGESTIONS,
  UpdateCareRelationshipSettingsInput,
  UpdatePatientProfileInput,
  UpdatePsychologistProfileInput,
  VerifyCrpInput,
} from '@psicolaria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuditService } from '../../common/security/audit.service';
import {
  detectImageMagicBytes,
  detectVideoMagicBytes,
  saveValidatedMediaFile,
} from './media-upload.util';

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  getCatalog() {
    return {
      approaches: APPROACHES,
      specialties: SPECIALTIES,
      targetAudiences: TARGET_AUDIENCE_SUGGESTIONS,
      languages: LANGUAGE_SUGGESTIONS,
      emergencyResources: EMERGENCY_RESOURCES,
    };
  }

  /**
   * Busca pública no marketplace: retorna SOMENTE psicólogos ativos e com CRP verificado,
   * sem jamais expor dados privados/fiscais/e-mail. Suporta tags 100% livres e filtros combinados.
   */
  async searchPsychologists(query: SearchPsychologistsQuery) {
    const where: Prisma.PsychologistProfileWhereInput = {
      crpStatus: CrpStatus.VERIFIED,
      isDirectoryListed: true,
      user: { isActive: true, deletedAt: null },
      ...(query.modality ? { modalities: { has: query.modality } } : {}),
      ...(query.city ? { city: { contains: query.city, mode: 'insensitive' } } : {}),
      ...(query.state ? { state: { equals: query.state, mode: 'insensitive' } } : {}),
      ...(query.maxPriceCents !== undefined
        ? { sessionPriceCents: { lte: query.maxPriceCents } }
        : {}),
      ...(query.offersWelcomeSession !== undefined
        ? { offersWelcomeSession: query.offersWelcomeSession }
        : {}),
      ...(query.dayOfWeek !== undefined
        ? {
            availabilitySlots: {
              some: { dayOfWeek: query.dayOfWeek, isActive: true },
            },
          }
        : {}),
    };

    const orderBy: Prisma.PsychologistProfileOrderByWithRelationInput[] =
      query.sort === 'PRICE_ASC'
        ? [{ sessionPriceCents: 'asc' }, { createdAt: 'asc' }]
        : query.sort === 'PRICE_DESC'
          ? [{ sessionPriceCents: 'desc' }, { createdAt: 'asc' }]
          : query.sort === 'WELCOME_FIRST'
            ? [
                { offersWelcomeSession: 'desc' },
                { welcomeSessionPriceCents: 'asc' },
                { createdAt: 'asc' },
              ]
            : [{ createdAt: 'asc' }];

    const allCandidates = await this.prisma.psychologistProfile.findMany({
      where,
      orderBy,
      select: {
        id: true,
        slug: true,
        crpNumber: true,
        crpStatus: true,
        headline: true,
        bio: true,
        education: true,
        specialties: true,
        approaches: true,
        targetAudiences: true,
        languages: true,
        pronouns: true,
        firstSessionGuide: true,
        customFaqs: true,
        modalities: true,
        sessionPriceCents: true,
        sessionDurationMinutes: true,
        offersWelcomeSession: true,
        welcomeSessionPriceCents: true,
        city: true,
        state: true,
        clinicAddress: true,
        introVideoUrl: true,
        avatarUrl: true,
        responseHoursText: true,
        cancellationPolicyHours: true,
        user: { select: { name: true } },
        availabilitySlots: {
          where: { isActive: true },
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          select: { id: true, dayOfWeek: true, startTime: true, endTime: true },
        },
      },
    });

    const norm = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

    const filtered = allCandidates.filter((p) => {
      if (query.specialty) {
        const needle = norm(query.specialty);
        if (!p.specialties.some((s) => norm(s).includes(needle))) return false;
      }
      if (query.approach) {
        const needle = norm(query.approach);
        if (!p.approaches.some((a) => norm(a).includes(needle))) return false;
      }
      if (query.audience) {
        const needle = norm(query.audience);
        if (!p.targetAudiences.some((t) => norm(t).includes(needle))) return false;
      }
      if (query.language) {
        const needle = norm(query.language);
        if (!p.languages.some((l) => norm(l).includes(needle))) return false;
      }
      if (query.period) {
        const matchesPeriod = p.availabilitySlots.some((slot) => {
          if (query.dayOfWeek !== undefined && slot.dayOfWeek !== query.dayOfWeek) return false;
          if (query.period === 'MORNING') return slot.startTime < '12:00';
          if (query.period === 'AFTERNOON') return slot.startTime < '18:00' && slot.endTime > '12:00';
          if (query.period === 'EVENING') return slot.endTime > '18:00';
          return true;
        });
        if (!matchesPeriod) return false;
      }
      if (query.q) {
        const needle = norm(query.q);
        const haystack = [
          p.user.name,
          p.headline || '',
          p.bio || '',
          p.city || '',
          p.state || '',
          ...p.specialties,
          ...p.approaches,
          ...p.targetAudiences,
          ...p.languages,
        ].map(norm);
        if (!haystack.some((chunk) => chunk.includes(needle))) return false;
      }
      return true;
    });

    const total = filtered.length;
    const skip = (query.page - 1) * query.limit;
    const pageItems = filtered.slice(skip, skip + query.limit);

    return {
      total,
      page: query.page,
      limit: query.limit,
      items: pageItems.map((p) => ({
        ...p,
        clinicAddress: p.modalities.includes('IN_PERSON') ? p.clinicAddress : null,
        name: p.user.name,
        user: undefined,
      })),
    };
  }

  async getPublicPsychologist(idOrSlug: string) {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);

    const profile = await this.prisma.psychologistProfile.findFirst({
      where: {
        ...(isUuid ? { id: idOrSlug } : { slug: idOrSlug }),
        crpStatus: CrpStatus.VERIFIED,
        user: { isActive: true, deletedAt: null },
      },
      select: {
        id: true,
        slug: true,
        crpNumber: true,
        crpStatus: true,
        headline: true,
        bio: true,
        education: true,
        specialties: true,
        approaches: true,
        targetAudiences: true,
        languages: true,
        pronouns: true,
        firstSessionGuide: true,
        customFaqs: true,
        modalities: true,
        sessionPriceCents: true,
        sessionDurationMinutes: true,
        offersWelcomeSession: true,
        welcomeSessionPriceCents: true,
        city: true,
        state: true,
        clinicAddress: true,
        introVideoUrl: true,
        avatarUrl: true,
        responseHoursText: true,
        cancellationPolicyHours: true,
        user: { select: { name: true } },
        availabilitySlots: {
          where: { isActive: true },
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          select: { id: true, dayOfWeek: true, startTime: true, endTime: true },
        },
      },
    });

    if (!profile) {
      throw new NotFoundException('Perfil profissional não encontrado ou ainda não verificado.');
    }

    return {
      ...profile,
      clinicAddress: profile.modalities.includes('IN_PERSON') ? profile.clinicAddress : null,
      name: profile.user.name,
      user: undefined,
    };
  }

  async getMyPsychologistProfile(psychologistProfileId: string) {
    const profile = await this.prisma.psychologistProfile.findUnique({
      where: { id: psychologistProfileId },
      include: {
        user: { select: { name: true, email: true, birthDate: true } },
        availabilitySlots: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
      },
    });
    if (!profile) throw new NotFoundException('Perfil de psicólogo não encontrado.');

    return {
      ...profile,
      cnpjOrCpf: this.encryption.decryptNullable(profile.cnpjOrCpfEnc),
      cnpjOrCpfEnc: undefined,
    };
  }

  async updateMyPsychologistProfile(
    userId: string,
    psychologistProfileId: string,
    input: UpdatePsychologistProfileInput,
    ip?: string,
  ) {
    const current = await this.prisma.psychologistProfile.findUnique({
      where: { id: psychologistProfileId },
    });
    if (!current) throw new NotFoundException('Perfil não encontrado.');

    const crpChanged = input.crpNumber && input.crpNumber !== current.crpNumber;

    const updated = await this.prisma.psychologistProfile.update({
      where: { id: psychologistProfileId },
      data: {
        ...(input.crpNumber !== undefined ? { crpNumber: input.crpNumber } : {}),
        ...(crpChanged ? { crpStatus: CrpStatus.PENDING } : {}),
        ...(input.headline !== undefined ? { headline: input.headline } : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.education !== undefined ? { education: input.education } : {}),
        ...(input.specialties !== undefined ? { specialties: input.specialties } : {}),
        ...(input.approaches !== undefined ? { approaches: input.approaches } : {}),
        ...(input.targetAudiences !== undefined ? { targetAudiences: input.targetAudiences } : {}),
        ...(input.languages !== undefined ? { languages: input.languages } : {}),
        ...(input.pronouns !== undefined ? { pronouns: input.pronouns || null } : {}),
        ...(input.firstSessionGuide !== undefined
          ? { firstSessionGuide: input.firstSessionGuide || null }
          : {}),
        ...(input.customFaqs !== undefined
          ? { customFaqs: input.customFaqs as unknown as Prisma.InputJsonValue }
          : {}),
        ...(input.modalities !== undefined ? { modalities: input.modalities } : {}),
        ...(input.sessionPriceCents !== undefined
          ? { sessionPriceCents: input.sessionPriceCents }
          : {}),
        ...(input.sessionDurationMinutes !== undefined
          ? { sessionDurationMinutes: input.sessionDurationMinutes }
          : {}),
        ...(input.offersWelcomeSession !== undefined
          ? { offersWelcomeSession: input.offersWelcomeSession }
          : {}),
        ...(input.welcomeSessionPriceCents !== undefined
          ? { welcomeSessionPriceCents: input.welcomeSessionPriceCents }
          : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.introVideoUrl !== undefined ? { introVideoUrl: input.introVideoUrl || null } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl || null } : {}),
        ...(input.defaultMeetingUrl !== undefined
          ? { defaultMeetingUrl: input.defaultMeetingUrl || null }
          : {}),
        ...(input.responseHoursText !== undefined
          ? { responseHoursText: input.responseHoursText }
          : {}),
        ...(input.cancellationPolicyHours !== undefined
          ? { cancellationPolicyHours: input.cancellationPolicyHours }
          : {}),
        ...(input.taxRegime !== undefined ? { taxRegime: input.taxRegime } : {}),
        ...(input.cnpjOrCpf !== undefined
          ? { cnpjOrCpfEnc: this.encryption.encryptNullable(input.cnpjOrCpf) }
          : {}),
        ...(input.clinicLegalName !== undefined ? { clinicLegalName: input.clinicLegalName } : {}),
        ...(input.clinicAddress !== undefined ? { clinicAddress: input.clinicAddress || null } : {}),
        ...(input.defaultContractTitle !== undefined
          ? { defaultContractTitle: input.defaultContractTitle || null }
          : {}),
        ...(input.defaultContractTerms !== undefined
          ? { defaultContractTerms: input.defaultContractTerms || null }
          : {}),
        ...(input.defaultReceiptDescription !== undefined
          ? { defaultReceiptDescription: input.defaultReceiptDescription || null }
          : {}),
        ...(input.receiptFooterNotes !== undefined
          ? { receiptFooterNotes: input.receiptFooterNotes || null }
          : {}),
        ...(input.receiptAccentColor !== undefined
          ? { receiptAccentColor: input.receiptAccentColor }
          : {}),
        ...(input.calendarPrivacyMode !== undefined
          ? { calendarPrivacyMode: input.calendarPrivacyMode }
          : {}),
      },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: crpChanged ? 'PSYCHOLOGIST_CRP_SUBMITTED' : 'PSYCHOLOGIST_PROFILE_UPDATED',
      resourceType: 'PsychologistProfile',
      resourceId: psychologistProfileId,
      ip,
    });

    return {
      ...updated,
      cnpjOrCpf: this.encryption.decryptNullable(updated.cnpjOrCpfEnc),
      cnpjOrCpfEnc: undefined,
    };
  }

  async uploadPsychologistAvatar(
    userId: string,
    psychologistProfileId: string,
    fileBuffer: Buffer,
    baseUrl: string,
    ip?: string,
  ) {
    const validated = detectImageMagicBytes(fileBuffer);

    // Armazena a imagem validada diretamente no PostgreSQL (persistente mesmo no disco efêmero do Render Free)
    const asset = await this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.deleteMany({
        where: { kind: 'avatars', ownerId: psychologistProfileId },
      });
      return tx.mediaAsset.create({
        data: {
          kind: 'avatars',
          mimeType: validated.mimeType,
          data: Uint8Array.from(fileBuffer),
          ownerId: psychologistProfileId,
        },
        select: { id: true },
      });
    });

    const fullUrl = `${baseUrl}/api/v1/profiles/media/avatars/${asset.id}.${validated.ext}`;

    await this.prisma.psychologistProfile.update({
      where: { id: psychologistProfileId },
      data: { avatarUrl: fullUrl },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'PSYCHOLOGIST_AVATAR_UPLOADED',
      resourceType: 'PsychologistProfile',
      resourceId: psychologistProfileId,
      ip,
      metadata: { mimeType: validated.mimeType, bytes: fileBuffer.length, storage: 'postgres' },
    });

    return { avatarUrl: fullUrl };
  }

  async getStoredMediaAsset(kind: string, filename: string) {
    if (kind !== 'avatars') return null;
    const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(jpg|png|webp)$/i.exec(
      filename,
    );
    if (!match) return null;
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: match[1] },
      select: { kind: true, mimeType: true, data: true },
    });
    if (!asset || asset.kind !== kind) return null;
    return asset;
  }

  async uploadPsychologistIntroVideo(
    userId: string,
    psychologistProfileId: string,
    fileBuffer: Buffer,
    baseUrl: string,
    ip?: string,
  ) {
    const validated = detectVideoMagicBytes(fileBuffer);
    const saved = await saveValidatedMediaFile('videos', fileBuffer, validated);
    const fullUrl = `${baseUrl}${saved.publicPath}`;

    await this.prisma.psychologistProfile.update({
      where: { id: psychologistProfileId },
      data: { introVideoUrl: fullUrl },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'PSYCHOLOGIST_INTRO_VIDEO_UPLOADED',
      resourceType: 'PsychologistProfile',
      resourceId: psychologistProfileId,
      ip,
      metadata: { mimeType: validated.mimeType, bytes: fileBuffer.length },
    });

    return { introVideoUrl: fullUrl };
  }

  /**
   * Lista APENAS os pacientes que possuem CareRelationship ativo com o psicólogo autenticado.
   */
  async getMyPatients(psychologistProfileId: string) {
    const [psiProfile, relations] = await Promise.all([
      this.prisma.psychologistProfile.findUnique({
        where: { id: psychologistProfileId },
        select: {
          sessionPriceCents: true,
          sessionDurationMinutes: true,
          cancellationPolicyHours: true,
        },
      }),
      this.prisma.careRelationship.findMany({
        where: {
          psychologistId: psychologistProfileId,
          status: 'ACTIVE',
          patient: { user: { isActive: true, deletedAt: null } },
        },
        orderBy: { updatedAt: 'desc' },
        include: {
          patient: {
            include: {
              user: { select: { id: true, name: true, email: true, birthDate: true } },
              aftercareTasks: {
                where: { psychologistId: psychologistProfileId },
                select: { status: true, psychologistFeedbackEnc: true },
              },
              sessions: {
                where: { psychologistId: psychologistProfileId },
                orderBy: { startsAt: 'asc' },
                select: {
                  id: true,
                  startsAt: true,
                  status: true,
                  modality: true,
                  paymentTrackingStatus: true,
                },
              },
              contracts: {
                where: { psychologistId: psychologistProfileId },
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: { id: true, acceptedAt: true },
              },
              intakeForms: {
                where: { psychologistId: psychologistProfileId },
                take: 1,
                select: { id: true, submittedAt: true },
              },
            },
          },
        },
      }),
    ]);

    const nowMs = Date.now() - 2 * 60 * 60 * 1000;

    return relations.map((rel) => {
      const totalTasks = rel.patient.aftercareTasks.length;
      const completedTasks = rel.patient.aftercareTasks.filter((t) => t.status === 'COMPLETED').length;
      const pendingFeedbackCount = rel.patient.aftercareTasks.filter(
        (t) => t.status === 'COMPLETED' && !t.psychologistFeedbackEnc,
      ).length;

      const upcomingSession =
        rel.patient.sessions.find(
          (s) =>
            (s.status === 'SCHEDULED' || s.status === 'CONFIRMED') &&
            s.startsAt.getTime() >= nowMs,
        ) || null;

      const pendingPaymentCount = rel.patient.sessions.filter(
        (s) => !s.status.startsWith('CANCELLED') && s.paymentTrackingStatus === 'PENDING',
      ).length;

      const latestContract = rel.patient.contracts[0] || null;
      const contractStatus: 'ACCEPTED' | 'PENDING' | 'NONE' = latestContract
        ? latestContract.acceptedAt
          ? 'ACCEPTED'
          : 'PENDING'
        : 'NONE';

      const recentSessions = [...rel.patient.sessions]
        .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
        .slice(0, 3);

      return {
        relationshipId: rel.id,
        origin: rel.origin,
        since: rel.createdAt,
        patientId: rel.patient.id,
        userId: rel.patient.user.id,
        name: rel.patient.user.name,
        email: rel.patient.user.email,
        birthDate: rel.patient.user.birthDate?.toISOString().slice(0, 10) ?? null,
        mainGoals: rel.patient.mainGoals,
        shareMoodWithPsychologist: rel.patient.shareMoodWithPsychologist,
        customSessionPriceCents: rel.customSessionPriceCents,
        customSessionDurationMinutes: rel.customSessionDurationMinutes,
        customCancellationNoticeHours: rel.customCancellationNoticeHours,
        billingNotes: rel.billingNotes,
        effectiveSessionPriceCents:
          rel.customSessionPriceCents ?? psiProfile?.sessionPriceCents ?? 18000,
        effectiveSessionDurationMinutes:
          rel.customSessionDurationMinutes ?? psiProfile?.sessionDurationMinutes ?? 50,
        effectiveCancellationNoticeHours:
          rel.customCancellationNoticeHours ?? psiProfile?.cancellationPolicyHours ?? 24,
        aftercareStats: {
          totalTasks,
          completedTasks,
          completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
          pendingFeedbackCount,
        },
        nextSession: upcomingSession
          ? {
              id: upcomingSession.id,
              startsAt: upcomingSession.startsAt,
              modality: upcomingSession.modality,
              status: upcomingSession.status,
            }
          : null,
        pendingPaymentCount,
        contractStatus,
        hasIntakeSubmitted: rel.patient.intakeForms.length > 0,
        recentSessions,
        contractAccepted: contractStatus === 'ACCEPTED',
      };
    });
  }

  async updatePatientCareSettings(
    userId: string,
    psychologistProfileId: string,
    patientId: string,
    input: UpdateCareRelationshipSettingsInput,
    ip?: string,
  ) {
    const rel = await this.prisma.careRelationship.findUnique({
      where: {
        psychologistId_patientId: { psychologistId: psychologistProfileId, patientId },
      },
    });
    if (!rel || rel.status !== 'ACTIVE') {
      throw new ForbiddenException('Sem vínculo terapêutico ativo com este paciente.');
    }

    const updated = await this.prisma.careRelationship.update({
      where: { id: rel.id },
      data: {
        ...(input.customSessionPriceCents !== undefined
          ? { customSessionPriceCents: input.customSessionPriceCents }
          : {}),
        ...(input.customSessionDurationMinutes !== undefined
          ? { customSessionDurationMinutes: input.customSessionDurationMinutes }
          : {}),
        ...(input.customCancellationNoticeHours !== undefined
          ? { customCancellationNoticeHours: input.customCancellationNoticeHours }
          : {}),
        ...(input.billingNotes !== undefined
          ? { billingNotes: input.billingNotes || null }
          : {}),
      },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'CARE_SETTINGS_UPDATED',
      resourceType: 'CareRelationship',
      resourceId: rel.id,
      ip,
    });

    return updated;
  }

  async getMyPatientProfile(patientProfileId: string) {
    const profile = await this.prisma.patientProfile.findUnique({
      where: { id: patientProfileId },
      include: {
        user: { select: { name: true, email: true, birthDate: true } },
      },
    });
    if (!profile) throw new NotFoundException('Perfil de paciente não encontrado.');

    return {
      ...profile,
      emergencyContactPhone: this.encryption.decryptNullable(profile.emergencyContactPhoneEnc),
      cpfForReceipts: this.encryption.decryptNullable(profile.cpfForReceiptsEnc),
      emergencyContactPhoneEnc: undefined,
      cpfForReceiptsEnc: undefined,
    };
  }

  async updateMyPatientProfile(
    userId: string,
    patientProfileId: string,
    input: UpdatePatientProfileInput,
    ip?: string,
  ) {
    const updated = await this.prisma.patientProfile.update({
      where: { id: patientProfileId },
      data: {
        ...(input.preferredApproaches !== undefined
          ? { preferredApproaches: input.preferredApproaches }
          : {}),
        ...(input.mainGoals !== undefined ? { mainGoals: input.mainGoals } : {}),
        ...(input.shareMoodWithPsychologist !== undefined
          ? { shareMoodWithPsychologist: input.shareMoodWithPsychologist }
          : {}),
        ...(input.calendarPrivacyMode !== undefined
          ? { calendarPrivacyMode: input.calendarPrivacyMode }
          : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? {
              emergencyContactPhoneEnc: this.encryption.encryptNullable(
                input.emergencyContactPhone,
              ),
            }
          : {}),
        ...(input.cpfForReceipts !== undefined
          ? { cpfForReceiptsEnc: this.encryption.encryptNullable(input.cpfForReceipts) }
          : {}),
      },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PATIENT,
      action: 'PATIENT_PROFILE_UPDATED',
      resourceType: 'PatientProfile',
      resourceId: patientProfileId,
      ip,
    });

    return {
      ...updated,
      emergencyContactPhone: this.encryption.decryptNullable(updated.emergencyContactPhoneEnc),
      cpfForReceipts: this.encryption.decryptNullable(updated.cpfForReceiptsEnc),
      emergencyContactPhoneEnc: undefined,
      cpfForReceiptsEnc: undefined,
    };
  }

  async getMyPsychologists(patientProfileId: string) {
    const relations = await this.prisma.careRelationship.findMany({
      where: {
        patientId: patientProfileId,
        status: 'ACTIVE',
        psychologist: { user: { isActive: true, deletedAt: null } },
      },
      include: {
        psychologist: {
          select: {
            id: true,
            slug: true,
            crpNumber: true,
            crpStatus: true,
            headline: true,
            specialties: true,
            approaches: true,
            modalities: true,
            avatarUrl: true,
            responseHoursText: true,
            sessionPriceCents: true,
            sessionDurationMinutes: true,
            offersWelcomeSession: true,
            welcomeSessionPriceCents: true,
            cancellationPolicyHours: true,
            city: true,
            state: true,
            clinicAddress: true,
            availabilitySlots: {
              where: { isActive: true },
              orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
              select: { id: true, dayOfWeek: true, startTime: true, endTime: true },
            },
            user: { select: { name: true } },
          },
        },
      },
    });

    return relations.map((r) => ({
      relationshipId: r.id,
      origin: r.origin,
      since: r.createdAt,
      customSessionPriceCents: r.customSessionPriceCents,
      customSessionDurationMinutes: r.customSessionDurationMinutes,
      customCancellationNoticeHours: r.customCancellationNoticeHours,
      billingNotes: r.billingNotes,
      psychologist: {
        ...r.psychologist,
        sessionPriceCents: r.customSessionPriceCents ?? r.psychologist.sessionPriceCents,
        sessionDurationMinutes:
          r.customSessionDurationMinutes ?? r.psychologist.sessionDurationMinutes,
        cancellationPolicyHours:
          r.customCancellationNoticeHours ?? r.psychologist.cancellationPolicyHours,
        clinicAddress: r.psychologist.modalities.includes('IN_PERSON')
          ? r.psychologist.clinicAddress
          : null,
        name: r.psychologist.user.name,
        user: undefined,
      },
    }));
  }

  async listPatientFavorites(patientProfileId: string) {
    const favs = await this.prisma.patientFavorite.findMany({
      where: { patientId: patientProfileId },
      orderBy: { createdAt: 'desc' },
      select: { psychologistId: true },
    });
    return { psychologistIds: favs.map((f) => f.psychologistId) };
  }

  async addPatientFavorite(patientProfileId: string, psychologistId: string) {
    const psi = await this.prisma.psychologistProfile.findUnique({
      where: { id: psychologistId },
      select: { id: true, crpStatus: true },
    });
    if (!psi || psi.crpStatus !== CrpStatus.VERIFIED) {
      throw new NotFoundException('Profissional não encontrado.');
    }
    await this.prisma.patientFavorite.upsert({
      where: {
        patientId_psychologistId: { patientId: patientProfileId, psychologistId },
      },
      create: { patientId: patientProfileId, psychologistId },
      update: {},
    });
    return { favorited: true, psychologistId };
  }

  async removePatientFavorite(patientProfileId: string, psychologistId: string) {
    await this.prisma.patientFavorite.deleteMany({
      where: { patientId: patientProfileId, psychologistId },
    });
    return { favorited: false, psychologistId };
  }

  /**
   * "Traga seus Pacientes": paciente resgata o código exclusivo do seu psicólogo (taxa zero de marketplace).
   */
  async redeemPsychologistInvite(
    userId: string,
    patientProfileId: string,
    inviteCode: string,
    ip?: string,
  ) {
    const psychologist = await this.prisma.psychologistProfile.findUnique({
      where: { inviteCode: inviteCode.trim().toUpperCase() },
      include: { user: { select: { name: true, isActive: true, deletedAt: true } } },
    });

    if (!psychologist || !psychologist.user.isActive || psychologist.user.deletedAt) {
      throw new NotFoundException('Código de convite inválido.');
    }

    const rel = await this.prisma.careRelationship.upsert({
      where: {
        psychologistId_patientId: {
          psychologistId: psychologist.id,
          patientId: patientProfileId,
        },
      },
      create: {
        psychologistId: psychologist.id,
        patientId: patientProfileId,
        origin: RelationshipOrigin.DIRECT_INVITE,
      },
      update: { status: 'ACTIVE' },
    });

    await this.prisma.conversation.upsert({
      where: {
        psychologistId_patientId: {
          psychologistId: psychologist.id,
          patientId: patientProfileId,
        },
      },
      create: {
        psychologistId: psychologist.id,
        patientId: patientProfileId,
        category: 'ACTIVE_PATIENT',
      },
      update: { category: 'ACTIVE_PATIENT' },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PATIENT,
      action: 'DIRECT_INVITE_REDEEMED',
      resourceType: 'CareRelationship',
      resourceId: rel.id,
      ip,
    });

    return {
      linked: true,
      origin: rel.origin,
      psychologistId: psychologist.id,
      psychologistName: psychologist.user.name,
    };
  }

  // =========================================================================
  // ADMIN: VERIFICAÇÃO DE CRP & AUDITORIA
  // =========================================================================

  async getCrpVerificationQueue() {
    const items = await this.prisma.psychologistProfile.findMany({
      where: { user: { isActive: true, deletedAt: null } },
      orderBy: [{ crpStatus: 'asc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        slug: true,
        crpNumber: true,
        crpStatus: true,
        isDirectoryListed: true,
        crpReviewedAt: true,
        crpReviewNotes: true,
        specialties: true,
        approaches: true,
        city: true,
        state: true,
        user: { select: { id: true, name: true, email: true, createdAt: true } },
      },
    });
    return items;
  }

  async reviewCrp(
    adminUserId: string,
    psychologistProfileId: string,
    input: VerifyCrpInput,
    ip?: string,
  ) {
    const profile = await this.prisma.psychologistProfile.findUnique({
      where: { id: psychologistProfileId },
    });
    if (!profile) throw new NotFoundException('Perfil de psicólogo não encontrado.');

    if (input.status === 'VERIFIED' && !profile.crpNumber) {
      throw new ForbiddenException('Não é possível aprovar CRP sem número de CRP informado.');
    }

    const updated = await this.prisma.psychologistProfile.update({
      where: { id: psychologistProfileId },
      data: {
        crpStatus: input.status,
        crpReviewedAt: new Date(),
        crpReviewNotes: input.notes ?? null,
      },
    });

    await this.audit.log({
      actorUserId: adminUserId,
      actorRole: UserRole.ADMIN,
      action: `ADMIN_CRP_${input.status}`,
      resourceType: 'PsychologistProfile',
      resourceId: psychologistProfileId,
      ip,
    });

    return updated;
  }

  async setDirectoryListing(
    adminUserId: string,
    psychologistProfileId: string,
    isDirectoryListed: boolean,
    ip?: string,
  ) {
    const profile = await this.prisma.psychologistProfile.findUnique({
      where: { id: psychologistProfileId },
    });
    if (!profile) throw new NotFoundException('Perfil de psicólogo não encontrado.');

    const updated = await this.prisma.psychologistProfile.update({
      where: { id: psychologistProfileId },
      data: { isDirectoryListed },
      select: { id: true, slug: true, isDirectoryListed: true },
    });

    await this.audit.log({
      actorUserId: adminUserId,
      actorRole: UserRole.ADMIN,
      action: isDirectoryListed ? 'ADMIN_DIRECTORY_SHOWN' : 'ADMIN_DIRECTORY_HIDDEN',
      resourceType: 'PsychologistProfile',
      resourceId: psychologistProfileId,
      ip,
    });

    return updated;
  }

  async getRecentAuditLogs(limit = 50) {
    return this.prisma.auditLog.findMany({
      take: Math.min(limit, 100),
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        actorUserId: true,
        actorRole: true,
        action: true,
        resourceType: true,
        resourceId: true,
        metadataJson: true,
        createdAt: true,
      },
    });
  }
}
