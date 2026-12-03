'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Heart,
  HeartHandshake,
  Lock,
  MessageCircleHeart,
  Plus,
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
} from 'lucide-react';
import {
  AftercareBlock,
  RECOMMENDATION_TYPE_LABELS,
  RecommendationType,
  WORKSHEET_DEFINITIONS,
  WorksheetType,
} from '@psicolaria/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { AftercareBlocksEditor, sanitizeAftercareBlocks } from './AftercareBlocksEditor';
import { formatAftercareBlockAnswer } from './AftercareBlocksRenderer';
import { NativeModal } from './NativeModal';

export interface StudioPatientCard {
  patientId: string;
  name: string;
  email: string;
  origin: 'MARKETPLACE' | 'DIRECT_INVITE';
  aftercareStats: { totalTasks: number; completedTasks: number; completionRate: number };
  contractAccepted: boolean;
  customSessionPriceCents?: number | null;
  customSessionDurationMinutes?: number | null;
  customCancellationNoticeHours?: number | null;
  billingNotes?: string | null;
  effectiveSessionPriceCents?: number;
  effectiveSessionDurationMinutes?: number;
  effectiveCancellationNoticeHours?: number;
}

export interface StudioTemplateItem {
  id: string;
  kind: 'TASK' | 'RECOMMENDATION';
  title: string;
  description: string | null;
  category: string | null;
  customCategoryLabel?: string | null;
  worksheetType: string | null;
  recommendationType: string | null;
  customTypeLabel?: string | null;
  url: string | null;
  frequencyLabel?: string | null;
  checklistItems?: string[];
  customBlocks?: AftercareBlock[] | null;
  allowMultipleEntries?: boolean;
}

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
  tags: string[];
  createdAt: string;
}

