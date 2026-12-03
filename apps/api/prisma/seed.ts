import 'dotenv/config';
import {
  AftercareTaskCategory,
  AftercareTaskStatus,
  ConversationCategory,
  CrpStatus,
  PaymentTrackingStatus,
  PrismaClient,
  RecommendationStatus,
  RecommendationType,
  RelationshipOrigin,
  SessionModality,
  SessionStatus,
  SessionType,
  TaxRegime,
  TemplateKind,
  UserRole,
  WorksheetType,
} from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function encryptSeedText(plaintext: string): string {
  const hexKey = process.env.DATA_ENCRYPTION_KEY || '';
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    throw new Error('DATA_ENCRYPTION_KEY inválida para o seed.');
  }
  const version = process.env.DATA_ENCRYPTION_KEY_VERSION || 'v1';
  const key = Buffer.from(hexKey, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${version}:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });
}

async function main() {
  console.log('Iniciando seed realista da Psicolaria...');

  const now = new Date();
  const termsVersion = '2026.1';

  // 1. Admin
  const adminPass = await hashPassword('Admin@1234');
  await prisma.user.upsert({
    where: { email: 'admin@psicolaria.com.br' },
    create: {
      name: 'Coordenação Psicolaria',
      email: 'admin@psicolaria.com.br',
      birthDate: new Date('1990-01-15T00:00:00Z'),
      passwordHash: adminPass,
      role: UserRole.ADMIN,
      termsVersion,
      termsAcceptedAt: now,
      privacyVersion: termsVersion,
      privacyAcceptedAt: now,
    },
    update: {},
  });

  // 2. Psicólogos Verificados (Curitiba / PR e Brasil)
  const psiPass = await hashPassword('Psicologo@123');
  const psychologistsData = [
    {
      email: 'ana.mendes@psicolaria.com.br',
      name: 'Dra. Ana Clara Mendes',
      birthDate: '1989-04-18',
      slug: 'dra-ana-clara-mendes',
      inviteCode: 'PSI-DRAANA',
      crpNumber: '08/24190',
      crpStatus: CrpStatus.VERIFIED,
      headline: 'Psicóloga Clínica | Especialista em Ansiedade, Burnout e TCC',
      bio: 'Acompanho jovens adultos e profissionais em momentos de sobrecarga, ansiedade e transições de carreira. Meu trabalho une escuta acolhedora com ferramentas práticas de Terapia Cognitivo-Comportamental e Aftercare estruturado para gerar clareza entre sessões.',
      education: 'Graduação em Psicologia (PUCPR) • Especialização em TCC (USP)',
      specialties: ['Ansiedade e Estresse', 'Burnout e Carreira', 'Sono e Hábitos Saudáveis'],
      approaches: ['TCC', 'ACT'],
      targetAudiences: ['Adultos', 'Jovens e Universitários', 'Profissionais de Tecnologia'],
      languages: ['Português', 'Inglês'],
      pronouns: 'Ela/Dela',
      clinicAddress: 'Rua Comendador Araújo, 510 — Batel, Curitiba/PR',
      firstSessionGuide:
        'Na primeira sessão conversamos sem pressa sobre o que te trouxe até aqui, sua rotina atual e seus objetivos. Ao final, combinamos juntos o ritmo de sessões e como podemos usar o Aftercare entre encontros.',
      customFaqs: [
        {
          question: 'Preciso levar algo preparado para a primeira sessão?',
          answer:
            'Não é obrigatório! Se quiser, você pode responder brevemente ao questionário de chegada antes do encontro, mas podemos construir tudo juntos na conversa.',
        },
        {
          question: 'Você emite recibo para reembolso de plano de saúde?',
          answer:
            'Sim, emito recibo fiscal completo em PDF compatível com o Receita Saúde e reembolso de convênios logo após cada sessão.',
        },
      ],
      modalities: [SessionModality.ONLINE, SessionModality.IN_PERSON],
      sessionPriceCents: 18000,
      offersWelcomeSession: true,
      welcomeSessionPriceCents: 0,
      city: 'Curitiba',
      state: 'PR',
      avatarUrl:
        'https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=900&auto=format&fit=crop',
      taxRegime: TaxRegime.PF_RECEITA_SAUDE,
    },
    {
      email: 'lucas.ferraz@psicolaria.com.br',
      name: 'Dr. Lucas Ferraz',
      birthDate: '1985-09-22',
      slug: 'dr-lucas-ferraz',
      inviteCode: 'PSI-LUCASF',
      crpNumber: '08/19842',
      crpStatus: CrpStatus.VERIFIED,
      headline: 'Psicanalista | Escuta Profunda, Relacionamentos e Autoconhecimento',
      bio: 'Ofereço um espaço seguro de elaboração para quem busca compreender padrões repetitivos em relacionamentos, angústias persistentes e sentido de vida. Atendimento online para todo o Brasil.',
      education: 'Psicologia (UFPR) • Formação em Psicanálise Clínica',
      specialties: ['Autoestima e Autoconhecimento', 'Relacionamentos e Casal', 'Luto e Transições de Vida'],
      approaches: ['PSICANALISE', 'Lacaniana'],
      targetAudiences: ['Adultos', 'Público LGBTQIA+'],
      languages: ['Português', 'Espanhol'],
      pronouns: 'Ele/Dele',
      clinicAddress: null,
      firstSessionGuide:
        'O primeiro encontro é um espaço aberto de fala livre para escutar sua demanda e perceber como a análise pode caminhar no seu tempo.',
      customFaqs: [
        {
          question: 'Como funciona a frequência na psicanálise?',
          answer:
            'Normalmente iniciamos com encontros semanais, mas a frequência é sempre combinada caso a caso respeitando seu momento.',
        },
      ],
      modalities: [SessionModality.ONLINE],
      sessionPriceCents: 21000,
      offersWelcomeSession: true,
      welcomeSessionPriceCents: 0,
      city: 'Curitiba',
      state: 'PR',
      avatarUrl:
        'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=900&auto=format&fit=crop',
      taxRegime: TaxRegime.PJ_NFSE,
    },
    {
      email: 'camila.rocha@psicolaria.com.br',
      name: 'Dra. Camila Rocha',
      birthDate: '1992-07-03',
      slug: 'dra-camila-rocha',
      inviteCode: 'PSI-CAMILA',
      crpNumber: '06/154321',
      crpStatus: CrpStatus.VERIFIED,
      headline: 'Psicóloga Sistêmica e Gestalt | Família, Casais e Limites Saudáveis',
      bio: 'Trabalho com indivíduos, casais e famílias que desejam construir comunicação mais autêntica, fortalecer vínculos e lidar com conflitos sem desgaste emocional.',
      education: 'Psicologia (PUC-SP) • Pós-graduação em Terapia Sistêmica Familiar',
      specialties: ['Relacionamentos e Casal', 'Conflitos Familiares', 'Autoestima e Autoconhecimento'],
      approaches: ['SISTEMICA', 'GESTALT'],
      targetAudiences: ['Adultos', 'Casais', 'Famílias'],
      languages: ['Português'],
      pronouns: 'Ela/Dela',
      clinicAddress: 'Av. Paulista, 1439 — Bela Vista, São Paulo/SP',
      firstSessionGuide:
        'No atendimento individual ou de casal, o foco inicial é mapear os vínculos importantes da sua história e construir acordos claros de cuidado.',
      customFaqs: [
        {
          question: 'Você atende terapia de casal online?',
          answer:
            'Sim! O casal pode participar da mesma sala ou de dispositivos separados via Google Meet, ou presencialmente na Av. Paulista.',
        },
      ],
      modalities: [SessionModality.ONLINE, SessionModality.IN_PERSON],
      sessionPriceCents: 19500,
      offersWelcomeSession: true,
      welcomeSessionPriceCents: 4000,
      city: 'São Paulo',
      state: 'SP',
      avatarUrl:
        'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?q=80&w=900&auto=format&fit=crop',
      taxRegime: TaxRegime.PJ_NFSE,
    },
    {
      email: 'bruno.almeida@psicolaria.com.br',
      name: 'Dr. Bruno Almeida',
      birthDate: '1991-11-11',
      slug: 'dr-bruno-almeida',
      inviteCode: 'PSI-BRUNOA',
      crpNumber: '08/31045',
      crpStatus: CrpStatus.VERIFIED,
      headline: 'Neurodivergência, TDAH em Adultos e Regulação Emocional (TCC/ACT)',
      bio: 'Ajudo adultos com TDAH e alta demanda cognitiva a estruturarem rotinas possíveis, reduzirem culpa por procrastinação e regularem o estresse do dia a dia.',
      education: 'Psicologia (UFPR) • Especialista em Neuropsicologia e ACT',
      specialties: ['TDAH e Neurodivergência', 'Ansiedade e Estresse', 'Depressão e Humor'],
      approaches: ['TCC', 'ACT', 'HUMANISTA'],
      targetAudiences: ['Adultos', 'Jovens e Universitários', 'Profissionais de Tecnologia'],
      languages: ['Português', 'Inglês'],
      pronouns: 'Ele/Dele',
      clinicAddress: null,
      firstSessionGuide:
        'Conversamos sobre os desafios práticos do seu cotidiano (foco, energia, rotina e regulação emocional) para desenhar estratégias realistas que caibam na sua vida.',
      customFaqs: [],
      modalities: [SessionModality.ONLINE],
      sessionPriceCents: 16500,
      offersWelcomeSession: true,
      welcomeSessionPriceCents: 0,
      city: 'Curitiba',
      state: 'PR',
      avatarUrl:
        'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=900&auto=format&fit=crop',
      taxRegime: TaxRegime.PF_RECEITA_SAUDE,
    },
    {
      email: 'fernanda.pendente@psicolaria.com.br',
      name: 'Dra. Fernanda Costa (Aguardando CRP)',
      birthDate: '1994-02-28',
      slug: 'dra-fernanda-costa',
      inviteCode: 'PSI-FERNAN',
      crpNumber: '08/39991',
      crpStatus: CrpStatus.PENDING,
      headline: 'Psicóloga Humanista | Acolhimento e Transições',
      bio: 'Cadastro aguardando aprovação do CRP pelo painel Admin da Psicolaria (ótimo para demonstrar o fluxo de segurança na apresentação).',
      education: 'Psicologia (PUCPR)',
      specialties: ['Luto e Transições de Vida', 'Autoestima e Autoconhecimento'],
      approaches: ['HUMANISTA'],
      targetAudiences: ['Adultos', 'Idosos'],
      languages: ['Português'],
      pronouns: 'Ela/Dela',
      clinicAddress: null,
      firstSessionGuide: null,
      customFaqs: [],
      modalities: [SessionModality.ONLINE],
      sessionPriceCents: 15000,
      offersWelcomeSession: false,
      welcomeSessionPriceCents: 0,
      city: 'Curitiba',
      state: 'PR',
      avatarUrl:
        'https://images.unsplash.com/photo-1544005313-94ddf0286df2?q=80&w=900&auto=format&fit=crop',
      taxRegime: TaxRegime.PF_RECEITA_SAUDE,
    },
  ];

  const createdPsychologists: Record<string, { userId: string; profileId: string }> = {};

  for (const p of psychologistsData) {
    const existing = await prisma.user.findUnique({
      where: { email: p.email },
      include: { psychologistProfile: true },
    });
    if (existing && existing.psychologistProfile) {
      const prof = existing.psychologistProfile;
      await prisma.psychologistProfile.update({
        where: { id: prof.id },
        data: {
          ...(!prof.avatarUrl && p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
          ...(prof.targetAudiences.length === 0 && p.targetAudiences.length > 0
            ? { targetAudiences: p.targetAudiences }
            : {}),
          ...(prof.languages.length <= 1 && p.languages.length > 1
            ? { languages: p.languages }
            : {}),
          ...(!prof.pronouns && p.pronouns ? { pronouns: p.pronouns } : {}),
          ...(!prof.clinicAddress && p.clinicAddress ? { clinicAddress: p.clinicAddress } : {}),
          ...(!prof.firstSessionGuide && p.firstSessionGuide
            ? { firstSessionGuide: p.firstSessionGuide }
            : {}),
          ...(!prof.customFaqs && p.customFaqs.length > 0 ? { customFaqs: p.customFaqs } : {}),
        },
      });
      createdPsychologists[p.email] = {
        userId: existing.id,
        profileId: existing.psychologistProfile.id,
      };
      continue;
    }

    const user = await prisma.user.create({
      data: {
        name: p.name,
        email: p.email,
        birthDate: new Date(`${p.birthDate}T00:00:00Z`),
        passwordHash: psiPass,
        role: UserRole.PSYCHOLOGIST,
        termsVersion,
        termsAcceptedAt: now,
        privacyVersion: termsVersion,
        privacyAcceptedAt: now,
        psychologistProfile: {
          create: {
            slug: p.slug,
            inviteCode: p.inviteCode,
            crpNumber: p.crpNumber,
            crpStatus: p.crpStatus,
            crpReviewedAt: p.crpStatus === CrpStatus.VERIFIED ? now : null,
            headline: p.headline,
            bio: p.bio,
            education: p.education,
            specialties: p.specialties,
            approaches: p.approaches,
            targetAudiences: p.targetAudiences,
            languages: p.languages,
            pronouns: p.pronouns,
            clinicAddress: p.clinicAddress,
            firstSessionGuide: p.firstSessionGuide,
            customFaqs: p.customFaqs,
            modalities: p.modalities,
            sessionPriceCents: p.sessionPriceCents,
            offersWelcomeSession: p.offersWelcomeSession,
            welcomeSessionPriceCents: p.welcomeSessionPriceCents,
            city: p.city,
            state: p.state,
            avatarUrl: p.avatarUrl,
            taxRegime: p.taxRegime,
            cnpjOrCpfEnc: encryptSeedText('12345678901'),
            availabilitySlots: {
              create: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
                dayOfWeek,
                startTime: '09:00',
                endTime: '19:00',
                isActive: true,
              })),
            },
          },
        },
      },
      include: { psychologistProfile: true },
    });

    createdPsychologists[p.email] = {
      userId: user.id,
      profileId: user.psychologistProfile!.id,
    };
  }

  // 3. Pacientes de Demonstração
  const patPass = await hashPassword('Paciente@123');

  async function ensurePatient(email: string, name: string, birthDate: string, goals: string[]) {
    const existing = await prisma.user.findUnique({
      where: { email },
      include: { patientProfile: true },
    });
    if (existing && existing.patientProfile) {
      return { userId: existing.id, profileId: existing.patientProfile.id };
    }
    const created = await prisma.user.create({
      data: {
        name,
        email,
        birthDate: new Date(`${birthDate}T00:00:00Z`),
        passwordHash: patPass,
        role: UserRole.PATIENT,
        termsVersion,
        termsAcceptedAt: now,
        privacyVersion: termsVersion,
        privacyAcceptedAt: now,
        patientProfile: {
          create: {
            preferredApproaches: ['TCC', 'ACT'],
            mainGoals: goals,
            shareMoodWithPsychologist: true,
            cpfForReceiptsEnc: encryptSeedText('98765432100'),
          },
        },
      },
      include: { patientProfile: true },
    });
    return { userId: created.id, profileId: created.patientProfile!.id };
  }

  const mariana = await ensurePatient(
    'mariana@paciente.com',
    'Mariana Oliveira',
    '1996-06-14',
    ['Ansiedade e Estresse', 'Burnout e Carreira', 'Sono e Hábitos Saudáveis'],
  );

  const rafael = await ensurePatient(
    'rafael@paciente.com',
    'Rafael Santos',
    '1993-10-05',
    ['Autoestima e Autoconhecimento', 'Relacionamentos e Casal'],
  );

  const bruno = await ensurePatient(
    'bruno@paciente.com',
    'Bruno Almeida',
    '1991-04-22',
    ['TDAH e Neurodivergência', 'Burnout e Carreira', 'Autoestima e Autoconhecimento'],
  );

  const draAna = createdPsychologists['ana.mendes@psicolaria.com.br'];
  const drLucas = createdPsychologists['lucas.ferraz@psicolaria.com.br'];

  // 4. Relacionamentos, Sessões, Chat, Aftercare e Gestão Clínica (Mariana <-> Dra. Ana)
  const existingRel = await prisma.careRelationship.findUnique({
    where: {
      psychologistId_patientId: {
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
      },
    },
  });

  if (!existingRel) {
    await prisma.careRelationship.createMany({
      data: [
        {
          psychologistId: draAna.profileId,
          patientId: mariana.profileId,
          origin: RelationshipOrigin.MARKETPLACE,
        },
        {
          psychologistId: drLucas.profileId,
          patientId: rafael.profileId,
          origin: RelationshipOrigin.DIRECT_INVITE,
        },
      ],
    });

    // Sessão passada concluída + Nota Clínica Privada + Recibo Fiscal
    const pastStart = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
    const pastEnd = new Date(pastStart.getTime() + 50 * 60 * 1000);

    const pastSession = await prisma.therapySession.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        startsAt: pastStart,
        endsAt: pastEnd,
        durationMinutes: 50,
        modality: SessionModality.ONLINE,
        sessionType: SessionType.REGULAR,
        status: SessionStatus.COMPLETED,
        priceCents: 18000,
        paymentTrackingStatus: PaymentTrackingStatus.PAID_EXTERNALLY,
      },
    });

    const retention5Years = new Date();
    retention5Years.setFullYear(retention5Years.getFullYear() + 5);

    await prisma.clinicalNote.create({
      data: {
        sessionId: pastSession.id,
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        subjectiveEnc: encryptSeedText(
          'Paciente relatou sobrecarga no fechamento de entregas no trabalho e dificuldade para desacelerar antes de dormir.',
        ),
        interventionsEnc: encryptSeedText(
          'Psicoeducação sobre ciclo da ansiedade antecipatória e introdução ao Registro de Pensamentos (TCC).',
        ),
        nextStepsEnc: encryptSeedText(
          'Revisar ficha preenchida no Aftercare e ajustar rotina de higiene do sono.',
        ),
        retentionUntil: retention5Years,
      },
    });

    await prisma.fiscalReceipt.create({
      data: {
        sessionId: pastSession.id,
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        receiptNumber: 'PSI-2026-DEMO01',
        taxRegime: TaxRegime.PF_RECEITA_SAUDE,
        issuerName: 'Dra. Ana Clara Mendes',
        issuerCrp: '08/24190',
        issuerDocEnc: encryptSeedText('12345678901'),
        payerName: 'Mariana Oliveira',
        payerCpfEnc: encryptSeedText('98765432100'),
        serviceDescription: 'Sessão de Psicoterapia Individual (50 min)',
        amountCents: 18000,
        externalStatus: 'READY_FOR_RECEITA_SAUDE',
      },
    });

    // Próxima sessão agendada + Check-in pré-sessão
    const nextStart = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    nextStart.setHours(15, 0, 0, 0);
    const nextEnd = new Date(nextStart.getTime() + 50 * 60 * 1000);

    const upcomingSession = await prisma.therapySession.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        startsAt: nextStart,
        endsAt: nextEnd,
        durationMinutes: 50,
        modality: SessionModality.ONLINE,
        sessionType: SessionType.REGULAR,
        status: SessionStatus.CONFIRMED,
        priceCents: 18000,
        paymentTrackingStatus: PaymentTrackingStatus.PENDING,
        googleMeetUrl: 'https://meet.google.com/new',
      },
    });

    await prisma.preSessionCheckIn.create({
      data: {
        sessionId: upcomingSession.id,
        patientId: mariana.profileId,
        moodScore: 4,
        topTopicsEnc: encryptSeedText(
          'Quero conversar sobre a conversa difícil que tive com meu gestor e sobre como consegui aplicar a pausa de respiração.',
        ),
        highlightOfWeekEnc: encryptSeedText(
          'Dormi melhor em 4 dos 7 dias após reduzir telas à noite.',
        ),
      },
    });

    // Contrato Terapêutico aceito
    await prisma.therapeuticContract.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        title: 'Contrato Terapêutico — Dra. Ana Clara Mendes',
        termsBody:
          'As sessões têm duração de 50 minutos, sob rigoroso sigilo profissional (Código de Ética do CFP). Remarcações ou cancelamentos devem ser comunicados com antecedência mínima de 24 horas.',
        version: 1,
        sessionFeeCents: 18000,
        cancellationNoticeHours: 24,
        acceptedAt: pastStart,
      },
    });

    // Conversa com mensagens criptografadas
    const conv = await prisma.conversation.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        category: ConversationCategory.ACTIVE_PATIENT,
        lastMessageAt: now,
      },
    });

    await prisma.message.createMany({
      data: [
        {
          conversationId: conv.id,
          senderUserId: draAna.userId,
          contentEnc: encryptSeedText(
            'Oi Mariana! Deixei no seu Aftercare a ficha de Registro de Pensamentos e o áudio de respiração que combinamos na sessão.',
          ),
          createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        },
        {
          conversationId: conv.id,
          senderUserId: mariana.userId,
          contentEnc: encryptSeedText(
            'Obrigada, Dra. Ana! Já fiz o exercício de respiração ontem à noite e ajudou muito. Vou preencher a ficha hoje!',
          ),
          createdAt: new Date(Date.now() - 45 * 60 * 1000),
        },
      ],
    });

    // Templates da Dra. Ana + Tarefas e Recomendações de Aftercare
    await prisma.aftercareTemplate.createMany({
      data: [
        {
          psychologistId: draAna.profileId,
          kind: TemplateKind.TASK,
          title: 'Registro de Pensamentos Automáticos (TCC)',
          description: 'Quando sentir um pico de ansiedade, preencha os 5 passos da ficha.',
          category: AftercareTaskCategory.WORKSHEET,
          worksheetType: WorksheetType.CBT_THOUGHT_RECORD,
        },
        {
          psychologistId: draAna.profileId,
          kind: TemplateKind.TASK,
          title: 'Rotina de Desaceleração 30 min antes de dormir',
          description: 'Desligar notificações, diminuir luzes e anotar 3 pendências para o dia seguinte.',
          category: AftercareTaskCategory.BEHAVIORAL_HABIT,
        },
        {
          psychologistId: draAna.profileId,
          kind: TemplateKind.RECOMMENDATION,
          title: 'Livro: A Mente Vencendo o Humor',
          description: 'Guia prático clássico da TCC para trabalhar pensamentos e emoções.',
          recommendationType: RecommendationType.BOOK,
        },
      ],
    });

    await prisma.aftercareTask.createMany({
      data: [
        {
          psychologistId: draAna.profileId,
          patientId: mariana.profileId,
          sessionId: pastSession.id,
          title: 'Registro de Pensamentos — Situação de Trabalho',
          description:
            'Escolha um momento em que a ansiedade passou de 7/10 nesta semana e preencha a ficha interativa com calma.',
          category: AftercareTaskCategory.WORKSHEET,
          worksheetType: WorksheetType.CBT_THOUGHT_RECORD,
          pathwayName: 'Trilha Semana 1 — Regulação da Ansiedade',
          status: AftercareTaskStatus.PENDING,
          dueDate: nextStart,
        },
        {
          psychologistId: draAna.profileId,
          patientId: mariana.profileId,
          sessionId: pastSession.id,
          title: 'Respiração 4-7-8 antes de dormir (3 noites)',
          description:
            'Pratique 4 ciclos completos de respiração guiada no app antes de deitar.',
          category: AftercareTaskCategory.BREATHING_MINDFULNESS,
          pathwayName: 'Trilha Semana 1 — Regulação da Ansiedade',
          status: AftercareTaskStatus.COMPLETED,
          patientReflectionEnc: encryptSeedText(
            'Na segunda noite já percebi meus ombros relaxando mais rápido e demorei menos para pegar no sono.',
          ),
          completedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
      ],
    });

    await prisma.aftercareRecommendation.createMany({
      data: [
        {
          psychologistId: draAna.profileId,
          patientId: mariana.profileId,
          title: 'Livro: A Mente Vencendo o Humor (Greenberger & Padesky)',
          type: RecommendationType.BOOK,
          description: 'Leia o capítulo 2 sobre a conexão entre pensamentos, emoções e reações físicas.',
        },
        {
          psychologistId: draAna.profileId,
          patientId: mariana.profileId,
          title: 'Guia de Higiene do Sono — Associação Brasileira do Sono',
          type: RecommendationType.ARTICLE,
          description: 'Pequenos ajustes ambientais que melhoram a qualidade do descanso.',
          url: 'https://absono.com.br',
        },
      ],
    });

    // Diário de humor (evolução de 4 registros)
    const moodHistory = [
      { daysAgo: 6, mood: 2, anxiety: 4, energy: 2, note: 'Dia bem corrido, mente acelerada à noite.' },
      { daysAgo: 4, mood: 3, anxiety: 3, energy: 3, note: 'Sessão ajudou a organizar prioridades.' },
      { daysAgo: 2, mood: 4, anxiety: 2, energy: 4, note: 'Consegui encerrar o expediente no horário.' },
      { daysAgo: 1, mood: 4, anxiety: 2, energy: 4, note: 'Pratiquei respiração e dormi bem melhor.' },
    ];
    for (const m of moodHistory) {
      await prisma.moodEntry.create({
        data: {
          patientId: mariana.profileId,
          moodScore: m.mood,
          anxietyScore: m.anxiety,
          energyScore: m.energy,
          noteEnc: encryptSeedText(m.note),
          tags: ['trabalho', 'sono'],
          sharedWithPsychologist: true,
          createdAt: new Date(Date.now() - m.daysAgo * 24 * 60 * 60 * 1000),
        },
      });
    }

    // Plano de Apoio / Kit de Acalmar personalizado
    await prisma.crisisPlan.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: mariana.profileId,
        warningSignsEnc: encryptSeedText(
          'Sensação de aperto no peito, pensamentos acelerados em loop e vontade de responder tudo imediatamente.',
        ),
        copingStrategiesEnc: encryptSeedText(
          '1) Afastar-se da tela por 5 minutos.\n2) Fazer 4 ciclos da respiração 4-7-8.\n3) Técnica 5-4-3-2-1 olhando ao redor.\n4) Escrever o pensamento no papel para revisar depois.',
        ),
        trustedContactsEnc: encryptSeedText('Irmã (Camila) • Amiga próxima (Júlia)'),
      },
    });
  }

  // 5. Segundo Paciente Demo vinculado à Dra. Ana Clara Mendes (Bruno Almeida) — para testar isolamento entre pacientes
  const existingBrunoRel = await prisma.careRelationship.findUnique({
    where: {
      psychologistId_patientId: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
      },
    },
  });

  if (!existingBrunoRel) {
    await prisma.careRelationship.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        origin: RelationshipOrigin.DIRECT_INVITE,
        customSessionPriceCents: 15000,
        customSessionDurationMinutes: 60,
        customCancellationNoticeHours: 12,
        billingNotes: 'Valor social • Presencial quinzenal',
      },
    });

    const brunoPastStart = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    brunoPastStart.setHours(10, 0, 0, 0);
    const brunoPastEnd = new Date(brunoPastStart.getTime() + 60 * 60 * 1000);

    const brunoPastSession = await prisma.therapySession.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        startsAt: brunoPastStart,
        endsAt: brunoPastEnd,
        durationMinutes: 60,
        modality: SessionModality.IN_PERSON,
        sessionType: SessionType.REGULAR,
        status: SessionStatus.COMPLETED,
        priceCents: 15000,
        paymentTrackingStatus: PaymentTrackingStatus.PAID_EXTERNALLY,
      },
    });

    const brunoRetention = new Date();
    brunoRetention.setFullYear(brunoRetention.getFullYear() + 5);

    await prisma.clinicalNote.create({
      data: {
        sessionId: brunoPastSession.id,
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        subjectiveEnc: encryptSeedText(
          'Bruno trouxe dificuldade para iniciar tarefas longas na faculdade e sensação de culpa ao final do dia.',
        ),
        interventionsEnc: encryptSeedText(
          'Mapeamento de blocos de foco curtos (25 min) e acordo de diário contínuo de energia no Aftercare.',
        ),
        nextStepsEnc: encryptSeedText(
          'Analisar entradas contínuas de foco e revisar estratégias de pausa ativa.',
        ),
        retentionUntil: brunoRetention,
      },
    });

    await prisma.fiscalReceipt.create({
      data: {
        sessionId: brunoPastSession.id,
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        receiptNumber: 'PSI-2026-DEMO02',
        taxRegime: TaxRegime.PF_RECEITA_SAUDE,
        issuerName: 'Dra. Ana Clara Mendes',
        issuerCrp: '08/24190',
        issuerDocEnc: encryptSeedText('12345678901'),
        payerName: 'Bruno Almeida',
        payerCpfEnc: encryptSeedText('11122233344'),
        serviceDescription: 'Sessão de Psicoterapia Individual (60 min, Presencial)',
        amountCents: 15000,
        externalStatus: 'READY_FOR_RECEITA_SAUDE',
      },
    });

    const brunoNextStart = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    brunoNextStart.setHours(10, 0, 0, 0);
    const brunoNextEnd = new Date(brunoNextStart.getTime() + 60 * 60 * 1000);

    const brunoUpcomingSession = await prisma.therapySession.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        startsAt: brunoNextStart,
        endsAt: brunoNextEnd,
        durationMinutes: 60,
        modality: SessionModality.IN_PERSON,
        sessionType: SessionType.REGULAR,
        status: SessionStatus.SCHEDULED,
        priceCents: 15000,
        paymentTrackingStatus: PaymentTrackingStatus.PENDING,
      },
    });

    await prisma.preSessionCheckIn.create({
      data: {
        sessionId: brunoUpcomingSession.id,
        patientId: bruno.profileId,
        moodScore: 3,
        topTopicsEnc: encryptSeedText(
          'Quero revisar o diário de foco desta semana e conversar sobre minha dificuldade de dizer não a demandas extras.',
        ),
        highlightOfWeekEnc: encryptSeedText(
          'Consegui concluir o relatório técnico usando blocos de 25 minutos sem abrir o celular.',
        ),
      },
    });

    // Contrato pendente de aceite (para contrastar com a Mariana que já aceitou)
    await prisma.therapeuticContract.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        title: 'Contrato Terapêutico (Combinado Social) — Dra. Ana Clara Mendes',
        termsBody:
          'As sessões presenciais têm duração de 60 minutos com valor combinado de R$ 150,00, sob sigilo profissional (CFP). Remarcações com antecedência mínima de 12 horas.',
        version: 1,
        sessionFeeCents: 15000,
        cancellationNoticeHours: 12,
        acceptedAt: null,
      },
    });

    // Conversa isolada do Bruno com a Dra. Ana
    const brunoConv = await prisma.conversation.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        category: ConversationCategory.ACTIVE_PATIENT,
        lastMessageAt: now,
      },
    });

    await prisma.message.createMany({
      data: [
        {
          conversationId: brunoConv.id,
          senderUserId: draAna.userId,
          contentEnc: encryptSeedText(
            'Olá Bruno! Criei seu Diário Contínuo de Foco no Aftercare — você pode registrar quantas vezes quiser ao longo da semana.',
          ),
          createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
        },
        {
          conversationId: brunoConv.id,
          senderUserId: bruno.userId,
          contentEnc: encryptSeedText(
            'Show, Dra. Ana! Já fiz dois registros essa semana e percebi que meu pico de foco é logo depois do café da manhã.',
          ),
          createdAt: new Date(Date.now() - 90 * 60 * 1000),
        },
      ],
    });

    // Atividade Contínua com múltiplas entradas datadas (exclusiva do Bruno)
    const brunoContinuousBlocks = [
      {
        id: 'b_foco',
        type: 'SCALE',
        label: 'Qual foi seu nível de foco hoje?',
        min: 0,
        max: 10,
        minLabel: 'Muito disperso',
        maxLabel: 'Foco pleno',
      },
      {
        id: 'b_periodo',
        type: 'SINGLE_CHOICE',
        label: 'Em qual período rendeu melhor?',
        options: ['Manhã', 'Tarde', 'Noite'],
      },
      {
        id: 'b_obs',
        type: 'OPEN_TEXT',
        label: 'O que ajudou ou atrapalhou sua concentração?',
      },
    ];

    const brunoContinuousTask = await prisma.aftercareTask.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        sessionId: brunoPastSession.id,
        title: 'Diário Contínuo de Foco & Energia (TDAH)',
        description:
          'Registre brevemente como foi seu foco em diferentes dias da semana para identificarmos seus melhores horários.',
        category: AftercareTaskCategory.WORKSHEET,
        customCategoryLabel: 'Monitoramento Contínuo',
        pathwayName: 'Organização & Foco',
        frequencyLabel: 'Sempre que notar oscilação de foco',
        allowMultipleEntries: true,
        customBlocks: brunoContinuousBlocks,
        status: AftercareTaskStatus.IN_PROGRESS,
        dueDate: brunoNextStart,
      },
    });

    await prisma.aftercareTaskEntry.createMany({
      data: [
        {
          taskId: brunoContinuousTask.id,
          patientId: bruno.profileId,
          entryDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
          responsesEnc: encryptSeedText(
            JSON.stringify({
              b_foco: 8,
              b_periodo: 'Manhã',
              b_obs: 'Deixei o celular em outro cômodo e consegui terminar 2 blocos de 25 min seguidos.',
            }),
          ),
          reflectionEnc: encryptSeedText('Me senti bem mais leve sem checar mensagens a cada 5 min.'),
          difficultyRating: 2,
        },
        {
          taskId: brunoContinuousTask.id,
          patientId: bruno.profileId,
          entryDate: new Date(Date.now() - 20 * 60 * 60 * 1000),
          responsesEnc: encryptSeedText(
            JSON.stringify({
              b_foco: 4,
              b_periodo: 'Tarde',
              b_obs: 'Muitas reuniões encavaladas drenaram minha energia depois do almoço.',
            }),
          ),
          reflectionEnc: encryptSeedText('Preciso proteger uma pausa de 15 min antes das 14h.'),
          difficultyRating: 4,
        },
      ],
    });

    await prisma.aftercareTask.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        sessionId: brunoPastSession.id,
        title: 'Checklist de Abertura do Dia (3 passos)',
        description: 'Antes de abrir e-mails, defina apenas 3 prioridades realistas do dia.',
        category: AftercareTaskCategory.CHECKLIST,
        customCategoryLabel: 'Rotina Matinal',
        pathwayName: 'Organização & Foco',
        customBlocks: [
          {
            id: 'b_chk_1',
            type: 'CHECKLIST',
            label: 'Roteiro dos primeiros 15 minutos',
            options: [
              'Beber água antes do café',
              'Escolher no máximo 3 tarefas-chave',
              'Silenciar notificações por 1 hora',
            ],
          },
        ],
        status: AftercareTaskStatus.PENDING,
      },
    });

    await prisma.aftercareRecommendation.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        title: 'Podcast: Mentes Neurodivergentes — Estratégias de Rotina sem Culpa',
        type: RecommendationType.PODCAST,
        customTypeLabel: 'Podcast',
        description: 'Episódio de 22 min sobre planejamento visual para quem tem TDAH.',
        status: RecommendationStatus.IN_PROGRESS,
        isFavorite: true,
        patientNoteEnc: encryptSeedText(
          'Adorei a ideia de usar um quadro físico só com 3 post-its por dia!',
        ),
      },
    });

    const brunoMoods = [
      { daysAgo: 3, mood: 3, anxiety: 3, energy: 2, note: 'Dia cansativo com várias reuniões.' },
      { daysAgo: 2, mood: 4, anxiety: 2, energy: 4, note: 'Manhã muito produtiva usando blocos curtos.' },
      { daysAgo: 1, mood: 3, anxiety: 3, energy: 3, note: 'Mantive o ritmo sem me cobrar perfeição.' },
    ];
    for (const m of brunoMoods) {
      await prisma.moodEntry.create({
        data: {
          patientId: bruno.profileId,
          moodScore: m.mood,
          anxietyScore: m.anxiety,
          energyScore: m.energy,
          noteEnc: encryptSeedText(m.note),
          tags: ['foco', 'rotina'],
          sharedWithPsychologist: true,
          createdAt: new Date(Date.now() - m.daysAgo * 24 * 60 * 60 * 1000),
        },
      });
    }

    await prisma.crisisPlan.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        warningSignsEnc: encryptSeedText(
          'Paralisia diante da lista de tarefas, autocrítica intensa e vontade de adiar tudo.',
        ),
        copingStrategiesEnc: encryptSeedText(
          '1) Escolher UMA micro-tarefa de 5 minutos.\n2) Caminhar 10 minutos sem fones.\n3) Lembrar que progresso imperfeito conta.',
        ),
        trustedContactsEnc: encryptSeedText('Esposa (Fernanda) • Amigo (Diego)'),
      },
    });

    const brunoIntakeBlocks = [
      { id: 'in_motivo', type: 'OPEN_TEXT', label: 'O que motivou você a iniciar este ciclo?' },
      {
        id: 'in_rotina',
        type: 'SCALE',
        label: 'Como avalia seu nível de sobrecarga hoje?',
        min: 0,
        max: 10,
      },
    ];
    await prisma.intakeForm.create({
      data: {
        psychologistId: draAna.profileId,
        patientId: bruno.profileId,
        blocksSnapshot: brunoIntakeBlocks,
        customResponsesEnc: encryptSeedText(
          JSON.stringify({
            in_motivo:
              'Quero construir estratégias sustentáveis para lidar com o TDAH no trabalho sem entrar em exaustão.',
            in_rotina: 7,
          }),
        ),
      },
    });
  }

  console.log('Seed da Psicolaria concluído com sucesso!');
  console.log('Contas de demonstração:');
  console.log('  Paciente 1 (Dra. Ana): mariana@paciente.com / Paciente@123');
  console.log('  Paciente 2 (Dra. Ana): bruno@paciente.com / Paciente@123');
  console.log('  Psicóloga:             ana.mendes@psicolaria.com.br / Psicologo@123 (Convite: PSI-DRAANA)');
  console.log('  Admin:                 admin@psicolaria.com.br / Admin@1234');
}

main()
  .catch((err) => {
    console.error('Erro no seed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
