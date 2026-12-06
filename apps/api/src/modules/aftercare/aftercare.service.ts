import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AftercareTaskStatus, Prisma, RecommendationStatus, TemplateKind, UserRole } from '@prisma/client';
import {
  AddTaskFeedbackInput,
  CreateAftercareTaskEntryInput,
  CreateAftercareTaskInput,
  CreateMoodEntryInput,
  CreatePreSessionCheckInInput,
  CreateRecommendationInput,
  EMERGENCY_RESOURCES,
  InteractRecommendationInput,
  UpdateAftercareTaskProgressInput,
  UpsertCrisisPlanInput,
} from '@psicolaria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuditService } from '../../common/security/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class AftercareService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  private async assertActiveRelationship(psychologistId: string, patientId: string): Promise<void> {
    const rel = await this.prisma.careRelationship.findUnique({
      where: {
        psychologistId_patientId: { psychologistId, patientId },
      },
    });
    if (!rel || rel.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Acesso negado: não existe vínculo terapêutico ativo com este paciente.',
      );
    }
  }

  async createTask(
    user: AuthenticatedUser,
    input: CreateAftercareTaskInput,
    ip?: string,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    await this.assertActiveRelationship(user.psychologistProfileId, input.patientId);

    if (input.sessionId) {
      const session = await this.prisma.therapySession.findUnique({
        where: { id: input.sessionId },
        select: { psychologistId: true, patientId: true },
      });
      if (
        !session ||
        session.psychologistId !== user.psychologistProfileId ||
        session.patientId !== input.patientId
      ) {
        throw new ForbiddenException(
          'A sessão informada não pertence a este vínculo terapêutico.',
        );
      }
    }

    const customBlocksJson =
      input.customBlocks && input.customBlocks.length > 0
        ? (input.customBlocks as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;

    const task = await this.prisma.aftercareTask.create({
      data: {
        psychologistId: user.psychologistProfileId,
        patientId: input.patientId,
        sessionId: input.sessionId ?? null,
        title: input.title,
        description: input.description,
        category: input.category,
        customCategoryLabel: input.customCategoryLabel ?? null,
        worksheetType: input.worksheetType ?? null,
        pathwayName: input.pathwayName ?? null,
        frequencyLabel: input.frequencyLabel ?? null,
        resourceUrl: input.resourceUrl ?? null,
        checklistItems: input.checklistItems ?? [],
        customBlocks: customBlocksJson,
        allowMultipleEntries: Boolean(input.allowMultipleEntries),
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        releaseAt: input.releaseAt ? new Date(input.releaseAt) : new Date(),
      },
    });

    if (input.saveAsTemplate) {
      await this.prisma.aftercareTemplate.create({
        data: {
          psychologistId: user.psychologistProfileId,
          kind: TemplateKind.TASK,
          title: input.title,
          description: input.description,
          category: input.category,
          customCategoryLabel: input.customCategoryLabel ?? null,
          worksheetType: input.worksheetType ?? null,
          url: input.resourceUrl ?? null,
          frequencyLabel: input.frequencyLabel ?? null,
          checklistItems: input.checklistItems ?? [],
          customBlocks: customBlocksJson,
          allowMultipleEntries: Boolean(input.allowMultipleEntries),
        },
      });
    }

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'AFTERCARE_TASK_CREATED',
      resourceType: 'AftercareTask',
      resourceId: task.id,
      ip,
    });

    return task;
  }

  async listTasks(user: AuthenticatedUser, patientIdFilter?: string) {
    if (user.role === UserRole.PATIENT) {
      if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
      const tasks = await this.prisma.aftercareTask.findMany({
        where: {
          patientId: user.patientProfileId,
          releaseAt: { lte: new Date() },
        },
        orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
        include: {
          psychologist: { select: { id: true, user: { select: { name: true } } } },
          entries: { orderBy: { entryDate: 'desc' } },
        },
      });
      return tasks.map((t) => this.serializeTask(t));
    }

    if (user.role === UserRole.PSYCHOLOGIST) {
      if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
      if (patientIdFilter) {
        await this.assertActiveRelationship(user.psychologistProfileId, patientIdFilter);
      }
      const tasks = await this.prisma.aftercareTask.findMany({
        where: {
          psychologistId: user.psychologistProfileId,
          ...(patientIdFilter ? { patientId: patientIdFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          patient: { select: { id: true, user: { select: { name: true } } } },
          psychologist: { select: { id: true, user: { select: { name: true } } } },
          entries: { orderBy: { entryDate: 'desc' } },
        },
      });
      return tasks.map((t) => this.serializeTask(t));
    }

    throw new ForbiddenException('Acesso negado.');
  }

  private serializeTask(task: {
    id: string;
    psychologistId: string;
    patientId: string;
    sessionId: string | null;
    title: string;
    description: string;
    category: string;
    customCategoryLabel: string | null;
    worksheetType: string | null;
    pathwayName: string | null;
    frequencyLabel: string | null;
    resourceUrl: string | null;
    checklistItems: string[];
    customBlocks: Prisma.JsonValue | null;
    allowMultipleEntries: boolean;
    checklistProgressEnc: string | null;
    status: string;
    dueDate: Date | null;
    releaseAt: Date;
    patientReflectionEnc: string | null;
    worksheetResponsesEnc: string | null;
    difficultyRating: number | null;
    psychologistFeedbackEnc: string | null;
    psychologistFeedbackAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    psychologist?: { id: string; user: { name: string } };
    patient?: { id: string; user: { name: string } };
    entries?: Array<{
      id: string;
      entryDate: Date;
      responsesEnc: string;
      reflectionEnc: string | null;
      difficultyRating: number | null;
      createdAt: Date;
    }>;
  }) {
    const rawWorksheet = this.encryption.decryptNullable(task.worksheetResponsesEnc);
    const rawChecklist = this.encryption.decryptNullable(task.checklistProgressEnc);
    return {
      id: task.id,
      psychologistId: task.psychologistId,
      psychologistName: task.psychologist?.user.name,
      patientId: task.patientId,
      patientName: task.patient?.user.name,
      sessionId: task.sessionId,
      title: task.title,
      description: task.description,
      category: task.category,
      customCategoryLabel: task.customCategoryLabel,
      worksheetType: task.worksheetType,
      pathwayName: task.pathwayName,
      frequencyLabel: task.frequencyLabel,
      resourceUrl: task.resourceUrl,
      checklistItems: task.checklistItems ?? [],
      customBlocks: Array.isArray(task.customBlocks) ? task.customBlocks : [],
      allowMultipleEntries: Boolean(task.allowMultipleEntries),
      entries: (task.entries || []).map((entry) => ({
        id: entry.id,
        entryDate: entry.entryDate,
        responses: JSON.parse(this.encryption.decrypt(entry.responsesEnc)) as Record<
          string,
          unknown
        >,
        reflection: this.encryption.decryptNullable(entry.reflectionEnc),
        difficultyRating: entry.difficultyRating,
        createdAt: entry.createdAt,
      })),
      checklistCompleted: rawChecklist ? (JSON.parse(rawChecklist) as number[]) : [],
      status: task.status,
      dueDate: task.dueDate,
      releaseAt: task.releaseAt,
      patientReflection: this.encryption.decryptNullable(task.patientReflectionEnc),
      worksheetResponses: rawWorksheet ? (JSON.parse(rawWorksheet) as Record<string, unknown>) : null,
      difficultyRating: task.difficultyRating,
      psychologistFeedback: this.encryption.decryptNullable(task.psychologistFeedbackEnc),
      psychologistFeedbackAt: task.psychologistFeedbackAt,
      completedAt: task.completedAt,
      createdAt: task.createdAt,
    };
  }

  async updateTaskProgress(
    user: AuthenticatedUser,
    taskId: string,
    input: UpdateAftercareTaskProgressInput,
    ip?: string,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const task = await this.prisma.aftercareTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarefa não encontrada.');
    if (task.patientId !== user.patientProfileId) {
      throw new ForbiddenException('Você não pode alterar tarefas de outro paciente.');
    }
    if (task.releaseAt > new Date()) {
      throw new ForbiddenException('Esta atividade ainda não foi liberada.');
    }

    const updated = await this.prisma.aftercareTask.update({
      where: { id: taskId },
      data: {
        status: input.status,
        completedAt: input.status === AftercareTaskStatus.COMPLETED ? new Date() : null,
        ...(input.patientReflection !== undefined
          ? { patientReflectionEnc: this.encryption.encryptNullable(input.patientReflection) }
          : {}),
        ...(input.worksheetResponses !== undefined
          ? {
              worksheetResponsesEnc: this.encryption.encrypt(
                JSON.stringify(input.worksheetResponses),
              ),
            }
          : {}),
        ...(input.checklistCompleted !== undefined
          ? {
              checklistProgressEnc: this.encryption.encrypt(
                JSON.stringify(input.checklistCompleted),
              ),
            }
          : {}),
        ...(input.difficultyRating !== undefined
          ? { difficultyRating: input.difficultyRating }
          : {}),
      },
      include: {
        psychologist: { select: { id: true, user: { select: { name: true } } } },
        entries: { orderBy: { entryDate: 'desc' } },
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PATIENT,
      action: 'AFTERCARE_TASK_PROGRESS_UPDATED',
      resourceType: 'AftercareTask',
      resourceId: taskId,
      ip,
      metadata: { status: input.status },
    });

    return this.serializeTask(updated);
  }

  async addTaskFeedback(
    user: AuthenticatedUser,
    taskId: string,
    input: AddTaskFeedbackInput,
    ip?: string,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');

    const task = await this.prisma.aftercareTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarefa não encontrada.');
    if (task.psychologistId !== user.psychologistProfileId) {
      throw new ForbiddenException('Você só pode comentar atividades enviadas por você.');
    }

    const updated = await this.prisma.aftercareTask.update({
      where: { id: taskId },
      data: {
        psychologistFeedbackEnc: this.encryption.encrypt(input.feedback),
        psychologistFeedbackAt: new Date(),
      },
      include: {
        patient: { select: { id: true, user: { select: { name: true } } } },
        psychologist: { select: { id: true, user: { select: { name: true } } } },
        entries: { orderBy: { entryDate: 'desc' } },
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'AFTERCARE_TASK_FEEDBACK_ADDED',
      resourceType: 'AftercareTask',
      resourceId: taskId,
      ip,
    });

    return this.serializeTask(updated);
  }

  async deleteTask(user: AuthenticatedUser, taskId: string, ip?: string) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');

    const task = await this.prisma.aftercareTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Tarefa não encontrada.');
    if (task.psychologistId !== user.psychologistProfileId) {
      throw new ForbiddenException('Você não tem permissão para remover esta atividade.');
    }

    await this.prisma.aftercareTask.delete({ where: { id: taskId } });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'AFTERCARE_TASK_DELETED',
      resourceType: 'AftercareTask',
      resourceId: taskId,
      ip,
    });

    return { deleted: true, id: taskId };
  }

  async createRecommendation(user: AuthenticatedUser, input: CreateRecommendationInput) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    await this.assertActiveRelationship(user.psychologistProfileId, input.patientId);

    const rec = await this.prisma.aftercareRecommendation.create({
      data: {
        psychologistId: user.psychologistProfileId,
        patientId: input.patientId,
        title: input.title,
        type: input.type,
        customTypeLabel: input.customTypeLabel ?? null,
        description: input.description ?? null,
        url: input.url ?? null,
      },
    });

    if (input.saveAsTemplate) {
      await this.prisma.aftercareTemplate.create({
        data: {
          psychologistId: user.psychologistProfileId,
          kind: TemplateKind.RECOMMENDATION,
          title: input.title,
          description: input.description ?? null,
          recommendationType: input.type,
          customTypeLabel: input.customTypeLabel ?? null,
          url: input.url ?? null,
        },
      });
    }

    return rec;
  }

  private serializeRecommendation(rec: {
    id: string;
    psychologistId: string;
    patientId: string;
    title: string;
    type: string;
    customTypeLabel: string | null;
    description: string | null;
    url: string | null;
    status: string;
    isFavorite: boolean;
    patientNoteEnc: string | null;
    viewedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    psychologist?: { id: string; user: { name: string } };
    patient?: { id: string; user: { name: string } };
  }) {
    return {
      id: rec.id,
      psychologistId: rec.psychologistId,
      patientId: rec.patientId,
      title: rec.title,
      type: rec.type,
      customTypeLabel: rec.customTypeLabel,
      description: rec.description,
      url: rec.url,
      status: rec.status,
      isFavorite: rec.isFavorite,
      patientNote: this.encryption.decryptNullable(rec.patientNoteEnc),
      viewedAt: rec.viewedAt,
      completedAt: rec.completedAt,
      createdAt: rec.createdAt,
      psychologist: rec.psychologist,
      patient: rec.patient,
    };
  }

  async listRecommendations(user: AuthenticatedUser, patientIdFilter?: string) {
    if (user.role === UserRole.PATIENT) {
      const recs = await this.prisma.aftercareRecommendation.findMany({
        where: { patientId: user.patientProfileId ?? '__none__' },
        orderBy: [{ isFavorite: 'desc' }, { createdAt: 'desc' }],
        include: {
          psychologist: { select: { id: true, user: { select: { name: true } } } },
        },
      });
      return recs.map((r) => this.serializeRecommendation(r));
    }

    if (user.role === UserRole.PSYCHOLOGIST) {
      if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
      if (patientIdFilter) {
        await this.assertActiveRelationship(user.psychologistProfileId, patientIdFilter);
      }
      const recs = await this.prisma.aftercareRecommendation.findMany({
        where: {
          psychologistId: user.psychologistProfileId,
          ...(patientIdFilter ? { patientId: patientIdFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          patient: { select: { id: true, user: { select: { name: true } } } },
        },
      });
      return recs.map((r) => this.serializeRecommendation(r));
    }

    throw new ForbiddenException('Acesso negado.');
  }

  async interactRecommendation(
    user: AuthenticatedUser,
    recommendationId: string,
    input: InteractRecommendationInput,
    ip?: string,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const rec = await this.prisma.aftercareRecommendation.findUnique({
      where: { id: recommendationId },
    });
    if (!rec) throw new NotFoundException('Recomendação não encontrada.');
    if (rec.patientId !== user.patientProfileId) {
      throw new ForbiddenException('Você não pode alterar recomendações de outro paciente.');
    }

    const updated = await this.prisma.aftercareRecommendation.update({
      where: { id: recommendationId },
      data: {
        viewedAt: rec.viewedAt ?? new Date(),
        ...(input.status !== undefined
          ? {
              status: input.status,
              completedAt: input.status === RecommendationStatus.COMPLETED ? new Date() : null,
            }
          : {}),
        ...(input.isFavorite !== undefined ? { isFavorite: input.isFavorite } : {}),
        ...(input.patientNote !== undefined
          ? { patientNoteEnc: this.encryption.encryptNullable(input.patientNote) }
          : {}),
      },
      include: {
        psychologist: { select: { id: true, user: { select: { name: true } } } },
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PATIENT,
      action: 'AFTERCARE_RECOMMENDATION_UPDATED',
      resourceType: 'AftercareRecommendation',
      resourceId: recommendationId,
      ip,
      metadata: { status: updated.status, isFavorite: updated.isFavorite },
    });

    return this.serializeRecommendation(updated);
  }

  async listTemplates(psychologistProfileId: string) {
    return this.prisma.aftercareTemplate.findMany({
      where: { psychologistId: psychologistProfileId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async deleteTemplate(psychologistProfileId: string, templateId: string) {
    const existing = await this.prisma.aftercareTemplate.findUnique({
      where: { id: templateId },
    });
    if (!existing) throw new NotFoundException('Modelo não encontrado.');
    if (existing.psychologistId !== psychologistProfileId) {
      throw new ForbiddenException('Você só pode remover modelos da sua própria biblioteca.');
    }
    await this.prisma.aftercareTemplate.delete({ where: { id: templateId } });
    return { deleted: true, id: templateId };
  }

  async createMoodEntry(user: AuthenticatedUser, input: CreateMoodEntryInput) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');
    const entry = await this.prisma.moodEntry.create({
      data: {
        patientId: user.patientProfileId,
        moodScore: input.moodScore,
        anxietyScore: input.anxietyScore ?? null,
        energyScore: input.energyScore ?? null,
        noteEnc: this.encryption.encryptNullable(input.note),
        tags: input.tags ?? [],
        sharedWithPsychologist: input.sharedWithPsychologist,
      },
    });
    return {
      ...entry,
      note: input.note ?? null,
      noteEnc: undefined,
    };
  }

  async listMoodEntries(user: AuthenticatedUser, patientIdFilter?: string) {
    if (user.role === UserRole.PATIENT) {
      const entries = await this.prisma.moodEntry.findMany({
        where: { patientId: user.patientProfileId ?? '__none__' },
        orderBy: { createdAt: 'desc' },
        take: 60,
      });
      return entries.map((e) => ({
        id: e.id,
        moodScore: e.moodScore,
        anxietyScore: e.anxietyScore,
        energyScore: e.energyScore,
        note: this.encryption.decryptNullable(e.noteEnc),
        tags: e.tags,
        sharedWithPsychologist: e.sharedWithPsychologist,
        createdAt: e.createdAt,
      }));
    }

    if (user.role === UserRole.PSYCHOLOGIST) {
      if (!user.psychologistProfileId || !patientIdFilter) {
        throw new ForbiddenException('Informe o patientId vinculado para visualizar evolução.');
      }
      await this.assertActiveRelationship(user.psychologistProfileId, patientIdFilter);

      const patient = await this.prisma.patientProfile.findUnique({
        where: { id: patientIdFilter },
        select: { shareMoodWithPsychologist: true },
      });
      if (!patient?.shareMoodWithPsychologist) {
        return [];
      }

      const entries = await this.prisma.moodEntry.findMany({
        where: { patientId: patientIdFilter, sharedWithPsychologist: true },
        orderBy: { createdAt: 'desc' },
        take: 60,
      });
      return entries.map((e) => ({
        id: e.id,
        moodScore: e.moodScore,
        anxietyScore: e.anxietyScore,
        energyScore: e.energyScore,
        note: this.encryption.decryptNullable(e.noteEnc),
        tags: e.tags,
        createdAt: e.createdAt,
      }));
    }

    throw new ForbiddenException('Acesso negado.');
  }

  async createPreSessionCheckIn(user: AuthenticatedUser, input: CreatePreSessionCheckInInput) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const session = await this.prisma.therapySession.findUnique({
      where: { id: input.sessionId },
    });
    if (!session) throw new NotFoundException('Sessão não encontrada.');
    if (session.patientId !== user.patientProfileId) {
      throw new ForbiddenException('Você só pode preencher o check-in da sua própria sessão.');
    }
    if (
      session.status === 'CANCELLED_BY_PATIENT' ||
      session.status === 'CANCELLED_BY_PSYCHOLOGIST' ||
      session.status === 'NO_SHOW'
    ) {
      throw new BadRequestException('Não é possível enviar pauta para uma sessão cancelada.');
    }

    const saved = await this.prisma.preSessionCheckIn.upsert({
      where: { sessionId: input.sessionId },
      create: {
        sessionId: input.sessionId,
        patientId: user.patientProfileId,
        moodScore: input.moodScore,
        topTopicsEnc: this.encryption.encrypt(input.topTopics),
        highlightOfWeekEnc: this.encryption.encryptNullable(input.highlightOfWeek),
      },
      update: {
        moodScore: input.moodScore,
        topTopicsEnc: this.encryption.encrypt(input.topTopics),
        highlightOfWeekEnc: this.encryption.encryptNullable(input.highlightOfWeek),
      },
    });

    return {
      id: saved.id,
      sessionId: saved.sessionId,
      moodScore: saved.moodScore,
      topTopics: input.topTopics,
      highlightOfWeek: input.highlightOfWeek ?? null,
      createdAt: saved.createdAt,
    };
  }

  async upsertCrisisPlan(user: AuthenticatedUser, input: UpsertCrisisPlanInput) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    await this.assertActiveRelationship(user.psychologistProfileId, input.patientId);

    const saved = await this.prisma.crisisPlan.upsert({
      where: {
        psychologistId_patientId: {
          psychologistId: user.psychologistProfileId,
          patientId: input.patientId,
        },
      },
      create: {
        psychologistId: user.psychologistProfileId,
        patientId: input.patientId,
        warningSignsEnc: this.encryption.encryptNullable(input.warningSigns),
        copingStrategiesEnc: this.encryption.encrypt(input.copingStrategies),
        trustedContactsEnc: this.encryption.encryptNullable(input.trustedContacts),
      },
      update: {
        warningSignsEnc: this.encryption.encryptNullable(input.warningSigns),
        copingStrategiesEnc: this.encryption.encrypt(input.copingStrategies),
        trustedContactsEnc: this.encryption.encryptNullable(input.trustedContacts),
      },
    });

    return {
      id: saved.id,
      warningSigns: input.warningSigns ?? null,
      copingStrategies: input.copingStrategies,
      trustedContacts: input.trustedContacts ?? null,
      updatedAt: saved.updatedAt,
    };
  }

  async getMyCrisisPlans(user: AuthenticatedUser, patientIdFilter?: string) {
    if (user.role === UserRole.PATIENT) {
      const plans = await this.prisma.crisisPlan.findMany({
        where: { patientId: user.patientProfileId ?? '__none__' },
        include: { psychologist: { select: { user: { select: { name: true } } } } },
      });
      return {
        emergencyResources: EMERGENCY_RESOURCES,
        plans: plans.map((p) => ({
          id: p.id,
          psychologistName: p.psychologist.user.name,
          warningSigns: this.encryption.decryptNullable(p.warningSignsEnc),
          copingStrategies: this.encryption.decrypt(p.copingStrategiesEnc),
          trustedContacts: this.encryption.decryptNullable(p.trustedContactsEnc),
          updatedAt: p.updatedAt,
        })),
      };
    }

    if (user.role === UserRole.PSYCHOLOGIST && patientIdFilter) {
      await this.assertActiveRelationship(user.psychologistProfileId!, patientIdFilter);
      const plan = await this.prisma.crisisPlan.findUnique({
        where: {
          psychologistId_patientId: {
            psychologistId: user.psychologistProfileId!,
            patientId: patientIdFilter,
          },
        },
      });
      return {
        emergencyResources: EMERGENCY_RESOURCES,
        plans: plan
          ? [
              {
                id: plan.id,
                warningSigns: this.encryption.decryptNullable(plan.warningSignsEnc),
                copingStrategies: this.encryption.decrypt(plan.copingStrategiesEnc),
                trustedContacts: this.encryption.decryptNullable(plan.trustedContactsEnc),
                updatedAt: plan.updatedAt,
              },
            ]
          : [],
      };
    }

    throw new ForbiddenException('Acesso negado.');
  }

  async addTaskEntry(
    user: AuthenticatedUser,
    taskId: string,
    input: CreateAftercareTaskEntryInput,
    ip?: string,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const task = await this.prisma.aftercareTask.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException('Atividade não encontrada.');
    if (task.patientId !== user.patientProfileId) {
      throw new ForbiddenException('Você não pode adicionar registros em atividades de outro paciente.');
    }
    if (task.releaseAt > new Date()) {
      throw new ForbiddenException('Esta atividade ainda não foi liberada.');
    }
    if (!task.allowMultipleEntries) {
      throw new BadRequestException('Esta atividade não está configurada para múltiplos registros.');
    }

    const entry = await this.prisma.aftercareTaskEntry.create({
      data: {
        taskId: task.id,
        patientId: user.patientProfileId,
        entryDate: input.entryDate ? new Date(input.entryDate) : new Date(),
        responsesEnc: this.encryption.encrypt(JSON.stringify(input.responses ?? {})),
        reflectionEnc: this.encryption.encryptNullable(input.reflection),
        difficultyRating: input.difficultyRating ?? null,
      },
    });

    if (task.status === AftercareTaskStatus.PENDING) {
      await this.prisma.aftercareTask.update({
        where: { id: task.id },
        data: { status: AftercareTaskStatus.IN_PROGRESS },
      });
    }

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PATIENT,
      action: 'AFTERCARE_TASK_ENTRY_ADDED',
      resourceType: 'AftercareTaskEntry',
      resourceId: entry.id,
      ip,
    });

    return {
      id: entry.id,
      taskId: entry.taskId,
      entryDate: entry.entryDate,
      responses: input.responses ?? {},
      reflection: input.reflection ?? null,
      difficultyRating: entry.difficultyRating,
      createdAt: entry.createdAt,
    };
  }

  async deleteTaskEntry(
    user: AuthenticatedUser,
    taskId: string,
    entryId: string,
    ip?: string,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const entry = await this.prisma.aftercareTaskEntry.findUnique({ where: { id: entryId } });
    if (!entry || entry.taskId !== taskId) {
      throw new NotFoundException('Registro não encontrado.');
    }
    if (entry.patientId !== user.patientProfileId) {
      throw new ForbiddenException('Você não pode remover registros de outro paciente.');
    }

    await this.prisma.aftercareTaskEntry.delete({ where: { id: entryId } });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PATIENT,
      action: 'AFTERCARE_TASK_ENTRY_DELETED',
      resourceType: 'AftercareTaskEntry',
      resourceId: entryId,
      ip,
    });

    return { deleted: true, id: entryId };
  }

  /**
   * Resumo Pré-Sessão Consolidado (leitura de 30 segundos antes da sessão):
   * reúne pauta pré-sessão, tendências de humor compartilhadas, atividades/entradas recentes,
   * recomendações anotadas e acolhimento inicial, respeitando estritamente o vínculo ABAC.
   */
  async getPreSessionBrief(user: AuthenticatedUser, patientId: string) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    await this.assertActiveRelationship(user.psychologistProfileId, patientId);

    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

    const [patient, nextSession, rawMoodEntries, tasks, recommendations, intakeForm] =
      await Promise.all([
        this.prisma.patientProfile.findUnique({
          where: { id: patientId },
          select: {
            shareMoodWithPsychologist: true,
            user: { select: { name: true } },
          },
        }),
        this.prisma.therapySession.findFirst({
          where: {
            psychologistId: user.psychologistProfileId,
            patientId,
            status: { in: ['SCHEDULED', 'CONFIRMED'] },
            startsAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) },
          },
          orderBy: { startsAt: 'asc' },
          include: { preSessionCheckIn: true },
        }),
        this.prisma.moodEntry.findMany({
          where: {
            patientId,
            sharedWithPsychologist: true,
            createdAt: { gte: fourteenDaysAgo },
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        }),
        this.prisma.aftercareTask.findMany({
          where: {
            psychologistId: user.psychologistProfileId,
            patientId,
          },
          orderBy: { updatedAt: 'desc' },
          include: { entries: { orderBy: { entryDate: 'desc' } } },
        }),
        this.prisma.aftercareRecommendation.findMany({
          where: {
            psychologistId: user.psychologistProfileId,
            patientId,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.intakeForm.findUnique({
          where: {
            psychologistId_patientId: {
              psychologistId: user.psychologistProfileId,
              patientId,
            },
          },
        }),
      ]);

    // Respeita a preferência global de privacidade do paciente (LGPD)
    const moodEntries = patient?.shareMoodWithPsychologist ? rawMoodEntries : [];

    const avg = (nums: number[]) =>
      nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)) : null;

    const tagCounts = new Map<string, number>();
    for (const m of moodEntries) {
      for (const tag of m.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
    const topTags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([tag, count]) => ({ tag, count }));

    const serializedTasks = tasks.map((t) => this.serializeTask(t));
    const totalTasks = serializedTasks.length;
    const completedTasks = serializedTasks.filter((t) => t.status === 'COMPLETED').length;
    const totalContinuousEntries = serializedTasks.reduce((acc, t) => acc + t.entries.length, 0);

    const recentTasks = serializedTasks
      .filter(
        (t) =>
          t.status === 'COMPLETED' ||
          t.status === 'IN_PROGRESS' ||
          t.entries.length > 0 ||
          Boolean(t.patientReflection),
      )
      .slice(0, 6);

    const recentRecommendations = recommendations
      .filter((r) => r.status !== 'SAVED' || Boolean(r.patientNoteEnc))
      .map((r) => ({
        id: r.id,
        title: r.title,
        typeLabel: r.customTypeLabel || r.type,
        status: r.status,
        isFavorite: r.isFavorite,
        patientNote: this.encryption.decryptNullable(r.patientNoteEnc),
      }));

    const intakeSummary = intakeForm
      ? {
          submittedAt: intakeForm.submittedAt,
          blocksSnapshot: Array.isArray(intakeForm.blocksSnapshot)
            ? intakeForm.blocksSnapshot
            : [],
          customResponses: intakeForm.customResponsesEnc
            ? (JSON.parse(this.encryption.decrypt(intakeForm.customResponsesEnc)) as Record<
                string,
                unknown
              >)
            : null,
          mainReason: this.encryption.decryptNullable(intakeForm.mainReasonEnc),
        }
      : null;

    return {
      patientName: patient?.user.name || 'Paciente',
      nextSession: nextSession
        ? {
            id: nextSession.id,
            startsAt: nextSession.startsAt,
            modality: nextSession.modality,
            googleMeetUrl: nextSession.googleMeetUrl,
            preSessionCheckIn: nextSession.preSessionCheckIn
              ? {
                  moodScore: nextSession.preSessionCheckIn.moodScore,
                  topTopics: this.encryption.decrypt(nextSession.preSessionCheckIn.topTopicsEnc),
                  highlightOfWeek: this.encryption.decryptNullable(
                    nextSession.preSessionCheckIn.highlightOfWeekEnc,
                  ),
                }
              : null,
          }
        : null,
      moodSummary: {
        count: moodEntries.length,
        avgMood: avg(moodEntries.map((m) => m.moodScore)),
        avgAnxiety: avg(
          moodEntries.map((m) => m.anxietyScore).filter((v): v is number => v !== null),
        ),
        avgEnergy: avg(
          moodEntries.map((m) => m.energyScore).filter((v): v is number => v !== null),
        ),
        topTags,
        recentNotes: moodEntries
          .filter((m) => Boolean(m.noteEnc))
          .slice(0, 5)
          .map((m) => ({
            createdAt: m.createdAt,
            moodScore: m.moodScore,
            note: this.encryption.decryptNullable(m.noteEnc),
          })),
      },
      aftercareSummary: {
        totalTasks,
        completedTasks,
        completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        totalContinuousEntries,
        recentTasks,
      },
      recentRecommendations,
      intakeSummary,
    };
  }
}
