import { Injectable } from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from './encryption.service';

export interface AuditEventInput {
  actorUserId?: string | null;
  actorRole?: UserRole | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  ip?: string;
  /** Somente metadados técnicos não-PII (nunca incluir conteúdo clínico, CPF ou tokens). */
  metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
  ) {}

  async log(event: AuditEventInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: event.actorUserId ?? null,
          actorRole: event.actorRole ?? null,
          action: event.action,
          resourceType: event.resourceType,
          resourceId: event.resourceId ?? null,
          ipHash: this.encryption.hashIp(event.ip),
          metadataJson: event.metadata ?? undefined,
        },
      });
    } catch {
      // Falha de auditoria nunca deve derrubar fluxo principal nem vazar dados sensíveis em log.
    }
  }
}
