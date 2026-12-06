import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Psicolaria Security & Domain E2E Suite', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const uniqueSuffix = Date.now().toString();
  const patientEmail = `sec-patient-${uniqueSuffix}@psicolaria.test`;
  let patientToken: string;
  let patientRefresh: string;
  let marianaToken: string;
  let draAnaToken: string;
  let drLucasToken: string;
  let adminToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    await app.init();

    prisma = app.get(PrismaService);

    // Login nas contas seeded
    const [marianaRes, draAnaRes, drLucasRes, adminRes] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'mariana@paciente.com', password: 'Paciente@123' }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'ana.mendes@psicolaria.com.br', password: 'Psicologo@123' }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'lucas.ferraz@psicolaria.com.br', password: 'Psicologo@123' }),
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'admin@psicolaria.com.br', password: 'Admin@1234' }),
    ]);

    expect(marianaRes.status).toBe(200);
    expect(draAnaRes.status).toBe(200);
    expect(drLucasRes.status).toBe(200);
    expect(adminRes.status).toBe(200);

    marianaToken = marianaRes.body.accessToken;
    draAnaToken = draAnaRes.body.accessToken;
    drLucasToken = drLucasRes.body.accessToken;
    adminToken = adminRes.body.accessToken;
  });

  afterAll(async () => {
    // Limpa usuário temporário criado pelo teste
    await prisma.user.deleteMany({ where: { email: patientEmail } });
    await app.close();
  });

  it('1. Deny-by-Default: bloqueia rotas protegidas sem JWT (401)', async () => {
    const res1 = await request(app.getHttpServer()).get('/api/v1/auth/me');
    const res2 = await request(app.getHttpServer()).get('/api/v1/aftercare/tasks');
    const res3 = await request(app.getHttpServer()).get('/api/v1/scheduling/sessions');
    const res4 = await request(app.getHttpServer()).get('/api/v1/profiles/admin/crp-queue');

    expect(res1.status).toBe(401);
    expect(res2.status).toBe(401);
    expect(res3.status).toBe(401);
    expect(res4.status).toBe(401);
  });

  it('2. Cadastro tradicional (sem Google): exige nome, email, data de nascimento, senha forte e bloqueia role ADMIN / mass assignment', async () => {
    // Tenta escalar privilégio para ADMIN
    const adminAttempt = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Hacker',
        email: `evil-${uniqueSuffix}@psicolaria.test`,
        birthDate: '1995-05-10',
        password: 'StrongPassword@123',
        role: 'ADMIN',
        acceptedTerms: true,
      });
    expect(adminAttempt.status).toBe(400);

    // Tenta campo extra indevido (mass assignment)
    const extraFieldAttempt = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Extra',
        email: `extra-${uniqueSuffix}@psicolaria.test`,
        birthDate: '1995-05-10',
        password: 'StrongPassword@123',
        role: 'PATIENT',
        acceptedTerms: true,
        isActive: false,
      });
    expect(extraFieldAttempt.status).toBe(400);

    // Cadastro tradicional válido
    const validRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Paciente Teste Segurança',
        email: patientEmail,
        birthDate: '1998-08-20',
        password: 'StrongPassword@123',
        role: 'PATIENT',
        acceptedTerms: true,
      });

    expect(validRes.status).toBe(201);
    expect(validRes.body.accessToken).toBeDefined();
    expect(validRes.body.refreshToken).toBeDefined();
    expect(validRes.body.user.birthDate).toBe('1998-08-20');
    patientToken = validRes.body.accessToken;
    patientRefresh = validRes.body.refreshToken;
  });

  it('3. Rotação de Refresh Token + Detecção de Reuso revoga família inteira (401)', async () => {
    // 1a rotação válida
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: patientRefresh });
    expect(rotated.status).toBe(200);
    const secondRefresh = rotated.body.refreshToken as string;
    expect(secondRefresh).not.toBe(patientRefresh);

    // Replay do refresh token antigo (simulando roubo) -> deve retornar 401 e revogar a família toda!
    const replay = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: patientRefresh });
    expect(replay.status).toBe(401);

    // Até o segundo refresh da mesma família agora deve estar revogado!
    const revokedFamily = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: secondRefresh });
    expect(revokedFamily.status).toBe(401);
  });

  it('4. Segregação estrita RBAC + ABAC (Anti-IDOR): paciente nunca acessa notas clínicas nem dados de outro paciente', async () => {
    const marianaTasks = await request(app.getHttpServer())
      .get('/api/v1/aftercare/tasks')
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(marianaTasks.status).toBe(200);
    expect(marianaTasks.body.length).toBeGreaterThan(0);
    const targetTaskId = marianaTasks.body[0].id as string;

    // Outro paciente tenta alterar tarefa da Mariana -> 403 Forbidden
    const idorTask = await request(app.getHttpServer())
      .patch(`/api/v1/aftercare/tasks/${targetTaskId}/progress`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ status: 'COMPLETED', patientReflection: 'Tentativa IDOR' });
    expect(idorTask.status).toBe(403);

    // Outro paciente tenta ler mensagens da conversa da Mariana -> 403 Forbidden
    const marianaConvs = await request(app.getHttpServer())
      .get('/api/v1/messaging/conversations')
      .set('Authorization', `Bearer ${marianaToken}`);
    const convId = marianaConvs.body[0].id as string;
    const idorChat = await request(app.getHttpServer())
      .get(`/api/v1/messaging/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(idorChat.status).toBe(403);

    // Mariana (paciente) tenta acessar sua própria nota clínica privada -> 403 Forbidden (estritamente privada ao psicólogo!)
    const marianaSessions = await request(app.getHttpServer())
      .get('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`);
    const sessionId = marianaSessions.body[0].id as string;

    const patientNoteAttempt = await request(app.getHttpServer())
      .get(`/api/v1/clinical/notes/session/${sessionId}`)
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(patientNoteAttempt.status).toBe(403);

    // Dr. Lucas (outro psicólogo sem vínculo com Mariana) tenta ler nota clínica da Dra. Ana -> 403 Forbidden
    const otherPsychNoteAttempt = await request(app.getHttpServer())
      .get(`/api/v1/clinical/notes/session/${sessionId}`)
      .set('Authorization', `Bearer ${drLucasToken}`);
    expect(otherPsychNoteAttempt.status).toBe(403);

    // Dra. Ana (dona da sessão) consegue acessar normalmente -> 200 OK
    const ownerNote = await request(app.getHttpServer())
      .get(`/api/v1/clinical/notes/session/${sessionId}`)
      .set('Authorization', `Bearer ${draAnaToken}`);
    expect(ownerNote.status).toBe(200);
    expect(ownerNote.body.subjective).toContain('sobrecarga');

    // Psicólogo não pode acessar fila Admin de CRP -> 403 Forbidden
    const nonAdminAttempt = await request(app.getHttpServer())
      .get('/api/v1/profiles/admin/crp-queue')
      .set('Authorization', `Bearer ${draAnaToken}`);
    expect(nonAdminAttempt.status).toBe(403);

    // Admin acessa fila CRP e logs de auditoria -> 200 OK
    const adminQueue = await request(app.getHttpServer())
      .get('/api/v1/profiles/admin/crp-queue')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminQueue.status).toBe(200);
  });

  it('5. Criptografia AES-256-GCM em repouso: dados clínicos e mensagens não ficam em texto plano no PostgreSQL', async () => {
    const rawNote = await prisma.clinicalNote.findFirst();
    expect(rawNote).toBeTruthy();
    expect(rawNote!.subjectiveEnc).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    expect(rawNote!.subjectiveEnc).not.toContain('sobrecarga');

    const rawMessage = await prisma.message.findFirst();
    expect(rawMessage).toBeTruthy();
    expect(rawMessage!.contentEnc).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    expect(rawMessage!.contentEnc).not.toContain('Mariana');
  });

  const nextFutureWeekdayUtc = (minDaysAhead: number, utcHour = 14) => {
    const d = new Date(Date.now() + minDaysAhead * 24 * 60 * 60 * 1000);
    d.setUTCHours(utcHour, 0, 0, 0);
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return d;
  };

  const nextFutureSundayUtc = (minDaysAhead: number, utcHour = 14) => {
    const d = new Date(Date.now() + minDaysAhead * 24 * 60 * 60 * 1000);
    d.setUTCHours(utcHour, 0, 0, 0);
    while (d.getUTCDay() !== 0) {
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return d;
  };

  it('6. Proteção contra conflito de horário (duplo agendamento) + Recibo Fiscal PDF segregado', async () => {
    // Busca psicólogos verificados públicos (não deve listar psicólogo com CRP PENDING)
    const searchRes = await request(app.getHttpServer()).get('/api/v1/profiles/psychologists');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items.every((p: { crpStatus: string }) => p.crpStatus === 'VERIFIED')).toBe(true);
    const draAnaId = searchRes.body.items.find(
      (p: { slug: string }) => p.slug === 'dra-ana-clara-mendes',
    ).id as string;

    // Escolhe dia útil futuro limpo (11:00 BRT = 14:00 UTC) para testar conflito
    const futureSlot = nextFutureWeekdayUtc(10, 14);
    await prisma.therapySession.deleteMany({
      where: { psychologistId: draAnaId, startsAt: futureSlot },
    });

    const firstBooking = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        psychologistId: draAnaId,
        startsAt: futureSlot.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(firstBooking.status).toBe(201);

    // Segundo paciente tenta agendar exatamente o mesmo horário -> 409 Conflict!
    const doubleBooking = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAnaId,
        startsAt: futureSlot.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(doubleBooking.status).toBe(409);

    // Recibo Fiscal PDF: Mariana baixa o próprio recibo (200 %PDF), outro paciente toma 403
    const receiptsRes = await request(app.getHttpServer())
      .get('/api/v1/clinical/receipts')
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(receiptsRes.status).toBe(200);
    const receiptId = receiptsRes.body[0].id as string;

    const ownerPdf = await request(app.getHttpServer())
      .get(`/api/v1/clinical/receipts/${receiptId}/pdf`)
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(ownerPdf.status).toBe(200);
    expect(ownerPdf.headers['content-type']).toContain('application/pdf');

    const idorPdf = await request(app.getHttpServer())
      .get(`/api/v1/clinical/receipts/${receiptId}/pdf`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(idorPdf.status).toBe(403);
  });

  it('7. Combinados por paciente, validação de modalidade e favoritos persistentes', async () => {
    const draAnaPatientsRes = await request(app.getHttpServer())
      .get('/api/v1/profiles/psychologist/patients')
      .set('Authorization', `Bearer ${draAnaToken}`);
    expect(draAnaPatientsRes.status).toBe(200);
    const marianaCard = draAnaPatientsRes.body.find(
      (p: { email: string }) => p.email === 'mariana@paciente.com',
    );
    expect(marianaCard).toBeDefined();
    const marianaPatientId = marianaCard.patientId as string;

    // Dr. Lucas não tem vínculo ativo com Mariana -> 403 Forbidden
    const unauthorizedSettings = await request(app.getHttpServer())
      .patch(`/api/v1/profiles/psychologist/patients/${marianaPatientId}/care-settings`)
      .set('Authorization', `Bearer ${drLucasToken}`)
      .send({ customSessionPriceCents: 12000 });
    expect(unauthorizedSettings.status).toBe(403);

    // Dra. Ana define valor social (R$ 135,00) e duração de 60 min para Mariana
    const customSettingsRes = await request(app.getHttpServer())
      .patch(`/api/v1/profiles/psychologist/patients/${marianaPatientId}/care-settings`)
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        customSessionPriceCents: 13500,
        customSessionDurationMinutes: 60,
        customCancellationNoticeHours: 12,
        billingNotes: 'Valor social combinado E2E',
      });
    expect(customSettingsRes.status).toBe(200);
    expect(customSettingsRes.body.customSessionPriceCents).toBe(13500);

    // Mariana agenda com Dra. Ana e a API aplica automaticamente R$ 135,00 e 60 min
    const searchRes = await request(app.getHttpServer()).get('/api/v1/profiles/psychologists');
    const draAna = searchRes.body.items.find(
      (p: { slug: string }) => p.slug === 'dra-ana-clara-mendes',
    );
    const drLucas = searchRes.body.items.find(
      (p: { slug: string }) => p.slug === 'dr-lucas-ferraz',
    );
    expect(draAna).toBeDefined();
    expect(drLucas).toBeDefined();

    const customSlot = nextFutureWeekdayUtc(18, 15);
    await prisma.therapySession.deleteMany({
      where: { psychologistId: draAna.id, startsAt: customSlot },
    });

    const customBookingRes = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        startsAt: customSlot.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(customBookingRes.status).toBe(201);
    const bookedSession = customBookingRes.body.sessions[0];
    expect(bookedSession.priceCents).toBe(13500);
    expect(bookedSession.durationMinutes).toBe(60);

    // Tentativa de agendar PRESENCIAL com psicólogo que só atende ONLINE -> 400 Bad Request
    const onlineOnlyPsi = await prisma.psychologistProfile.findFirst({
      where: { crpStatus: 'VERIFIED', modalities: { equals: ['ONLINE'] } },
    });
    if (onlineOnlyPsi) {
      const invalidModSlot = nextFutureWeekdayUtc(19, 16);
      const badModRes = await request(app.getHttpServer())
        .post('/api/v1/scheduling/sessions')
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({
          psychologistId: onlineOnlyPsi.id,
          startsAt: invalidModSlot.toISOString(),
          modality: 'IN_PERSON',
          sessionType: 'REGULAR',
          recurringWeeks: 1,
        });
      expect(badModRes.status).toBe(400);
    }

    // Favoritos persistentes do paciente
    const addFav = await request(app.getHttpServer())
      .post(`/api/v1/profiles/patient/favorites/${drLucas.id}`)
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(addFav.status).toBe(201);
    expect(addFav.body.favorited).toBe(true);

    const listFav = await request(app.getHttpServer())
      .get('/api/v1/profiles/patient/favorites')
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(listFav.status).toBe(200);
    expect(listFav.body.psychologistIds).toContain(drLucas.id);

    const delFav = await request(app.getHttpServer())
      .delete(`/api/v1/profiles/patient/favorites/${drLucas.id}`)
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(delFav.status).toBe(200);
    expect(delFav.body.favorited).toBe(false);

    const listFavAfter = await request(app.getHttpServer())
      .get('/api/v1/profiles/patient/favorites')
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(listFavAfter.body.psychologistIds).not.toContain(drLucas.id);

    // Limpeza: remove sessão de teste e restaura combinados para padrão
    await prisma.therapySession.delete({ where: { id: bookedSession.id } });
    await request(app.getHttpServer())
      .patch(`/api/v1/profiles/psychologist/patients/${marianaPatientId}/care-settings`)
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        customSessionPriceCents: null,
        customSessionDurationMinutes: null,
        customCancellationNoticeHours: null,
        billingNotes: null,
      });
  });

  it('8. Aftercare contínuo criptografado, Resumo Pré-Sessão e Acolhimento Inicial Modular', async () => {
    const draAnaPatientsRes = await request(app.getHttpServer())
      .get('/api/v1/profiles/psychologist/patients')
      .set('Authorization', `Bearer ${draAnaToken}`);
    const marianaPatientId = draAnaPatientsRes.body.find(
      (p: { email: string }) => p.email === 'mariana@paciente.com',
    ).patientId as string;

    // 1) Cria atividade contínua com bloco modular
    const taskRes = await request(app.getHttpServer())
      .post('/api/v1/aftercare/tasks')
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        patientId: marianaPatientId,
        title: 'Registro Contínuo E2E',
        description: 'Anote sempre que perceber tensão no trabalho.',
        category: 'REFLECTION',
        customCategoryLabel: 'Observação Livre',
        allowMultipleEntries: true,
        customBlocks: [
          { id: 'blk_nota', type: 'OPEN_TEXT', label: 'O que disparou o incômodo?' },
          { id: 'blk_nivel', type: 'SCALE', label: 'Intensidade', min: 0, max: 10 },
        ],
      });
    expect(taskRes.status).toBe(201);
    const createdTaskId = taskRes.body.id as string;
    expect(taskRes.body.allowMultipleEntries).toBe(true);

    // Mariana registra uma entrada datada na tarefa contínua
    const secretEntryText = 'Segredo-Clinico-Continuo-E2E';
    const entryRes = await request(app.getHttpServer())
      .post(`/api/v1/aftercare/tasks/${createdTaskId}/entries`)
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        responses: { blk_nota: secretEntryText, blk_nivel: 7 },
        reflection: 'Consegui respirar antes de responder.',
        difficultyRating: 3,
      });
    expect(entryRes.status).toBe(201);
    const createdEntryId = entryRes.body.id as string;

    // Verifica criptografia AES-256-GCM em repouso no banco
    const rawEntry = await prisma.aftercareTaskEntry.findUnique({ where: { id: createdEntryId } });
    expect(rawEntry).toBeTruthy();
    expect(rawEntry!.responsesEnc).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    expect(rawEntry!.responsesEnc).not.toContain(secretEntryText);

    // 2) Resumo Pré-Sessão: Dra. Ana acessa (200), Dr. Lucas sem vínculo toma 403
    const briefDenied = await request(app.getHttpServer())
      .get(`/api/v1/aftercare/pre-session-brief/${marianaPatientId}`)
      .set('Authorization', `Bearer ${drLucasToken}`);
    expect(briefDenied.status).toBe(403);

    const briefOk = await request(app.getHttpServer())
      .get(`/api/v1/aftercare/pre-session-brief/${marianaPatientId}`)
      .set('Authorization', `Bearer ${draAnaToken}`);
    expect(briefOk.status).toBe(200);
    expect(briefOk.body.patientName).toContain('Mariana');
    expect(
      briefOk.body.aftercareSummary.recentTasks.some((t: { id: string }) => t.id === createdTaskId),
    ).toBe(true);
    expect(briefOk.body.aftercareSummary.totalContinuousEntries).toBeGreaterThanOrEqual(1);

    // 3) Acolhimento Inicial Modular
    const intakeTemplateRes = await request(app.getHttpServer())
      .put('/api/v1/clinical/intake-template/me')
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        intakeEnabled: true,
        intakeTitle: 'Chegada Autoral E2E',
        intakeIntroText: 'Responda no seu ritmo antes do primeiro encontro.',
        intakeBlocks: [
          { id: 'in_1', type: 'OPEN_TEXT', label: 'O que trouxe você aqui?' },
          { id: 'in_2', type: 'SCALE', label: 'Nível de cansaço atual', min: 0, max: 10 },
        ],
      });
    expect(intakeTemplateRes.status).toBe(200);
    expect(intakeTemplateRes.body.intakeEnabled).toBe(true);

    // Mariana vê o questionário pendente e envia respostas
    const pendingRes = await request(app.getHttpServer())
      .get('/api/v1/clinical/intake/pending')
      .set('Authorization', `Bearer ${marianaToken}`);
    expect(pendingRes.status).toBe(200);
    const draAnaPending = pendingRes.body.find(
      (item: { intakeTitle: string }) => item.intakeTitle === 'Chegada Autoral E2E',
    );
    expect(draAnaPending).toBeDefined();

    const secretIntakeText = 'Motivo-Sigiloso-Acolhimento-E2E';
    const submitIntakeRes = await request(app.getHttpServer())
      .post('/api/v1/clinical/intake')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAnaPending.psychologistId,
        customResponses: { in_1: secretIntakeText, in_2: 8 },
      });
    expect(submitIntakeRes.status).toBe(201);

    // Verifica criptografia no banco e leitura descriptografada pela Dra. Ana
    const rawIntake = await prisma.intakeForm.findUnique({
      where: {
        psychologistId_patientId: {
          psychologistId: draAnaPending.psychologistId,
          patientId: marianaPatientId,
        },
      },
    });
    expect(rawIntake?.customResponsesEnc).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    expect(rawIntake?.customResponsesEnc).not.toContain(secretIntakeText);

    const readIntakeRes = await request(app.getHttpServer())
      .get(`/api/v1/clinical/intake/${marianaPatientId}`)
      .set('Authorization', `Bearer ${draAnaToken}`);
    expect(readIntakeRes.status).toBe(200);
    expect(readIntakeRes.body.customResponses.in_1).toBe(secretIntakeText);
    expect(readIntakeRes.body.blocksSnapshot.length).toBe(2);

    // Limpeza dos registros de teste E2E
    await prisma.aftercareTask.deleteMany({ where: { title: 'Registro Contínuo E2E' } });
    await prisma.intakeForm.delete({
      where: {
        psychologistId_patientId: {
          psychologistId: draAnaPending.psychologistId,
          patientId: marianaPatientId,
        },
      },
    });
    await request(app.getHttpServer())
      .put('/api/v1/clinical/intake-template/me')
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        intakeEnabled: false,
        intakeTitle: 'Acolhimento Inicial',
        intakeIntroText: '',
        intakeBlocks: [],
      });
  });

  it('9. Isolamento estrito entre dois pacientes da MESMA psicóloga (Mariana vs Bruno — Dra. Ana)', async () => {
    const brunoLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'bruno@paciente.com', password: 'Paciente@123' });
    expect(brunoLogin.status).toBe(200);
    const brunoToken = brunoLogin.body.accessToken as string;

    // Lista recursos de Mariana e Bruno em paralelo
    const [
      mTasks,
      bTasks,
      mRecs,
      bRecs,
      mMoods,
      bMoods,
      mCrisis,
      bCrisis,
      mContracts,
      bContracts,
      mReceipts,
      bReceipts,
      mSessions,
      bSessions,
      mConvs,
      bConvs,
    ] = await Promise.all([
      request(app.getHttpServer()).get('/api/v1/aftercare/tasks').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/tasks').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/recommendations').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/recommendations').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/mood').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/mood').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/crisis-plan').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/aftercare/crisis-plan').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/clinical/contracts').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/clinical/contracts').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/clinical/receipts').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/clinical/receipts').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/scheduling/sessions').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/scheduling/sessions').set('Authorization', `Bearer ${brunoToken}`),
      request(app.getHttpServer()).get('/api/v1/messaging/conversations').set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer()).get('/api/v1/messaging/conversations').set('Authorization', `Bearer ${brunoToken}`),
    ]);

    // 1) Disjunção total de IDs em TODAS as coleções entre pacientes da mesma psicóloga
    const overlap = (a: Array<{ id: string }>, b: Array<{ id: string }>) => {
      const setA = new Set(a.map((x) => x.id));
      return b.filter((x) => setA.has(x.id));
    };

    expect(mTasks.body.length).toBeGreaterThan(0);
    expect(bTasks.body.length).toBeGreaterThan(0);
    expect(overlap(mTasks.body, bTasks.body)).toHaveLength(0);
    expect(overlap(mRecs.body, bRecs.body)).toHaveLength(0);
    expect(overlap(mMoods.body, bMoods.body)).toHaveLength(0);
    expect(overlap(mCrisis.body.plans, bCrisis.body.plans)).toHaveLength(0);
    expect(overlap(mContracts.body, bContracts.body)).toHaveLength(0);
    expect(overlap(mReceipts.body, bReceipts.body)).toHaveLength(0);
    expect(overlap(mSessions.body, bSessions.body)).toHaveLength(0);
    expect(overlap(mConvs.body, bConvs.body)).toHaveLength(0);

    // 2) Tentativas diretas de acesso cruzado (IDOR) entre Mariana e Bruno -> todos 403 Forbidden
    const brunoContinuousTask = bTasks.body.find(
      (t: { allowMultipleEntries: boolean }) => t.allowMultipleEntries,
    );
    expect(brunoContinuousTask).toBeDefined();
    const brunoEntryId = brunoContinuousTask.entries[0].id as string;

    const [
      idorAddEntry,
      idorDelEntry,
      idorRec,
      idorContract,
      idorReceiptPdf,
      idorIcs,
      idorCancelSession,
      idorChatMsgs,
      idorSendChat,
    ] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/aftercare/tasks/${brunoContinuousTask.id}/entries`)
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ responses: { b_foco: 1 }, reflection: 'Invasão' }),
      request(app.getHttpServer())
        .delete(`/api/v1/aftercare/tasks/${brunoContinuousTask.id}/entries/${brunoEntryId}`)
        .set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer())
        .patch(`/api/v1/aftercare/recommendations/${bRecs.body[0].id}/interact`)
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ isFavorite: false }),
      request(app.getHttpServer())
        .post(`/api/v1/clinical/contracts/${bContracts.body[0].id}/accept`)
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ accepted: true }),
      request(app.getHttpServer())
        .get(`/api/v1/clinical/receipts/${bReceipts.body[0].id}/pdf`)
        .set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer())
        .get(`/api/v1/scheduling/sessions/${bSessions.body[0].id}/ics`)
        .set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer())
        .patch(`/api/v1/scheduling/sessions/${bSessions.body[0].id}/status`)
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ status: 'CANCELLED_BY_PATIENT' }),
      request(app.getHttpServer())
        .get(`/api/v1/messaging/conversations/${bConvs.body[0].id}/messages`)
        .set('Authorization', `Bearer ${marianaToken}`),
      request(app.getHttpServer())
        .post(`/api/v1/messaging/conversations/${bConvs.body[0].id}/messages`)
        .set('Authorization', `Bearer ${marianaToken}`)
        .send({ content: 'Tentativa cruzada' }),
    ]);

    expect(idorAddEntry.status).toBe(403);
    expect(idorDelEntry.status).toBe(403);
    expect(idorRec.status).toBe(403);
    expect(idorContract.status).toBe(403);
    expect(idorReceiptPdf.status).toBe(403);
    expect(idorIcs.status).toBe(403);
    expect(idorCancelSession.status).toBe(403);
    expect(idorChatMsgs.status).toBe(403);
    expect(idorSendChat.status).toBe(403);

    // 3) Validação de integridade na visão da Dra. Ana: não permite misturar sessionId de Bruno em tarefa de Mariana
    const draAnaPatients = await request(app.getHttpServer())
      .get('/api/v1/profiles/psychologist/patients')
      .set('Authorization', `Bearer ${draAnaToken}`);
    const marianaId = draAnaPatients.body.find(
      (p: { email: string }) => p.email === 'mariana@paciente.com',
    ).patientId as string;
    const brunoId = draAnaPatients.body.find(
      (p: { email: string }) => p.email === 'bruno@paciente.com',
    ).patientId as string;

    const crossSessionTask = await request(app.getHttpServer())
      .post('/api/v1/aftercare/tasks')
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        patientId: marianaId,
        sessionId: bSessions.body[0].id,
        title: 'Tentativa de cruzar sessão',
        description: 'Deve ser bloqueado pela API.',
      });
    expect(crossSessionTask.status).toBe(403);

    // 4) Resumo Pré-Sessão da Dra. Ana retorna dados estritamente separados para Mariana e Bruno
    const [briefMariana, briefBruno] = await Promise.all([
      request(app.getHttpServer())
        .get(`/api/v1/aftercare/pre-session-brief/${marianaId}`)
        .set('Authorization', `Bearer ${draAnaToken}`),
      request(app.getHttpServer())
        .get(`/api/v1/aftercare/pre-session-brief/${brunoId}`)
        .set('Authorization', `Bearer ${draAnaToken}`),
    ]);
    expect(briefMariana.status).toBe(200);
    expect(briefBruno.status).toBe(200);
    expect(briefMariana.body.patientName).toContain('Mariana');
    expect(briefBruno.body.patientName).toContain('Bruno');
    expect(briefBruno.body.aftercareSummary.totalContinuousEntries).toBeGreaterThanOrEqual(2);
    expect(briefBruno.body.intakeSummary).toBeTruthy();
    expect(briefMariana.body.intakeSummary).toBeNull();
  });

  it('10. Calendário e Sessões ponta a ponta: grade horária, bloqueios manuais, máquina de estados, slots 90m e fila de espera', async () => {
    const searchRes = await request(app.getHttpServer()).get('/api/v1/profiles/psychologists');
    const draAna = searchRes.body.items.find(
      (p: { slug: string }) => p.slug === 'dra-ana-clara-mendes',
    );
    expect(draAna).toBeDefined();

    // 1) Agendar fora da grade (domingo ou 03:00 BRT) deve ser bloqueado (400 Bad Request)
    const sundaySlot = nextFutureSundayUtc(12, 14);
    const sundayRes = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        startsAt: sundaySlot.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(sundayRes.status).toBe(400);

    const dawnSlot = nextFutureWeekdayUtc(13, 6); // 03:00 BRT
    const dawnRes = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        startsAt: dawnSlot.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(dawnRes.status).toBe(400);

    // 2) Slots disponíveis para duração 90 min devem oferecer passos de 30 min (não perder encaixe)
    const weekdayDate = nextFutureWeekdayUtc(25, 14).toISOString().slice(0, 10);
    const slots90Res = await request(app.getHttpServer()).get(
      `/api/v1/scheduling/psychologists/${draAna.id}/available-slots?date=${weekdayDate}&sessionType=REGULAR&durationMinutes=90`,
    );
    expect(slots90Res.status).toBe(200);
    expect(slots90Res.body.durationMinutes).toBe(90);
    expect(slots90Res.body.slots.some((s: { label: string }) => s.label.endsWith(':30'))).toBe(true);

    // 3) Bloqueio manual impede agendamento (409) e sessão ativa impede bloqueio sobreposto (409)
    const blockStart = nextFutureWeekdayUtc(26, 13); // 10:00 BRT
    const blockEnd = new Date(blockStart.getTime() + 60 * 60 * 1000);
    const createBlockRes = await request(app.getHttpServer())
      .post('/api/v1/scheduling/blocks')
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({
        startsAt: blockStart.toISOString(),
        endsAt: blockEnd.toISOString(),
        reason: 'Supervisão clínica E2E',
      });
    expect(createBlockRes.status).toBe(201);
    const createdBlockId = createBlockRes.body.id as string;

    const blockedBookingRes = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        startsAt: blockStart.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(blockedBookingRes.status).toBe(409);

    await request(app.getHttpServer())
      .delete(`/api/v1/scheduling/blocks/${createdBlockId}`)
      .set('Authorization', `Bearer ${draAnaToken}`)
      .expect(200);

    // 4) Máquina de estados da sessão (cancelamento, check-in em cancelada, reabertura bloqueada)
    const stateSlot = nextFutureWeekdayUtc(27, 15); // 12:00 BRT
    await prisma.therapySession.deleteMany({
      where: { psychologistId: draAna.id, startsAt: stateSlot },
    });

    const bookedRes = await request(app.getHttpServer())
      .post('/api/v1/scheduling/sessions')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        startsAt: stateSlot.toISOString(),
        modality: 'ONLINE',
        sessionType: 'REGULAR',
        recurringWeeks: 1,
      });
    expect(bookedRes.status).toBe(201);
    const testSessionId = bookedRes.body.sessions[0].id as string;

    // Paciente cancela sessão futura -> 200 OK
    const cancelRes = await request(app.getHttpServer())
      .patch(`/api/v1/scheduling/sessions/${testSessionId}/status`)
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({ status: 'CANCELLED_BY_PATIENT' });
    expect(cancelRes.status).toBe(200);

    // Cancelar novamente -> 400 Bad Request
    const doubleCancelRes = await request(app.getHttpServer())
      .patch(`/api/v1/scheduling/sessions/${testSessionId}/status`)
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({ status: 'CANCELLED_BY_PATIENT' });
    expect(doubleCancelRes.status).toBe(400);

    // Pauta pré-sessão em sessão cancelada -> 400 Bad Request
    const checkInCancelledRes = await request(app.getHttpServer())
      .post('/api/v1/aftercare/pre-session-checkin')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        sessionId: testSessionId,
        moodScore: 3,
        topTopics: 'Tentativa em sessão cancelada',
      });
    expect(checkInCancelledRes.status).toBe(400);

    // Psicóloga não pode reabrir sessão cancelada para COMPLETED -> 400 Bad Request
    const reopenCancelledRes = await request(app.getHttpServer())
      .patch(`/api/v1/scheduling/sessions/${testSessionId}/status`)
      .set('Authorization', `Bearer ${draAnaToken}`)
      .send({ status: 'COMPLETED' });
    expect(reopenCancelledRes.status).toBe(400);

    // Limpa sessão de teste
    await prisma.therapySession.delete({ where: { id: testSessionId } });

    // 5) Fila de espera: psicólogo inválido retorna 404, duplicata atualiza sem duplicar
    const invalidWaitlist = await request(app.getHttpServer())
      .post('/api/v1/scheduling/waitlist')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: '00000000-0000-4000-8000-000000000000',
        preferredDays: [1, 3],
        preferredPeriod: 'EVENING',
      });
    expect(invalidWaitlist.status).toBe(404);

    const w1 = await request(app.getHttpServer())
      .post('/api/v1/scheduling/waitlist')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        preferredDays: [2],
        preferredPeriod: 'MORNING',
        note: 'Primeira nota',
      });
    expect(w1.status).toBe(201);

    const w2 = await request(app.getHttpServer())
      .post('/api/v1/scheduling/waitlist')
      .set('Authorization', `Bearer ${marianaToken}`)
      .send({
        psychologistId: draAna.id,
        preferredDays: [2, 4],
        preferredPeriod: 'EVENING',
        note: 'Nota atualizada',
      });
    expect(w2.status).toBe(201);
    expect(w2.body.id).toBe(w1.body.id);

    await prisma.waitlistEntry.delete({ where: { id: w1.body.id } });
  });

  it('11. Autenticação completa: senha incorreta (401), email duplicado case-insensitive (409), logout-all, exclusão LGPD e limite seguro de auditoria', async () => {
    const tempEmail = `lgpd-e2e-${uniqueSuffix}@psicolaria.test`;

    // 1) Cria conta temporária
    const reg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Paciente LGPD E2E',
        email: tempEmail,
        birthDate: '1994-03-15',
        password: 'StrongPassword@123',
        role: 'PATIENT',
        acceptedTerms: true,
      });
    expect(reg.status).toBe(201);
    const tempAccess = reg.body.accessToken as string;
    const tempRefresh = reg.body.refreshToken as string;

    // 2) Cadastro duplicado em maiúsculas -> 409 Conflict
    const dup = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        name: 'Duplicado',
        email: tempEmail.toUpperCase(),
        birthDate: '1994-03-15',
        password: 'StrongPassword@123',
        role: 'PATIENT',
        acceptedTerms: true,
      });
    expect(dup.status).toBe(409);

    // 3) Senha incorreta -> 401 Unauthorized
    const wrongPass = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: tempEmail, password: 'WrongPassword@999' });
    expect(wrongPass.status).toBe(401);

    // 4) Logout-all revoga refresh token imediatamente
    const logoutAllRes = await request(app.getHttpServer())
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${tempAccess}`)
      .send({});
    expect(logoutAllRes.status).toBe(200);

    const refreshAfterLogoutAll = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tempRefresh });
    expect(refreshAfterLogoutAll.status).toBe(401);

    // 5) Re-login e exclusão LGPD limpa cookie e bloqueia acesso imediato
    const relogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: tempEmail, password: 'StrongPassword@123' });
    expect(relogin.status).toBe(200);
    const freshAccess = relogin.body.accessToken as string;

    const delRes = await request(app.getHttpServer())
      .delete('/api/v1/auth/account')
      .set('Authorization', `Bearer ${freshAccess}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.anonymized).toBe(true);
    const setCookieHeader = delRes.headers['set-cookie'];
    expect(JSON.stringify(setCookieHeader || '')).toContain('psicolaria_rt=;');

    // Token antigo deixa de funcionar na hora (JwtAuthGuard recarrega deletedAt/isActive do DB)
    const meAfterDel = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${freshAccess}`);
    expect(meAfterDel.status).toBe(401);

    // 6) Admin audit-logs com limit inválido não quebra (200 OK)
    const auditSafe = await request(app.getHttpServer())
      .get('/api/v1/profiles/admin/audit-logs?limit=abc')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditSafe.status).toBe(200);

    // Remove usuário anonimizado do banco de teste
    await prisma.user.deleteMany({ where: { id: reg.body.user.id } });
  });
});
