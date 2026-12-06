import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CrpStatus,
  PaymentTrackingStatus,
  Prisma,
  RelationshipOrigin,
  SessionStatus,
  SessionType,
  UserRole,
} from '@prisma/client';
import {
  CreatePsychologistSessionInput,
  CreateScheduleBlockInput,
  CreateSessionInput,
  JoinWaitlistInput,
  SetAvailabilityInput,
  UpdateSessionStatusInput,
} from '@psicolaria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuditService } from '../../common/security/audit.service';
import { GoogleCalendarService } from '../integrations/google-calendar.service';
import { buildSessionIcs } from '../integrations/ics.util';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

const ACTIVE_SESSION_STATUSES: SessionStatus[] = [
  SessionStatus.SCHEDULED,
  SessionStatus.CONFIRMED,
];

@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
    private readonly googleCalendar: GoogleCalendarService,
  ) {}

  async setAvailability(
    userId: string,
    psychologistProfileId: string,
    input: SetAvailabilityInput,
    ip?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.availabilitySlot.deleteMany({ where: { psychologistId: psychologistProfileId } });
      if (input.slots.length > 0) {
        await tx.availabilitySlot.createMany({
          data: input.slots.map((s) => ({
            psychologistId: psychologistProfileId,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            isActive: s.isActive,
          })),
        });
      }
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'AVAILABILITY_UPDATED',
      resourceType: 'PsychologistProfile',
      resourceId: psychologistProfileId,
      ip,
      metadata: { slotsCount: input.slots.length },
    });

    return this.prisma.availabilitySlot.findMany({
      where: { psychologistId: psychologistProfileId },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  /**
   * Calcula horários livres reais para uma data YYYY-MM-DD (fuso America/Sao_Paulo -03:00),
   * descontando sessões existentes e compromissos ocupados no Google Calendar (FreeBusy).
   */
  async getAvailableSlots(
    psychologistId: string,
    dateStr: string,
    sessionType: SessionType = SessionType.REGULAR,
    durationMinutesOverride?: number,
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException('Informe a data no formato AAAA-MM-DD.');
    }

    const psychologist = await this.prisma.psychologistProfile.findUnique({
      where: { id: psychologistId },
      include: {
        availabilitySlots: { where: { isActive: true } },
      },
    });
    if (!psychologist || psychologist.crpStatus !== CrpStatus.VERIFIED) {
      throw new NotFoundException('Psicólogo não encontrado ou não verificado.');
    }

    const safeOverride =
      durationMinutesOverride && durationMinutesOverride >= 30 && durationMinutesOverride <= 120
        ? durationMinutesOverride
        : undefined;
    const durationMinutes =
      sessionType === SessionType.WELCOME_15MIN
        ? 15
        : (safeOverride ?? psychologist.sessionDurationMinutes);

    const dayStart = new Date(`${dateStr}T00:00:00-03:00`);
    const dayEnd = new Date(`${dateStr}T23:59:59-03:00`);
    const dayOfWeek = new Date(`${dateStr}T12:00:00-03:00`).getUTCDay();

    const dayWindows = psychologist.availabilitySlots.filter((s) => s.dayOfWeek === dayOfWeek);
    if (dayWindows.length === 0) {
      return { date: dateStr, durationMinutes, slots: [] };
    }

    const [bookedSessions, manualBlocks, googleBusy] = await Promise.all([
      this.prisma.therapySession.findMany({
        where: {
          psychologistId,
          status: { in: ACTIVE_SESSION_STATUSES },
          startsAt: { lt: dayEnd },
          endsAt: { gt: dayStart },
        },
        select: { startsAt: true, endsAt: true },
      }),
      this.prisma.scheduleBlock.findMany({
        where: {
          psychologistId,
          startsAt: { lt: dayEnd },
          endsAt: { gt: dayStart },
        },
        select: { startsAt: true, endsAt: true },
      }),
      this.googleCalendar.getPsychologistBusyRanges(psychologist.userId, dayStart, dayEnd),
    ]);

    const busyRanges = [
      ...bookedSessions.map((s) => ({ start: s.startsAt, end: s.endsAt })),
      ...manualBlocks.map((b) => ({ start: b.startsAt, end: b.endsAt })),
      ...googleBusy,
    ];

    const now = new Date();
    const stepMinutes =
      sessionType === SessionType.WELCOME_15MIN ? 30 : durationMinutes > 60 ? 30 : 60;
    const slotMap = new Map<string, { startsAt: string; endsAt: string; label: string }>();

    const sortedWindows = [...dayWindows].sort((a, b) => a.startTime.localeCompare(b.startTime));

    for (const win of sortedWindows) {
      const [startH, startM] = win.startTime.split(':').map(Number);
      const [endH, endM] = win.endTime.split(':').map(Number);
      const winStartMin = startH * 60 + startM;
      const winEndMin = endH * 60 + endM;

      for (let cursor = winStartMin; cursor + durationMinutes <= winEndMin; cursor += stepMinutes) {
        const hh = String(Math.floor(cursor / 60)).padStart(2, '0');
        const mm = String(cursor % 60).padStart(2, '0');
        const slotStart = new Date(`${dateStr}T${hh}:${mm}:00-03:00`);
        const slotEnd = new Date(slotStart.getTime() + durationMinutes * 60 * 1000);

        if (slotStart <= now) continue;

        const overlaps = busyRanges.some(
          (busy) => slotStart < busy.end && slotEnd > busy.start,
        );
        if (!overlaps) {
          const iso = slotStart.toISOString();
          if (!slotMap.has(iso)) {
            slotMap.set(iso, {
              startsAt: iso,
              endsAt: slotEnd.toISOString(),
              label: `${hh}:${mm}`,
            });
          }
        }
      }
    }

    const slots = Array.from(slotMap.values()).sort((a, b) =>
      a.startsAt.localeCompare(b.startsAt),
    );

    return { date: dateStr, durationMinutes, slots };
  }

  private getBrtMinutesAndDay(date: Date): { dayOfWeek: number; minutesOfDay: number } {
    const brt = new Date(date.getTime() - 3 * 60 * 60 * 1000);
    return {
      dayOfWeek: brt.getUTCDay(),
      minutesOfDay: brt.getUTCHours() * 60 + brt.getUTCMinutes(),
    };
  }

  /**
   * Agendamento com transação Serializable para impedir condição de corrida (duplo agendamento).
   * Suporta recorrência semanal (1..12 semanas) + validação da grade horária + sincronização Google Calendar/Meet.
   */
  async createSession(
    user: AuthenticatedUser,
    input: CreateSessionInput,
    ip?: string,
  ) {
    if (!user.patientProfileId) {
      throw new ForbiddenException('Somente pacientes podem agendar sessões por esta rota.');
    }

    const psychologist = await this.prisma.psychologistProfile.findUnique({
      where: { id: input.psychologistId },
      include: {
        user: { select: { id: true, name: true, isActive: true, deletedAt: true } },
        availabilitySlots: { where: { isActive: true } },
      },
    });
    if (
      !psychologist ||
      !psychologist.user.isActive ||
      psychologist.user.deletedAt ||
      psychologist.crpStatus !== CrpStatus.VERIFIED
    ) {
      throw new NotFoundException('Psicólogo indisponível ou com CRP não verificado.');
    }

    if (!psychologist.modalities.includes(input.modality)) {
      throw new BadRequestException(
        input.modality === 'IN_PERSON'
          ? 'Este profissional não oferece atendimento presencial.'
          : 'Este profissional não oferece atendimento online.',
      );
    }

    if (input.sessionType === SessionType.WELCOME_15MIN && !psychologist.offersWelcomeSession) {
      throw new BadRequestException('Este psicólogo não oferece sessão de acolhimento de 15 min.');
    }

    const [patientUser, existingRelation] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: user.sub },
        select: { id: true, name: true },
      }),
      this.prisma.careRelationship.findUnique({
        where: {
          psychologistId_patientId: {
            psychologistId: psychologist.id,
            patientId: user.patientProfileId,
          },
        },
        select: {
          status: true,
          customSessionPriceCents: true,
          customSessionDurationMinutes: true,
        },
      }),
    ]);
    if (!patientUser) throw new NotFoundException('Paciente não encontrado.');

    const baseStart = new Date(input.startsAt);
    if (baseStart <= new Date()) {
      throw new BadRequestException('Escolha uma data e horário futuros.');
    }

    const activeRel = existingRelation?.status === 'ACTIVE' ? existingRelation : null;
    const durationMinutes =
      input.sessionType === SessionType.WELCOME_15MIN
        ? 15
        : (activeRel?.customSessionDurationMinutes ?? psychologist.sessionDurationMinutes);
    const priceCents =
      input.sessionType === SessionType.WELCOME_15MIN
        ? psychologist.welcomeSessionPriceCents
        : (activeRel?.customSessionPriceCents ?? psychologist.sessionPriceCents);

    const occurrences: Array<{ startsAt: Date; endsAt: Date }> = [];
    const weeks = input.sessionType === SessionType.WELCOME_15MIN ? 1 : input.recurringWeeks;
    for (let i = 0; i < weeks; i++) {
      const start = new Date(baseStart.getTime() + i * 7 * 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
      occurrences.push({ startsAt: start, endsAt: end });
    }

    // Valida cada ocorrência contra a grade ativa de disponibilidade do psicólogo (horário de Brasília -03:00)
    if (psychologist.availabilitySlots.length === 0) {
      throw new BadRequestException(
        'Este profissional ainda não possui horários ativos na grade semanal.',
      );
    }
    for (const occ of occurrences) {
      const startBrt = this.getBrtMinutesAndDay(occ.startsAt);
      const endBrt = this.getBrtMinutesAndDay(occ.endsAt);
      const endMinEffective =
        endBrt.dayOfWeek !== startBrt.dayOfWeek && endBrt.minutesOfDay === 0
          ? 24 * 60
          : endBrt.dayOfWeek === startBrt.dayOfWeek
            ? endBrt.minutesOfDay
            : -1;

      const fitsWindow =
        endMinEffective > startBrt.minutesOfDay &&
        psychologist.availabilitySlots.some((win) => {
          if (win.dayOfWeek !== startBrt.dayOfWeek) return false;
          const [sh, sm] = win.startTime.split(':').map(Number);
          const [eh, em] = win.endTime.split(':').map(Number);
          const winStart = sh * 60 + sm;
          const winEnd = eh * 60 + em;
          return startBrt.minutesOfDay >= winStart && endMinEffective <= winEnd;
        });

      if (!fitsWindow) {
        throw new BadRequestException(
          'O horário escolhido está fora da grade de atendimento disponível deste profissional.',
        );
      }
    }

    // Verifica FreeBusy externo do psicólogo antes da transação
    const minDate = occurrences[0].startsAt;
    const maxDate = occurrences[occurrences.length - 1].endsAt;
    const externalBusy = await this.googleCalendar.getPsychologistBusyRanges(
      psychologist.user.id,
      minDate,
      maxDate,
    );
    for (const occ of occurrences) {
      if (externalBusy.some((b) => occ.startsAt < b.end && occ.endsAt > b.start)) {
        throw new ConflictException(
          'Um dos horários escolhidos está ocupado na agenda Google do psicólogo.',
        );
      }
    }

    const recurringGroupId = weeks > 1 ? this.encryption.generateSecureToken(12) : null;
    const encryptedNotes = this.encryption.encryptNullable(input.patientNotesForBooking);

    const createdSessions = await this.prisma.$transaction(
      async (tx) => {
        for (const occ of occurrences) {
          const conflict = await tx.therapySession.findFirst({
            where: {
              status: { in: ACTIVE_SESSION_STATUSES },
              OR: [
                { psychologistId: psychologist.id },
                { patientId: user.patientProfileId! },
              ],
              startsAt: { lt: occ.endsAt },
              endsAt: { gt: occ.startsAt },
            },
            select: { id: true },
          });
          if (conflict) {
            throw new ConflictException(
              'Conflito de horário: já existe uma sessão agendada nesse intervalo.',
            );
          }

          const manualBlock = await tx.scheduleBlock.findFirst({
            where: {
              psychologistId: psychologist.id,
              startsAt: { lt: occ.endsAt },
              endsAt: { gt: occ.startsAt },
            },
            select: { id: true },
          });
          if (manualBlock) {
            throw new ConflictException(
              'Este horário foi ocupado na agenda do profissional. Escolha outro horário livre.',
            );
          }
        }

        const sessions = [];
        for (const occ of occurrences) {
          const created = await tx.therapySession.create({
            data: {
              psychologistId: psychologist.id,
              patientId: user.patientProfileId!,
              startsAt: occ.startsAt,
              endsAt: occ.endsAt,
              durationMinutes,
              modality: input.modality,
              sessionType: input.sessionType,
              status: SessionStatus.SCHEDULED,
              priceCents,
              paymentTrackingStatus:
                priceCents === 0
                  ? PaymentTrackingStatus.NOT_APPLICABLE
                  : PaymentTrackingStatus.PENDING,
              recurringGroupId,
              patientNotesEnc: encryptedNotes,
            },
          });
          sessions.push(created);
        }

        // Cria/ativa vínculo de cuidado (ABAC) e promove chat de LEAD -> ACTIVE_PATIENT
        await tx.careRelationship.upsert({
          where: {
            psychologistId_patientId: {
              psychologistId: psychologist.id,
              patientId: user.patientProfileId!,
            },
          },
          create: {
            psychologistId: psychologist.id,
            patientId: user.patientProfileId!,
            origin: RelationshipOrigin.MARKETPLACE,
          },
          update: { status: 'ACTIVE' },
        });

        await tx.conversation.upsert({
          where: {
            psychologistId_patientId: {
              psychologistId: psychologist.id,
              patientId: user.patientProfileId!,
            },
          },
          create: {
            psychologistId: psychologist.id,
            patientId: user.patientProfileId!,
            category: 'ACTIVE_PATIENT',
          },
          update: { category: 'ACTIVE_PATIENT' },
        });

        return sessions;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    // Sincroniza cada sessão criada com Google Calendar + Google Meet
    const enriched = [];
    for (const session of createdSessions) {
      const sync = await this.googleCalendar.syncSessionCreated({
        sessionId: session.id,
        psychologistUserId: psychologist.user.id,
        psychologistName: psychologist.user.name,
        patientUserId: patientUser.id,
        patientName: patientUser.name,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        isOnline: session.modality === 'ONLINE',
      });

      const effectiveMeetUrl =
        sync.googleMeetUrl || (session.modality === 'ONLINE' ? psychologist.defaultMeetingUrl : null);

      const updated = await this.prisma.therapySession.update({
        where: { id: session.id },
        data: {
          googleMeetUrl: effectiveMeetUrl,
          psychologistCalendarEventId: sync.psychologistCalendarEventId,
          patientCalendarEventId: sync.patientCalendarEventId,
        },
      });
      enriched.push({
        ...updated,
        patientNotesForBooking: input.patientNotesForBooking ?? null,
        patientNotesEnc: undefined,
      });
    }

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: user.role,
      action: 'SESSION_BOOKED',
      resourceType: 'TherapySession',
      resourceId: enriched[0].id,
      ip,
      metadata: { occurrences: enriched.length, sessionType: input.sessionType },
    });

    return { sessions: enriched };
  }

  /**
   * Agendamento direto pelo Psicólogo para qualquer paciente vinculado ativo (suporta recorrência semanal).
   */
  async createSessionByPsychologist(
    user: AuthenticatedUser,
    input: CreatePsychologistSessionInput,
    ip?: string,
  ) {
    if (!user.psychologistProfileId) {
      throw new ForbiddenException('Somente psicólogos podem agendar por esta rota.');
    }

    const [psychologist, relation] = await Promise.all([
      this.prisma.psychologistProfile.findUnique({
        where: { id: user.psychologistProfileId },
        include: { user: { select: { id: true, name: true, isActive: true, deletedAt: true } } },
      }),
      this.prisma.careRelationship.findUnique({
        where: {
          psychologistId_patientId: {
            psychologistId: user.psychologistProfileId,
            patientId: input.patientId,
          },
        },
        include: {
          patient: {
            include: { user: { select: { id: true, name: true, isActive: true, deletedAt: true } } },
          },
        },
      }),
    ]);

    if (!psychologist || !psychologist.user.isActive || psychologist.user.deletedAt) {
      throw new NotFoundException('Perfil profissional indisponível.');
    }
    if (
      !relation ||
      relation.status !== 'ACTIVE' ||
      !relation.patient.user.isActive ||
      relation.patient.user.deletedAt
    ) {
      throw new ForbiddenException(
        'Você só pode agendar sessões para pacientes com vínculo terapêutico ativo.',
      );
    }

    const baseStart = new Date(input.startsAt);
    if (Number.isNaN(baseStart.getTime()) || baseStart <= new Date()) {
      throw new BadRequestException('Escolha uma data e horário futuros.');
    }

    const durationMinutes =
      input.sessionType === SessionType.WELCOME_15MIN
        ? 15
        : (relation.customSessionDurationMinutes ?? psychologist.sessionDurationMinutes);
    const priceCents =
      input.sessionType === SessionType.WELCOME_15MIN
        ? psychologist.welcomeSessionPriceCents
        : (relation.customSessionPriceCents ?? psychologist.sessionPriceCents);

    const weeks = input.sessionType === SessionType.WELCOME_15MIN ? 1 : input.recurringWeeks;
    const occurrences: Array<{ startsAt: Date; endsAt: Date }> = [];
    for (let i = 0; i < weeks; i++) {
      const start = new Date(baseStart.getTime() + i * 7 * 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
      occurrences.push({ startsAt: start, endsAt: end });
    }

    const recurringGroupId = weeks > 1 ? this.encryption.generateSecureToken(12) : null;

    const createdSessions = await this.prisma.$transaction(
      async (tx) => {
        for (const occ of occurrences) {
          const conflict = await tx.therapySession.findFirst({
            where: {
              status: { in: ACTIVE_SESSION_STATUSES },
              OR: [
                { psychologistId: psychologist.id },
                { patientId: relation.patientId },
              ],
              startsAt: { lt: occ.endsAt },
              endsAt: { gt: occ.startsAt },
            },
            select: { id: true },
          });
          if (conflict) {
            throw new ConflictException(
              'Conflito de horário: já existe uma sessão ativa nesse intervalo.',
            );
          }

          const manualBlock = await tx.scheduleBlock.findFirst({
            where: {
              psychologistId: psychologist.id,
              startsAt: { lt: occ.endsAt },
              endsAt: { gt: occ.startsAt },
            },
            select: { id: true },
          });
          if (manualBlock) {
            throw new ConflictException(
              'Este intervalo está bloqueado na sua agenda. Remova o bloqueio antes de agendar.',
            );
          }
        }

        const sessions = [];
        for (const occ of occurrences) {
          const created = await tx.therapySession.create({
            data: {
              psychologistId: psychologist.id,
              patientId: relation.patientId,
              startsAt: occ.startsAt,
              endsAt: occ.endsAt,
              durationMinutes,
              modality: input.modality,
              sessionType: input.sessionType,
              status: SessionStatus.SCHEDULED,
              priceCents,
              paymentTrackingStatus:
                priceCents === 0
                  ? PaymentTrackingStatus.NOT_APPLICABLE
                  : PaymentTrackingStatus.PENDING,
              recurringGroupId,
            },
          });
          sessions.push(created);
        }
        return sessions;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    const customRoom = input.googleMeetUrl?.trim() || psychologist.defaultMeetingUrl || null;
    const enriched = [];
    for (const session of createdSessions) {
      const sync = await this.googleCalendar.syncSessionCreated({
        sessionId: session.id,
        psychologistUserId: psychologist.user.id,
        psychologistName: psychologist.user.name,
        patientUserId: relation.patient.user.id,
        patientName: relation.patient.user.name,
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        isOnline: session.modality === 'ONLINE',
      });

      const effectiveMeetUrl =
        sync.googleMeetUrl || (session.modality === 'ONLINE' ? customRoom : null);

      const updated = await this.prisma.therapySession.update({
        where: { id: session.id },
        data: {
          googleMeetUrl: effectiveMeetUrl,
          psychologistCalendarEventId: sync.psychologistCalendarEventId,
          patientCalendarEventId: sync.patientCalendarEventId,
        },
      });
      enriched.push(updated);
    }

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'SESSION_BOOKED_BY_PSYCHOLOGIST',
      resourceType: 'TherapySession',
      resourceId: enriched[0].id,
      ip,
      metadata: { occurrences: enriched.length, patientId: relation.patientId },
    });

    return { sessions: enriched };
  }

  /**
   * Lista sessões estritamente segregadas ao usuário autenticado (ABAC).
   * NUNCA retorna notas clínicas privadas ao paciente.
   */
  async listMySessions(user: AuthenticatedUser) {
    const where: Prisma.TherapySessionWhereInput =
      user.role === UserRole.PSYCHOLOGIST
        ? { psychologistId: user.psychologistProfileId ?? '__none__' }
        : user.role === UserRole.PATIENT
          ? { patientId: user.patientProfileId ?? '__none__' }
          : { id: '__forbidden__' };

    const sessions = await this.prisma.therapySession.findMany({
      where,
      orderBy: { startsAt: 'asc' },
      include: {
        psychologist: {
          select: {
            id: true,
            crpNumber: true,
            avatarUrl: true,
            cancellationPolicyHours: true,
            user: { select: { name: true } },
          },
        },
        patient: {
          select: {
            id: true,
            user: { select: { name: true } },
          },
        },
        preSessionCheckIn: {
          select: {
            id: true,
            moodScore: true,
            topTopicsEnc: true,
            highlightOfWeekEnc: true,
            createdAt: true,
          },
        },
        fiscalReceipt: {
          select: { id: true, receiptNumber: true, issuedAt: true, taxRegime: true },
        },
        ...(user.role === UserRole.PSYCHOLOGIST
          ? { clinicalNote: { select: { id: true, updatedAt: true } } }
          : {}),
      },
    });

    return sessions.map((s) => ({
      id: s.id,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      durationMinutes: s.durationMinutes,
      modality: s.modality,
      sessionType: s.sessionType,
      status: s.status,
      priceCents: s.priceCents,
      paymentTrackingStatus: s.paymentTrackingStatus,
      recurringGroupId: s.recurringGroupId,
      googleMeetUrl: s.googleMeetUrl,
      cancellationReason: s.cancellationReason,
      patientNotesForBooking: this.encryption.decryptNullable(s.patientNotesEnc),
      psychologist: {
        id: s.psychologist.id,
        name: s.psychologist.user.name,
        crpNumber: s.psychologist.crpNumber,
        avatarUrl: s.psychologist.avatarUrl,
        cancellationPolicyHours: s.psychologist.cancellationPolicyHours,
      },
      patient: {
        id: s.patient.id,
        name: s.patient.user.name,
      },
      preSessionCheckIn: s.preSessionCheckIn
        ? {
            id: s.preSessionCheckIn.id,
            moodScore: s.preSessionCheckIn.moodScore,
            topTopics: this.encryption.decrypt(s.preSessionCheckIn.topTopicsEnc),
            highlightOfWeek: this.encryption.decryptNullable(
              s.preSessionCheckIn.highlightOfWeekEnc,
            ),
            createdAt: s.preSessionCheckIn.createdAt,
          }
        : null,
      receipt: s.fiscalReceipt,
      hasPrivateClinicalNote:
        user.role === UserRole.PSYCHOLOGIST
          ? Boolean((s as { clinicalNote?: { id: string } | null }).clinicalNote)
          : undefined,
    }));
  }

  async updateSessionStatus(
    user: AuthenticatedUser,
    sessionId: string,
    input: UpdateSessionStatusInput,
    ip?: string,
  ) {
    const session = await this.prisma.therapySession.findUnique({
      where: { id: sessionId },
      include: {
        psychologist: { select: { id: true, userId: true } },
        patient: { select: { id: true, userId: true } },
      },
    });
    if (!session) throw new NotFoundException('Sessão não encontrada.');

    const isOwnerPsychologist =
      user.role === UserRole.PSYCHOLOGIST && session.psychologistId === user.psychologistProfileId;
    const isOwnerPatient =
      user.role === UserRole.PATIENT && session.patientId === user.patientProfileId;

    if (!isOwnerPsychologist && !isOwnerPatient) {
      throw new ForbiddenException('Você não tem permissão para alterar esta sessão.');
    }

    const isAlreadyCancelled =
      session.status === SessionStatus.CANCELLED_BY_PATIENT ||
      session.status === SessionStatus.CANCELLED_BY_PSYCHOLOGIST;

    if (isOwnerPatient) {
      if (input.status !== SessionStatus.CANCELLED_BY_PATIENT) {
        throw new ForbiddenException('Pacientes só podem cancelar suas próprias sessões.');
      }
      if (input.paymentTrackingStatus) {
        throw new ForbiddenException('Somente o psicólogo altera o status de pagamento.');
      }
      if (
        session.status !== SessionStatus.SCHEDULED &&
        session.status !== SessionStatus.CONFIRMED
      ) {
        throw new BadRequestException('Esta sessão não pode mais ser cancelada.');
      }
      if (session.startsAt <= new Date()) {
        throw new BadRequestException(
          'Não é possível cancelar uma sessão que já iniciou ou foi encerrada.',
        );
      }
    } else if (isOwnerPsychologist) {
      if (isAlreadyCancelled && input.status !== session.status) {
        throw new BadRequestException('Esta sessão já foi cancelada e não pode ser reaberta.');
      }
      if (
        session.status === SessionStatus.COMPLETED &&
        input.status !== SessionStatus.COMPLETED
      ) {
        throw new BadRequestException(
          'Sessões já concluídas não podem voltar para agendada ou cancelada.',
        );
      }
    }

    const updated = await this.prisma.therapySession.update({
      where: { id: sessionId },
      data: {
        status: input.status,
        cancellationReason: input.cancellationReason ?? session.cancellationReason,
        ...(isOwnerPsychologist && input.paymentTrackingStatus
          ? { paymentTrackingStatus: input.paymentTrackingStatus }
          : {}),
        ...(isOwnerPsychologist && input.googleMeetUrl !== undefined
          ? { googleMeetUrl: input.googleMeetUrl.trim() || null }
          : {}),
      },
    });

    if (
      input.status === SessionStatus.CANCELLED_BY_PATIENT ||
      input.status === SessionStatus.CANCELLED_BY_PSYCHOLOGIST
    ) {
      await this.googleCalendar.syncSessionCancelled({
        psychologistUserId: session.psychologist.userId,
        psychologistCalendarEventId: session.psychologistCalendarEventId,
        patientUserId: session.patient.userId,
        patientCalendarEventId: session.patientCalendarEventId,
      });
    }

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: user.role,
      action: 'SESSION_STATUS_UPDATED',
      resourceType: 'TherapySession',
      resourceId: sessionId,
      ip,
      metadata: { newStatus: input.status },
    });

    return updated;
  }

  async downloadSessionIcs(user: AuthenticatedUser, sessionId: string) {
    const session = await this.prisma.therapySession.findUnique({
      where: { id: sessionId },
      include: {
        psychologist: { include: { user: { select: { name: true } } } },
        patient: { include: { user: { select: { name: true } } } },
      },
    });
    if (!session) throw new NotFoundException('Sessão não encontrada.');

    const isAllowed =
      (user.role === UserRole.PSYCHOLOGIST &&
        session.psychologistId === user.psychologistProfileId) ||
      (user.role === UserRole.PATIENT && session.patientId === user.patientProfileId);

    if (!isAllowed) {
      throw new ForbiddenException('Acesso negado ao convite de agenda desta sessão.');
    }

    const summary =
      user.role === UserRole.PATIENT
        ? 'Compromisso Privado — Psicolaria'
        : `Atendimento Psicolaria — ${session.patient.user.name}`;

    return buildSessionIcs({
      uid: session.id,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      summary,
      description: session.googleMeetUrl
        ? `Link da videochamada (Google Meet): ${session.googleMeetUrl}`
        : 'Atendimento agendado pela plataforma Psicolaria.',
      location: session.googleMeetUrl,
    });
  }

  async joinWaitlist(user: AuthenticatedUser, input: JoinWaitlistInput) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const psychologist = await this.prisma.psychologistProfile.findUnique({
      where: { id: input.psychologistId },
      select: { id: true, crpStatus: true, user: { select: { isActive: true, deletedAt: true } } },
    });
    if (
      !psychologist ||
      !psychologist.user.isActive ||
      psychologist.user.deletedAt ||
      psychologist.crpStatus !== CrpStatus.VERIFIED
    ) {
      throw new NotFoundException('Psicólogo não encontrado ou indisponível para lista de espera.');
    }

    const existing = await this.prisma.waitlistEntry.findFirst({
      where: {
        psychologistId: input.psychologistId,
        patientId: user.patientProfileId,
        isActive: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing) {
      return this.prisma.waitlistEntry.update({
        where: { id: existing.id },
        data: {
          preferredDays: input.preferredDays,
          preferredPeriod: input.preferredPeriod,
          noteEnc: this.encryption.encryptNullable(input.note),
        },
      });
    }

    return this.prisma.waitlistEntry.create({
      data: {
        psychologistId: input.psychologistId,
        patientId: user.patientProfileId,
        preferredDays: input.preferredDays,
        preferredPeriod: input.preferredPeriod,
        noteEnc: this.encryption.encryptNullable(input.note),
      },
    });
  }

  async getPsychologistWaitlist(psychologistProfileId: string) {
    const entries = await this.prisma.waitlistEntry.findMany({
      where: { psychologistId: psychologistProfileId, isActive: true },
      orderBy: { createdAt: 'asc' },
      include: {
        patient: { include: { user: { select: { name: true, email: true } } } },
      },
    });
    return entries.map((e) => ({
      id: e.id,
      patientId: e.patientId,
      patientName: e.patient.user.name,
      preferredDays: e.preferredDays,
      preferredPeriod: e.preferredPeriod,
      note: this.encryption.decryptNullable(e.noteEnc),
      createdAt: e.createdAt,
    }));
  }

  async listScheduleBlocks(psychologistProfileId: string) {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return this.prisma.scheduleBlock.findMany({
      where: {
        psychologistId: psychologistProfileId,
        endsAt: { gte: yesterday },
      },
      orderBy: { startsAt: 'asc' },
    });
  }

  async createScheduleBlock(
    userId: string,
    psychologistProfileId: string,
    input: CreateScheduleBlockInput,
    ip?: string,
  ) {
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);

    if (endsAt <= new Date()) {
      throw new BadRequestException('Escolha um intervalo futuro para ocupar na sua agenda.');
    }

    const overlappingSession = await this.prisma.therapySession.findFirst({
      where: {
        psychologistId: psychologistProfileId,
        status: { in: ACTIVE_SESSION_STATUSES },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
      select: { id: true },
    });

    if (overlappingSession) {
      throw new ConflictException(
        'Já existe uma sessão de paciente marcada nesse intervalo. Remarque ou cancele a sessão antes de bloquear.',
      );
    }

    const block = await this.prisma.scheduleBlock.create({
      data: {
        psychologistId: psychologistProfileId,
        startsAt,
        endsAt,
        reason: input.reason?.trim() || 'Compromisso pessoal',
      },
    });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'SCHEDULE_BLOCK_CREATED',
      resourceType: 'ScheduleBlock',
      resourceId: block.id,
      ip,
    });

    return block;
  }

  async deleteScheduleBlock(
    userId: string,
    psychologistProfileId: string,
    blockId: string,
    ip?: string,
  ) {
    const existing = await this.prisma.scheduleBlock.findUnique({
      where: { id: blockId },
    });
    if (!existing) {
      throw new NotFoundException('Bloqueio de agenda não encontrado.');
    }
    if (existing.psychologistId !== psychologistProfileId) {
      throw new ForbiddenException('Você não tem permissão para remover este bloqueio.');
    }

    await this.prisma.scheduleBlock.delete({ where: { id: blockId } });

    await this.audit.log({
      actorUserId: userId,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'SCHEDULE_BLOCK_DELETED',
      resourceType: 'ScheduleBlock',
      resourceId: blockId,
      ip,
    });

    return { deleted: true, id: blockId };
  }
}
