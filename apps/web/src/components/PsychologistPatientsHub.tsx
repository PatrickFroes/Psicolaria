'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCheck2,
  FileSignature,
  FileText,
  Heart,
  HeartHandshake,
  MessageCircleHeart,
  Plus,
  Receipt,
  Repeat,
  Save,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  Video,
  Wallet,
} from 'lucide-react';
import {
  AftercareBlock,
  RECOMMENDATION_TYPE_LABELS,
  RecommendationType,
  WORKSHEET_DEFINITIONS,
  WorksheetType,
} from '@psicolaria/shared';
import { ApiError, apiFetch, downloadAuthenticatedBlob } from '@/lib/api';
import { AftercareBlocksEditor, sanitizeAftercareBlocks } from './AftercareBlocksEditor';
import { formatAftercareBlockAnswer } from './AftercareBlocksRenderer';
import { StudioContract, StudioProfileDefaults, StudioReceipt } from './ContractsReceiptsStudio';
import { StudioTemplateItem } from './PsychologistAftercareStudio';

export interface HubPatientCard {
  patientId: string;
  name: string;
  email: string;
  origin: 'MARKETPLACE' | 'DIRECT_INVITE';
  mainGoals?: string[];
  aftercareStats: {
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    pendingFeedbackCount?: number;
  };
  nextSession?: {
    id: string;
    startsAt: string;
    modality: 'ONLINE' | 'IN_PERSON';
    status: string;
  } | null;
  pendingPaymentCount?: number;
  contractStatus?: 'ACCEPTED' | 'PENDING' | 'NONE';
  hasIntakeSubmitted?: boolean;
  contractAccepted: boolean;
  customSessionPriceCents?: number | null;
  customSessionDurationMinutes?: number | null;
  customCancellationNoticeHours?: number | null;
  billingNotes?: string | null;
  effectiveSessionPriceCents?: number;
  effectiveSessionDurationMinutes?: number;
  effectiveCancellationNoticeHours?: number;
}

export interface HubSessionItem {
  id: string;
  startsAt: string;
  durationMinutes: number;
  modality?: 'ONLINE' | 'IN_PERSON';
  status: string;
  priceCents: number;
  paymentTrackingStatus: string;
  googleMeetUrl: string | null;
  patient: { id: string; name: string };
  preSessionCheckIn: { moodScore: number; topTopics: string; highlightOfWeek: string | null } | null;
  receipt: { id: string; receiptNumber: string } | null;
}

export type PatientWorkspaceTab =
  | 'brief'
  | 'aftercare'
  | 'recommendations'
  | 'intake'
  | 'crisis'
  | 'care'
  | 'docs';

interface TaskEntryDetail {
  id: string;
  entryDate: string;
  responses: Record<string, unknown>;
  reflection: string | null;
  difficultyRating: number | null;
}

