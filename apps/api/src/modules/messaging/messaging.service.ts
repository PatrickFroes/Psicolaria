import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConversationCategory, CrpStatus, UserRole } from '@prisma/client';
import { SendMessageInput, StartConversationInput } from '@psicolaria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class MessagingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
  ) {}

  async assertConversationAccess(user: AuthenticatedUser, conversationId: string) {
    const conv = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        psychologist: { select: { id: true, userId: true, responseHoursText: true, user: { select: { name: true } } } },
        patient: { select: { id: true, userId: true, user: { select: { name: true } } } },
      },
    });
    if (!conv) throw new NotFoundException('Conversa não encontrada.');

    const isPsychologist =
      user.role === UserRole.PSYCHOLOGIST && conv.psychologistId === user.psychologistProfileId;
    const isPatient = user.role === UserRole.PATIENT && conv.patientId === user.patientProfileId;

    if (!isPsychologist && !isPatient) {
      throw new ForbiddenException('Acesso negado a esta conversa.');
    }
    return conv;
  }

  async startConversation(user: AuthenticatedUser, input: StartConversationInput) {
    if (!user.patientProfileId) {
      throw new ForbiddenException('Somente pacientes podem iniciar conversas por esta rota.');
    }

    const psychologist = await this.prisma.psychologistProfile.findUnique({
      where: { id: input.psychologistId },
      select: { id: true, crpStatus: true, user: { select: { isActive: true } } },
    });
    if (!psychologist || !psychologist.user.isActive || psychologist.crpStatus !== CrpStatus.VERIFIED) {
      throw new NotFoundException('Psicólogo não encontrado ou indisponível.');
    }

    const activeRel = await this.prisma.careRelationship.findUnique({
      where: {
        psychologistId_patientId: {
          psychologistId: psychologist.id,
          patientId: user.patientProfileId,
        },
      },
    });

    const category =
      activeRel?.status === 'ACTIVE'
        ? ConversationCategory.ACTIVE_PATIENT
        : ConversationCategory.LEAD;

    const now = new Date();
    const conv = await this.prisma.conversation.upsert({
      where: {
        psychologistId_patientId: {
          psychologistId: psychologist.id,
          patientId: user.patientProfileId,
        },
      },
      create: {
        psychologistId: psychologist.id,
        patientId: user.patientProfileId,
        category,
        lastMessageAt: now,
      },
      update: {
        lastMessageAt: now,
      },
    });

    const message = await this.prisma.message.create({
      data: {
        conversationId: conv.id,
        senderUserId: user.sub,
        contentEnc: this.encryption.encrypt(input.initialMessage),
      },
    });

    return {
      conversationId: conv.id,
      category: conv.category,
      message: {
        id: message.id,
        conversationId: message.conversationId,
        senderUserId: message.senderUserId,
        content: input.initialMessage,
        readAt: message.readAt,
        createdAt: message.createdAt,
      },
    };
  }

  async listConversations(user: AuthenticatedUser) {
    const where =
      user.role === UserRole.PSYCHOLOGIST
        ? { psychologistId: user.psychologistProfileId ?? '__none__' }
        : user.role === UserRole.PATIENT
          ? { patientId: user.patientProfileId ?? '__none__' }
          : { id: '__forbidden__' };

    const conversations = await this.prisma.conversation.findMany({
      where,
      orderBy: { lastMessageAt: 'desc' },
      include: {
        psychologist: {
          select: {
            id: true,
            avatarUrl: true,
            responseHoursText: true,
            crpNumber: true,
            user: { select: { id: true, name: true } },
          },
        },
        patient: {
          select: {
            id: true,
            user: { select: { id: true, name: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: {
            messages: {
              where: {
                senderUserId: { not: user.sub },
                readAt: null,
              },
            },
          },
        },
      },
    });

    return conversations.map((c) => {
      const lastMsg = c.messages[0];
      return {
        id: c.id,
        category: c.category,
        lastMessageAt: c.lastMessageAt,
        unreadCount: c._count.messages,
        psychologist: {
          id: c.psychologist.id,
          userId: c.psychologist.user.id,
          name: c.psychologist.user.name,
          avatarUrl: c.psychologist.avatarUrl,
          crpNumber: c.psychologist.crpNumber,
          responseHoursText: c.psychologist.responseHoursText,
        },
        patient: {
          id: c.patient.id,
          userId: c.patient.user.id,
          name: c.patient.user.name,
        },
        lastMessage: lastMsg
          ? {
              id: lastMsg.id,
              senderUserId: lastMsg.senderUserId,
              content: this.encryption.decrypt(lastMsg.contentEnc),
              createdAt: lastMsg.createdAt,
            }
          : null,
      };
    });
  }

  async getMessages(user: AuthenticatedUser, conversationId: string) {
    const conv = await this.assertConversationAccess(user, conversationId);

    // Marca como lidas mensagens da outra parte
    await this.prisma.message.updateMany({
      where: {
        conversationId,
        senderUserId: { not: user.sub },
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    return {
      conversation: {
        id: conv.id,
        category: conv.category,
        psychologistName: conv.psychologist.user.name,
        patientName: conv.patient.user.name,
        responseHoursText: conv.psychologist.responseHoursText,
      },
      messages: messages.map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        senderUserId: m.senderUserId,
        content: this.encryption.decrypt(m.contentEnc),
        readAt: m.readAt,
        createdAt: m.createdAt,
      })),
    };
  }

  async sendMessage(user: AuthenticatedUser, conversationId: string, input: SendMessageInput) {
    const conv = await this.assertConversationAccess(user, conversationId);

    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          conversationId,
          senderUserId: user.sub,
          contentEnc: this.encryption.encrypt(input.content),
        },
      }),
      this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: new Date() },
      }),
    ]);

    return {
      id: message.id,
      conversationId: conv.id,
      senderUserId: message.senderUserId,
      content: input.content,
      readAt: message.readAt,
      createdAt: message.createdAt,
    };
  }
}
