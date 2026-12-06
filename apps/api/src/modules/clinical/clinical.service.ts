import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaxRegime, UserRole } from '@prisma/client';
import {
  GenerateReceiptInput,
  SubmitIntakeFormInput,
  UpsertClinicalNoteInput,
  UpsertIntakeTemplateInput,
  UpsertTherapeuticContractInput,
} from '@psicolaria/shared';
import PDFDocument from 'pdfkit';
import { PrismaService } from '../../prisma/prisma.service';
import { EncryptionService } from '../../common/security/encryption.service';
import { AuditService } from '../../common/security/audit.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class ClinicalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  private async assertActiveRelationship(psychologistId: string, patientId: string): Promise<void> {
    const rel = await this.prisma.careRelationship.findUnique({
      where: { psychologistId_patientId: { psychologistId, patientId } },
    });
    if (!rel || rel.status !== 'ACTIVE') {
      throw new ForbiddenException('Sem vínculo terapêutico ativo com este paciente.');
    }
  }

  // =========================================================================
  // CONTRATO TERAPÊUTICO DIGITAL
  // =========================================================================

  async createContract(
    user: AuthenticatedUser,
    input: UpsertTherapeuticContractInput,
    ip?: string,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    await this.assertActiveRelationship(user.psychologistProfileId, input.patientId);

    const [latest, rel, psi] = await Promise.all([
      this.prisma.therapeuticContract.findFirst({
        where: { psychologistId: user.psychologistProfileId, patientId: input.patientId },
        orderBy: { version: 'desc' },
      }),
      this.prisma.careRelationship.findUnique({
        where: {
          psychologistId_patientId: {
            psychologistId: user.psychologistProfileId,
            patientId: input.patientId,
          },
        },
        select: { customSessionPriceCents: true, customCancellationNoticeHours: true },
      }),
      this.prisma.psychologistProfile.findUnique({
        where: { id: user.psychologistProfileId },
        select: { sessionPriceCents: true, cancellationPolicyHours: true },
      }),
    ]);

    const effectiveFee =
      input.sessionFeeCents ?? rel?.customSessionPriceCents ?? psi?.sessionPriceCents ?? 18000;
    const effectiveNotice =
      input.cancellationNoticeHours ??
      rel?.customCancellationNoticeHours ??
      psi?.cancellationPolicyHours ??
      24;

    const contract = await this.prisma.therapeuticContract.create({
      data: {
        psychologistId: user.psychologistProfileId,
        patientId: input.patientId,
        title: input.title,
        termsBody: input.termsBody,
        version: (latest?.version ?? 0) + 1,
        sessionFeeCents: effectiveFee,
        cancellationNoticeHours: effectiveNotice,
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'THERAPEUTIC_CONTRACT_SENT',
      resourceType: 'TherapeuticContract',
      resourceId: contract.id,
      ip,
    });

    return contract;
  }

  async listContracts(user: AuthenticatedUser, patientIdFilter?: string) {
    if (user.role === UserRole.PATIENT) {
      return this.prisma.therapeuticContract.findMany({
        where: { patientId: user.patientProfileId ?? '__none__' },
        orderBy: { createdAt: 'desc' },
        include: {
          psychologist: { select: { id: true, crpNumber: true, user: { select: { name: true } } } },
        },
      });
    }

    if (user.role === UserRole.PSYCHOLOGIST) {
      if (patientIdFilter) {
        await this.assertActiveRelationship(user.psychologistProfileId!, patientIdFilter);
      }
      return this.prisma.therapeuticContract.findMany({
        where: {
          psychologistId: user.psychologistProfileId ?? '__none__',
          ...(patientIdFilter ? { patientId: patientIdFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
        include: {
          patient: { select: { id: true, user: { select: { name: true } } } },
        },
      });
    }

    throw new ForbiddenException('Acesso negado.');
  }

  async acceptContract(user: AuthenticatedUser, contractId: string, ip?: string) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const contract = await this.prisma.therapeuticContract.findUnique({ where: { id: contractId } });
    if (!contract) throw new NotFoundException('Contrato não encontrado.');
    if (contract.patientId !== user.patientProfileId) {
      throw new ForbiddenException('Você só pode aceitar seus próprios contratos.');
    }

    if (contract.acceptedAt) {
      return contract;
    }

    const updated = await this.prisma.therapeuticContract.update({
      where: { id: contractId },
      data: {
        acceptedAt: new Date(),
        acceptedIpHash: this.encryption.hashIp(ip),
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PATIENT,
      action: 'THERAPEUTIC_CONTRACT_ACCEPTED',
      resourceType: 'TherapeuticContract',
      resourceId: contractId,
      ip,
    });

    return updated;
  }

  // =========================================================================
  // ACOLHIMENTO INICIAL / ANAMNESE MODULAR (CRIPTOGRAFADA AES-256-GCM)
  // =========================================================================

  async getMyIntakeTemplate(user: AuthenticatedUser) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    const prof = await this.prisma.psychologistProfile.findUnique({
      where: { id: user.psychologistProfileId },
      select: {
        intakeEnabled: true,
        intakeTitle: true,
        intakeIntroText: true,
        intakeBlocks: true,
      },
    });
    if (!prof) throw new NotFoundException('Perfil não encontrado.');
    return {
      intakeEnabled: prof.intakeEnabled,
      intakeTitle: prof.intakeTitle || 'Acolhimento Inicial',
      intakeIntroText: prof.intakeIntroText || '',
      intakeBlocks: Array.isArray(prof.intakeBlocks) ? prof.intakeBlocks : [],
    };
  }

  async upsertMyIntakeTemplate(
    user: AuthenticatedUser,
    input: UpsertIntakeTemplateInput,
    ip?: string,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    const updated = await this.prisma.psychologistProfile.update({
      where: { id: user.psychologistProfileId },
      data: {
        intakeEnabled: input.intakeEnabled,
        intakeTitle: input.intakeTitle?.trim() || 'Acolhimento Inicial',
        intakeIntroText: input.intakeIntroText?.trim() || null,
        intakeBlocks:
          input.intakeBlocks.length > 0
            ? (input.intakeBlocks as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
      },
      select: {
        intakeEnabled: true,
        intakeTitle: true,
        intakeIntroText: true,
        intakeBlocks: true,
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'INTAKE_TEMPLATE_UPDATED',
      resourceType: 'PsychologistProfile',
      resourceId: user.psychologistProfileId,
      ip,
    });

    return {
      intakeEnabled: updated.intakeEnabled,
      intakeTitle: updated.intakeTitle,
      intakeIntroText: updated.intakeIntroText,
      intakeBlocks: Array.isArray(updated.intakeBlocks) ? updated.intakeBlocks : [],
    };
  }

  async listIntakeFormsForPatient(user: AuthenticatedUser) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');

    const relations = await this.prisma.careRelationship.findMany({
      where: { patientId: user.patientProfileId, status: 'ACTIVE' },
      include: {
        psychologist: {
          select: {
            id: true,
            intakeEnabled: true,
            intakeTitle: true,
            intakeIntroText: true,
            intakeBlocks: true,
            user: { select: { name: true } },
            intakeForms: {
              where: { patientId: user.patientProfileId },
              take: 1,
            },
          },
        },
      },
    });

    return relations
      .filter((rel) => rel.psychologist.intakeEnabled || rel.psychologist.intakeForms.length > 0)
      .map((rel) => {
        const existing = rel.psychologist.intakeForms[0] || null;
        return {
          psychologistId: rel.psychologist.id,
          psychologistName: rel.psychologist.user.name,
          intakeTitle: rel.psychologist.intakeTitle || 'Questionário de Acolhimento Inicial',
          intakeIntroText: rel.psychologist.intakeIntroText || '',
          blocks: Array.isArray(rel.psychologist.intakeBlocks)
            ? rel.psychologist.intakeBlocks
            : [],
          submitted: Boolean(existing),
          submittedAt: existing?.submittedAt ?? null,
          customResponses: existing?.customResponsesEnc
            ? (JSON.parse(this.encryption.decrypt(existing.customResponsesEnc)) as Record<
                string,
                unknown
              >)
            : null,
          mainReason: existing?.mainReasonEnc
            ? this.encryption.decryptNullable(existing.mainReasonEnc)
            : null,
        };
      });
  }

  async submitIntakeForm(user: AuthenticatedUser, input: SubmitIntakeFormInput, ip?: string) {
    if (!user.patientProfileId) throw new ForbiddenException('Somente pacientes.');
    await this.assertActiveRelationship(input.psychologistId, user.patientProfileId);

    const psi = await this.prisma.psychologistProfile.findUnique({
      where: { id: input.psychologistId },
      select: { intakeBlocks: true },
    });

    const blocksSnapshot =
      psi && Array.isArray(psi.intakeBlocks)
        ? (psi.intakeBlocks as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;
    const customResponsesEnc = input.customResponses
      ? this.encryption.encrypt(JSON.stringify(input.customResponses))
      : null;

    const saved = await this.prisma.intakeForm.upsert({
      where: {
        psychologistId_patientId: {
          psychologistId: input.psychologistId,
          patientId: user.patientProfileId,
        },
      },
      create: {
        psychologistId: input.psychologistId,
        patientId: user.patientProfileId,
        mainReasonEnc: this.encryption.encryptNullable(input.mainReason),
        previousTherapyEnc: this.encryption.encryptNullable(input.previousTherapy),
        currentMedicationsEnc: this.encryption.encryptNullable(input.currentMedications),
        sleepAndRoutineEnc: this.encryption.encryptNullable(input.sleepAndRoutine),
        expectationsEnc: this.encryption.encryptNullable(input.expectations),
        customResponsesEnc,
        blocksSnapshot,
      },
      update: {
        mainReasonEnc: this.encryption.encryptNullable(input.mainReason),
        previousTherapyEnc: this.encryption.encryptNullable(input.previousTherapy),
        currentMedicationsEnc: this.encryption.encryptNullable(input.currentMedications),
        sleepAndRoutineEnc: this.encryption.encryptNullable(input.sleepAndRoutine),
        expectationsEnc: this.encryption.encryptNullable(input.expectations),
        customResponsesEnc,
        blocksSnapshot,
        submittedAt: new Date(),
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PATIENT,
      action: 'INTAKE_FORM_SUBMITTED',
      resourceType: 'IntakeForm',
      resourceId: saved.id,
      ip,
    });

    return {
      id: saved.id,
      psychologistId: saved.psychologistId,
      submittedAt: saved.submittedAt,
    };
  }

  async getIntakeFormForPsychologist(
    user: AuthenticatedUser,
    patientId: string,
    ip?: string,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Somente psicólogos.');
    await this.assertActiveRelationship(user.psychologistProfileId, patientId);

    const form = await this.prisma.intakeForm.findUnique({
      where: {
        psychologistId_patientId: {
          psychologistId: user.psychologistProfileId,
          patientId,
        },
      },
    });
    if (!form) return null;

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'INTAKE_FORM_ACCESSED',
      resourceType: 'IntakeForm',
      resourceId: form.id,
      ip,
    });

    return {
      id: form.id,
      mainReason: this.encryption.decryptNullable(form.mainReasonEnc),
      previousTherapy: this.encryption.decryptNullable(form.previousTherapyEnc),
      currentMedications: this.encryption.decryptNullable(form.currentMedicationsEnc),
      sleepAndRoutine: this.encryption.decryptNullable(form.sleepAndRoutineEnc),
      expectations: this.encryption.decryptNullable(form.expectationsEnc),
      blocksSnapshot: Array.isArray(form.blocksSnapshot) ? form.blocksSnapshot : [],
      customResponses: form.customResponsesEnc
        ? (JSON.parse(this.encryption.decrypt(form.customResponsesEnc)) as Record<string, unknown>)
        : null,
      submittedAt: form.submittedAt,
    };
  }

  // =========================================================================
  // NOTAS PRIVADAS DA SESSÃO (ESTRITAMENTE PRIVADAS AO PSICÓLOGO — CFP 01/2009)
  // =========================================================================

  async upsertClinicalNote(
    user: AuthenticatedUser,
    input: UpsertClinicalNoteInput,
    ip?: string,
  ) {
    if (user.role !== UserRole.PSYCHOLOGIST || !user.psychologistProfileId) {
      throw new ForbiddenException('Notas clínicas são estritamente privadas ao psicólogo.');
    }

    const session = await this.prisma.therapySession.findUnique({
      where: { id: input.sessionId },
    });
    if (!session) throw new NotFoundException('Sessão não encontrada.');
    if (session.psychologistId !== user.psychologistProfileId) {
      throw new ForbiddenException('Você só pode registrar evolução das suas próprias sessões.');
    }

    // Resolução CFP nº 01/2009: retenção mínima obrigatória de 5 anos
    const retentionUntil = new Date();
    retentionUntil.setFullYear(retentionUntil.getFullYear() + 5);

    const saved = await this.prisma.clinicalNote.upsert({
      where: { sessionId: input.sessionId },
      create: {
        sessionId: input.sessionId,
        psychologistId: user.psychologistProfileId,
        patientId: session.patientId,
        subjectiveEnc: this.encryption.encrypt(input.subjective),
        interventionsEnc: this.encryption.encryptNullable(input.interventions),
        nextStepsEnc: this.encryption.encryptNullable(input.nextSteps),
        retentionUntil,
      },
      update: {
        subjectiveEnc: this.encryption.encrypt(input.subjective),
        interventionsEnc: this.encryption.encryptNullable(input.interventions),
        nextStepsEnc: this.encryption.encryptNullable(input.nextSteps),
        retentionUntil,
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'CLINICAL_NOTE_SAVED',
      resourceType: 'ClinicalNote',
      resourceId: saved.id,
      ip,
    });

    return {
      id: saved.id,
      sessionId: saved.sessionId,
      patientId: saved.patientId,
      subjective: input.subjective,
      interventions: input.interventions ?? null,
      nextSteps: input.nextSteps ?? null,
      retentionUntil: saved.retentionUntil,
      updatedAt: saved.updatedAt,
    };
  }

  async getClinicalNoteBySession(user: AuthenticatedUser, sessionId: string, ip?: string) {
    if (user.role !== UserRole.PSYCHOLOGIST || !user.psychologistProfileId) {
      throw new ForbiddenException('Notas clínicas são estritamente privadas ao psicólogo.');
    }

    const note = await this.prisma.clinicalNote.findUnique({ where: { sessionId } });
    if (!note) return null;
    if (note.psychologistId !== user.psychologistProfileId) {
      throw new ForbiddenException('Acesso negado a evolução clínica de outro profissional.');
    }

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'CLINICAL_NOTE_ACCESSED',
      resourceType: 'ClinicalNote',
      resourceId: note.id,
      ip,
    });

    return {
      id: note.id,
      sessionId: note.sessionId,
      patientId: note.patientId,
      subjective: this.encryption.decrypt(note.subjectiveEnc),
      interventions: this.encryption.decryptNullable(note.interventionsEnc),
      nextSteps: this.encryption.decryptNullable(note.nextStepsEnc),
      retentionUntil: note.retentionUntil,
      updatedAt: note.updatedAt,
    };
  }

  async listClinicalNotesByPatient(user: AuthenticatedUser, patientId: string, ip?: string) {
    if (user.role !== UserRole.PSYCHOLOGIST || !user.psychologistProfileId) {
      throw new ForbiddenException('Notas clínicas são estritamente privadas ao psicólogo.');
    }
    await this.assertActiveRelationship(user.psychologistProfileId, patientId);

    const notes = await this.prisma.clinicalNote.findMany({
      where: { psychologistId: user.psychologistProfileId, patientId },
      orderBy: { createdAt: 'desc' },
      include: { session: { select: { startsAt: true, modality: true } } },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'CLINICAL_NOTES_PATIENT_ACCESSED',
      resourceType: 'PatientProfile',
      resourceId: patientId,
      ip,
    });

    return notes.map((n) => ({
      id: n.id,
      sessionId: n.sessionId,
      sessionStartsAt: n.session.startsAt,
      subjective: this.encryption.decrypt(n.subjectiveEnc),
      interventions: this.encryption.decryptNullable(n.interventionsEnc),
      nextSteps: this.encryption.decryptNullable(n.nextStepsEnc),
      retentionUntil: n.retentionUntil,
      updatedAt: n.updatedAt,
    }));
  }

  // =========================================================================
  // MODELO FISCAL AUTOMÁTICO (RECIBO PDF + RECEITA SAÚDE PF + ADAPTER NFS-e PJ)
  // =========================================================================

  async generateFiscalReceipt(
    user: AuthenticatedUser,
    input: GenerateReceiptInput,
    ip?: string,
  ) {
    if (user.role !== UserRole.PSYCHOLOGIST || !user.psychologistProfileId) {
      throw new ForbiddenException('Somente psicólogos podem emitir recibos/notas.');
    }

    const session = await this.prisma.therapySession.findUnique({
      where: { id: input.sessionId },
      include: {
        psychologist: { include: { user: { select: { name: true } } } },
        patient: { include: { user: { select: { name: true } } } },
        fiscalReceipt: true,
      },
    });
    if (!session) throw new NotFoundException('Sessão não encontrada.');
    if (session.psychologistId !== user.psychologistProfileId) {
      throw new ForbiddenException('Você só pode emitir recibo das suas próprias sessões.');
    }

    if (session.fiscalReceipt) {
      return this.serializeReceipt(session.fiscalReceipt);
    }

    const taxRegime = input.taxRegime ?? session.psychologist.taxRegime;
    const year = new Date().getFullYear();
    const randomSuffix = this.encryption
      .generateSecureToken(4)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    const receiptNumber = `PSI-${year}-${randomSuffix}`;

    const payerCpfPlain =
      input.payerCpf !== undefined
        ? input.payerCpf || null
        : this.encryption.decryptNullable(session.patient.cpfForReceiptsEnc);

    const sessionDatePt = session.startsAt.toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
    });
    const modalityPt = session.modality === 'ONLINE' ? 'Online' : 'Presencial';
    const rawDescTemplate =
      input.serviceDescription ||
      session.psychologist.defaultReceiptDescription ||
      `Sessão de Psicoterapia Individual (${session.durationMinutes} min, ${modalityPt}) realizada em ${sessionDatePt}`;

    const serviceDescription = rawDescTemplate
      .replace(/\{\{DURACAO\}\}/g, `${session.durationMinutes} min`)
      .replace(/\{\{DATA\}\}/g, sessionDatePt)
      .replace(/\{\{MODALIDADE\}\}/g, modalityPt);

    const receipt = await this.prisma.fiscalReceipt.create({
      data: {
        sessionId: session.id,
        psychologistId: session.psychologistId,
        patientId: session.patientId,
        receiptNumber,
        taxRegime,
        issuerName: session.psychologist.clinicLegalName || session.psychologist.user.name,
        issuerCrp: session.psychologist.crpNumber,
        issuerDocEnc: session.psychologist.cnpjOrCpfEnc,
        issuerAddress: session.psychologist.clinicAddress ?? null,
        accentColor: session.psychologist.receiptAccentColor || '#2D4A3E',
        payerName: input.payerName || session.patient.user.name,
        payerCpfEnc: this.encryption.encryptNullable(payerCpfPlain),
        serviceDescription,
        footerNotes:
          input.footerNotes !== undefined
            ? input.footerNotes || null
            : session.psychologist.receiptFooterNotes ?? null,
        amountCents: input.amountCents !== undefined ? input.amountCents : session.priceCents,
        externalStatus:
          taxRegime === TaxRegime.PJ_NFSE ? 'NFSE_ADAPTER_READY' : 'READY_FOR_RECEITA_SAUDE',
      },
    });

    await this.audit.log({
      actorUserId: user.sub,
      actorRole: UserRole.PSYCHOLOGIST,
      action: 'FISCAL_RECEIPT_ISSUED',
      resourceType: 'FiscalReceipt',
      resourceId: receipt.id,
      ip,
      metadata: { taxRegime },
    });

    return this.serializeReceipt(receipt);
  }

  async listReceipts(user: AuthenticatedUser) {
    const where =
      user.role === UserRole.PSYCHOLOGIST
        ? { psychologistId: user.psychologistProfileId ?? '__none__' }
        : user.role === UserRole.PATIENT
          ? { patientId: user.patientProfileId ?? '__none__' }
          : { id: '__forbidden__' };

    const receipts = await this.prisma.fiscalReceipt.findMany({
      where,
      orderBy: { issuedAt: 'desc' },
      include: { session: { select: { startsAt: true, durationMinutes: true, modality: true } } },
    });

    return receipts.map((r) => ({
      ...this.serializeReceipt(r),
      sessionStartsAt: r.session.startsAt,
    }));
  }

  private serializeReceipt(r: {
    id: string;
    sessionId: string;
    patientId: string;
    receiptNumber: string;
    taxRegime: TaxRegime;
    issuerName: string;
    issuerCrp: string | null;
    issuerDocEnc: string | null;
    payerName: string;
    payerCpfEnc: string | null;
    serviceDescription: string;
    amountCents: number;
    issuedAt: Date;
    externalStatus: string;
  }) {
    const payerCpf = this.encryption.decryptNullable(r.payerCpfEnc);
    const issuerDoc = this.encryption.decryptNullable(r.issuerDocEnc);
    return {
      id: r.id,
      sessionId: r.sessionId,
      patientId: r.patientId,
      receiptNumber: r.receiptNumber,
      taxRegime: r.taxRegime,
      issuerName: r.issuerName,
      issuerCrp: r.issuerCrp,
      issuerDocMasked: issuerDoc ? `***.***.***-${issuerDoc.slice(-2)}` : null,
      payerName: r.payerName,
      payerCpfMasked: payerCpf ? `***.***.***-${payerCpf.slice(-2)}` : null,
      serviceDescription: r.serviceDescription,
      amountCents: r.amountCents,
      issuedAt: r.issuedAt,
      externalStatus: r.externalStatus,
      receitaSaudeMirror:
        r.taxRegime === TaxRegime.PF_RECEITA_SAUDE
          ? {
              valorReais: (r.amountCents / 100).toFixed(2),
              dataEmissao: r.issuedAt.toISOString().slice(0, 10),
              crpProfissional: r.issuerCrp,
              beneficiario: r.payerName,
              cpfPagadorInformado: Boolean(payerCpf),
            }
          : null,
    };
  }

  async generateReceiptPdfBuffer(user: AuthenticatedUser, receiptId: string): Promise<Buffer> {
    const receipt = await this.prisma.fiscalReceipt.findUnique({
      where: { id: receiptId },
      include: { session: true },
    });
    if (!receipt) throw new NotFoundException('Recibo não encontrado.');

    const isAllowed =
      (user.role === UserRole.PSYCHOLOGIST &&
        receipt.psychologistId === user.psychologistProfileId) ||
      (user.role === UserRole.PATIENT && receipt.patientId === user.patientProfileId);

    if (!isAllowed) {
      throw new ForbiddenException('Acesso negado ao documento fiscal.');
    }

    const payerCpf = this.encryption.decryptNullable(receipt.payerCpfEnc);
    const issuerDoc = this.encryption.decryptNullable(receipt.issuerDocEnc);
    const amountFormatted = (receipt.amountCents / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });

    const accent = receipt.accentColor || '#2D4A3E';

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50, size: 'A4' });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Faixa superior estilizada com a cor escolhida pelo psicólogo
      doc.rect(0, 0, doc.page.width, 10).fill(accent);

      doc.moveDown(0.5);
      doc.fontSize(20).fillColor(accent).text(receipt.issuerName, { align: 'left' });
      doc
        .fontSize(10)
        .fillColor('#555555')
        .text('Recibo de Atendimento Psicológico & Declaração de Comparecimento — via Psicolaria');
      if (receipt.issuerAddress) {
        doc.fontSize(9).fillColor('#666666').text(receipt.issuerAddress);
      }
      doc.moveDown(1.2);

      doc.fontSize(11).fillColor('#111111').text(`Número do Documento: ${receipt.receiptNumber}`);
      doc.text(
        `Data de Emissão: ${receipt.issuedAt.toLocaleDateString('pt-BR', {
          timeZone: 'America/Sao_Paulo',
        })}`,
      );
      doc.text(
        `Regime Fiscal: ${
          receipt.taxRegime === TaxRegime.PJ_NFSE
            ? 'Pessoa Jurídica (Pronto para NFS-e)'
            : 'Pessoa Física (Espelho Receita Saúde)'
        }`,
      );
      doc.moveDown(1);

      doc.fontSize(13).fillColor(accent).text('Prestador de Serviço (Psicólogo)');
      doc.fontSize(11).fillColor('#222222').text(`Nome / Razão Social: ${receipt.issuerName}`);
      if (receipt.issuerCrp) doc.text(`Registro Profissional (CRP): ${receipt.issuerCrp}`);
      if (issuerDoc) doc.text(`CPF/CNPJ: ${issuerDoc}`);
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor(accent).text('Tomador / Pagador');
      doc.fontSize(11).fillColor('#222222').text(`Nome: ${receipt.payerName}`);
      if (payerCpf) doc.text(`CPF: ${payerCpf}`);
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor(accent).text('Detalhamento do Atendimento');
      doc.fontSize(11).fillColor('#222222').text(receipt.serviceDescription);
      doc.moveDown(0.4);
      doc.fontSize(12).fillColor(accent).text(`Valor dos Honorários: ${amountFormatted}`);
      doc.moveDown(1.2);

      if (receipt.footerNotes) {
        doc.fontSize(10).fillColor('#333333').text('Observações:', { underline: true });
        doc.moveDown(0.2);
        doc.fontSize(10).fillColor('#444444').text(receipt.footerNotes);
        doc.moveDown(1.4);
      }

      doc.moveDown(1.5);
      doc.fontSize(10).fillColor('#222222').text('__________________________________________');
      doc.text(
        `${receipt.issuerName}${receipt.issuerCrp ? ` • CRP ${receipt.issuerCrp}` : ''}`,
      );
      doc.moveDown(1);

      doc
        .fontSize(8.5)
        .fillColor('#666666')
        .text(
          'Documento emitido eletronicamente pela plataforma Psicolaria para fins de reembolso de convênio médico e organização fiscal (Receita Saúde / NFS-e).',
        );

      doc.end();
    });
  }
}