interface PatientTaskDetail {
  id: string;
  title: string;
  description: string;
  category: string;
  customCategoryLabel?: string | null;
  worksheetType: WorksheetType | null;
  pathwayName: string | null;
  frequencyLabel: string | null;
  resourceUrl: string | null;
  checklistItems: string[];
  customBlocks?: AftercareBlock[];
  allowMultipleEntries?: boolean;
  entries?: TaskEntryDetail[];
  checklistCompleted: number[];
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
  dueDate: string | null;
  patientReflection: string | null;
  worksheetResponses: Record<string, unknown> | null;
  difficultyRating: number | null;
  psychologistFeedback: string | null;
  psychologistFeedbackAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

interface PatientRecDetail {
  id: string;
  title: string;
  type: string;
  customTypeLabel?: string | null;
  description: string | null;
  url: string | null;
  status: 'SAVED' | 'IN_PROGRESS' | 'COMPLETED';
  isFavorite: boolean;
  patientNote: string | null;
  createdAt: string;
}

interface SharedMoodItem {
  id: string;
  moodScore: number;
  anxietyScore: number | null;
  energyScore: number | null;
  note: string | null;
  tags?: string[];
  createdAt: string;
}

interface PreSessionBriefData {
  patientName: string;
  nextSession: {
    id: string;
    startsAt: string;
    modality: 'ONLINE' | 'IN_PERSON';
    googleMeetUrl: string | null;
    preSessionCheckIn: {
      moodScore: number;
      topTopics: string;
      highlightOfWeek: string | null;
    } | null;
  } | null;
  moodSummary: {
    count: number;
    avgMood: number | null;
    avgAnxiety: number | null;
    avgEnergy: number | null;
    topTags: Array<{ tag: string; count: number }>;
    recentNotes: Array<{ createdAt: string; moodScore: number; note: string | null }>;
  };
  aftercareSummary: {
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    totalContinuousEntries: number;
    recentTasks: PatientTaskDetail[];
  };
  recentRecommendations: Array<{
    id: string;
    title: string;
    typeLabel: string;
    status: string;
    isFavorite: boolean;
    patientNote: string | null;
  }>;
  intakeSummary: {
    submittedAt: string;
    blocksSnapshot: AftercareBlock[];
    customResponses: Record<string, unknown> | null;
    mainReason: string | null;
  } | null;
}

interface PatientIntakeDetail {
  id: string;
  mainReason: string | null;
  blocksSnapshot: AftercareBlock[];
  customResponses: Record<string, unknown> | null;
  submittedAt: string;
}

const DEFAULT_CONTRACT_TEMPLATE = `1. DO ATENDIMENTO E SIGILO
As sessões de psicoterapia com {{PSICOLOGO}} (CRP {{CRP}}) têm duração de {{DURACAO}} e seguem rigorosamente o sigilo profissional previsto no Código de Ética Profissional do Psicólogo (CFP).

2. HONORÁRIOS E FREQUÊNCIA
O valor combinado por sessão para {{PACIENTE}} é de {{VALOR}}, com pagamento acordado diretamente com o profissional.

3. REMARCAÇÕES E CANCELAMENTOS
Caso não possa comparecer, o aviso deve ser feito com antecedência mínima de {{CANCELAMENTO_HORAS}} horas para remarcação sem cobrança.`;

const REC_FORMAT_SUGGESTIONS: Array<{ label: string; enumType: RecommendationType }> = [
  { label: 'Livro', enumType: 'BOOK' },
  { label: 'Vídeo', enumType: 'VIDEO' },
  { label: 'Podcast', enumType: 'PODCAST' },
  { label: 'Filme / Série', enumType: 'MOVIE_SERIES' },
  { label: 'Artigo / Texto', enumType: 'ARTICLE' },
  { label: 'Áudio Guiado', enumType: 'AUDIO_EXERCISE' },
  { label: 'Música / Playlist', enumType: 'PLAYLIST_MUSIC' },
  { label: 'Ferramenta / Prática', enumType: 'TOOL' },
];

const DIFFICULTY_LABELS: Record<number, string> = {
  1: 'Muito leve',
  2: 'Tranquila',
  3: 'Moderada',
  4: 'Desafiadora',
  5: 'Intensa',
};

const PATIENT_AVATAR_PALETTE = [
  { bg: 'bg-[#2d4a3e]', text: 'text-white' },
  { bg: 'bg-[#24556b]', text: 'text-white' },
  { bg: 'bg-[#7a4b2a]', text: 'text-white' },
  { bg: 'bg-[#56416b]', text: 'text-white' },
  { bg: 'bg-[#3d6349]', text: 'text-white' },
];

function getPatientAvatarColor(patientId: string) {
  let hash = 0;
  for (let i = 0; i < patientId.length; i += 1) {
    hash = (hash * 31 + patientId.charCodeAt(i)) | 0;
  }
  return PATIENT_AVATAR_PALETTE[Math.abs(hash) % PATIENT_AVATAR_PALETTE.length];
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function centsToReaisInput(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function reaisInputToCents(raw: string) {
  const parsed = Number.parseFloat(raw.replace(/[^\d.,]/g, '').replace(',', '.'));
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

const PAGE_SIZE = 15;

export function PsychologistPatientsHub({
  psychologistName,
  profile,
  patients,
  sessions,
  receipts,
  templates,
  initialPatientId,
  initialSubTab,
  initialReceiptSessionId,
  onClearInitialFocus,
  onOpenClinicTemplates,
  onCompleteSession,
  onReloadParent,
  onNotify,
}: {
  psychologistName: string;
  profile: StudioProfileDefaults | null;
  patients: HubPatientCard[];
  sessions: HubSessionItem[];
  receipts: StudioReceipt[];
  templates: StudioTemplateItem[];
  initialPatientId?: string | null;
  initialSubTab?: PatientWorkspaceTab | null;
  initialReceiptSessionId?: string | null;
  onClearInitialFocus?: () => void;
  onOpenClinicTemplates: (section?: 'library' | 'intake' | 'contract' | 'receipt') => void;
  onCompleteSession: (sessionId: string) => Promise<void>;
  onReloadParent: () => Promise<void>;
  onNotify: (n: { type: 'ok' | 'err'; text: string }) => void;
}) {
  // Nível 1 (Carteira) vs Nível 2 (Pasta do Paciente)
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(
    initialPatientId || null,
  );
  const [workspaceTab, setWorkspaceTab] = useState<PatientWorkspaceTab>(initialSubTab || 'brief');

  // Filtros e paginação da Carteira de Pacientes (escala para dezenas/centenas de clientes)
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState<
    'ALL' | 'ATTENTION' | 'UPCOMING' | 'CUSTOM_DEAL' | 'DIRECT_INVITE' | 'MARKETPLACE'
  >('ALL');
  const [sortBy, setSortBy] = useState<'NEXT_SESSION' | 'NAME' | 'PENDING'>('NEXT_SESSION');
  const [page, setPage] = useState(1);

  // Dados carregados da pasta do paciente ativo
  const [patientTasks, setPatientTasks] = useState<PatientTaskDetail[]>([]);
  const [patientRecs, setPatientRecs] = useState<PatientRecDetail[]>([]);
  const [patientMoods, setPatientMoods] = useState<SharedMoodItem[]>([]);
  const [patientContracts, setPatientContracts] = useState<StudioContract[]>([]);
  const [briefData, setBriefData] = useState<PreSessionBriefData | null>(null);
  const [patientIntake, setPatientIntake] = useState<PatientIntakeDetail | null>(null);
  const [loadingPatient, setLoadingPatient] = useState(false);
  const loadSeqRef = useRef(0);

  // Aftercare — criar atividade sob medida
  const [showTaskComposer, setShowTaskComposer] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [customCategoryLabel, setCustomCategoryLabel] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [pathwayName, setPathwayName] = useState('');
  const [frequencyLabel, setFrequencyLabel] = useState('');
  const [dueDateStr, setDueDateStr] = useState('');
  const [blocks, setBlocks] = useState<AftercareBlock[]>([]);
  const [allowMultipleEntries, setAllowMultipleEntries] = useState(false);
  const [saveTaskAsTemplate, setSaveTaskAsTemplate] = useState(false);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [savingFeedbackId, setSavingFeedbackId] = useState<string | null>(null);

  // Recomendações
  const [recTitle, setRecTitle] = useState('');
  const [recType, setRecType] = useState<RecommendationType>('TOOL');
  const [recCustomTypeLabel, setRecCustomTypeLabel] = useState('');
  const [recDesc, setRecDesc] = useState('');
  const [recUrl, setRecUrl] = useState('');
  const [saveRecAsTemplate, setSaveRecAsTemplate] = useState(false);
  const [submittingRec, setSubmittingRec] = useState(false);

  // Plano de Cuidado
  const [warningSigns, setWarningSigns] = useState('');
  const [copingStrategies, setCopingStrategies] = useState('');
  const [trustedContacts, setTrustedContacts] = useState('');
  const [savingCrisis, setSavingCrisis] = useState(false);

  // Combinados individuais (inline na aba Sessões & Combinados)
  const [customPriceInput, setCustomPriceInput] = useState('');
  const [customDurationInput, setCustomDurationInput] = useState('');
  const [customCancelInput, setCustomCancelInput] = useState('');
  const [billingNotesInput, setBillingNotesInput] = useState('');
  const [savingCareSettings, setSavingCareSettings] = useState(false);

  // Contratos & Recibos do paciente
  const [showContractForm, setShowContractForm] = useState(false);
  const [contractTitle, setContractTitle] = useState('');
  const [contractFeeReais, setContractFeeReais] = useState('180,00');
  const [contractCancelHours, setContractCancelHours] = useState(24);
  const [contractBody, setContractBody] = useState('');
  const [sendingContract, setSendingContract] = useState(false);

  const [issueSessionId, setIssueSessionId] = useState('');
  const [issuePayerName, setIssuePayerName] = useState('');
  const [issuePayerCpf, setIssuePayerCpf] = useState('');
  const [issueAmountReais, setIssueAmountReais] = useState('180,00');
  const [issueTaxRegime, setIssueTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>(
    'PF_RECEITA_SAUDE',
  );
  const [issueDesc, setIssueDesc] = useState('');
  const [issueFooter, setIssueFooter] = useState('');
  const [issuingReceipt, setIssuingReceipt] = useState(false);

  // Sincroniza navegação vinda da Agenda ou Financeiro
  useEffect(() => {
    if (initialPatientId) {
      setSelectedPatientId(initialPatientId);
      setWorkspaceTab(initialSubTab || 'brief');
      if (initialReceiptSessionId) {
        setIssueSessionId(initialReceiptSessionId);
      }
      onClearInitialFocus?.();
    }
  }, [initialPatientId, initialSubTab, initialReceiptSessionId, onClearInitialFocus]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.patientId === selectedPatientId) || null,
    [patients, selectedPatientId],
  );

  const patientSessions = useMemo(
    () =>
      selectedPatientId
        ? sessions
            .filter((s) => s.patient.id === selectedPatientId)
            .sort((a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime())
        : [],
    [sessions, selectedPatientId],
  );

  const patientSessionsWithoutReceipt = useMemo(
    () => patientSessions.filter((s) => !s.receipt && !s.status.startsWith('CANCELLED')),
    [patientSessions],
  );

  const patientReceipts = useMemo(() => {
    if (!selectedPatientId) return [];
    const sessionIds = new Set(patientSessions.map((s) => s.id));
    return receipts.filter(
      (r) => r.patientId === selectedPatientId || sessionIds.has(r.sessionId),
    );
  }, [receipts, selectedPatientId, patientSessions]);

  const taskTemplates = useMemo(() => templates.filter((t) => t.kind === 'TASK'), [templates]);
  const recTemplates = useMemo(
    () => templates.filter((t) => t.kind === 'RECOMMENDATION'),
    [templates],
  );

  // Hidrata combinados e rascunhos de contrato/recibo quando muda o paciente
  const hydrateContractDraft = useCallback(
    (patient: HubPatientCard) => {
      const feeCents = patient.effectiveSessionPriceCents ?? profile?.sessionPriceCents ?? 18000;
      const feeStr = centsToReaisInput(feeCents);
      const durMin =
        patient.effectiveSessionDurationMinutes ?? profile?.sessionDurationMinutes ?? 50;
      const cancelH =
        patient.effectiveCancellationNoticeHours ?? profile?.cancellationPolicyHours ?? 24;
      const rawTpl = profile?.defaultContractTerms || DEFAULT_CONTRACT_TEMPLATE;
      setContractTitle(profile?.defaultContractTitle || `Contrato Terapêutico — ${psychologistName}`);
      setContractFeeReais(feeStr);
      setContractCancelHours(cancelH);
      setContractBody(
        rawTpl
          .replace(/\{\{PACIENTE\}\}/g, patient.name)
          .replace(/\{\{PSICOLOGO\}\}/g, psychologistName)
          .replace(/\{\{CRP\}\}/g, profile?.crpNumber || 'Em validação')
          .replace(/\{\{VALOR\}\}/g, `R$ ${feeStr}`)
          .replace(/\{\{DURACAO\}\}/g, `${durMin} minutos`)
          .replace(/\{\{CANCELAMENTO_HORAS\}\}/g, String(cancelH)),
      );
    },
    [profile, psychologistName],
  );

  const hydrateReceiptDraft = useCallback(
    (session: HubSessionItem) => {
      setIssueSessionId(session.id);
      setIssuePayerName(session.patient.name);
      setIssuePayerCpf('');
      setIssueAmountReais(centsToReaisInput(session.priceCents));
      setIssueTaxRegime(profile?.taxRegime || 'PF_RECEITA_SAUDE');
      const dt = new Date(session.startsAt).toLocaleDateString('pt-BR');
      const modPt = session.modality === 'IN_PERSON' ? 'Presencial' : 'Online';
      const baseDesc =
        profile?.defaultReceiptDescription ||
        'Sessão de Psicoterapia Individual ({{DURACAO}}, {{MODALIDADE}}) realizada em {{DATA}}';
      setIssueDesc(
        baseDesc
          .replace(/\{\{DURACAO\}\}/g, `${session.durationMinutes} min`)
          .replace(/\{\{DATA\}\}/g, dt)
          .replace(/\{\{MODALIDADE\}\}/g, modPt),
      );
      setIssueFooter(
        profile?.receiptFooterNotes ||
          'Recibo válido para reembolso de plano de saúde e organização fiscal (Receita Saúde / IR).',
      );
    },
    [profile],
  );

  const loadPatientWorkspace = useCallback(async (pid: string) => {
    const seq = ++loadSeqRef.current;
    setPatientTasks([]);
    setPatientRecs([]);
    setPatientMoods([]);
    setPatientContracts([]);
    setBriefData(null);
    setPatientIntake(null);
    setWarningSigns('');
    setCopingStrategies('');
    setTrustedContacts('');
    setFeedbackDrafts({});
    setShowTaskComposer(false);
    setShowContractForm(false);
    setLoadingPatient(true);

    try {
      const [tasksRes, recsRes, moodsRes, crisisRes, briefRes, intakeRes, allContracts] =
        await Promise.all([
          apiFetch<PatientTaskDetail[]>(`/aftercare/tasks?patientId=${pid}`).catch(() => []),
          apiFetch<PatientRecDetail[]>(`/aftercare/recommendations?patientId=${pid}`).catch(
            () => [],
          ),
          apiFetch<SharedMoodItem[]>(`/aftercare/mood?patientId=${pid}`).catch(() => []),
          apiFetch<{
            plans: Array<{
              warningSigns: string | null;
              copingStrategies: string;
              trustedContacts: string | null;
            }>;
          }>(`/aftercare/crisis-plan?patientId=${pid}`).catch(() => ({ plans: [] })),
          apiFetch<PreSessionBriefData>(`/aftercare/pre-session-brief/${pid}`).catch(() => null),
          apiFetch<PatientIntakeDetail | null>(`/clinical/intake/${pid}`).catch(() => null),
          apiFetch<StudioContract[]>('/clinical/contracts').catch(() => []),
        ]);

      if (loadSeqRef.current !== seq) return;

      setPatientTasks(tasksRes);
      setPatientRecs(recsRes);
      setPatientMoods(moodsRes);
      setBriefData(briefRes);
      setPatientIntake(intakeRes);
      setPatientContracts(allContracts.filter((c) => c.patientId === pid));

      const firstPlan = crisisRes.plans[0];
      setWarningSigns(firstPlan?.warningSigns || '');
      setCopingStrategies(firstPlan?.copingStrategies || '');
      setTrustedContacts(firstPlan?.trustedContacts || '');
    } finally {
      if (loadSeqRef.current === seq) {
        setLoadingPatient(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!selectedPatientId) return;
    loadPatientWorkspace(selectedPatientId);
  }, [selectedPatientId, loadPatientWorkspace]);

  useEffect(() => {
    if (!selectedPatient) return;
    setCustomPriceInput(
      selectedPatient.customSessionPriceCents !== null &&
        selectedPatient.customSessionPriceCents !== undefined
        ? centsToReaisInput(selectedPatient.customSessionPriceCents)
        : '',
    );
    setCustomDurationInput(
      selectedPatient.customSessionDurationMinutes
        ? String(selectedPatient.customSessionDurationMinutes)
        : '',
    );
    setCustomCancelInput(
      selectedPatient.customCancellationNoticeHours
        ? String(selectedPatient.customCancellationNoticeHours)
        : '',
    );
    setBillingNotesInput(selectedPatient.billingNotes || '');
    hydrateContractDraft(selectedPatient);
  }, [selectedPatient, hydrateContractDraft]);

  useEffect(() => {
    if (!selectedPatientId) return;
    const preselected = patientSessionsWithoutReceipt.find((s) => s.id === issueSessionId);
    const target = preselected || patientSessionsWithoutReceipt[0];
    if (target) {
      hydrateReceiptDraft(target);
    } else {
      setIssueSessionId('');
      setIssuePayerCpf('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPatientId, patientSessionsWithoutReceipt.length]);

  // =========================================================================
  // MÉTRICAS E FILTRAGEM DA CARTEIRA DE PACIENTES (NÍVEL 1)
  // =========================================================================
  const directoryMetrics = useMemo(() => {
    const sevenDaysMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    let upcoming7d = 0;
    let needsAttention = 0;
    let customDeals = 0;

    for (const p of patients) {
      if (p.nextSession && new Date(p.nextSession.startsAt).getTime() <= sevenDaysMs) {
        upcoming7d += 1;
      }
      const hasAttention =
        (p.aftercareStats.pendingFeedbackCount || 0) > 0 ||
        p.contractStatus === 'PENDING' ||
        (p.pendingPaymentCount || 0) > 0;
      if (hasAttention) needsAttention += 1;
      const hasCustom =
        (p.customSessionPriceCents !== null && p.customSessionPriceCents !== undefined) ||
        Boolean(p.customSessionDurationMinutes) ||
        Boolean(p.billingNotes);
      if (hasCustom) customDeals += 1;
    }

    return { total: patients.length, upcoming7d, needsAttention, customDeals };
  }, [patients]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sevenDaysMs = Date.now() + 7 * 24 * 60 * 60 * 1000;

    const list = patients.filter((p) => {
      if (q) {
        const hay = `${p.name} ${p.email} ${p.billingNotes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (directoryFilter === 'ATTENTION') {
        return (
          (p.aftercareStats.pendingFeedbackCount || 0) > 0 ||
          p.contractStatus === 'PENDING' ||
          (p.pendingPaymentCount || 0) > 0
        );
      }
      if (directoryFilter === 'UPCOMING') {
        return Boolean(
          p.nextSession && new Date(p.nextSession.startsAt).getTime() <= sevenDaysMs,
        );
      }
      if (directoryFilter === 'CUSTOM_DEAL') {
        return (
          (p.customSessionPriceCents !== null && p.customSessionPriceCents !== undefined) ||
          Boolean(p.customSessionDurationMinutes) ||
          Boolean(p.billingNotes)
        );
      }
      if (directoryFilter === 'DIRECT_INVITE') return p.origin === 'DIRECT_INVITE';
      if (directoryFilter === 'MARKETPLACE') return p.origin === 'MARKETPLACE';
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'NAME') return a.name.localeCompare(b.name, 'pt-BR');
      if (sortBy === 'PENDING') {
        const score = (p: HubPatientCard) =>
          (p.aftercareStats.pendingFeedbackCount || 0) * 3 +
          (p.contractStatus === 'PENDING' ? 2 : 0) +
          (p.pendingPaymentCount || 0);
        return score(b) - score(a);
      }
      // NEXT_SESSION
      const tA = a.nextSession ? new Date(a.nextSession.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
      const tB = b.nextSession ? new Date(b.nextSession.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
      if (tA !== tB) return tA - tB;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  }, [patients, searchQuery, directoryFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredDirectory.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedPatients = filteredDirectory.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  // =========================================================================
  // AÇÕES DA PASTA DO PACIENTE (NÍVEL 2)
  // =========================================================================
  function loadTaskTemplateIntoComposer(tplId: string) {
    const tpl = taskTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    setTaskTitle(tpl.title);
    setTaskDesc(tpl.description || '');
    setCustomCategoryLabel(tpl.customCategoryLabel || '');
    setFrequencyLabel(tpl.frequencyLabel || '');
    setAllowMultipleEntries(Boolean(tpl.allowMultipleEntries));
    if (Array.isArray(tpl.customBlocks) && tpl.customBlocks.length > 0) {
      setBlocks(
        tpl.customBlocks.map((b, i) => ({
          ...b,
          id: `blk_${Date.now().toString(36)}_${i}`,
          options: b.options ? [...b.options] : undefined,
        })),
      );
    } else if (tpl.checklistItems && tpl.checklistItems.length > 0) {
      setBlocks([
        {
          id: `blk_${Date.now().toString(36)}_chk`,
          type: 'CHECKLIST',
          label: 'Passos combinados',
          options: [...tpl.checklistItems],
        },
      ]);
    } else {
      setBlocks([]);
    }
    setShowTaskComposer(true);
    onNotify({
      type: 'ok',
      text: `Modelo "${tpl.title}" carregado — adapte livremente para ${selectedPatient?.name || 'o paciente'}.`,
    });
  }

  function loadRecTemplateIntoComposer(tplId: string) {
    const tpl = recTemplates.find((t) => t.id === tplId);
    if (!tpl) return;
    setRecTitle(tpl.title);
    setRecDesc(tpl.description || '');
    setRecCustomTypeLabel(tpl.customTypeLabel || '');
    if (tpl.recommendationType) setRecType(tpl.recommendationType as RecommendationType);
    setRecUrl(tpl.url || '');
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatientId) return;
    setSubmittingTask(true);
    try {
      const sanitizedBlocks = sanitizeAftercareBlocks(blocks);
      const hasChecklist = sanitizedBlocks.some((b) => b.type === 'CHECKLIST');
      const hasBreathing = sanitizedBlocks.some((b) => b.type === 'BREATHING_TIMER');
      const hasStructured = sanitizedBlocks.some(
        (b) => b.type === 'SCALE' || b.type === 'SINGLE_CHOICE' || b.type === 'MULTI_CHOICE',
      );
      const inferredCategory = hasBreathing
        ? 'BREATHING_MINDFULNESS'
        : hasChecklist && !hasStructured
          ? 'CHECKLIST'
          : sanitizedBlocks.length > 0
            ? 'WORKSHEET'
            : 'REFLECTION';

      await apiFetch('/aftercare/tasks', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          category: inferredCategory,
          ...(customCategoryLabel.trim()
            ? { customCategoryLabel: customCategoryLabel.trim() }
            : {}),
          ...(pathwayName.trim() ? { pathwayName: pathwayName.trim() } : {}),
          ...(frequencyLabel.trim() ? { frequencyLabel: frequencyLabel.trim() } : {}),
          ...(dueDateStr ? { dueDate: new Date(`${dueDateStr}T23:59:00-03:00`).toISOString() } : {}),
          ...(sanitizedBlocks.length > 0 ? { customBlocks: sanitizedBlocks } : {}),
          allowMultipleEntries,
          saveAsTemplate: saveTaskAsTemplate,
        }),
      });

      setTaskTitle('');
      setCustomCategoryLabel('');
      setTaskDesc('');
      setPathwayName('');
      setFrequencyLabel('');
      setDueDateStr('');
      setBlocks([]);
      setAllowMultipleEntries(false);
      setSaveTaskAsTemplate(false);
      setShowTaskComposer(false);
      onNotify({
        type: 'ok',
        text: `Atividade enviada para ${selectedPatient?.name || 'o paciente'}!`,
      });
      await Promise.all([loadPatientWorkspace(selectedPatientId), onReloadParent()]);
    } catch (err) {
      onNotify({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.details?.map((d) => d.message).join(' ') || err.message
            : err instanceof Error
              ? err.message
              : 'Verifique os campos da atividade.',
      });
    } finally {
      setSubmittingTask(false);
    }
  }

  async function handleSendFeedback(taskId: string) {
    const text = (feedbackDrafts[taskId] || '').trim();
    if (text.length < 2 || !selectedPatientId) return;
    setSavingFeedbackId(taskId);
    try {
      await apiFetch(`/aftercare/tasks/${taskId}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback: text }),
      });
      setFeedbackDrafts((prev) => ({ ...prev, [taskId]: '' }));
      onNotify({ type: 'ok', text: 'Retorno enviado ao paciente!' });
      await Promise.all([loadPatientWorkspace(selectedPatientId), onReloadParent()]);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao enviar retorno.',
      });
    } finally {
      setSavingFeedbackId(null);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!selectedPatientId) return;
    try {
      await apiFetch(`/aftercare/tasks/${taskId}`, { method: 'DELETE' });
      onNotify({ type: 'ok', text: 'Atividade removida.' });
      await Promise.all([loadPatientWorkspace(selectedPatientId), onReloadParent()]);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao remover atividade.',
      });
    }
  }

  async function handleCreateRecommendation(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatientId) return;
    setSubmittingRec(true);
    try {
      await apiFetch('/aftercare/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId,
          title: recTitle.trim(),
          type: recType,
          ...(recCustomTypeLabel.trim() ? { customTypeLabel: recCustomTypeLabel.trim() } : {}),
          description: recDesc.trim() || undefined,
          url: recUrl.trim() || undefined,
          saveAsTemplate: saveRecAsTemplate,
        }),
      });
      setRecTitle('');
      setRecCustomTypeLabel('');
      setRecDesc('');
      setRecUrl('');
      setSaveRecAsTemplate(false);
      onNotify({
        type: 'ok',
        text: `Recomendação enviada para ${selectedPatient?.name || 'o paciente'}!`,
      });
      await Promise.all([loadPatientWorkspace(selectedPatientId), onReloadParent()]);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Verifique o link informado.',
      });
    } finally {
      setSubmittingRec(false);
    }
  }

  async function handleSaveCrisisPlan(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatientId || copingStrategies.trim().length < 5) return;
    setSavingCrisis(true);
    try {
      await apiFetch('/aftercare/crisis-plan', {
        method: 'PUT',
        body: JSON.stringify({
          patientId: selectedPatientId,
          warningSigns: warningSigns.trim() || undefined,
          copingStrategies: copingStrategies.trim(),
          trustedContacts: trustedContacts.trim() || undefined,
        }),
      });
      onNotify({ type: 'ok', text: 'Plano de Cuidado atualizado!' });
      await loadPatientWorkspace(selectedPatientId);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar plano de cuidado.',
      });
    } finally {
      setSavingCrisis(false);
    }
  }

  async function handleSaveCareSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatient) return;
    setSavingCareSettings(true);
    try {
      const parsedPrice = customPriceInput.trim()
        ? Math.round(
            Number.parseFloat(customPriceInput.replace(/[^\d.,]/g, '').replace(',', '.')) * 100,
          )
        : null;

      await apiFetch(
        `/profiles/psychologist/patients/${selectedPatient.patientId}/care-settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            customSessionPriceCents:
              parsedPrice !== null && !Number.isNaN(parsedPrice) ? parsedPrice : null,
            customSessionDurationMinutes: customDurationInput
              ? Number(customDurationInput)
              : null,
            customCancellationNoticeHours: customCancelInput ? Number(customCancelInput) : null,
            billingNotes: billingNotesInput.trim() || null,
          }),
        },
      );
      onNotify({
        type: 'ok',
        text: `Combinados de ${selectedPatient.name} atualizados!`,
      });
      await onReloadParent();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Verifique os valores informados.',
      });
    } finally {
      setSavingCareSettings(false);
    }
  }

  async function handleSendContract(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPatientId) return;
    setSendingContract(true);
    try {
      await apiFetch('/clinical/contracts', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedPatientId,
          title: contractTitle.trim() || `Contrato Terapêutico — ${psychologistName}`,
          termsBody: contractBody.trim(),
          sessionFeeCents: reaisInputToCents(contractFeeReais),
          cancellationNoticeHours: Number(contractCancelHours),
        }),
      });
      setShowContractForm(false);
      onNotify({
        type: 'ok',
        text: `Contrato enviado para ${selectedPatient?.name || 'o paciente'}!`,
      });
      await Promise.all([loadPatientWorkspace(selectedPatientId), onReloadParent()]);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao enviar contrato.',
      });
    } finally {
      setSendingContract(false);
    }
  }

  async function handleIssueReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!issueSessionId) return;
    setIssuingReceipt(true);
    try {
      const cleanCpf = issuePayerCpf.replace(/\D/g, '');
      const rec = await apiFetch<{ receiptNumber: string }>('/clinical/receipts', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: issueSessionId,
          taxRegime: issueTaxRegime,
          payerName: issuePayerName.trim() || undefined,
          payerCpf: cleanCpf.length === 11 ? cleanCpf : undefined,
          amountCents: reaisInputToCents(issueAmountReais),
          serviceDescription: issueDesc.trim() || undefined,
          footerNotes: issueFooter.trim() || undefined,
        }),
      });
      setIssuePayerCpf('');
      onNotify({
        type: 'ok',
        text: `Recibo ${rec.receiptNumber} emitido com sucesso!`,
      });
      await onReloadParent();
    } catch (err) {
      onNotify({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.details?.map((d) => d.message).join(' ') || err.message
            : 'Erro ao emitir recibo.',
      });
    } finally {
      setIssuingReceipt(false);
    }
  }

  // =========================================================================
  // RENDER NÍVEL 1: CARTEIRA ESCALÁVEL DE PACIENTES
  // =========================================================================
  if (!selectedPatient) {
    return (
      <div className="space-y-6">
        {/* Métricas da Carteira */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="psi-card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6b7b75]">
              Pacientes ativos
            </p>
            <p className="font-editorial mt-1.5 text-2xl font-bold text-[#1a2420]">
              {directoryMetrics.total}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6b7b75]">Vínculos em acompanhamento</p>
          </div>

          <div className="psi-card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6b7b75]">
              Próximos 7 dias
            </p>
            <p className="font-editorial mt-1.5 text-2xl font-bold text-[#2d4a3e]">
              {directoryMetrics.upcoming7d}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6b7b75]">Pacientes com sessão agendada</p>
          </div>

          <div className="psi-card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6b7b75]">
              Pedem atenção
            </p>
            <p className="font-editorial mt-1.5 text-2xl font-bold text-[#c47c2b]">
              {directoryMetrics.needsAttention}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6b7b75]">
              Retorno de Aftercare, contrato ou pagamento
            </p>
          </div>

          <div className="psi-card p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#6b7b75]">
              Combinados próprios
            </p>
            <p className="font-editorial mt-1.5 text-2xl font-bold text-[#1a2420]">
              {directoryMetrics.customDeals}
            </p>
            <p className="mt-0.5 text-[11px] text-[#6b7b75]">
              Valor, duração ou regra personalizada
            </p>
          </div>
        </div>

        {/* Barra de Busca, Filtros Rápidos e Ordenação */}
        <section className="psi-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                <Users className="h-5 w-5 text-[#2d4a3e]" />
                Carteira de Pacientes
              </h2>
              <p className="text-xs text-[#6b7b75]">
                Abra a pasta de qualquer paciente para acompanhar Aftercare, resumo pré-sessão,
                combinados, contratos e recibos.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onOpenClinicTemplates('library')}
              className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Gerenciar Modelos da Clínica ({templates.length})
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9aaba5]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar paciente por nome, e-mail ou combinado..."
                className="psi-input min-h-[40px] w-full pr-3 pl-9 text-xs"
              />
            </div>

            <select
              aria-label="Ordenar pacientes"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="psi-input min-h-[40px] w-full px-3 text-xs sm:w-auto"
            >
              <option value="NEXT_SESSION">Ordenar: Próxima sessão</option>
              <option value="PENDING">Ordenar: Pendências primeiro</option>
              <option value="NAME">Ordenar: Nome (A–Z)</option>
            </select>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                { id: 'ALL', label: `Todos (${patients.length})` },
                { id: 'ATTENTION', label: `Com pendências (${directoryMetrics.needsAttention})` },
                { id: 'UPCOMING', label: `Sessão próxima (${directoryMetrics.upcoming7d})` },
                { id: 'CUSTOM_DEAL', label: `Combinado especial (${directoryMetrics.customDeals})` },
                { id: 'DIRECT_INVITE', label: 'Particulares' },
                { id: 'MARKETPLACE', label: 'Marketplace' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => {
                  setDirectoryFilter(chip.id);
                  setPage(1);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  directoryFilter === chip.id
                    ? 'bg-[#2d4a3e] text-white'
                    : 'border border-[#e4e0da] bg-[#faf8f5] text-[#6b7b75] hover:border-[#2d4a3e]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Tabela Escalável */}
          {patients.length === 0 ? (
            <div className="mt-6 rounded-[12px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-10 text-center">
              <p className="font-editorial text-lg font-bold text-[#1a2420]">
                Nenhum paciente vinculado ainda
              </p>
              <p className="mt-1 text-xs text-[#6b7b75]">
                Compartilhe seu código de convite com seus pacientes particulares ou sua página
                pública para começar.
              </p>
            </div>
          ) : paginatedPatients.length === 0 ? (
            <div className="mt-6 rounded-[12px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-8 text-center text-xs text-[#6b7b75]">
              Nenhum paciente corresponde aos filtros selecionados.
            </div>
          ) : (
            <>
              {/* Cards responsivos no mobile (< md) */}
              <div className="mt-5 space-y-3 md:hidden">
                {paginatedPatients.map((p) => {
                  const avatar = getPatientAvatarColor(p.patientId);
                  const pendingFb = p.aftercareStats.pendingFeedbackCount || 0;
                  return (
                    <button
                      key={p.patientId}
                      type="button"
                      onClick={() => {
                        setSelectedPatientId(p.patientId);
                        setWorkspaceTab('brief');
                      }}
                      className="w-full rounded-[12px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-left transition active:bg-[#e8eeea]/50"
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatar.bg} ${avatar.text}`}
                        >
                          {getInitials(p.name)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-[#1a2420]">{p.name}</p>
                          <p className="text-[11px] text-[#6b7b75]">
                            {p.effectiveSessionPriceCents !== undefined
                              ? formatBRL(p.effectiveSessionPriceCents)
                              : 'Padrão'}{' '}
                            • {p.effectiveSessionDurationMinutes || 50}m • Aftercare{' '}
                            {p.aftercareStats.completionRate}%
                          </p>
                        </div>
                        <ArrowRight className="h-4 w-4 shrink-0 text-[#2d4a3e]" />
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                        {p.nextSession && (
                          <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#1a2420]">
                            Próx.:{' '}
                            {new Date(p.nextSession.startsAt).toLocaleDateString('pt-BR', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </span>
                        )}
                        {pendingFb > 0 && (
                          <span className="rounded-full bg-[#fef3e2] px-2.5 py-0.5 font-bold text-[#9a5f17]">
                            {pendingFb} retorno(s)
                          </span>
                        )}
                        <span className="rounded-full bg-[#e8eeea] px-2.5 py-0.5 font-bold text-[#2d4a3e]">
                          {p.contractStatus === 'ACCEPTED' || p.contractAccepted
                            ? 'Contrato aceito'
                            : p.contractStatus === 'PENDING'
                              ? 'Contrato pendente'
                              : 'Sem contrato'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Tabela completa em md+ */}
              <div className="mt-5 hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e4e0da] text-[11px] uppercase tracking-wider text-[#6b7b75]">
                    <th className="py-3 pr-4">Paciente</th>
                    <th className="py-3 pr-4">Próxima sessão</th>
                    <th className="py-3 pr-4">Aftercare</th>
                    <th className="py-3 pr-4">Contrato</th>
                    <th className="py-3 pr-4">Combinado</th>
                    <th className="py-3 text-right">Pasta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eeebe6]">
                  {paginatedPatients.map((p) => {
                    const avatar = getPatientAvatarColor(p.patientId);
                    const hasCustom =
                      (p.customSessionPriceCents !== null &&
                        p.customSessionPriceCents !== undefined) ||
                      Boolean(p.customSessionDurationMinutes) ||
                      Boolean(p.billingNotes);
                    const pendingFb = p.aftercareStats.pendingFeedbackCount || 0;

                    return (
                      <tr
                        key={p.patientId}
                        onClick={() => {
                          setSelectedPatientId(p.patientId);
                          setWorkspaceTab('brief');
                        }}
                        className="cursor-pointer transition hover:bg-[#faf8f5]"
                      >
                        <td className="py-3.5 pr-4">
                          <div className="flex items-center gap-3">
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${avatar.bg} ${avatar.text}`}
                            >
                              {getInitials(p.name)}
                            </span>
                            <div>
                              <p className="text-sm font-bold text-[#1a2420]">{p.name}</p>
                              <p className="text-[11px] text-[#6b7b75]">
                                {p.origin === 'DIRECT_INVITE' ? 'Particular' : 'Marketplace'} •{' '}
                                {p.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 pr-4">
                          {p.nextSession ? (
                            <div>
                              <p className="font-semibold text-[#1a2420]">
                                {new Date(p.nextSession.startsAt).toLocaleDateString('pt-BR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                })}{' '}
                                às{' '}
                                {new Date(p.nextSession.startsAt).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>
                              <p className="text-[11px] text-[#6b7b75]">
                                {p.nextSession.modality === 'IN_PERSON' ? 'Presencial' : 'Online'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[#9aaba5]">Sem agendada</span>
                          )}
                        </td>

                        <td className="py-3.5 pr-4">
                          <div className="space-y-1">
                            <p className="font-semibold text-[#1a2420]">
                              {p.aftercareStats.completedTasks}/{p.aftercareStats.totalTasks}{' '}
                              concluídas ({p.aftercareStats.completionRate}%)
                            </p>
                            {pendingFb > 0 && (
                              <span className="inline-block rounded-full bg-[#fef3e2] px-2 py-0.5 text-[10px] font-bold text-[#9a5f17]">
                                {pendingFb} aguardando retorno
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 pr-4">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              p.contractStatus === 'ACCEPTED' || p.contractAccepted
                                ? 'bg-[#e6f4ec] text-[#2d6a4f]'
                                : p.contractStatus === 'PENDING'
                                  ? 'bg-[#fef3e2] text-[#9a5f17]'
                                  : 'bg-[#f0ede8] text-[#6b7b75]'
                            }`}
                          >
                            {p.contractStatus === 'ACCEPTED' || p.contractAccepted
                              ? 'Aceito'
                              : p.contractStatus === 'PENDING'
                                ? 'Aguardando'
                                : 'Não enviado'}
                          </span>
                        </td>

                        <td className="py-3.5 pr-4">
                          <p className="font-semibold text-[#1a2420]">
                            {p.effectiveSessionPriceCents !== undefined
                              ? formatBRL(p.effectiveSessionPriceCents)
                              : 'Padrão'}{' '}
                            <span className="font-normal text-[#6b7b75]">
                              • {p.effectiveSessionDurationMinutes || 50}m
                            </span>
                          </p>
                          {hasCustom && (
                            <p className="text-[10px] font-semibold text-[#2d4a3e]">
                              {p.billingNotes || 'Personalizado'}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedPatientId(p.patientId);
                              setWorkspaceTab('brief');
                            }}
                            className="psi-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs text-[#2d4a3e]"
                          >
                            Abrir
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              </div>
            </>
          )}

          {/* Paginação para carteiras grandes */}
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-[#eeebe6] pt-4 text-xs text-[#6b7b75]">
              <span>
                Mostrando {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredDirectory.length)} de{' '}
                {filteredDirectory.length} pacientes
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="psi-btn-secondary px-3 py-1 text-xs disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="psi-btn-secondary px-3 py-1 text-xs disabled:opacity-40"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  }

  // =========================================================================
  // RENDER NÍVEL 2: PASTA UNIFICADA DO PACIENTE (TELA CHEIA DEDICADA)
  // =========================================================================
  const avatar = getPatientAvatarColor(selectedPatient.patientId);
  const pendingFeedbackCount = patientTasks.filter(
    (t) => t.status === 'COMPLETED' && !t.psychologistFeedback,
  ).length;

  return (
    <div className="space-y-5">
      {/* Navegação superior: voltar à carteira + seletor rápido para pular direto a outro paciente */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setSelectedPatientId(null)}
          className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#1a2420]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para Carteira de Pacientes ({patients.length})
        </button>

        {patients.length > 1 && (
          <div className="flex items-center gap-2">
            <label htmlFor="quick-switch-patient" className="text-xs font-medium text-[#6b7b75]">
              Trocar paciente:
            </label>
            <select
              id="quick-switch-patient"
              value={selectedPatient.patientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="psi-input min-h-[38px] px-3 text-xs font-semibold"
            >
              {patients.map((p) => (
                <option key={p.patientId} value={p.patientId}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Cabeçalho da Pasta do Paciente */}
      <header className="psi-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex items-center gap-4">
          <span
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold ${avatar.bg} ${avatar.text}`}
          >
            {getInitials(selectedPatient.name)}
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-2xl font-bold text-[#1a2420]">
                {selectedPatient.name}
              </h2>
              <span className="rounded-full bg-[#f5f3ef] px-2.5 py-0.5 text-[10px] font-bold text-[#6b7b75]">
                {selectedPatient.origin === 'DIRECT_INVITE' ? 'Paciente Particular' : 'Marketplace'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6b7b75]">
              {selectedPatient.email} • Combinado:{' '}
              <strong className="text-[#1a2420]">
                {selectedPatient.effectiveSessionPriceCents !== undefined
                  ? formatBRL(selectedPatient.effectiveSessionPriceCents)
                  : 'Padrão'}
              </strong>{' '}
              ({selectedPatient.effectiveSessionDurationMinutes || 50} min • aviso{' '}
              {selectedPatient.effectiveCancellationNoticeHours || 24}h)
              {selectedPatient.billingNotes ? ` • ${selectedPatient.billingNotes}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {briefData?.nextSession?.googleMeetUrl && (
            <a
              href={briefData.nextSession.googleMeetUrl}
              target="_blank"
              rel="noreferrer"
              className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Video className="h-3.5 w-3.5" />
              Entrar no Meet
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('aftercare');
              setShowTaskComposer(true);
            }}
            className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova atividade
          </button>
        </div>
      </header>

      {/* Navegação por abas da Pasta do Paciente */}
      <nav className="flex flex-wrap gap-1.5 rounded-[12px] border border-[#e4e0da] bg-white p-2">
        {(
          [
            { id: 'brief', label: 'Resumo Pré-Sessão', icon: Sparkles },
            {
              id: 'aftercare',
              label: `Aftercare (${patientTasks.length})`,
              icon: ClipboardCheck,
              badge: pendingFeedbackCount,
            },
            {
              id: 'recommendations',
              label: `Recomendações (${patientRecs.length})`,
              icon: BookOpen,
            },
            { id: 'intake', label: 'Acolhimento', icon: FileCheck2 },
            { id: 'crisis', label: 'Plano de Cuidado', icon: ShieldAlert },
            {
              id: 'care',
              label: `Sessões & Combinados (${patientSessions.length})`,
              icon: SlidersHorizontal,
            },
            {
              id: 'docs',
              label: `Contratos & Recibos (${patientContracts.length + patientReceipts.length})`,
              icon: Receipt,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = workspaceTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setWorkspaceTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#2d4a3e] text-white'
                  : 'text-[#6b7b75] hover:bg-[#f5f3ef] hover:text-[#1a2420]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              {'badge' in item && item.badge > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                    active ? 'bg-white text-[#2d4a3e]' : 'bg-[#fef3e2] text-[#9a5f17]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ================================================================= */}
      {/* ABA 1: RESUMO PRÉ-SESSÃO                                          */}
      {/* ================================================================= */}
      {workspaceTab === 'brief' && (
        <div className="space-y-5">
          {loadingPatient || !briefData ? (
            <div className="psi-card p-8 text-center text-xs text-[#6b7b75]">
              Carregando resumo de {selectedPatient.name}...
            </div>
          ) : (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-8">
                {/* Próxima sessão + pauta */}
                <section className="psi-card p-6">
                  <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                    Próximo encontro e pauta
                  </h3>
                  {briefData.nextSession ? (
                    <div className="mt-3 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-xs">
                      <p className="flex items-center gap-1.5 font-bold text-[#1a2420]">
                        <Calendar className="h-3.5 w-3.5 text-[#2d4a3e]" />
                        {new Date(briefData.nextSession.startsAt).toLocaleString('pt-BR')} (
                        {briefData.nextSession.modality === 'IN_PERSON' ? 'Presencial' : 'Online'})
                      </p>
                      {briefData.nextSession.preSessionCheckIn ? (
                        <div className="mt-3 rounded-[8px] bg-[#e8eeea] p-3 text-[#1e332a]">
                          <p className="font-bold">
                            Pauta enviada (Humor {briefData.nextSession.preSessionCheckIn.moodScore}
                            /5):
                          </p>
                          <p className="mt-1">
                            {briefData.nextSession.preSessionCheckIn.topTopics}
                          </p>
                          {briefData.nextSession.preSessionCheckIn.highlightOfWeek && (
                            <p className="mt-1.5 text-[11px] italic">
                              Destaque da semana:{' '}
                              {briefData.nextSession.preSessionCheckIn.highlightOfWeek}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="mt-2 text-[#6b7b75]">
                          Ainda não enviou pauta pré-sessão para este encontro.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-[#6b7b75]">
                      Nenhuma próxima sessão agendada no momento.
                    </p>
                  )}
                </section>

                {/* Atividades recentes de Aftercare */}
                <section className="psi-card p-6">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                      Aftercare recente
                    </h3>
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('aftercare')}
                      className="text-xs font-bold text-[#2d4a3e] hover:underline"
                    >
                      Ver todas ({briefData.aftercareSummary.totalTasks}) →
                    </button>
                  </div>

                  {briefData.aftercareSummary.recentTasks.length === 0 ? (
                    <p className="mt-2 text-xs text-[#6b7b75]">
                      Nenhuma atividade respondida ainda.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2.5">
                      {briefData.aftercareSummary.recentTasks.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-bold text-[#1a2420]">{t.title}</p>
                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                              {t.allowMultipleEntries
                                ? `${t.entries?.length || 0} registro(s)`
                                : t.status === 'COMPLETED'
                                  ? 'Concluída'
                                  : 'Em andamento'}
                            </span>
                          </div>
                          {t.patientReflection && (
                            <p className="mt-1.5 italic text-[#6b7b75]">“{t.patientReflection}”</p>
                          )}
                          {t.entries && t.entries.length > 0 && t.entries[0].reflection && (
                            <p className="mt-1.5 italic text-[#6b7b75]">
                              Último registro (
                              {new Date(t.entries[0].entryDate).toLocaleDateString('pt-BR')}): “
                              {t.entries[0].reflection}”
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Recomendações comentadas */}
                {briefData.recentRecommendations.length > 0 && (
                  <section className="psi-card p-6">
                    <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                      Materiais com interação
                    </h3>
                    <div className="mt-3 space-y-2">
                      {briefData.recentRecommendations.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3 text-xs"
                        >
                          <p className="font-bold text-[#1a2420]">
                            {r.title}{' '}
                            <span className="font-normal text-[#6b7b75]">({r.typeLabel})</span>
                          </p>
                          {r.patientNote && (
                            <p className="mt-1 italic text-[#1e332a]">“{r.patientNote}”</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* Coluna direita do Resumo: Humor + Acolhimento */}
              <div className="space-y-5 lg:col-span-4">
                <section className="psi-card p-5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                    Humor (últimos 14 dias)
                  </h3>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-[8px] bg-[#faf8f5] p-2.5">
                      <p className="text-[10px] text-[#6b7b75]">Humor</p>
                      <p className="font-editorial text-lg font-bold text-[#2d4a3e]">
                        {briefData.moodSummary.avgMood ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-[8px] bg-[#faf8f5] p-2.5">
                      <p className="text-[10px] text-[#6b7b75]">Ansiedade</p>
                      <p className="font-editorial text-lg font-bold text-[#c47c2b]">
                        {briefData.moodSummary.avgAnxiety ?? '—'}
                      </p>
                    </div>
                    <div className="rounded-[8px] bg-[#faf8f5] p-2.5">
                      <p className="text-[10px] text-[#6b7b75]">Energia</p>
                      <p className="font-editorial text-lg font-bold text-[#24556b]">
                        {briefData.moodSummary.avgEnergy ?? '—'}
                      </p>
                    </div>
                  </div>

                  {patientMoods.length > 0 && (
                    <div className="mt-4 flex h-16 items-end gap-1.5">
                      {patientMoods
                        .slice(0, 7)
                        .reverse()
                        .map((m) => (
                          <div key={m.id} className="flex flex-1 flex-col items-center gap-1">
                            <div
                              className="w-full rounded-t-[4px] bg-[#2d4a3e]/85"
                              style={{ height: `${m.moodScore * 11}px` }}
                              title={`Humor ${m.moodScore}/5${m.note ? ` — ${m.note}` : ''}`}
                            />
                            <span className="text-[9px] text-[#6b7b75]">
                              {new Date(m.createdAt).toLocaleDateString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}

                  {briefData.moodSummary.topTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {briefData.moodSummary.topTags.map((t) => (
                        <span
                          key={t.tag}
                          className="rounded-full bg-[#e8eeea] px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]"
                        >
                          {t.tag} ({t.count})
                        </span>
                      ))}
                    </div>
                  )}

                  {briefData.moodSummary.recentNotes.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t border-[#eeebe6] pt-3">
                      {briefData.moodSummary.recentNotes.slice(0, 3).map((n, i) => (
                        <p key={i} className="text-[11px] text-[#6b7b75]">
                          <strong className="text-[#1a2420]">
                            {new Date(n.createdAt).toLocaleDateString('pt-BR')}:
                          </strong>{' '}
                          {n.note}
                        </p>
                      ))}
                    </div>
                  )}
                </section>

                <section className="psi-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                      Acolhimento Inicial
                    </h3>
                    <button
                      type="button"
                      onClick={() => setWorkspaceTab('intake')}
                      className="text-[11px] font-bold text-[#2d4a3e] hover:underline"
                    >
                      Abrir
                    </button>
                  </div>
                  {briefData.intakeSummary ? (
                    <p className="mt-2 text-xs text-[#6b7b75]">
                      Respondido em{' '}
                      <strong className="text-[#1a2420]">
                        {new Date(briefData.intakeSummary.submittedAt).toLocaleDateString('pt-BR')}
                      </strong>
                      .
                    </p>
                  ) : (
                    <p className="mt-2 text-xs text-[#6b7b75]">Ainda não respondido.</p>
                  )}
                </section>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 2: AFTERCARE (CRIAR SOB MEDIDA + ACOMPANHAR)                  */}
      {/* ================================================================= */}
      {workspaceTab === 'aftercare' && (
        <div className="space-y-5">
          {/* Barra superior com ação de criar e puxar da biblioteca */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowTaskComposer((prev) => !prev)}
                className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Plus className="h-4 w-4" />
                {showTaskComposer ? 'Ocultar editor' : 'Criar atividade sob medida'}
              </button>

              {taskTemplates.length > 0 && (
                <select
                  aria-label="Carregar modelo da minha biblioteca"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      loadTaskTemplateIntoComposer(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="psi-input min-h-[36px] px-3 text-xs"
                >
                  <option value="">Carregar da minha biblioteca ({taskTemplates.length})...</option>
                  {taskTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenClinicTemplates('library')}
              className="text-xs font-semibold text-[#2d4a3e] hover:underline"
            >
              Gerenciar Biblioteca Pessoal →
            </button>
          </div>

          {showTaskComposer && (
            <form onSubmit={handleCreateTask} className="psi-card space-y-5 p-6">
              <div className="border-b border-[#eeebe6] pb-3">
                <h3 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Nova atividade para {selectedPatient.name}
                </h3>
                <p className="text-xs text-[#6b7b75]">
                  Combine livremente perguntas, escalas, escolhas, checklists, respiração guiada ou
                  mídias.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Título da atividade *
                  </label>
                  <input
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Ex: Diário de pausas, Observação de gatilhos..."
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Etiqueta / Categoria (livre)
                  </label>
                  <input
                    type="text"
                    value={customCategoryLabel}
                    onChange={(e) => setCustomCategoryLabel(e.target.value)}
                    placeholder="Ex: Reflexão, Rotina, Experimento"
                    className="psi-input min-h-[42px] w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Orientação para {selectedPatient.name.split(' ')[0]} *
                </label>
                <textarea
                  rows={3}
                  required
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Explique o objetivo desta proposta entre sessões..."
                  className="psi-input w-full p-3 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={pathwayName}
                  onChange={(e) => setPathwayName(e.target.value)}
                  placeholder="Tema / Trilha (opcional)"
                  className="psi-input min-h-[40px] px-3 text-xs"
                />
                <input
                  type="text"
                  value={frequencyLabel}
                  onChange={(e) => setFrequencyLabel(e.target.value)}
                  placeholder="Frequência (ex: 3x na semana)"
                  className="psi-input min-h-[40px] px-3 text-xs"
                />
                <input
                  type="date"
                  value={dueDateStr}
                  onChange={(e) => setDueDateStr(e.target.value)}
                  className="psi-input min-h-[40px] px-3 text-xs"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs">
                <input
                  type="checkbox"
                  checked={allowMultipleEntries}
                  onChange={(e) => setAllowMultipleEntries(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                />
                <span>
                  <strong className="text-[#1a2420]">
                    Permitir múltiplos registros datados (atividade contínua)
                  </strong>
                  <span className="mt-0.5 block text-[11px] text-[#6b7b75]">
                    Ideal para diários ou monitoramentos ao longo da semana sem sobrescrever
                    entradas anteriores.
                  </span>
                </span>
              </label>

              <AftercareBlocksEditor
                blocks={blocks}
                onChange={setBlocks}
                heading="Blocos interativos (opcional)"
                subtitle="Monte exatamente os campos que fazem sentido para este acompanhamento."
                previewLabel={selectedPatient.name.split(' ')[0]}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eeebe6] pt-4">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6b7b75]">
                  <input
                    type="checkbox"
                    checked={saveTaskAsTemplate}
                    onChange={(e) => setSaveTaskAsTemplate(e.target.checked)}
                    className="h-4 w-4 accent-[#2d4a3e]"
                  />
                  Salvar também na minha Biblioteca da Clínica
                </label>

                <button
                  type="submit"
                  disabled={submittingTask}
                  className="psi-btn-primary inline-flex min-h-[44px] items-center gap-2 px-6 text-xs disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {submittingTask
                      ? 'Enviando...'
                      : `Enviar para ${selectedPatient.name.split(' ')[0]}`}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* Lista de atividades do paciente */}
          {loadingPatient ? (
            <div className="psi-card p-8 text-center text-xs text-[#6b7b75]">
              Carregando atividades...
            </div>
          ) : patientTasks.length === 0 ? (
            <div className="psi-card p-8 text-center">
              <p className="text-sm font-semibold text-[#1a2420]">
                Nenhuma atividade criada ainda para {selectedPatient.name}.
              </p>
              <button
                type="button"
                onClick={() => setShowTaskComposer(true)}
                className="psi-btn-primary mt-3 px-4 py-2 text-xs"
              >
                Criar primeira atividade
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {patientTasks.map((task) => {
                const customBlocks = task.customBlocks || [];
                const entries = task.entries || [];
                const legacyWsDef =
                  customBlocks.length === 0 && task.worksheetType
                    ? WORKSHEET_DEFINITIONS[task.worksheetType]
                    : null;

                return (
                  <article key={task.id} className="psi-card space-y-4 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {task.customCategoryLabel && (
                            <span className="rounded-[4px] bg-[#e8eeea] px-2 py-0.5 text-[10px] font-bold text-[#1e332a]">
                              {task.customCategoryLabel}
                            </span>
                          )}
                          {task.allowMultipleEntries && (
                            <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#e8f1f5] px-2 py-0.5 text-[10px] font-bold text-[#24556b]">
                              <Repeat className="h-3 w-3" />
                              Contínuo ({entries.length} registro{entries.length === 1 ? '' : 's'})
                            </span>
                          )}
                          {task.pathwayName && (
                            <span className="rounded-[4px] bg-[#f5f3ef] px-2 py-0.5 text-[10px] font-bold text-[#6b7b75]">
                              {task.pathwayName}
                            </span>
                          )}
                          {task.frequencyLabel && (
                            <span className="text-[10px] text-[#6b7b75]">
                              • {task.frequencyLabel}
                            </span>
                          )}
                        </div>
                        <h3 className="font-editorial mt-1 text-lg font-bold text-[#1a2420]">
                          {task.title}
                        </h3>
                        <p className="mt-0.5 whitespace-pre-line text-xs text-[#6b7b75]">
                          {task.description}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            task.status === 'COMPLETED'
                              ? 'bg-[#e6f4ec] text-[#2d6a4f]'
                              : task.status === 'IN_PROGRESS'
                                ? 'bg-[#e8f1f5] text-[#24556b]'
                                : 'bg-[#fef3e2] text-[#9a5f17]'
                          }`}
                        >
                          {task.status === 'COMPLETED'
                            ? 'Concluída'
                            : task.status === 'IN_PROGRESS'
                              ? 'Em andamento'
                              : 'Pendente'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task.id)}
                          title="Excluir atividade"
                          className="rounded-[8px] border border-[#e4e0da] p-1.5 text-[#9aaba5] hover:bg-[#fdecea] hover:text-[#7a3434]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Entradas contínuas datadas */}
                    {entries.length > 0 && (
                      <div className="space-y-2.5 rounded-[10px] border border-[#2d4a3e]/20 bg-[#faf8f5] p-4">
                        <p className="text-xs font-bold text-[#2d4a3e]">
                          Registros enviados ({entries.length})
                        </p>
                        {entries.map((entry) => (
                          <div
                            key={entry.id}
                            className="rounded-[8px] border border-[#e4e0da] bg-white p-3 text-xs"
                          >
                            <p className="font-bold text-[#1a2420]">
                              {new Date(entry.entryDate).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                              {entry.difficultyRating
                                ? ` • ${DIFFICULTY_LABELS[entry.difficultyRating]}`
                                : ''}
                            </p>
                            {customBlocks.length > 0 && (
                              <div className="mt-1.5 space-y-1">
                                {customBlocks.map((b) => {
                                  const ans = formatAftercareBlockAnswer(b, entry.responses?.[b.id]);
                                  if (!ans) return null;
                                  return (
                                    <p key={b.id} className="text-[11px]">
                                      <strong className="text-[#2d4a3e]">{b.label}:</strong> {ans}
                                    </p>
                                  );
                                })}
                              </div>
                            )}
                            {entry.reflection && (
                              <p className="mt-1.5 italic text-[#6b7b75]">“{entry.reflection}”</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Respostas de tarefa única */}
                    {!task.allowMultipleEntries &&
                      customBlocks.length > 0 &&
                      task.worksheetResponses && (
                        <div className="grid gap-2.5 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 sm:grid-cols-2">
                          {customBlocks.map((b) => {
                            const ans = formatAftercareBlockAnswer(
                              b,
                              task.worksheetResponses?.[b.id],
                            );
                            if (!ans) return null;
                            return (
                              <div key={b.id} className="rounded-[8px] bg-white p-2.5 text-xs">
                                <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                                  {b.label}
                                </p>
                                <p className="mt-0.5 whitespace-pre-line font-medium text-[#1a2420]">
                                  {ans}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}

                    {legacyWsDef && task.worksheetResponses && (
                      <div className="grid gap-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 sm:grid-cols-2">
                        {legacyWsDef.fields.map((f) => {
                          const v = task.worksheetResponses?.[f.key];
                          if (!v) return null;
                          return (
                            <div key={f.key} className="rounded-[8px] bg-white p-2.5 text-xs">
                              <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                                {f.label}
                              </p>
                              <p className="mt-0.5 text-[#1a2420]">{String(v)}</p>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {task.patientReflection && (
                      <p className="rounded-[8px] bg-[#faf8f5] p-3 text-xs italic text-[#1a2420]">
                        Reflexão: “{task.patientReflection}”
                      </p>
                    )}

                    {/* Retorno do psicólogo */}
                    {task.psychologistFeedback ? (
                      <div className="rounded-[10px] border border-[#3a7d5a]/25 bg-[#e6f4ec]/70 p-3 text-xs text-[#1e332a]">
                        <p className="flex items-center gap-1.5 font-bold text-[#2d4a3e]">
                          <MessageCircleHeart className="h-3.5 w-3.5" />
                          Seu retorno enviado:
                        </p>
                        <p className="mt-1">{task.psychologistFeedback}</p>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={feedbackDrafts[task.id] || ''}
                          onChange={(e) =>
                            setFeedbackDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                          }
                          placeholder="Escreva um retorno breve para esta atividade..."
                          className="psi-input min-h-[38px] flex-1 px-3 text-xs"
                        />
                        <button
                          type="button"
                          disabled={
                            savingFeedbackId === task.id ||
                            (feedbackDrafts[task.id] || '').trim().length < 2
                          }
                          onClick={() => handleSendFeedback(task.id)}
                          className="psi-btn-secondary px-3.5 text-xs text-[#2d4a3e] disabled:opacity-40"
                        >
                          Enviar retorno
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 3: RECOMENDAÇÕES                                              */}
      {/* ================================================================= */}
      {workspaceTab === 'recommendations' && (
        <div className="space-y-5">
          <form onSubmit={handleCreateRecommendation} className="psi-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eeebe6] pb-3">
              <div>
                <h3 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Indicar material para {selectedPatient.name}
                </h3>
                <p className="text-xs text-[#6b7b75]">
                  Livros, vídeos, podcasts, artigos, músicas ou ferramentas terapêuticas.
                </p>
              </div>
              {recTemplates.length > 0 && (
                <select
                  aria-label="Carregar recomendação da biblioteca"
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) {
                      loadRecTemplateIntoComposer(e.target.value);
                      e.target.value = '';
                    }
                  }}
                  className="psi-input min-h-[36px] px-3 text-xs"
                >
                  <option value="">Puxar da biblioteca ({recTemplates.length})...</option>
                  {recTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                required
                value={recTitle}
                onChange={(e) => setRecTitle(e.target.value)}
                placeholder="Título do material *"
                className="psi-input min-h-[42px] px-3 text-sm sm:col-span-2"
              />
              <input
                type="text"
                value={recCustomTypeLabel}
                onChange={(e) => setRecCustomTypeLabel(e.target.value)}
                placeholder="Tipo (ex: Podcast, Livro)"
                className="psi-input min-h-[42px] px-3 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {REC_FORMAT_SUGGESTIONS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => {
                    setRecCustomTypeLabel(s.label);
                    setRecType(s.enumType);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                    recCustomTypeLabel === s.label
                      ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                      : 'border-[#e4e0da] bg-[#faf8f5] text-[#6b7b75] hover:border-[#2d4a3e]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <input
              type="url"
              value={recUrl}
              onChange={(e) => setRecUrl(e.target.value)}
              placeholder="Link opcional (YouTube/Vimeo abre embutido)"
              className="psi-input min-h-[42px] w-full px-3 text-sm"
            />
            <textarea
              rows={2}
              value={recDesc}
              onChange={(e) => setRecDesc(e.target.value)}
              placeholder="Por que você escolheu este material para este momento?"
              className="psi-input w-full p-3 text-sm"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6b7b75]">
                <input
                  type="checkbox"
                  checked={saveRecAsTemplate}
                  onChange={(e) => setSaveRecAsTemplate(e.target.checked)}
                  className="h-4 w-4 accent-[#2d4a3e]"
                />
                Salvar na Biblioteca da Clínica
              </label>

              <button
                type="submit"
                disabled={submittingRec}
                className="psi-btn-primary px-5 py-2.5 text-xs disabled:opacity-50"
              >
                {submittingRec
                  ? 'Enviando...'
                  : `Enviar para ${selectedPatient.name.split(' ')[0]}`}
              </button>
            </div>
          </form>

          <div className="psi-card space-y-3 p-6">
            <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
              Materiais indicados ({patientRecs.length})
            </h3>
            {patientRecs.length === 0 ? (
              <p className="text-xs text-[#6b7b75]">Nenhum material enviado ainda.</p>
            ) : (
              patientRecs.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-bold text-[#1a2420]">
                      {rec.isFavorite && (
                        <Heart className="h-3.5 w-3.5 fill-[#c47c2b] text-[#c47c2b]" />
                      )}
                      {rec.title}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#6b7b75]">
                        {rec.customTypeLabel || RECOMMENDATION_TYPE_LABELS[rec.type] || rec.type}
                      </span>
                      <span className="rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                        {rec.status === 'COMPLETED'
                          ? 'Concluído'
                          : rec.status === 'IN_PROGRESS'
                            ? 'Em andamento'
                            : 'Enviado'}
                      </span>
                    </div>
                  </div>
                  {rec.description && <p className="mt-1 text-[#6b7b75]">{rec.description}</p>}
                  {rec.patientNote && (
                    <div className="mt-2.5 rounded-[8px] border border-[#2d4a3e]/20 bg-white p-2.5 text-[#1e332a]">
                      <strong>Insight anotado:</strong> “{rec.patientNote}”
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 4: ACOLHIMENTO INICIAL (APENAS RESPOSTAS DO PACIENTE)         */}
      {/* ================================================================= */}
      {workspaceTab === 'intake' && (
        <section className="psi-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eeebe6] pb-3">
            <div>
              <h3 className="font-editorial text-xl font-bold text-[#1a2420]">
                Acolhimento Inicial — {selectedPatient.name}
              </h3>
              <p className="text-xs text-[#6b7b75]">
                Respostas enviadas pelo paciente no questionário de chegada.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenClinicTemplates('intake')}
              className="psi-btn-secondary px-3.5 py-2 text-xs text-[#2d4a3e]"
            >
              Editar perguntas padrão da clínica →
            </button>
          </div>

          {loadingPatient ? (
            <p className="text-xs text-[#6b7b75]">Carregando respostas...</p>
          ) : !patientIntake ? (
            <div className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-6 text-center text-xs text-[#6b7b75]">
              {selectedPatient.name} ainda não respondeu ao questionário de chegada.
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[11px] text-[#6b7b75]">
                Respondido em {new Date(patientIntake.submittedAt).toLocaleString('pt-BR')}
              </p>
              {patientIntake.blocksSnapshot.length > 0 && patientIntake.customResponses ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {patientIntake.blocksSnapshot.map((b) => {
                    const ans = formatAftercareBlockAnswer(b, patientIntake.customResponses?.[b.id]);
                    if (!ans) return null;
                    return (
                      <div
                        key={b.id}
                        className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs"
                      >
                        <p className="text-[10px] font-bold uppercase text-[#6b7b75]">{b.label}</p>
                        <p className="mt-1 whitespace-pre-line font-medium text-[#1a2420]">{ans}</p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                patientIntake.mainReason && (
                  <p className="rounded-[10px] bg-[#faf8f5] p-4 text-xs text-[#1a2420]">
                    {patientIntake.mainReason}
                  </p>
                )
              )}
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* ABA 5: PLANO DE CUIDADO                                           */}
      {/* ================================================================= */}
      {workspaceTab === 'crisis' && (
        <form onSubmit={handleSaveCrisisPlan} className="psi-card space-y-4 p-6">
          <div className="border-b border-[#eeebe6] pb-3">
            <h3 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
              <HeartHandshake className="h-5 w-5 text-[#2d4a3e]" />
              Plano de Cuidado — {selectedPatient.name}
            </h3>
            <p className="text-xs text-[#6b7b75]">
              Fica disponível para {selectedPatient.name.split(' ')[0]} na aba “Kit de Acalmar”.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">
              Sinais precoces combinados
            </label>
            <textarea
              rows={2}
              value={warningSigns}
              onChange={(e) => setWarningSigns(e.target.value)}
              className="psi-input w-full p-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">
              Estratégias de cuidado e regulação *
            </label>
            <textarea
              rows={4}
              required
              value={copingStrategies}
              onChange={(e) => setCopingStrategies(e.target.value)}
              className="psi-input w-full p-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">
              Rede de apoio / contatos de confiança
            </label>
            <textarea
              rows={2}
              value={trustedContacts}
              onChange={(e) => setTrustedContacts(e.target.value)}
              className="psi-input w-full p-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingCrisis}
            className="psi-btn-primary px-6 py-2.5 text-xs disabled:opacity-50"
          >
            {savingCrisis
              ? 'Salvando...'
              : `Salvar Plano de Cuidado de ${selectedPatient.name.split(' ')[0]}`}
          </button>
        </form>
      )}

      {/* ================================================================= */}
      {/* ABA 6: SESSÕES & COMBINADOS INDIVIDUAIS                           */}
      {/* ================================================================= */}
      {workspaceTab === 'care' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveCareSettings} className="psi-card space-y-4 p-6 lg:col-span-5">
            <div className="border-b border-[#eeebe6] pb-3">
              <h3 className="font-editorial text-xl font-bold text-[#1a2420]">
                Combinados de {selectedPatient.name.split(' ')[0]}
              </h3>
              <p className="text-xs text-[#6b7b75]">
                Deixe em branco para seguir o padrão do seu perfil. Alterações valem para novos
                agendamentos e contratos.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">Valor (R$)</label>
                <input
                  type="text"
                  value={customPriceInput}
                  onChange={(e) => setCustomPriceInput(e.target.value)}
                  placeholder="Padrão"
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">Duração (min)</label>
                <input
                  type="number"
                  min={30}
                  max={120}
                  value={customDurationInput}
                  onChange={(e) => setCustomDurationInput(e.target.value)}
                  placeholder="Padrão"
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">Cancel. (h)</label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={customCancelInput}
                  onChange={(e) => setCustomCancelInput(e.target.value)}
                  placeholder="Padrão"
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Observação do combinado (ex.: valor social, quinzenal, pacote mensal)
              </label>
              <input
                type="text"
                maxLength={240}
                value={billingNotesInput}
                onChange={(e) => setBillingNotesInput(e.target.value)}
                placeholder="Ex: Valor social acordado até dezembro"
                className="psi-input min-h-[40px] w-full px-3 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={savingCareSettings}
              className="psi-btn-primary inline-flex w-full items-center justify-center gap-2 py-2.5 text-xs disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingCareSettings ? 'Salvando...' : 'Salvar combinados'}
            </button>
          </form>

          <section className="psi-card space-y-3 p-6 lg:col-span-7">
            <h3 className="font-editorial text-xl font-bold text-[#1a2420]">
              Histórico de Sessões ({patientSessions.length})
            </h3>
            {patientSessions.length === 0 ? (
              <p className="text-xs text-[#6b7b75]">Nenhuma sessão registrada ainda.</p>
            ) : (
              <div className="divide-y divide-[#eeebe6]">
                {patientSessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#1a2420]">
                        {new Date(s.startsAt).toLocaleString('pt-BR')} • {s.durationMinutes} min •{' '}
                        {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'}
                      </p>
                      <p className="text-[#6b7b75]">
                        {formatBRL(s.priceCents)} •{' '}
                        <strong>
                          {s.status === 'SCHEDULED'
                            ? 'Agendada'
                            : s.status === 'CONFIRMED'
                              ? 'Confirmada'
                              : s.status === 'COMPLETED'
                                ? 'Concluída'
                                : s.status === 'NO_SHOW'
                                  ? 'Falta'
                                  : s.status.startsWith('CANCELLED')
                                    ? 'Cancelada'
                                    : s.status}
                        </strong>{' '}
                        • Pagamento:{' '}
                        <strong>
                          {s.paymentTrackingStatus === 'PAID_EXTERNALLY'
                            ? 'Pago'
                            : s.paymentTrackingStatus === 'NOT_APPLICABLE'
                              ? 'Gratuito'
                              : 'Pendente'}
                        </strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {!s.receipt && !s.status.startsWith('CANCELLED') && (
                        <button
                          type="button"
                          onClick={() => {
                            hydrateReceiptDraft(s);
                            setWorkspaceTab('docs');
                          }}
                          className="psi-btn-secondary px-2.5 py-1.5 text-[11px] text-[#2d4a3e]"
                        >
                          Emitir recibo
                        </button>
                      )}
                      {s.status !== 'COMPLETED' && !s.status.startsWith('CANCELLED') && (
                        <button
                          type="button"
                          onClick={() => onCompleteSession(s.id)}
                          className="rounded-[8px] bg-[#f0ede8] px-2.5 py-1.5 text-[11px] font-semibold text-[#1a2420]"
                        >
                          Concluir &amp; Pago
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* ABA 7: CONTRATOS & RECIBOS DO PACIENTE                            */}
      {/* ================================================================= */}
      {workspaceTab === 'docs' && (
        <div className="space-y-6">
          {/* Contratos */}
          <section className="psi-card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#eeebe6] pb-3">
              <div>
                <h3 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                  <FileSignature className="h-5 w-5 text-[#2d4a3e]" />
                  Contratos de {selectedPatient.name}
                </h3>
                <p className="text-xs text-[#6b7b75]">
                  Pré-preenchido automaticamente com o modelo da sua clínica e os combinados deste
                  paciente.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenClinicTemplates('contract')}
                  className="text-xs font-semibold text-[#6b7b75] hover:text-[#2d4a3e]"
                >
                  Editar modelo padrão
                </button>
                <button
                  type="button"
                  onClick={() => {
                    hydrateContractDraft(selectedPatient);
                    setShowContractForm((prev) => !prev);
                  }}
                  className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {showContractForm ? 'Fechar formulário' : 'Enviar novo contrato'}
                </button>
              </div>
            </div>

            {showContractForm && (
              <form
                onSubmit={handleSendContract}
                className="space-y-3 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Honorários (R$)
                    </label>
                    <input
                      type="text"
                      value={contractFeeReais}
                      onChange={(e) => setContractFeeReais(e.target.value)}
                      className="psi-input min-h-[38px] w-full bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Aviso cancelamento (h)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={72}
                      value={contractCancelHours}
                      onChange={(e) => setContractCancelHours(Number(e.target.value))}
                      className="psi-input min-h-[38px] w-full bg-white px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">Título</label>
                    <input
                      type="text"
                      value={contractTitle}
                      onChange={(e) => setContractTitle(e.target.value)}
                      className="psi-input min-h-[38px] w-full bg-white px-3 text-sm"
                    />
                  </div>
                </div>
                <textarea
                  rows={6}
                  required
                  minLength={30}
                  value={contractBody}
                  onChange={(e) => setContractBody(e.target.value)}
                  className="psi-input w-full bg-white p-3 text-xs leading-relaxed"
                />
                <button
                  type="submit"
                  disabled={sendingContract}
                  className="psi-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sendingContract
                    ? 'Enviando...'
                    : `Enviar contrato para ${selectedPatient.name.split(' ')[0]}`}
                </button>
              </form>
            )}

            {patientContracts.length === 0 ? (
              <p className="text-xs text-[#6b7b75]">
                Nenhum contrato enviado ainda para {selectedPatient.name}.
              </p>
            ) : (
              <div className="divide-y divide-[#eeebe6]">
                {patientContracts.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#1a2420]">
                        {c.title}{' '}
                        <span className="rounded-[4px] bg-[#f5f3ef] px-1.5 py-0.5 text-[10px] font-semibold text-[#6b7b75]">
                          v{c.version}
                        </span>
                      </p>
                      <p className="text-[#6b7b75]">
                        {formatBRL(c.sessionFeeCents)} • Aviso {c.cancellationNoticeHours}h •
                        Enviado em {new Date(c.createdAt).toLocaleDateString('pt-BR')}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-bold ${
                        c.acceptedAt
                          ? 'bg-[#e6f4ec] text-[#3a7d5a]'
                          : 'bg-[#fef3e2] text-[#c47c2b]'
                      }`}
                    >
                      {c.acceptedAt ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Aceito em {new Date(c.acceptedAt).toLocaleDateString('pt-BR')}
                        </>
                      ) : (
                        <>
                          <Clock className="h-3.5 w-3.5" />
                          Aguardando aceite
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recibos */}
          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleIssueReceipt} className="psi-card space-y-4 p-6 lg:col-span-6">
              <div className="flex items-start justify-between gap-2 border-b border-[#eeebe6] pb-3">
                <div>
                  <h3 className="font-editorial flex items-center gap-2 text-lg font-bold text-[#1a2420]">
                    <FileText className="h-4 w-4 text-[#2d4a3e]" />
                    Emitir Recibo PDF
                  </h3>
                  <p className="text-xs text-[#6b7b75]">
                    Personalize pagador, CPF ou valor para uma sessão de{' '}
                    {selectedPatient.name.split(' ')[0]}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenClinicTemplates('receipt')}
                  className="text-[11px] font-semibold text-[#2d4a3e] hover:underline"
                >
                  Modelo PDF
                </button>
              </div>

              {patientSessionsWithoutReceipt.length === 0 ? (
                <p className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-5 text-center text-xs text-[#6b7b75]">
                  Todas as sessões deste paciente já têm recibo emitido.
                </p>
              ) : (
                <>
                  <select
                    value={issueSessionId}
                    onChange={(e) => {
                      const found = patientSessionsWithoutReceipt.find(
                        (s) => s.id === e.target.value,
                      );
                      if (found) hydrateReceiptDraft(found);
                    }}
                    className="psi-input min-h-[40px] w-full px-3 text-xs"
                  >
                    {patientSessionsWithoutReceipt.map((s) => (
                      <option key={s.id} value={s.id}>
                        {new Date(s.startsAt).toLocaleString('pt-BR')} — {formatBRL(s.priceCents)} (
                        {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'})
                      </option>
                    ))}
                  </select>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={issuePayerName}
                      onChange={(e) => setIssuePayerName(e.target.value)}
                      placeholder="Nome do pagador"
                      className="psi-input min-h-[40px] px-3 text-sm"
                    />
                    <input
                      type="text"
                      maxLength={14}
                      value={issuePayerCpf}
                      onChange={(e) => setIssuePayerCpf(e.target.value)}
                      placeholder="CPF do pagador (opcional)"
                      className="psi-input min-h-[40px] px-3 text-sm"
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      required
                      value={issueAmountReais}
                      onChange={(e) => setIssueAmountReais(e.target.value)}
                      placeholder="Valor (R$)"
                      className="psi-input min-h-[40px] px-3 text-sm font-semibold"
                    />
                    <select
                      value={issueTaxRegime}
                      onChange={(e) =>
                        setIssueTaxRegime(e.target.value as 'PF_RECEITA_SAUDE' | 'PJ_NFSE')
                      }
                      className="psi-input min-h-[40px] px-3 text-xs"
                    >
                      <option value="PF_RECEITA_SAUDE">PF (Receita Saúde)</option>
                      <option value="PJ_NFSE">PJ (NFS-e)</option>
                    </select>
                  </div>

                  <textarea
                    rows={2}
                    required
                    value={issueDesc}
                    onChange={(e) => setIssueDesc(e.target.value)}
                    className="psi-input w-full p-2.5 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={issueFooter}
                    onChange={(e) => setIssueFooter(e.target.value)}
                    placeholder="Observações extras (opcional)"
                    className="psi-input w-full p-2.5 text-xs"
                  />

                  <button
                    type="submit"
                    disabled={issuingReceipt}
                    className="psi-btn-primary w-full py-2.5 text-xs disabled:opacity-50"
                  >
                    {issuingReceipt ? 'Gerando PDF...' : 'Emitir Recibo PDF'}
                  </button>
                </>
              )}
            </form>

            <section className="psi-card space-y-3 p-6 lg:col-span-6">
              <h3 className="font-editorial flex items-center gap-2 text-lg font-bold text-[#1a2420]">
                <Wallet className="h-4 w-4 text-[#2d4a3e]" />
                Recibos Emitidos ({patientReceipts.length})
              </h3>
              {patientReceipts.length === 0 ? (
                <p className="text-xs text-[#6b7b75]">Nenhum recibo emitido para este paciente.</p>
              ) : (
                <div className="space-y-2.5">
                  {patientReceipts.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#1a2420]">
                          {r.receiptNumber} — {formatBRL(r.amountCents)}
                        </p>
                        <p className="text-[11px] text-[#6b7b75]">
                          {r.payerName} {r.payerCpfMasked ? `• CPF ${r.payerCpfMasked}` : ''} •{' '}
                          {new Date(r.issuedAt).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadAuthenticatedBlob(
                            `/clinical/receipts/${r.id}/pdf`,
                            `${r.receiptNumber}.pdf`,
                          )
                        }
                        className="psi-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[11px]"
                      >
                        <Download className="h-3 w-3" />
                        PDF
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