interface PreSessionBriefData {
  patientName: string;
  nextSession: {
    id: string;
    startsAt: string;
    modality: string;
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

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const PATIENT_AVATAR_PALETTE = [
  { bg: 'bg-[#2d4a3e]', text: 'text-white', ring: 'border-[#2d4a3e]/30', tint: 'bg-[#e8eeea]' },
  { bg: 'bg-[#24556b]', text: 'text-white', ring: 'border-[#24556b]/30', tint: 'bg-[#e8f1f5]' },
  { bg: 'bg-[#7a4b2a]', text: 'text-white', ring: 'border-[#7a4b2a]/30', tint: 'bg-[#f6ede6]' },
  { bg: 'bg-[#56416b]', text: 'text-white', ring: 'border-[#56416b]/30', tint: 'bg-[#efeaf5]' },
  { bg: 'bg-[#3d6349]', text: 'text-white', ring: 'border-[#3d6349]/30', tint: 'bg-[#e6f4ec]' },
];

function getPatientAccent(patientId: string) {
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
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function PsychologistAftercareStudio({
  patients,
  templates,
  sessionPriceReais,
  initialPatientId,
  initialSubTab,
  onSendDefaultContract,
  onReloadParent,
  onNotify,
}: {
  patients: StudioPatientCard[];
  templates: StudioTemplateItem[];
  sessionPriceReais: string;
  initialPatientId?: string;
  initialSubTab?: 'brief' | 'create' | 'track' | 'recommendations' | 'intake' | 'crisis';
  onSendDefaultContract: (patientId: string) => Promise<void>;
  onReloadParent: () => Promise<void>;
  onNotify: (n: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    initialPatientId || patients[0]?.patientId || '',
  );
  const [subTab, setSubTab] = useState<
    'brief' | 'create' | 'track' | 'recommendations' | 'intake' | 'crisis'
  >(initialSubTab || 'create');

  useEffect(() => {
    if (initialPatientId) setSelectedPatientId(initialPatientId);
  }, [initialPatientId]);

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  // Dados do paciente selecionado (estritamente isolados por selectedPatientId)
  const [patientSearch, setPatientSearch] = useState('');
  const [patientTasks, setPatientTasks] = useState<PatientTaskDetail[]>([]);
  const [patientRecs, setPatientRecs] = useState<PatientRecDetail[]>([]);
  const [patientMoods, setPatientMoods] = useState<SharedMoodItem[]>([]);
  const [briefData, setBriefData] = useState<PreSessionBriefData | null>(null);
  const [patientIntake, setPatientIntake] = useState<PatientIntakeDetail | null>(null);
  const [loadingPatientData, setLoadingPatientData] = useState(false);
  const loadSeqRef = useRef(0);

  // Modal de Combinados Personalizados por Paciente (Ponto 5)
  const [careSettingsPatient, setCareSettingsPatient] = useState<StudioPatientCard | null>(null);
  const [customPriceInput, setCustomPriceInput] = useState('');
  const [customDurationInput, setCustomDurationInput] = useState('');
  const [customCancelInput, setCustomCancelInput] = useState('');
  const [billingNotesInput, setBillingNotesInput] = useState('');
  const [savingCareSettings, setSavingCareSettings] = useState(false);

  // Construtor Modular 100% Livre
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

  // Feedback do psicólogo por tarefa
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [savingFeedbackId, setSavingFeedbackId] = useState<string | null>(null);

  // Recomendações 100% Personalizáveis
  const [recTitle, setRecTitle] = useState('');
  const [recType, setRecType] = useState<RecommendationType>('TOOL');
  const [recCustomTypeLabel, setRecCustomTypeLabel] = useState('');
  const [recDesc, setRecDesc] = useState('');
  const [recUrl, setRecUrl] = useState('');
  const [saveRecAsTemplate, setSaveRecAsTemplate] = useState(false);
  const [submittingRec, setSubmittingRec] = useState(false);

  // Acolhimento Inicial (Anamnese) Modular (Ponto 7)
  const [intakeEnabled, setIntakeEnabled] = useState(false);
  const [intakeTitle, setIntakeTitle] = useState('Questionário de Acolhimento Inicial');
  const [intakeIntroText, setIntakeIntroText] = useState('');
  const [intakeBlocks, setIntakeBlocks] = useState<AftercareBlock[]>([]);
  const [savingIntakeTemplate, setSavingIntakeTemplate] = useState(false);

  // Plano de Cuidado / Crise
  const [warningSigns, setWarningSigns] = useState('');
  const [copingStrategies, setCopingStrategies] = useState('');
  const [trustedContacts, setTrustedContacts] = useState('');
  const [savingCrisis, setSavingCrisis] = useState(false);

  useEffect(() => {
    if (!selectedPatientId && patients.length > 0) {
      setSelectedPatientId(patients[0].patientId);
    }
  }, [patients, selectedPatientId]);

  // Carrega o template de Acolhimento Inicial do psicólogo uma vez
  useEffect(() => {
    apiFetch<{
      intakeEnabled: boolean;
      intakeTitle: string;
      intakeIntroText: string;
      intakeBlocks: AftercareBlock[];
    }>('/clinical/intake-template/me')
      .then((tpl) => {
        setIntakeEnabled(tpl.intakeEnabled);
        setIntakeTitle(tpl.intakeTitle || 'Questionário de Acolhimento Inicial');
        setIntakeIntroText(tpl.intakeIntroText || '');
        setIntakeBlocks(tpl.intakeBlocks || []);
      })
      .catch(() => {});
  }, []);

  const loadPatientAftercare = useCallback(async (pid: string) => {
    if (!pid) return;
    const seq = ++loadSeqRef.current;

    // Limpa imediatamente o estado do paciente anterior para impedir vazamento visual ou race condition
    setPatientTasks([]);
    setPatientRecs([]);
    setPatientMoods([]);
    setBriefData(null);
    setPatientIntake(null);
    setWarningSigns('');
    setCopingStrategies('');
    setTrustedContacts('');
    setFeedbackDrafts({});
    setLoadingPatientData(true);

    try {
      const [tasksRes, recsRes, moodsRes, crisisRes, briefRes, intakeRes] = await Promise.all([
        apiFetch<PatientTaskDetail[]>(`/aftercare/tasks?patientId=${pid}`).catch(() => []),
        apiFetch<PatientRecDetail[]>(`/aftercare/recommendations?patientId=${pid}`).catch(() => []),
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
      ]);

      // Descarta respostas atrasadas se o psicólogo já trocou para outro paciente
      if (loadSeqRef.current !== seq) return;

      setPatientTasks(tasksRes);
      setPatientRecs(recsRes);
      setPatientMoods(moodsRes);
      setBriefData(briefRes);
      setPatientIntake(intakeRes);

      const firstPlan = crisisRes.plans[0];
      setWarningSigns(firstPlan?.warningSigns || '');
      setCopingStrategies(firstPlan?.copingStrategies || '');
      setTrustedContacts(firstPlan?.trustedContacts || '');
    } finally {
      if (loadSeqRef.current === seq) {
        setLoadingPatientData(false);
      }
    }
  }, []);

  useEffect(() => {
    if (selectedPatientId) {
      loadPatientAftercare(selectedPatientId);
    }
  }, [selectedPatientId, loadPatientAftercare]);

  function openCareSettingsModal(patient: StudioPatientCard) {
    setCareSettingsPatient(patient);
    setCustomPriceInput(
      patient.customSessionPriceCents !== null && patient.customSessionPriceCents !== undefined
        ? (patient.customSessionPriceCents / 100).toFixed(2).replace('.', ',')
        : '',
    );
    setCustomDurationInput(
      patient.customSessionDurationMinutes ? String(patient.customSessionDurationMinutes) : '',
    );
    setCustomCancelInput(
      patient.customCancellationNoticeHours ? String(patient.customCancellationNoticeHours) : '',
    );
    setBillingNotesInput(patient.billingNotes || '');
  }

  async function handleSaveCareSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!careSettingsPatient) return;
    setSavingCareSettings(true);
    try {
      const parsedPrice = customPriceInput.trim()
        ? Math.round(
            Number.parseFloat(customPriceInput.replace(/[^\d.,]/g, '').replace(',', '.')) * 100,
          )
        : null;

      await apiFetch(`/profiles/psychologist/patients/${careSettingsPatient.patientId}/care-settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          customSessionPriceCents:
            parsedPrice !== null && !Number.isNaN(parsedPrice) ? parsedPrice : null,
          customSessionDurationMinutes: customDurationInput ? Number(customDurationInput) : null,
          customCancellationNoticeHours: customCancelInput ? Number(customCancelInput) : null,
          billingNotes: billingNotesInput.trim() || null,
        }),
      });
      setCareSettingsPatient(null);
      onNotify({
        type: 'ok',
        text: `Combinados de ${careSettingsPatient.name} atualizados! Já valem para novos agendamentos e contratos.`,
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

  function applyOwnTemplate(tpl: StudioTemplateItem) {
    if (tpl.kind === 'TASK') {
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
      setSubTab('create');
      onNotify({
        type: 'ok',
        text: `Seu modelo "${tpl.title}" foi carregado — adapte livremente para este paciente!`,
      });
    } else {
      setRecTitle(tpl.title);
      setRecDesc(tpl.description || '');
      setRecCustomTypeLabel(tpl.customTypeLabel || '');
      if (tpl.recommendationType) setRecType(tpl.recommendationType as RecommendationType);
      setRecUrl(tpl.url || '');
      setSubTab('recommendations');
    }
  }

  async function handleDeleteOwnTemplate(templateId: string) {
    try {
      await apiFetch(`/aftercare/templates/${templateId}`, { method: 'DELETE' });
      onNotify({ type: 'ok', text: 'Modelo removido da sua biblioteca pessoal.' });
      await onReloadParent();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao remover modelo.',
      });
    }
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
      onNotify({ type: 'ok', text: 'Atividade personalizada enviada para o paciente!' });
      await Promise.all([loadPatientAftercare(selectedPatientId), onReloadParent()]);
      setSubTab('track');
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

  async function handleSendTaskFeedback(taskId: string) {
    const text = (feedbackDrafts[taskId] || '').trim();
    if (text.length < 2) return;
    setSavingFeedbackId(taskId);
    try {
      await apiFetch(`/aftercare/tasks/${taskId}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback: text }),
      });
      setFeedbackDrafts((prev) => ({ ...prev, [taskId]: '' }));
      onNotify({ type: 'ok', text: 'Retorno acolhedor enviado na atividade do paciente!' });
      await loadPatientAftercare(selectedPatientId);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Não foi possível enviar o retorno.',
      });
    } finally {
      setSavingFeedbackId(null);
    }
  }

  async function handleDeleteTask(taskId: string) {
    try {
      await apiFetch(`/aftercare/tasks/${taskId}`, { method: 'DELETE' });
      onNotify({ type: 'ok', text: 'Atividade removida.' });
      await Promise.all([loadPatientAftercare(selectedPatientId), onReloadParent()]);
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
      onNotify({ type: 'ok', text: 'Recomendação enviada para o espaço do paciente!' });
      await Promise.all([loadPatientAftercare(selectedPatientId), onReloadParent()]);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Verifique o link informado.',
      });
    } finally {
      setSubmittingRec(false);
    }
  }

  async function handleSaveIntakeTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingIntakeTemplate(true);
    try {
      const sanitized = sanitizeAftercareBlocks(intakeBlocks);
      await apiFetch('/clinical/intake-template/me', {
        method: 'PUT',
        body: JSON.stringify({
          intakeEnabled,
          intakeTitle: intakeTitle.trim() || 'Questionário de Acolhimento Inicial',
          intakeIntroText: intakeIntroText.trim() || undefined,
          intakeBlocks: sanitized,
        }),
      });
      onNotify({
        type: 'ok',
        text: intakeEnabled
          ? 'Questionário de Acolhimento Inicial ativado! Seus pacientes vinculados já podem responder.'
          : 'Configuração de Acolhimento Inicial salva (desativado).',
      });
    } catch (err) {
      onNotify({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Erro ao salvar questionário de acolhimento.',
      });
    } finally {
      setSavingIntakeTemplate(false);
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
      onNotify({ type: 'ok', text: 'Plano de Cuidado personalizado atualizado!' });
      await loadPatientAftercare(selectedPatientId);
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar plano de cuidado.',
      });
    } finally {
      setSavingCrisis(false);
    }
  }

  const selectedPatient = patients.find((p) => p.patientId === selectedPatientId) || null;
  const selectedAccent = selectedPatient
    ? getPatientAccent(selectedPatient.patientId)
    : PATIENT_AVATAR_PALETTE[0];
  const filteredPatients = patients.filter((p) => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q);
  });
  const pendingFeedbackCount = patientTasks.filter(
    (t) => t.status === 'COMPLETED' && !t.psychologistFeedback,
  ).length;

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        {/* COLUNA ESQUERDA: PACIENTES (ESPAÇOS ISOLADOS) + HUMOR + BIBLIOTECA DA CLÍNICA */}
        <div className="space-y-4 lg:col-span-4">
          <div className="psi-card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#1a2420]">
                <Users className="h-4 w-4 text-[#2d4a3e]" />
                Espaços por Paciente ({patients.length})
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#e8eeea] px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                <Lock className="h-2.5 w-2.5" />
                Isolados
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#6b7b75]">
              Selecione um paciente para abrir exclusivamente as atividades, entradas, humor e
              respostas dele.
            </p>

            {patients.length > 1 && (
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9aaba5]" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Filtrar paciente por nome..."
                  className="psi-input min-h-[36px] w-full pr-3 pl-8 text-xs"
                />
              </div>
            )}

            {patients.length === 0 ? (
              <p className="mt-3 text-xs text-[#6b7b75]">
                Compartilhe seu código de convite ou página pública para começar a acompanhar
                pacientes.
              </p>
            ) : filteredPatients.length === 0 ? (
              <p className="mt-3 text-center text-xs text-[#6b7b75]">
                Nenhum paciente encontrado para “{patientSearch}”.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {filteredPatients.map((p) => {
                  const isActive = selectedPatientId === p.patientId;
                  const accent = getPatientAccent(p.patientId);
                  const hasCustomDeal =
                    (p.customSessionPriceCents !== null &&
                      p.customSessionPriceCents !== undefined) ||
                    Boolean(p.customSessionDurationMinutes) ||
                    Boolean(p.billingNotes);
                  return (
                    <div
                      key={p.patientId}
                      className={`rounded-[10px] border p-3 transition ${
                        isActive
                          ? `${accent.ring} ${accent.tint} ring-1 ring-[#2d4a3e]/20`
                          : 'border-[#e4e0da] bg-[#faf8f5] hover:border-[#2d4a3e]/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPatientId(p.patientId)}
                        className="w-full text-left"
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${accent.bg} ${accent.text}`}
                          >
                            {getInitials(p.name)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-bold text-[#1a2420]">
                                {p.name}
                              </span>
                              {isActive ? (
                                <span className="shrink-0 rounded-full bg-[#2d4a3e] px-2 py-0.5 text-[10px] font-bold text-white">
                                  Selecionado
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                                  {p.aftercareStats.completionRate}%
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#6b7b75]">
                              {p.origin === 'DIRECT_INVITE' ? 'Convite Direto' : 'Marketplace'} •{' '}
                              {p.aftercareStats.completedTasks}/{p.aftercareStats.totalTasks}{' '}
                              atividades
                            </p>
                            {hasCustomDeal && (
                              <p className="mt-1 inline-block rounded-[4px] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#2d4a3e]">
                                Combinado:{' '}
                                {p.effectiveSessionPriceCents !== undefined
                                  ? formatBRL(p.effectiveSessionPriceCents)
                                  : ''}{' '}
                                • {p.effectiveSessionDurationMinutes} min
                                {p.billingNotes ? ` (${p.billingNotes})` : ''}
                              </p>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCareSettingsModal(p)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-[8px] border border-[#e4e0da] bg-white px-2 py-1.5 text-[11px] font-semibold text-[#1a2420] hover:border-[#2d4a3e]"
                        >
                          <SlidersHorizontal className="h-3 w-3 text-[#2d4a3e]" />
                          Combinados
                        </button>
                        {!p.contractAccepted && (
                          <button
                            type="button"
                            onClick={() => onSendDefaultContract(p.patientId)}
                            className="flex-1 rounded-[8px] border border-[#2d4a3e]/30 bg-white px-2 py-1.5 text-[11px] font-semibold text-[#2d4a3e] hover:bg-[#f0f5f2]"
                          >
                            Enviar Contrato (
                            {p.effectiveSessionPriceCents !== undefined
                              ? formatBRL(p.effectiveSessionPriceCents)
                              : `R$ ${sessionPriceReais}`}
                            )
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {patientMoods.length > 0 && selectedPatient && (
            <div className="psi-card p-5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                Humor Compartilhado • {selectedPatient.name}
              </h3>
              <div className="mt-3 flex h-20 items-end gap-1.5">
                {patientMoods
                  .slice(0, 7)
                  .reverse()
                  .map((m) => (
                    <div key={m.id} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        className="w-full rounded-t-[4px] bg-[#2d4a3e]/85"
                        style={{ height: `${m.moodScore * 13}px` }}
                        title={`Humor ${m.moodScore}/5${m.anxietyScore ? ` • Ansiedade ${m.anxietyScore}/5` : ''}${m.note ? ` — ${m.note}` : ''}`}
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
            </div>
          )}

          {/* Biblioteca Pessoal Autoral (Global da Clínica — sem dados de pacientes) */}
          <div className="psi-card p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                Minha Biblioteca Pessoal ({templates.length})
              </h3>
              <span className="rounded-full bg-[#f5f3ef] px-2 py-0.5 text-[10px] font-semibold text-[#6b7b75]">
                Uso geral
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#6b7b75]">
              Modelos reutilizáveis criados por você (<strong>sem dados de pacientes</strong>).
              Clique para adaptar ao paciente selecionado.
            </p>
            {templates.length === 0 ? (
              <div className="mt-3 rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-4 text-center text-[11px] text-[#6b7b75]">
                Marque <strong>“Salvar na minha biblioteca pessoal”</strong> ao criar uma atividade
                ou recomendação.
              </div>
            ) : (
              <div className="mt-3 max-h-[300px] space-y-2 overflow-y-auto pr-1">
                {templates.map((tpl) => {
                  const blocksCount = Array.isArray(tpl.customBlocks) ? tpl.customBlocks.length : 0;
                  return (
                    <div
                      key={tpl.id}
                      className="flex items-start justify-between gap-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-2.5 transition hover:border-[#2d4a3e]"
                    >
                      <button
                        type="button"
                        onClick={() => applyOwnTemplate(tpl)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate text-xs font-bold text-[#1a2420]">{tpl.title}</p>
                        <p className="mt-0.5 text-[10px] text-[#6b7b75]">
                          {tpl.kind === 'TASK'
                            ? `${tpl.customCategoryLabel || 'Atividade autoral'}${
                                blocksCount > 0 ? ` • ${blocksCount} bloco(s)` : ''
                              }${tpl.allowMultipleEntries ? ' • Contínuo' : ''}`
                            : `Recomendação • ${tpl.customTypeLabel || tpl.recommendationType || 'Material'}`}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOwnTemplate(tpl.id)}
                        title="Excluir da minha biblioteca"
                        className="rounded-[6px] p-1 text-[#9aaba5] hover:bg-[#fdecea] hover:text-[#7a3434]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* COLUNA DIREITA: ESPAÇO ISOLADO DO PACIENTE SELECIONADO */}
        <div className="space-y-4 lg:col-span-8">
          {/* Banner fixo de contexto do paciente ativo */}
          {selectedPatient && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-5 py-4 ${selectedAccent.ring} ${selectedAccent.tint}`}
            >
              <div className="flex items-center gap-3.5">
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold shadow-xs ${selectedAccent.bg} ${selectedAccent.text}`}
                >
                  {getInitials(selectedPatient.name)}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#2d4a3e]">
                      <Lock className="h-3 w-3" />
                      Espaço Exclusivo • Sigilo Individual
                    </span>
                    {loadingPatientData && (
                      <span className="text-[10px] font-semibold text-[#6b7b75]">
                        Carregando dados...
                      </span>
                    )}
                  </div>
                  <h2 className="font-editorial mt-1 text-xl font-bold text-[#1a2420]">
                    {selectedPatient.name}
                  </h2>
                  <p className="text-[11px] text-[#6b7b75]">
                    {selectedPatient.email} • Combinado:{' '}
                    <strong className="text-[#1a2420]">
                      {selectedPatient.effectiveSessionPriceCents !== undefined
                        ? formatBRL(selectedPatient.effectiveSessionPriceCents)
                        : `R$ ${sessionPriceReais}`}
                    </strong>{' '}
                    ({selectedPatient.effectiveSessionDurationMinutes || 50} min)
                    {selectedPatient.billingNotes ? ` • ${selectedPatient.billingNotes}` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openCareSettingsModal(selectedPatient)}
                className="psi-btn-secondary inline-flex items-center gap-1.5 bg-white px-3.5 py-2 text-xs text-[#2d4a3e]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Ajustar combinados
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#e4e0da] bg-white p-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'brief', label: 'Resumo Pré-Sessão', icon: Sparkles },
                  { id: 'create', label: 'Criar Sob Medida', icon: Plus },
                  {
                    id: 'track',
                    label: `Acompanhar (${patientTasks.length})`,
                    icon: ClipboardCheck,
                    badge: pendingFeedbackCount,
                  },
                  {
                    id: 'recommendations',
                    label: `Recomendações (${patientRecs.length})`,
                    icon: BookOpen,
                  },
                  { id: 'intake', label: 'Acolhimento Inicial', icon: FileCheck2 },
                  { id: 'crisis', label: 'Plano de Cuidado', icon: ShieldAlert },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = subTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSubTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-2 text-xs font-bold transition ${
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
            </div>
          </div>

          {/* SUB-ABA 0: RESUMO PRÉ-SESSÃO CONSOLIDADO (30 SEGUNDOS ANTES DO ATENDIMENTO) */}
          {subTab === 'brief' && (
            <div className="space-y-4">
              {loadingPatientData || !briefData ? (
                <div className="psi-card p-8 text-center text-xs text-[#6b7b75]">
                  {loadingPatientData
                    ? 'Montando resumo da semana...'
                    : 'Selecione um paciente ativo ao lado para visualizar o Resumo Pré-Sessão.'}
                </div>
              ) : (
                <>
                  {/* Próxima Sessão + Pauta Pré-Sessão */}
                  <section className="psi-card p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#2d4a3e]">
                          Leitura rápida pré-sessão (últimos 14 dias)
                        </span>
                        <h2 className="font-editorial mt-1 text-2xl font-bold text-[#1a2420]">
                          {briefData.patientName}
                        </h2>
                      </div>
                      {briefData.nextSession?.googleMeetUrl && (
                        <a
                          href={briefData.nextSession.googleMeetUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                        >
                          <Video className="h-3.5 w-3.5" />
                          Entrar no Google Meet
                        </a>
                      )}
                    </div>

                    {briefData.nextSession && (
                      <div className="mt-4 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-xs">
                        <p className="flex items-center gap-1.5 font-bold text-[#1a2420]">
                          <Calendar className="h-3.5 w-3.5 text-[#2d4a3e]" />
                          Próxima sessão:{' '}
                          {new Date(briefData.nextSession.startsAt).toLocaleString('pt-BR')} (
                          {briefData.nextSession.modality === 'IN_PERSON' ? 'Presencial' : 'Online'})
                        </p>
                        {briefData.nextSession.preSessionCheckIn ? (
                          <div className="mt-2.5 rounded-[8px] bg-[#e8eeea] p-3 text-[#1e332a]">
                            <p className="font-bold">
                              Pauta Pré-Sessão enviada pelo paciente (Humor{' '}
                              {briefData.nextSession.preSessionCheckIn.moodScore}/5):
                            </p>
                            <p className="mt-1">
                              {briefData.nextSession.preSessionCheckIn.topTopics}
                            </p>
                            {briefData.nextSession.preSessionCheckIn.highlightOfWeek && (
                              <p className="mt-1 text-[11px] opacity-85">
                                Destaque:{' '}
                                {briefData.nextSession.preSessionCheckIn.highlightOfWeek}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-[#6b7b75]">
                            Paciente ainda não enviou a pauta pré-sessão para este encontro.
                          </p>
                        )}
                      </div>
                    )}

                    {/* KPIs consolidados */}
                    <div className="mt-4 grid gap-3 sm:grid-cols-4">
                      <div className="rounded-[10px] border border-[#eeebe6] bg-white p-3.5">
                        <p className="text-[10px] font-bold uppercase text-[#6b7b75]">Humor médio</p>
                        <p className="font-editorial mt-1 text-2xl font-bold text-[#2d4a3e]">
                          {briefData.moodSummary.avgMood !== null
                            ? `${briefData.moodSummary.avgMood}/5`
                            : '—'}
                        </p>
                        <p className="text-[10px] text-[#6b7b75]">
                          {briefData.moodSummary.count} registro(s)
                        </p>
                      </div>
                      <div className="rounded-[10px] border border-[#eeebe6] bg-white p-3.5">
                        <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                          Ansiedade média
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-bold text-[#c47c2b]">
                          {briefData.moodSummary.avgAnxiety !== null
                            ? `${briefData.moodSummary.avgAnxiety}/5`
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-[10px] border border-[#eeebe6] bg-white p-3.5">
                        <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                          Adesão Aftercare
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-bold text-[#2d4a3e]">
                          {briefData.aftercareSummary.completionRate}%
                        </p>
                        <p className="text-[10px] text-[#6b7b75]">
                          {briefData.aftercareSummary.completedTasks}/
                          {briefData.aftercareSummary.totalTasks} concluídas
                        </p>
                      </div>
                      <div className="rounded-[10px] border border-[#eeebe6] bg-white p-3.5">
                        <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                          Entradas contínuas
                        </p>
                        <p className="font-editorial mt-1 text-2xl font-bold text-[#1a2420]">
                          {briefData.aftercareSummary.totalContinuousEntries}
                        </p>
                        <p className="text-[10px] text-[#6b7b75]">diários / registros</p>
                      </div>
                    </div>

                    {briefData.moodSummary.topTags.length > 0 && (
                      <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-[11px] font-bold text-[#6b7b75]">
                          Temas mais marcados no diário:
                        </span>
                        {briefData.moodSummary.topTags.map((t) => (
                          <span
                            key={t.tag}
                            className="rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[11px] font-bold text-[#1e332a]"
                          >
                            {t.tag} ({t.count}x)
                          </span>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Notas recentes do diário + atividades recentes */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <section className="psi-card space-y-2.5 p-5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                        Anotações recentes no Diário Emocional
                      </h3>
                      {briefData.moodSummary.recentNotes.length === 0 ? (
                        <p className="text-xs text-[#6b7b75]">
                          Sem anotações compartilhadas nos últimos 14 dias.
                        </p>
                      ) : (
                        briefData.moodSummary.recentNotes.map((n, i) => (
                          <div key={i} className="rounded-[8px] bg-[#faf8f5] p-3 text-xs">
                            <p className="font-bold text-[#1a2420]">
                              {new Date(n.createdAt).toLocaleDateString('pt-BR')} • Humor{' '}
                              {n.moodScore}/5
                            </p>
                            <p className="mt-1 text-[#6b7b75]">“{n.note}”</p>
                          </div>
                        ))
                      )}
                    </section>

                    <section className="psi-card space-y-2.5 p-5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                        Destaques do Aftercare &amp; Recomendações
                      </h3>
                      {briefData.aftercareSummary.recentTasks.length === 0 &&
                      briefData.recentRecommendations.length === 0 ? (
                        <p className="text-xs text-[#6b7b75]">
                          Nenhuma interação registrada recentemente.
                        </p>
                      ) : (
                        <>
                          {briefData.aftercareSummary.recentTasks.slice(0, 4).map((t) => (
                            <div key={t.id} className="rounded-[8px] bg-[#faf8f5] p-3 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[#1a2420]">{t.title}</span>
                                <span className="text-[10px] font-bold text-[#2d4a3e]">
                                  {t.allowMultipleEntries
                                    ? `${t.entries?.length || 0} registro(s)`
                                    : t.status === 'COMPLETED'
                                      ? 'Concluída'
                                      : 'Em andamento'}
                                </span>
                              </div>
                              {t.patientReflection && (
                                <p className="mt-1 line-clamp-2 italic text-[#6b7b75]">
                                  “{t.patientReflection}”
                                </p>
                              )}
                            </div>
                          ))}
                          {briefData.recentRecommendations.slice(0, 3).map((r) => (
                            <div
                              key={r.id}
                              className="rounded-[8px] border border-[#eeebe6] bg-white p-2.5 text-xs"
                            >
                              <p className="font-bold text-[#1a2420]">
                                {r.title} ({r.typeLabel})
                              </p>
                              {r.patientNote && (
                                <p className="mt-0.5 italic text-[#6b7b75]">“{r.patientNote}”</p>
                              )}
                            </div>
                          ))}
                        </>
                      )}
                    </section>
                  </div>

                  {briefData.intakeSummary && (
                    <section className="psi-card space-y-2 p-5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                        Acolhimento Inicial respondido em{' '}
                        {new Date(briefData.intakeSummary.submittedAt).toLocaleDateString('pt-BR')}
                      </h3>
                      {briefData.intakeSummary.blocksSnapshot.length > 0 &&
                      briefData.intakeSummary.customResponses ? (
                        <div className="grid gap-2 sm:grid-cols-2">
                          {briefData.intakeSummary.blocksSnapshot.map((b) => {
                            const ans = formatAftercareBlockAnswer(
                              b,
                              briefData.intakeSummary?.customResponses?.[b.id],
                            );
                            if (!ans) return null;
                            return (
                              <div key={b.id} className="rounded-[8px] bg-[#faf8f5] p-2.5 text-xs">
                                <p className="text-[10px] font-bold text-[#6b7b75]">{b.label}</p>
                                <p className="mt-0.5 font-medium text-[#1a2420]">{ans}</p>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        briefData.intakeSummary.mainReason && (
                          <p className="text-xs text-[#1a2420]">
                            {briefData.intakeSummary.mainReason}
                          </p>
                        )
                      )}
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* SUB-ABA 1: CONSTRUTOR MODULAR LIVRE */}
          {subTab === 'create' && (
            <form onSubmit={handleCreateTask} className="psi-card space-y-5 p-6">
              <div className="border-b border-[#eeebe6] pb-3">
                <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                  <Sparkles className="h-5 w-5 text-[#2d4a3e]" />
                  Criar Atividade Sob Medida — {selectedPatient?.name || 'Paciente'}
                </h2>
                <p className="text-xs text-[#6b7b75]">
                  Monte qualquer proposta do zero com blocos modulares, na linguagem do seu processo
                  clínico.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ac-title" className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Título da atividade *
                  </label>
                  <input
                    id="ac-title"
                    type="text"
                    required
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                    placeholder="Ex: Diário de sonhos, Carta não enviada, Experimento de limite..."
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ac-label" className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Etiqueta / Foco (livre, opcional)
                  </label>
                  <input
                    id="ac-label"
                    type="text"
                    value={customCategoryLabel}
                    onChange={(e) => setCustomCategoryLabel(e.target.value)}
                    placeholder="Ex: Escrita livre, Somático, Sonhos, Rotina..."
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="ac-pathway" className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Tema / Trilha (opcional)
                  </label>
                  <input
                    id="ac-pathway"
                    type="text"
                    value={pathwayName}
                    onChange={(e) => setPathwayName(e.target.value)}
                    placeholder="Ex: Fase atual, Limites..."
                    className="psi-input min-h-[40px] w-full px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ac-freq" className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Ritmo sugerido (livre)
                  </label>
                  <input
                    id="ac-freq"
                    type="text"
                    value={frequencyLabel}
                    onChange={(e) => setFrequencyLabel(e.target.value)}
                    placeholder="Ex: Sempre que precisar..."
                    className="psi-input min-h-[40px] w-full px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="ac-due" className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Data de revisão (opcional)
                  </label>
                  <input
                    id="ac-due"
                    type="date"
                    value={dueDateStr}
                    onChange={(e) => setDueDateStr(e.target.value)}
                    className="psi-input min-h-[40px] w-full px-3 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ac-desc" className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Convite / Orientações com a sua voz clínica *
                </label>
                <textarea
                  id="ac-desc"
                  rows={3}
                  required
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Escreva diretamente para este paciente..."
                  className="psi-input w-full p-3 text-sm leading-relaxed"
                />
              </div>

              {/* Toggle Registro Contínuo (Múltiplas entradas datadas — Ponto 6) */}
              <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-[#2d4a3e]/25 bg-[#e8eeea]/45 p-3.5 text-xs">
                <input
                  type="checkbox"
                  checked={allowMultipleEntries}
                  onChange={(e) => setAllowMultipleEntries(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                />
                <span>
                  <strong className="flex items-center gap-1.5 text-[#1a2420]">
                    <Repeat className="h-3.5 w-3.5 text-[#2d4a3e]" />
                    Permitir múltiplos registros ao longo da semana (formato Diário / Contínuo)
                  </strong>
                  <span className="mt-0.5 block text-[11px] text-[#6b7b75]">
                    Ideal para Diário de Sonhos, Mapa de Gatilhos ou Rotinas: o paciente pode
                    adicionar várias entradas datadas sem sobrescrever as anteriores.
                  </span>
                </span>
              </label>

              <AftercareBlocksEditor
                blocks={blocks}
                onChange={setBlocks}
                heading="Blocos interativos da atividade"
                previewLabel={selectedPatient?.name.split(' ')[0] || 'o paciente'}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6b7b75]">
                  <input
                    type="checkbox"
                    checked={saveTaskAsTemplate}
                    onChange={(e) => setSaveTaskAsTemplate(e.target.checked)}
                    className="h-4 w-4 accent-[#2d4a3e]"
                  />
                  Salvar na minha biblioteca pessoal de modelos
                </label>

                <button
                  type="submit"
                  disabled={!selectedPatientId || submittingTask}
                  className="psi-btn-primary inline-flex min-h-[44px] items-center gap-2 px-6 text-xs disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>
                    {submittingTask
                      ? 'Enviando...'
                      : `Enviar atividade apenas para ${selectedPatient?.name.split(' ')[0] || 'o paciente'}`}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* SUB-ABA 2: ACOMPANHAR RESPOSTAS, ENTRADAS CONTÍNUAS & FEEDBACK */}
          {subTab === 'track' && (
            <div className="space-y-4">
              {loadingPatientData ? (
                <div className="psi-card p-8 text-center text-xs text-[#6b7b75]">
                  Carregando atividades de {selectedPatient?.name}...
                </div>
              ) : patientTasks.length === 0 ? (
                <div className="psi-card p-8 text-center">
                  <p className="text-sm font-semibold text-[#1a2420]">
                    Nenhuma atividade enviada ainda para {selectedPatient?.name || 'este paciente'}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSubTab('create')}
                    className="psi-btn-primary mt-3 px-4 py-2 text-xs"
                  >
                    Criar primeira atividade sob medida
                  </button>
                </div>
              ) : (
                patientTasks.map((task) => {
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
                              <span className="rounded-[4px] bg-[#f5f3ef] px-2 py-0.5 text-[10px] font-semibold text-[#6b7b75]">
                                Tema: {task.pathwayName}
                              </span>
                            )}
                          </div>
                          <h3 className="font-editorial mt-1.5 text-lg font-bold text-[#1a2420]">
                            {task.title}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-[#6b7b75]">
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
                            title="Remover atividade"
                            className="rounded-[8px] border border-[#e4e0da] p-1.5 text-[#7a3434] hover:bg-[#fdecea]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Entradas datadas de propostas contínuas (Ponto 6) */}
                      {task.allowMultipleEntries && entries.length > 0 && (
                        <div className="space-y-2.5 rounded-[10px] border border-[#24556b]/20 bg-[#e8f1f5]/40 p-4">
                          <p className="text-xs font-bold text-[#24556b]">
                            Linha do tempo de registros ({entries.length})
                          </p>
                          {entries.map((entry) => (
                            <div
                              key={entry.id}
                              className="space-y-2 rounded-[8px] border border-[#e4e0da] bg-white p-3 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-bold text-[#2d4a3e]">
                                  {new Date(entry.entryDate).toLocaleString('pt-BR')}
                                </span>
                                {entry.difficultyRating && (
                                  <span className="rounded-full bg-[#faf8f5] px-2 py-0.5 text-[10px] text-[#6b7b75]">
                                    {DIFFICULTY_LABELS[entry.difficultyRating]}
                                  </span>
                                )}
                              </div>
                              {customBlocks.length > 0 && (
                                <div className="grid gap-2 sm:grid-cols-2">
                                  {customBlocks.map((blk) => {
                                    const formatted = formatAftercareBlockAnswer(
                                      blk,
                                      entry.responses?.[blk.id],
                                    );
                                    if (!formatted) return null;
                                    return (
                                      <div key={blk.id} className="rounded-[6px] bg-[#faf8f5] p-2">
                                        <p className="text-[10px] font-bold text-[#6b7b75]">
                                          {blk.label}
                                        </p>
                                        <p className="mt-0.5 whitespace-pre-line text-[#1a2420]">
                                          {formatted}
                                        </p>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {entry.reflection && (
                                <p className="italic text-[#6b7b75]">“{entry.reflection}”</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Respostas únicas dos blocos customizados */}
                      {!task.allowMultipleEntries &&
                        customBlocks.length > 0 &&
                        task.worksheetResponses && (
                          <div className="space-y-2 rounded-[10px] border border-[#2d4a3e]/20 bg-[#e8eeea]/45 p-4">
                            <p className="text-xs font-bold text-[#1e332a]">
                              Interações e respostas do paciente
                            </p>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {customBlocks.map((block) => {
                                const formatted = formatAftercareBlockAnswer(
                                  block,
                                  task.worksheetResponses?.[block.id],
                                );
                                if (!formatted) return null;
                                return (
                                  <div
                                    key={block.id}
                                    className="rounded-[8px] border border-[#e4e0da] bg-white p-2.5"
                                  >
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#6b7b75]">
                                      {block.label}
                                    </p>
                                    <p className="mt-1 whitespace-pre-line text-xs font-medium text-[#1a2420]">
                                      {formatted}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {legacyWsDef &&
                        task.worksheetResponses &&
                        Object.keys(task.worksheetResponses).length > 0 && (
                          <div className="space-y-2 rounded-[10px] border border-[#2d4a3e]/20 bg-[#e8eeea]/45 p-4">
                            <p className="text-xs font-bold text-[#1e332a]">
                              Respostas — {legacyWsDef.title}
                            </p>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {legacyWsDef.fields.map((field) => {
                                const val = task.worksheetResponses?.[field.key];
                                if (!val) return null;
                                return (
                                  <div
                                    key={field.key}
                                    className="rounded-[8px] border border-[#e4e0da] bg-white p-2.5"
                                  >
                                    <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                                      {field.label}
                                    </p>
                                    <p className="mt-1 whitespace-pre-line text-xs font-medium text-[#1a2420]">
                                      {String(val)}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                      {task.checklistItems.length > 0 && (
                        <div className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3">
                          <p className="text-[11px] font-bold text-[#2d4a3e]">
                            Passos marcados: {task.checklistCompleted.length}/
                            {task.checklistItems.length}
                          </p>
                          <ul className="mt-1.5 space-y-1">
                            {task.checklistItems.map((item, idx) => {
                              const done = task.checklistCompleted.includes(idx);
                              return (
                                <li
                                  key={idx}
                                  className={`flex items-center gap-2 text-xs ${
                                    done ? 'text-[#2d6a4f] line-through' : 'text-[#6b7b75]'
                                  }`}
                                >
                                  <CheckCircle2
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      done ? 'text-[#3a7d5a]' : 'text-[#d8d4ce]'
                                    }`}
                                  />
                                  <span>{item}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      {(task.patientReflection || task.difficultyRating) && (
                        <div className="rounded-[10px] border border-[#e4e0da] bg-white p-3.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#1a2420]">Relato do paciente</span>
                            {task.difficultyRating && (
                              <span className="rounded-full bg-[#f5f3ef] px-2.5 py-0.5 text-[10px] font-semibold text-[#6b7b75]">
                                Sensação: {DIFFICULTY_LABELS[task.difficultyRating]}
                              </span>
                            )}
                          </div>
                          {task.patientReflection && (
                            <p className="mt-1.5 whitespace-pre-line leading-relaxed text-[#6b7b75]">
                              “{task.patientReflection}”
                            </p>
                          )}
                        </div>
                      )}

                      {/* Retorno do Psicólogo */}
                      <div className="border-t border-[#eeebe6] pt-3">
                        {task.psychologistFeedback && (
                          <div className="mb-3 rounded-[10px] border border-[#3a7d5a]/25 bg-[#e6f4ec]/70 p-3 text-xs text-[#1e332a]">
                            <p className="flex items-center gap-1.5 font-bold">
                              <MessageCircleHeart className="h-3.5 w-3.5 text-[#2d4a3e]" />
                              Seu retorno enviado ao paciente:
                            </p>
                            <p className="mt-1 leading-relaxed">{task.psychologistFeedback}</p>
                          </div>
                        )}

                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={feedbackDrafts[task.id] || ''}
                            onChange={(e) =>
                              setFeedbackDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))
                            }
                            placeholder={
                              task.psychologistFeedback
                                ? 'Atualizar seu retorno acolhedor...'
                                : 'Escrever um retorno breve e acolhedor para o paciente...'
                            }
                            className="psi-input min-h-[38px] flex-1 px-3 text-xs"
                          />
                          <button
                            type="button"
                            disabled={
                              savingFeedbackId === task.id || !(feedbackDrafts[task.id] || '').trim()
                            }
                            onClick={() => handleSendTaskFeedback(task.id)}
                            className="psi-btn-secondary px-3.5 text-xs text-[#2d4a3e] disabled:opacity-50"
                          >
                            {savingFeedbackId === task.id ? 'Enviando...' : 'Enviar retorno'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* SUB-ABA 3: RECOMENDAÇÕES */}
          {subTab === 'recommendations' && (
            <div className="space-y-5">
              <form onSubmit={handleCreateRecommendation} className="psi-card space-y-4 p-6">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                    Enviar Recomendação para {selectedPatient?.name || 'o paciente'}
                  </h2>
                  <p className="text-xs text-[#6b7b75]">
                    Qualquer formato que faça sentido no processo terapêutico — livro, filme,
                    poesia, música, áudio, podcast, vídeo ou prática.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Título do material *
                    </label>
                    <input
                      type="text"
                      required
                      value={recTitle}
                      onChange={(e) => setRecTitle(e.target.value)}
                      placeholder="Ex: Livro, vídeo, poesia, episódio, música..."
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Formato / Tipo (livre)
                    </label>
                    <input
                      type="text"
                      value={recCustomTypeLabel}
                      onChange={(e) => setRecCustomTypeLabel(e.target.value)}
                      placeholder="Ex: Filme, Poesia, Áudio gravado..."
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    />
                  </div>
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
                  placeholder="Link opcional (YouTube/Vimeo abre com player embutido para o paciente!)"
                  className="psi-input min-h-[42px] w-full px-3 text-sm"
                />

                <textarea
                  rows={2}
                  value={recDesc}
                  onChange={(e) => setRecDesc(e.target.value)}
                  placeholder="Por que você escolheu este material para este momento do paciente?"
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
                    Salvar na minha biblioteca pessoal
                  </label>

                  <button
                    type="submit"
                    disabled={!selectedPatientId || submittingRec}
                    className="psi-btn-primary px-5 py-2.5 text-xs disabled:opacity-50"
                  >
                    {submittingRec
                      ? 'Enviando...'
                      : `Enviar recomendação para ${selectedPatient?.name.split(' ')[0] || 'o paciente'}`}
                  </button>
                </div>
              </form>

              <div className="psi-card space-y-3 p-6">
                <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                  Materiais exclusivos de {selectedPatient?.name || 'Paciente'} ({patientRecs.length})
                </h3>
                {patientRecs.length === 0 ? (
                  <p className="text-xs text-[#6b7b75]">
                    Nenhuma recomendação enviada ainda para este paciente.
                  </p>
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
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              rec.status === 'COMPLETED'
                                ? 'bg-[#e6f4ec] text-[#2d6a4f]'
                                : rec.status === 'IN_PROGRESS'
                                  ? 'bg-[#e8f1f5] text-[#24556b]'
                                  : 'bg-[#f0ede8] text-[#6b7b75]'
                            }`}
                          >
                            {rec.status === 'COMPLETED'
                              ? 'Concluído pelo paciente'
                              : rec.status === 'IN_PROGRESS'
                                ? 'Em andamento'
                                : 'Enviado'}
                          </span>
                        </div>
                      </div>
                      {rec.description && <p className="mt-1 text-[#6b7b75]">{rec.description}</p>}
                      {rec.patientNote && (
                        <div className="mt-2.5 rounded-[8px] border border-[#2d4a3e]/20 bg-white p-2.5 text-[#1e332a]">
                          <strong>Insights anotados pelo paciente:</strong> “{rec.patientNote}”
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SUB-ABA 4: ACOLHIMENTO INICIAL / ANAMNESE MODULAR (PONTO 7) */}
          {subTab === 'intake' && (
            <div className="space-y-5">
              {/* 1. Respostas exclusivas do paciente selecionado (no topo para refletir imediatamente a troca de paciente) */}
              <div className="psi-card space-y-3 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eeebe6] pb-3">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#2d4a3e]">
                      <Lock className="h-3 w-3" />
                      Exclusivo de {selectedPatient?.name || 'Paciente'}
                    </span>
                    <h3 className="font-editorial mt-1 text-lg font-bold text-[#1a2420]">
                      Respostas de Acolhimento — {selectedPatient?.name || 'Paciente'}
                    </h3>
                  </div>
                </div>
                {loadingPatientData ? (
                  <p className="text-xs text-[#6b7b75]">
                    Carregando respostas sigilosas de {selectedPatient?.name}...
                  </p>
                ) : !patientIntake ? (
                  <p className="text-xs text-[#6b7b75]">
                    {selectedPatient?.name || 'Este paciente'} ainda não respondeu ao seu
                    questionário de acolhimento inicial.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <p className="text-[11px] text-[#6b7b75]">
                      Respondido em {new Date(patientIntake.submittedAt).toLocaleString('pt-BR')}{' '}
                      (criptografado AES-256-GCM)
                    </p>
                    {patientIntake.blocksSnapshot.length > 0 && patientIntake.customResponses ? (
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {patientIntake.blocksSnapshot.map((b) => {
                          const ans = formatAftercareBlockAnswer(
                            b,
                            patientIntake.customResponses?.[b.id],
                          );
                          if (!ans) return null;
                          return (
                            <div
                              key={b.id}
                              className="rounded-[8px] border border-[#e4e0da] bg-[#faf8f5] p-3 text-xs"
                            >
                              <p className="text-[10px] font-bold uppercase text-[#6b7b75]">
                                {b.label}
                              </p>
                              <p className="mt-1 whitespace-pre-line font-medium text-[#1a2420]">
                                {ans}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      patientIntake.mainReason && (
                        <p className="rounded-[8px] bg-[#faf8f5] p-3 text-xs text-[#1a2420]">
                          {patientIntake.mainReason}
                        </p>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* 2. Configuração Global do Modelo da Clínica (claramente separada dos dados do paciente) */}
              <form onSubmit={handleSaveIntakeTemplate} className="psi-card space-y-4 p-6">
                <div className="border-b border-[#eeebe6] pb-3">
                  <span className="inline-block rounded-full bg-[#f5f3ef] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#6b7b75]">
                    Configuração Geral da Sua Clínica (aplica-se a novos pacientes)
                  </span>
                  <h2 className="font-editorial mt-1.5 flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                    <FileCheck2 className="h-5 w-5 text-[#2d4a3e]" />
                    Modelo do Questionário de Acolhimento Inicial
                  </h2>
                  <p className="text-xs text-[#6b7b75]">
                    Opcional e totalmente autoral: edite aqui as perguntas padrão enviadas aos seus
                    novos pacientes. As respostas de cada pessoa permanecem isoladas e criptografadas.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs font-bold text-[#1a2420]">
                  <input
                    type="checkbox"
                    checked={intakeEnabled}
                    onChange={(e) => setIntakeEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#2d4a3e]"
                  />
                  <span>Ativar Questionário de Acolhimento Inicial para meus pacientes</span>
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Título exibido ao paciente
                    </label>
                    <input
                      type="text"
                      value={intakeTitle}
                      onChange={(e) => setIntakeTitle(e.target.value)}
                      placeholder="Ex: Chegada ao nosso acompanhamento"
                      className="psi-input min-h-[40px] w-full px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Mensagem de boas-vindas (opcional)
                    </label>
                    <input
                      type="text"
                      value={intakeIntroText}
                      onChange={(e) => setIntakeIntroText(e.target.value)}
                      placeholder="Ex: Responda apenas o que se sentir confortável em compartilhar."
                      className="psi-input min-h-[40px] w-full px-3 text-sm"
                    />
                  </div>
                </div>

                <AftercareBlocksEditor
                  blocks={intakeBlocks}
                  onChange={setIntakeBlocks}
                  heading="Perguntas / blocos do seu Acolhimento Inicial"
                  subtitle="Monte livremente suas perguntas iniciais (texto, escalas, escolhas) — cada abordagem tem seu próprio jeito de acolher."
                  previewLabel="o novo paciente"
                />

                <button
                  type="submit"
                  disabled={savingIntakeTemplate}
                  className="psi-btn-primary inline-flex min-h-[44px] items-center gap-2 px-6 text-xs disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>
                    {savingIntakeTemplate
                      ? 'Salvando questionário...'
                      : 'Salvar modelo da clínica'}
                  </span>
                </button>
              </form>
            </div>
          )}

          {/* SUB-ABA 5: PLANO DE CUIDADO */}
          {subTab === 'crisis' && (
            <form onSubmit={handleSaveCrisisPlan} className="psi-card space-y-4 p-6">
              <div className="border-b border-[#eeebe6] pb-3">
                <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                  <HeartHandshake className="h-5 w-5 text-[#2d4a3e]" />
                  Plano de Cuidado Personalizado — {selectedPatient?.name || 'Paciente'}
                </h2>
                <p className="text-xs text-[#6b7b75]">
                  Fica acessível exclusivamente a {selectedPatient?.name || 'este paciente'} na aba
                  “Kit de Acalmar” (criptografado AES-256-GCM).
                </p>
              </div>

              <div>
                <label htmlFor="cp-warn" className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Sinais precoces combinados
                </label>
                <textarea
                  id="cp-warn"
                  rows={2}
                  value={warningSigns}
                  onChange={(e) => setWarningSigns(e.target.value)}
                  className="psi-input w-full p-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cp-cope" className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Estratégias de cuidado e regulação *
                </label>
                <textarea
                  id="cp-cope"
                  rows={4}
                  required
                  value={copingStrategies}
                  onChange={(e) => setCopingStrategies(e.target.value)}
                  className="psi-input w-full p-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cp-contacts" className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Rede de apoio / contatos de confiança
                </label>
                <textarea
                  id="cp-contacts"
                  rows={2}
                  value={trustedContacts}
                  onChange={(e) => setTrustedContacts(e.target.value)}
                  className="psi-input w-full p-3 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={!selectedPatientId || savingCrisis}
                className="psi-btn-primary px-6 py-2.5 text-xs disabled:opacity-50"
              >
                {savingCrisis
                  ? 'Salvando plano...'
                  : `Salvar Plano de Cuidado de ${selectedPatient?.name.split(' ')[0] || 'Paciente'}`}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* MODAL: COMBINADOS PERSONALIZADOS POR PACIENTE (PONTO 5) */}
      <NativeModal
        open={Boolean(careSettingsPatient)}
        onClose={() => setCareSettingsPatient(null)}
        title={`Combinados Individuais — ${careSettingsPatient?.name || ''}`}
      >
        {careSettingsPatient && (
          <form onSubmit={handleSaveCareSettings} className="space-y-4">
            <p className="rounded-[10px] bg-[#faf8f5] p-3 text-xs leading-relaxed text-[#6b7b75]">
              Defina honorários, duração ou antecedência exclusivos para este paciente (ex.: valor
              social, pacote mensal ou sessão de casal). Deixe em branco para usar o valor padrão do
              seu perfil (R$ {sessionPriceReais}).
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Valor combinado (R$)
                </label>
                <input
                  type="text"
                  value={customPriceInput}
                  onChange={(e) => setCustomPriceInput(e.target.value)}
                  placeholder={`Padrão (${sessionPriceReais})`}
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Duração (min)
                </label>
                <select
                  value={customDurationInput}
                  onChange={(e) => setCustomDurationInput(e.target.value)}
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                >
                  <option value="">Usar padrão do perfil</option>
                  {[30, 40, 45, 50, 60, 75, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {m} minutos
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Cancelamento (h)
                </label>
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
                Nota interna sobre o combinado (opcional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={billingNotesInput}
                onChange={(e) => setBillingNotesInput(e.target.value)}
                placeholder="Ex: Valor social combinado, Sessão de casal 90 min, Pacote quinzenal..."
                className="psi-input min-h-[40px] w-full px-3 text-sm"
              />
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCustomPriceInput('');
                  setCustomDurationInput('');
                  setCustomCancelInput('');
                  setBillingNotesInput('');
                }}
                className="text-xs font-semibold text-[#6b7b75] underline"
              >
                Restaurar padrões do perfil
              </button>
              <button
                type="submit"
                disabled={savingCareSettings}
                className="psi-btn-primary px-5 py-2.5 text-xs disabled:opacity-50"
              >
                {savingCareSettings ? 'Salvando...' : 'Salvar combinados do paciente'}
              </button>
            </div>
          </form>
        )}
      </NativeModal>
    </>
  );
}
