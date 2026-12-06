'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  HeartPulse,
  Link2,
  MapPin,
  MessageSquare,
  Plus,
  Sparkles,
  UserCog,
  Video,
  Wind,
} from 'lucide-react';
import { AftercareBlock, EMERGENCY_RESOURCES } from '@psicolaria/shared';
import { ApiError, apiFetch, downloadAuthenticatedBlob } from '@/lib/api';
import { AuthUserMe } from '@/lib/auth-context';
import { AftercareBlocksRenderer } from './AftercareBlocksRenderer';
import { AppShell } from './AppShell';
import { BookingCalendar, toLocalDateKey } from './BookingCalendar';
import { BookingConfirmationStep } from './BookingConfirmationStep';
import { ChatPanel } from './ChatPanel';
import { MyAccountPanel } from './MyAccountPanel';
import { NativeModal } from './NativeModal';
import {
  PatientAftercareHub,
  PatientAftercareTask,
  PatientMoodItem,
  PatientRecommendation,
} from './PatientAftercareHub';
import { SessionsCalendar } from './SessionsCalendar';

interface SessionItem {
  id: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  modality: string;
  sessionType: string;
  status: string;
  priceCents: number;
  googleMeetUrl: string | null;
  psychologist: { id: string; name: string; crpNumber: string | null };
  preSessionCheckIn: { moodScore: number; topTopics: string; highlightOfWeek: string | null } | null;
  receipt: { id: string; receiptNumber: string } | null;
}

interface ContractItem {
  id: string;
  title: string;
  termsBody: string;
  sessionFeeCents: number;
  cancellationNoticeHours: number;
  acceptedAt: string | null;
  psychologist: { user: { name: string } };
}

interface ReceiptItem {
  id: string;
  receiptNumber: string;
  issuerName: string;
  issuerCrp: string | null;
  serviceDescription: string;
  amountCents: number;
  issuedAt: string;
}

interface CrisisPlanResponse {
  emergencyResources: typeof EMERGENCY_RESOURCES;
  plans: Array<{
    id: string;
    psychologistName?: string;
    warningSigns: string | null;
    copingStrategies: string;
    trustedContacts: string | null;
  }>;
}

interface BookablePsychologist {
  id: string;
  name: string;
  crpNumber: string | null;
  modalities: ('ONLINE' | 'IN_PERSON')[];
  sessionPriceCents: number;
  sessionDurationMinutes: number;
  offersWelcomeSession: boolean;
  welcomeSessionPriceCents: number;
  cancellationPolicyHours?: number;
  city?: string | null;
  state?: string | null;
  clinicAddress?: string | null;
  availabilitySlots: Array<{ dayOfWeek: number }>;
  isLinked?: boolean;
  billingNotes?: string | null;
}

interface LinkedPsychologistRelation {
  relationshipId: string;
  origin: string;
  billingNotes: string | null;
  psychologist: BookablePsychologist;
}

interface PendingIntakeItem {
  psychologistId: string;
  psychologistName: string;
  intakeTitle: string;
  intakeIntroText: string;
  blocks: AftercareBlock[];
  submitted: boolean;
  submittedAt: string | null;
  customResponses: Record<string, unknown> | null;
  mainReason: string | null;
}

const PATIENT_SESSION_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Concluída',
  CANCELLED_BY_PATIENT: 'Cancelada por você',
  CANCELLED_BY_PSYCHOLOGIST: 'Cancelada pelo psicólogo',
  NO_SHOW: 'Não compareceu',
};

export function PatientDashboard({
  user,
  onRefreshUser,
}: {
  user: AuthUserMe;
  onRefreshUser: () => Promise<unknown>;
}) {
  const [tab, setTab] = useState<'aftercare' | 'sessions' | 'chat' | 'docs' | 'support' | 'account'>('aftercare');
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [tasks, setTasks] = useState<PatientAftercareTask[]>([]);
  const [recommendations, setRecommendations] = useState<PatientRecommendation[]>([]);
  const [moods, setMoods] = useState<PatientMoodItem[]>([]);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [crisisData, setCrisisData] = useState<CrisisPlanResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteCode, setInviteCode] = useState('');

  const [checkInSession, setCheckInSession] = useState<SessionItem | null>(null);
  const [checkInMood, setCheckInMood] = useState(3);
  const [checkInTopics, setCheckInTopics] = useState('');
  const [checkInHighlight, setCheckInHighlight] = useState('');
  const [cancelConfirmSession, setCancelConfirmSession] = useState<SessionItem | null>(null);
  const [cancellingSession, setCancellingSession] = useState(false);

  const [breathingPhase, setBreathingPhase] = useState<'IDLE' | 'INHALE' | 'HOLD' | 'EXHALE'>('IDLE');

  // Acolhimento Inicial Modular (Ponto 7)
  const [pendingIntakes, setPendingIntakes] = useState<PendingIntakeItem[]>([]);
  const [activeIntake, setActiveIntake] = useState<PendingIntakeItem | null>(null);
  const [intakeResponses, setIntakeResponses] = useState<Record<string, unknown>>({});
  const [intakeFallbackNote, setIntakeFallbackNote] = useState('');
  const [savingIntake, setSavingIntake] = useState(false);

  // Calendário de sessões & novo agendamento dentro do painel do paciente
  const [selectedCalDate, setSelectedCalDate] = useState<string>(() => toLocalDateKey(new Date()));
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [confirmingDashBooking, setConfirmingDashBooking] = useState(false);
  const [linkedPsychologists, setLinkedPsychologists] = useState<BookablePsychologist[]>([]);
  const [verifiedPsychologists, setVerifiedPsychologists] = useState<BookablePsychologist[]>([]);
  const [bookPsiId, setBookPsiId] = useState('');
  const [bookModality, setBookModality] = useState<'ONLINE' | 'IN_PERSON'>('ONLINE');
  const [bookType, setBookType] = useState<'REGULAR' | 'WELCOME_15MIN'>('REGULAR');
  const [bookSlotIso, setBookSlotIso] = useState('');
  const [bookWeeks, setBookWeeks] = useState(1);
  const [bookingBusy, setBookingBusy] = useState(false);

  const loadAll = useCallback(async () => {
    const [s, t, r, m, c, rec, cp, myPsiRels, psiList, intakeList] = await Promise.all([
      apiFetch<SessionItem[]>('/scheduling/sessions'),
      apiFetch<PatientAftercareTask[]>('/aftercare/tasks'),
      apiFetch<PatientRecommendation[]>('/aftercare/recommendations'),
      apiFetch<PatientMoodItem[]>('/aftercare/mood'),
      apiFetch<ContractItem[]>('/clinical/contracts'),
      apiFetch<ReceiptItem[]>('/clinical/receipts'),
      apiFetch<CrisisPlanResponse>('/aftercare/crisis-plan'),
      apiFetch<LinkedPsychologistRelation[]>('/profiles/patient/psychologists').catch(() => []),
      apiFetch<{ items: BookablePsychologist[] }>('/profiles/psychologists'),
      apiFetch<PendingIntakeItem[]>('/clinical/intake/pending').catch(() => []),
    ]);
    const linked = myPsiRels.map((rel) => ({
      ...rel.psychologist,
      isLinked: true,
      billingNotes: rel.billingNotes,
    }));
    setSessions(s);
    setTasks(t);
    setRecommendations(r);
    setMoods(m);
    setContracts(c);
    setReceipts(rec);
    setCrisisData(cp);
    setLinkedPsychologists(linked);
    setVerifiedPsychologists(psiList.items);
    setPendingIntakes(intakeList);

    const firstDefaultPsi = linked[0] || psiList.items[0];
    setBookPsiId((prev) => {
      if (prev) return prev;
      if (firstDefaultPsi) {
        const defaultMod: 'ONLINE' | 'IN_PERSON' = firstDefaultPsi.modalities?.includes('ONLINE')
          ? 'ONLINE'
          : 'IN_PERSON';
        setBookModality(defaultMod);
        return firstDefaultPsi.id;
      }
      return '';
    });
    const nextUpcoming = s.find((item) => item.status === 'SCHEDULED' || item.status === 'CONFIRMED');
    if (nextUpcoming) {
      setSelectedCalDate(toLocalDateKey(new Date(nextUpcoming.startsAt)));
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('calendarConnected') === 'true') {
      setNotice('Google Agenda conectado com sucesso! Suas sessões agora sincronizam automaticamente.');
      onRefreshUser();
      window.history.replaceState(null, '', '/dashboard');
    } else if (params.get('calendarError')) {
      setNotice('A conexão com o Google Agenda foi cancelada ou não pôde ser concluída.');
      window.history.replaceState(null, '', '/dashboard');
    }
  }, [onRefreshUser]);

  useEffect(() => {
    if (breathingPhase === 'IDLE') return;
    const nextMap = {
      INHALE: { next: 'HOLD' as const, ms: 4000 },
      HOLD: { next: 'EXHALE' as const, ms: 7000 },
      EXHALE: { next: 'INHALE' as const, ms: 8000 },
    };
    const timer = setTimeout(() => setBreathingPhase(nextMap[breathingPhase].next), nextMap[breathingPhase].ms);
    return () => clearTimeout(timer);
  }, [breathingPhase]);

  async function handleConnectGoogleCalendar() {
    try {
      const res = await apiFetch<{ url: string }>('/integrations/google-calendar/connect-url?client=WEB');
      window.location.href = res.url;
    } catch (err) {
      setNotice(
        err instanceof ApiError
          ? err.message
          : 'A sincronização com o Google Agenda ainda não foi ativada neste ambiente.',
      );
    }
  }

  async function handleRedeemInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    try {
      const res = await apiFetch<{ psychologistName: string }>('/profiles/patient/redeem-invite', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: inviteCode.trim() }),
      });
      setInviteCode('');
      setNotice(`Vínculo direto criado com ${res.psychologistName}!`);
      await onRefreshUser();
      loadAll();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Código de convite inválido.');
    }
  }

  async function handleSavePreSessionCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!checkInSession) return;
    try {
      await apiFetch('/aftercare/pre-session-checkin', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: checkInSession.id,
          moodScore: checkInMood,
          topTopics: checkInTopics.trim(),
          highlightOfWeek: checkInHighlight.trim() || undefined,
        }),
      });
      setCheckInSession(null);
      setCheckInTopics('');
      setCheckInHighlight('');
      setNotice('Pauta pré-sessão enviada com segurança!');
      loadAll();
    } catch (err) {
      setNotice(
        err instanceof ApiError ? err.message : 'Não foi possível enviar a pauta pré-sessão.',
      );
    }
  }

  async function handleAcceptContract(id: string) {
    try {
      await apiFetch(`/clinical/contracts/${id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ accepted: true }),
      });
      setNotice('Contrato terapêutico aceito e auditado!');
      loadAll();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Não foi possível aceitar o contrato.');
    }
  }

  async function handleCancelSession(id: string) {
    setCancellingSession(true);
    try {
      await apiFetch(`/scheduling/sessions/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'CANCELLED_BY_PATIENT' }),
      });
      setCancelConfirmSession(null);
      setNotice('Sessão cancelada e atualizada na agenda.');
      await loadAll();
    } catch (err) {
      setCancelConfirmSession(null);
      setNotice(err instanceof ApiError ? err.message : 'Não foi possível cancelar esta sessão.');
    } finally {
      setCancellingSession(false);
    }
  }

  function handleReviewDashBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!bookPsiId || !bookSlotIso) {
      setNotice('Selecione um dia e horário livre no calendário.');
      return;
    }
    setConfirmingDashBooking(true);
  }

  async function handleConfirmBookFromDashboard() {
    if (!bookPsiId || !bookSlotIso) return;
    const chosenPsi = allBookablePsychologists.find((p) => p.id === bookPsiId);
    const effectiveModality: 'ONLINE' | 'IN_PERSON' =
      chosenPsi && chosenPsi.modalities?.includes(bookModality)
        ? bookModality
        : chosenPsi?.modalities?.[0] || 'ONLINE';
    setBookingBusy(true);
    try {
      await apiFetch('/scheduling/sessions', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: bookPsiId,
          startsAt: bookSlotIso,
          modality: effectiveModality,
          sessionType: bookType,
          recurringWeeks: bookType === 'WELCOME_15MIN' ? 1 : bookWeeks,
        }),
      });
      setConfirmingDashBooking(false);
      setBookingModalOpen(false);
      setBookSlotIso('');
      setNotice('Sessão agendada com sucesso e adicionada ao seu calendário!');
      await loadAll();
    } catch (err) {
      setConfirmingDashBooking(false);
      setNotice(err instanceof ApiError ? err.message : 'Não foi possível agendar.');
    } finally {
      setBookingBusy(false);
    }
  }

  function openIntakeModal(item: PendingIntakeItem) {
    setActiveIntake(item);
    setIntakeResponses(item.customResponses ? { ...item.customResponses } : {});
    setIntakeFallbackNote(item.mainReason || '');
  }

  async function handleSubmitIntake(e: React.FormEvent) {
    e.preventDefault();
    if (!activeIntake) return;
    setSavingIntake(true);
    try {
      const hasBlocks = activeIntake.blocks && activeIntake.blocks.length > 0;
      await apiFetch('/clinical/intake', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: activeIntake.psychologistId,
          ...(hasBlocks ? { customResponses: intakeResponses } : {}),
          ...(intakeFallbackNote.trim() ? { mainReason: intakeFallbackNote.trim() } : {}),
        }),
      });
      setActiveIntake(null);
      setNotice(
        `Questionário "${activeIntake.intakeTitle}" enviado com criptografia AES-256-GCM para ${activeIntake.psychologistName}!`,
      );
      await loadAll();
    } catch (err) {
      setNotice(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível enviar o questionário de acolhimento.',
      );
    } finally {
      setSavingIntake(false);
    }
  }

  const unsubmittedIntakes = pendingIntakes.filter((item) => !item.submitted);
  const linkedIds = new Set(linkedPsychologists.map((p) => p.id));
  const otherVerifiedPsychologists = verifiedPsychologists.filter((p) => !linkedIds.has(p.id));
  const allBookablePsychologists = [...linkedPsychologists, ...otherVerifiedPsychologists];

  const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED').length;
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED').length;
  const progressPct = tasks.length > 0 ? Math.round((completedTasks / tasks.length) * 100) : 0;
  const nowMs = Date.now();
  const upcomingCount = sessions.filter((s) => {
    if (s.status !== 'SCHEDULED' && s.status !== 'CONFIRMED') return false;
    const endMs = new Date(s.startsAt).getTime() + (s.durationMinutes || 50) * 60 * 1000;
    return endMs >= nowMs;
  }).length;

  const titles: Record<typeof tab, { title: string; subtitle: string }> = {
    aftercare: {
      title: `Olá, ${user.name.split(' ')[0]} — seu Aftercare`,
      subtitle: 'Atividades entre sessões, fichas interativas, recomendações e diário emocional.',
    },
    sessions: {
      title: 'Minhas Sessões & Agenda',
      subtitle: 'Links do Google Meet, convites .ics e pauta pré-sessão.',
    },
    chat: {
      title: 'Mensagens Criptografadas',
      subtitle: 'Conversa protegida com seu psicólogo dentro dos horários de atendimento.',
    },
    docs: {
      title: 'Contratos & Recibos',
      subtitle: 'Acordo terapêutico digital e recibos em PDF para reembolso e IR.',
    },
    support: {
      title: 'Kit de Acalmar & Apoio',
      subtitle: 'Exercício guiado de respiração, plano combinado com seu terapeuta e canais 24h.',
    },
    account: {
      title: 'Minha Conta & Privacidade (LGPD)',
      subtitle: 'Gerencie seus dados pessoais, Google Agenda, sessões ativas e direitos de privacidade.',
    },
  };

  return (
    <AppShell
      user={user}
      breadcrumb="Psicolaria • Espaço do Paciente"
      title={titles[tab].title}
      subtitle={titles[tab].subtitle}
      activeNavId={tab}
      onSelectNav={(id) => setTab(id as typeof tab)}
      navItems={[
        { id: 'aftercare', label: 'Aftercare & Diário', icon: Sparkles, badge: pendingTasks },
        { id: 'sessions', label: 'Minhas Sessões', icon: Calendar, badge: upcomingCount },
        { id: 'chat', label: 'Mensagens', icon: MessageSquare },
        { id: 'docs', label: 'Contratos & Recibos', icon: FileText },
        { id: 'support', label: 'Kit de Acalmar', icon: HeartPulse },
        { id: 'account', label: 'Minha Conta', icon: UserCog },
      ]}
      topAction={
        user.googleIntegration?.calendarSyncEnabled ? (
          <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#e4e0da] bg-[#e6f4ec] px-3.5 py-2 text-xs font-semibold text-[#1e332a]">
            <CheckCircle2 className="h-4 w-4 text-[#3a7d5a]" />
            Google Agenda conectado
          </span>
        ) : user.googleOAuthConfigured ? (
          <button
            type="button"
            onClick={handleConnectGoogleCalendar}
            className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Calendar className="h-3.5 w-3.5" />
            Conectar Google Agenda
          </button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {notice && (
          <div className="flex items-center justify-between rounded-[10px] border border-[#3a7d5a]/25 bg-[#e6f4ec] px-4 py-3 text-sm text-[#1e332a]">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs font-bold underline">
              Fechar
            </button>
          </div>
        )}

        {/* Destaque de Questionário de Acolhimento Inicial pendente (Ponto 7) */}
        {unsubmittedIntakes.length > 0 && (
          <div className="space-y-3">
            {unsubmittedIntakes.map((intake) => (
              <div
                key={intake.psychologistId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[#2d4a3e]/25 bg-[#e8eeea]/65 p-5"
              >
                <div className="max-w-2xl">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#2d4a3e]">
                    <ClipboardCheck className="h-3 w-3" />
                    Acolhimento Inicial • {intake.psychologistName}
                  </span>
                  <h2 className="font-editorial mt-1.5 text-lg font-bold text-[#1a2420]">
                    {intake.intakeTitle}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#6b7b75]">
                    {intake.intakeIntroText ||
                      'Seu psicólogo preparou algumas perguntas sob medida para conhecer você melhor antes das sessões. Suas respostas são criptografadas com AES-256-GCM.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openIntakeModal(intake)}
                  className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  Responder Questionário de Chegada
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Resumo Editorial + "Seu progresso" + Convite direto */}
        {tab === 'aftercare' && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="psi-card flex items-center justify-between gap-5 p-6 lg:col-span-7">
              <div>
                <span className="inline-block rounded-[4px] bg-[#e8eeea] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#2d4a3e]">
                  Seu progresso no Aftercare
                </span>
                <h2 className="font-editorial mt-2 text-2xl font-bold text-[#1a2420]">
                  {completedTasks} de {tasks.length} atividade(s) concluída(s)
                </h2>
                <p className="mt-1 text-xs text-[#6b7b75]">
                  Pequenos passos consistentes entre sessões potencializam o acompanhamento clínico.
                </p>
              </div>
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-[6px] border-[#e8eeea] border-t-[#2d4a3e]">
                <span className="text-lg font-bold text-[#2d4a3e]">{progressPct}%</span>
              </div>
            </div>

            <form
              onSubmit={handleRedeemInvite}
              className="psi-card flex flex-col justify-between p-5 lg:col-span-5"
            >
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                  <Link2 className="h-4 w-4" />
                  Código do seu psicólogo
                </p>
                <p className="mt-1 text-xs text-[#6b7b75]">
                  Já faz terapia com um profissional na Psicolaria? Vincule-se diretamente aqui.
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Ex: PSI-DRAANA"
                  className="psi-input min-h-[40px] flex-1 px-3 text-xs uppercase"
                />
                <button type="submit" className="psi-btn-primary px-4 text-xs">
                  Vincular
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 1: AFTERCARE V2 INTERATIVO */}
        {tab === 'aftercare' && (
          <PatientAftercareHub
            tasks={tasks}
            recommendations={recommendations}
            moods={moods}
            onReload={loadAll}
            onNotify={setNotice}
          />
        )}

        {/* TAB 2: SESSÕES EM CALENDÁRIO VISUAL + AGENDAR NOVO HORÁRIO */}
        {tab === 'sessions' && (() => {
          const daySessions = sessions.filter(
            (s) => toLocalDateKey(new Date(s.startsAt)) === selectedCalDate,
          );
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-[#6b7b75]">
                  Visualize seus encontros no calendário ou escolha um novo horário disponível do seu psicólogo.
                </p>
                <button
                  type="button"
                  onClick={() => setBookingModalOpen(true)}
                  className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2.5 text-xs"
                >
                  <Plus className="h-4 w-4" />
                  Agendar nova sessão (Calendário)
                </button>
              </div>

              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <SessionsCalendar
                    sessions={sessions.map((s) => ({
                      id: s.id,
                      startsAt: s.startsAt,
                      durationMinutes: s.durationMinutes,
                      status: s.status,
                      counterpartName: s.psychologist.name,
                    }))}
                    selectedDateKey={selectedCalDate}
                    onSelectDateKey={setSelectedCalDate}
                  />
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <div className="psi-card p-5">
                    <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                      Sessões em{' '}
                      {new Date(`${selectedCalDate}T12:00:00`).toLocaleDateString('pt-BR', {
                        weekday: 'long',
                        day: '2-digit',
                        month: 'long',
                      })}
                    </h3>

                    {daySessions.length === 0 ? (
                      <div className="mt-4 rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-5 text-center">
                        <p className="text-xs text-[#6b7b75]">
                          Nenhuma sessão agendada neste dia.
                        </p>
                        <button
                          type="button"
                          onClick={() => setBookingModalOpen(true)}
                          className="psi-btn-secondary mt-3 px-3.5 py-2 text-xs text-[#2d4a3e]"
                        >
                          Ver horários livres para agendar
                        </button>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-3">
                        {daySessions.map((s) => (
                          <div
                            key={s.id}
                            className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
                          >
                            <p className="font-editorial text-base font-bold text-[#1a2420]">
                              {s.psychologist.name}
                            </p>
                            <p className="mt-0.5 text-xs text-[#6b7b75]">
                              {new Date(s.startsAt).toLocaleTimeString('pt-BR', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}{' '}
                              • {s.durationMinutes} min •{' '}
                              {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'} •{' '}
                              <strong>{PATIENT_SESSION_STATUS_LABELS[s.status] || s.status}</strong>
                            </p>
                            {s.preSessionCheckIn && (
                              <p className="mt-2 rounded-[8px] bg-[#e8eeea] px-2.5 py-1.5 text-xs text-[#1e332a]">
                                Pauta: &ldquo;{s.preSessionCheckIn.topTopics}&rdquo;
                              </p>
                            )}
                            <div className="mt-3 flex flex-wrap gap-2">
                              {s.googleMeetUrl &&
                                (s.status === 'SCHEDULED' || s.status === 'CONFIRMED') && (
                                  <a
                                    href={s.googleMeetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="psi-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                                  >
                                    <Video className="h-3.5 w-3.5" />
                                    Google Meet
                                  </a>
                                )}
                              <button
                                type="button"
                                onClick={() =>
                                  downloadAuthenticatedBlob(
                                    `/scheduling/sessions/${s.id}/ics`,
                                    `sessao-${s.id.slice(0, 6)}.ics`,
                                  )
                                }
                                className="psi-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                              >
                                <Download className="h-3.5 w-3.5" />
                                .ICS
                              </button>
                              {(s.status === 'SCHEDULED' || s.status === 'CONFIRMED') && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCheckInSession(s);
                                      setCheckInMood(s.preSessionCheckIn?.moodScore || 3);
                                      setCheckInTopics(s.preSessionCheckIn?.topTopics || '');
                                      setCheckInHighlight(s.preSessionCheckIn?.highlightOfWeek || '');
                                    }}
                                    className="psi-btn-secondary px-2.5 py-1.5 text-xs text-[#2d4a3e]"
                                  >
                                    Pauta
                                  </button>
                                  {new Date(s.startsAt).getTime() > Date.now() && (
                                    <button
                                      type="button"
                                      onClick={() => setCancelConfirmSession(s)}
                                      className="rounded-[8px] border border-[#c0392b]/25 px-2.5 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#fdecea]"
                                    >
                                      Cancelar
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* TAB 3: CHAT */}
        {tab === 'chat' && <ChatPanel currentUserId={user.id} role="PATIENT" />}

        {/* TAB 4: CONTRATOS, RECIBOS & ACOLHIMENTO */}
        {tab === 'docs' && (
          <div className="space-y-6">
            {pendingIntakes.length > 0 && (
              <section className="psi-card space-y-3 p-6">
                <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                  <ClipboardCheck className="h-5 w-5 text-[#2d4a3e]" />
                  Questionários de Acolhimento Inicial
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {pendingIntakes.map((intake) => (
                    <div
                      key={intake.psychologistId}
                      className="flex flex-col justify-between gap-3 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-bold text-[#1a2420]">{intake.intakeTitle}</p>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              intake.submitted
                                ? 'bg-[#e6f4ec] text-[#2d6a4f]'
                                : 'bg-[#fef3e2] text-[#9a5f17]'
                            }`}
                          >
                            {intake.submitted ? 'Enviado' : 'Pendente'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[#6b7b75]">{intake.psychologistName}</p>
                        {intake.submittedAt && (
                          <p className="mt-1 text-[11px] text-[#6b7b75]">
                            Respondido em{' '}
                            {new Date(intake.submittedAt).toLocaleDateString('pt-BR')}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openIntakeModal(intake)}
                        className={
                          intake.submitted
                            ? 'psi-btn-secondary w-full py-2 text-xs text-[#2d4a3e]'
                            : 'psi-btn-primary w-full py-2 text-xs'
                        }
                      >
                        {intake.submitted ? 'Rever ou atualizar respostas' : 'Responder agora'}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="psi-card space-y-3 p-6">
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Contratos Terapêuticos
                </h2>
                {contracts.length === 0 && (
                  <p className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-4 text-xs text-[#6b7b75]">
                    Nenhum contrato terapêutico enviado ainda. Quando seu psicólogo disponibilizar
                    o acordo de atendimento, ele aparecerá aqui para aceite digital.
                  </p>
                )}
                {contracts.map((c) => (
                  <div key={c.id} className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4">
                    <p className="text-sm font-bold text-[#1a2420]">{c.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#6b7b75]">{c.termsBody}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#3a7d5a]">
                        {c.acceptedAt
                          ? `Aceito em ${new Date(c.acceptedAt).toLocaleDateString('pt-BR')}`
                          : 'Aguardando aceite'}
                      </span>
                      {!c.acceptedAt && (
                        <button
                          type="button"
                          onClick={() => handleAcceptContract(c.id)}
                          className="psi-btn-primary px-3.5 py-1.5 text-xs"
                        >
                          Aceitar em 1 clique
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </section>

              <section className="psi-card space-y-3 p-6">
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Recibos &amp; Declarações (Reembolso / IR)
                </h2>
                {receipts.length === 0 && (
                  <p className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-4 text-xs text-[#6b7b75]">
                    Nenhum recibo emitido ainda. Assim que seu psicólogo emitir um recibo de
                    atendimento, o PDF ficará disponível aqui para download.
                  </p>
                )}
                {receipts.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 rounded-[10px] border border-[#eeebe6] bg-white p-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#1a2420]">{r.receiptNumber}</p>
                      <p className="text-xs text-[#6b7b75]">
                        {r.issuerName} •{' '}
                        {(r.amountCents / 100).toLocaleString('pt-BR', {
                          style: 'currency',
                          currency: 'BRL',
                        })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadAuthenticatedBlob(`/clinical/receipts/${r.id}/pdf`, `${r.receiptNumber}.pdf`)
                      }
                      className="psi-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  </div>
                ))}
              </section>
            </div>
          </div>
        )}

        {/* TAB 5: KIT DE ACALMAR */}
        {tab === 'support' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="psi-card p-7 text-center">
              <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#e8eeea] text-[#2d4a3e]">
                <Wind className="h-5 w-5" />
              </span>
              <h2 className="font-editorial mt-3 text-2xl font-bold text-[#1a2420]">
                Respiração Guiada 4-7-8
              </h2>
              <p className="mt-1 text-xs text-[#6b7b75]">
                Inspire por 4s, segure por 7s e solte devagar por 8s para desacelerar.
              </p>
              <div className="mx-auto my-6 flex h-36 w-36 items-center justify-center rounded-full border-[6px] border-[#e8eeea] bg-[#faf8f5] text-base font-bold text-[#2d4a3e]">
                {breathingPhase === 'IDLE' && 'Pronto'}
                {breathingPhase === 'INHALE' && 'Inspire (4s)'}
                {breathingPhase === 'HOLD' && 'Segure (7s)'}
                {breathingPhase === 'EXHALE' && 'Solte (8s)'}
              </div>
              <button
                type="button"
                onClick={() => setBreathingPhase((p) => (p === 'IDLE' ? 'INHALE' : 'IDLE'))}
                className="psi-btn-primary px-6 py-2.5 text-xs"
              >
                {breathingPhase === 'IDLE' ? 'Iniciar exercício agora' : 'Pausar exercício'}
              </button>
            </div>

            <div className="space-y-4">
              <div className="psi-card p-6">
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Seu Plano de Apoio Personalizado
                </h2>
                {crisisData?.plans.length ? (
                  crisisData.plans.map((p) => (
                    <div key={p.id} className="mt-3 space-y-2.5 text-xs leading-relaxed text-[#6b7b75]">
                      {p.warningSigns && (
                        <p>
                          <strong className="text-[#1a2420]">Sinais de alerta:</strong> {p.warningSigns}
                        </p>
                      )}
                      <p className="whitespace-pre-line">
                        <strong className="text-[#1a2420]">Estratégias combinadas:</strong>
                        {'\n'}
                        {p.copingStrategies}
                      </p>
                      {p.trustedContacts && (
                        <p>
                          <strong className="text-[#1a2420]">Rede de apoio:</strong> {p.trustedContacts}
                        </p>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="mt-2 text-xs text-[#6b7b75]">
                    Seu psicólogo pode personalizar seu plano de apoio aqui.
                  </p>
                )}
              </div>

              <div className="rounded-[12px] border border-[#c47c2b]/25 bg-[#fef3e2] p-5 text-xs text-[#7c4d14]">
                <p className="font-bold">Precisa de ajuda imediata?</p>
                <p className="mt-1">
                  {EMERGENCY_RESOURCES.cvvLabel} — Ligue <strong>188</strong> (24h, sigiloso e gratuito).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: MINHA CONTA & PRIVACIDADE LGPD */}
        {tab === 'account' && (
          <MyAccountPanel
            user={user}
            onRefreshUser={onRefreshUser}
            onNotify={(n) => setNotice(n.text)}
          />
        )}
      </div>

      {/* MODAL: Check-in Pré-Sessão */}
      <NativeModal
        open={Boolean(checkInSession)}
        onClose={() => setCheckInSession(null)}
        title="Pauta Pré-Sessão"
      >
        <form onSubmit={handleSavePreSessionCheckIn} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Humor da semana ({checkInMood}/5)</label>
            <input
              type="range"
              min={1}
              max={5}
              value={checkInMood}
              onChange={(e) => setCheckInMood(Number(e.target.value))}
              className="w-full accent-[#2d4a3e]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">
              O que você não quer esquecer de falar nesta sessão?
            </label>
            <textarea
              rows={3}
              required
              value={checkInTopics}
              onChange={(e) => setCheckInTopics(e.target.value)}
              className="psi-input w-full p-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Destaque da semana (opcional)</label>
            <input
              type="text"
              value={checkInHighlight}
              onChange={(e) => setCheckInHighlight(e.target.value)}
              className="psi-input min-h-[42px] w-full px-3 text-sm"
            />
          </div>
          <button type="submit" className="psi-btn-primary w-full py-3 text-sm">
            Enviar pauta segura
          </button>
        </form>
      </NativeModal>

      {/* MODAL: Questionário de Acolhimento Inicial Modular (Ponto 7) */}
      <NativeModal
        open={Boolean(activeIntake)}
        onClose={() => setActiveIntake(null)}
        title={activeIntake?.intakeTitle || 'Questionário de Acolhimento Inicial'}
      >
        {activeIntake && (
          <form onSubmit={handleSubmitIntake} className="space-y-5">
            <div className="rounded-[10px] border border-[#2d4a3e]/20 bg-[#e8eeea]/50 p-3.5 text-xs leading-relaxed text-[#1e332a]">
              <p className="font-bold">Para {activeIntake.psychologistName}</p>
              <p className="mt-1">
                {activeIntake.intakeIntroText ||
                  'Responda no seu ritmo. Todas as respostas são protegidas por criptografia AES-256-GCM e compartilhadas apenas com este profissional.'}
              </p>
            </div>

            {activeIntake.blocks && activeIntake.blocks.length > 0 ? (
              <AftercareBlocksRenderer
                blocks={activeIntake.blocks}
                values={intakeResponses}
                onChange={setIntakeResponses}
              />
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                  O que motivou sua busca por psicoterapia neste momento?
                </label>
                <textarea
                  rows={4}
                  required
                  value={intakeFallbackNote}
                  onChange={(e) => setIntakeFallbackNote(e.target.value)}
                  placeholder="Escreva livremente o que gostaria que seu psicólogo soubesse antes do primeiro encontro..."
                  className="psi-input w-full p-3 text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={savingIntake}
              className="psi-btn-primary w-full py-3 text-sm disabled:opacity-50"
            >
              {savingIntake ? 'Enviando com criptografia...' : 'Enviar Acolhimento Inicial'}
            </button>
          </form>
        )}
      </NativeModal>

      {/* MODAL: Agendar Nova Sessão com Calendário de Horários Disponíveis */}
      <NativeModal
        open={bookingModalOpen}
        onClose={() => {
          setConfirmingDashBooking(false);
          setBookingModalOpen(false);
        }}
        title="Agendar Sessão — Escolha no Calendário"
      >
        {(() => {
          const chosenPsi = allBookablePsychologists.find((p) => p.id === bookPsiId);
          const effectiveModality: 'ONLINE' | 'IN_PERSON' =
            chosenPsi && chosenPsi.modalities?.includes(bookModality)
              ? bookModality
              : chosenPsi?.modalities?.[0] || 'ONLINE';
          const cityStateLabel =
            chosenPsi && (chosenPsi.city || chosenPsi.state)
              ? [chosenPsi.city, chosenPsi.state].filter(Boolean).join('/')
              : null;

          if (confirmingDashBooking && chosenPsi && bookSlotIso) {
            return (
              <BookingConfirmationStep
                psychologistName={chosenPsi.name}
                crpNumber={chosenPsi.crpNumber}
                startsAtIso={bookSlotIso}
                modality={effectiveModality}
                clinicAddress={chosenPsi.clinicAddress}
                cityState={cityStateLabel}
                sessionType={bookType}
                durationMinutes={chosenPsi.sessionDurationMinutes}
                recurringWeeks={bookWeeks}
                priceCents={
                  bookType === 'WELCOME_15MIN'
                    ? chosenPsi.welcomeSessionPriceCents
                    : chosenPsi.sessionPriceCents
                }
                cancellationPolicyHours={chosenPsi.cancellationPolicyHours ?? 24}
                submitting={bookingBusy}
                onBack={() => setConfirmingDashBooking(false)}
                onConfirm={handleConfirmBookFromDashboard}
              />
            );
          }

          return (
            <form onSubmit={handleReviewDashBooking} className="space-y-4">
              <div>
                <label htmlFor="dash-book-psi" className="mb-1.5 block text-xs font-semibold text-[#1a2420]">
                  Psicólogo(a)
                </label>
                <select
                  id="dash-book-psi"
                  value={bookPsiId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setBookPsiId(nextId);
                    setBookType('REGULAR');
                    setBookSlotIso('');
                    const nextPsi = allBookablePsychologists.find((p) => p.id === nextId);
                    if (nextPsi?.modalities?.length) {
                      setBookModality(
                        nextPsi.modalities.includes('ONLINE') ? 'ONLINE' : nextPsi.modalities[0],
                      );
                    }
                  }}
                  className="psi-input min-h-[42px] w-full px-3 text-sm"
                >
                  {linkedPsychologists.length > 0 && (
                    <optgroup label="Meus psicólogos vinculados">
                      {linkedPsychologists.map((p) => (
                        <option key={p.id} value={p.id}>
                          ★ {p.name} (CRP {p.crpNumber}) —{' '}
                          {(p.sessionPriceCents / 100).toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          })}{' '}
                          • {p.sessionDurationMinutes} min
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherVerifiedPsychologists.length > 0 && (
                    <optgroup
                      label={
                        linkedPsychologists.length > 0
                          ? 'Outros profissionais verificados'
                          : 'Profissionais verificados'
                      }
                    >
                      {otherVerifiedPsychologists.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (CRP {p.crpNumber}) —{' '}
                          {(p.sessionPriceCents / 100).toLocaleString('pt-BR', {
                            style: 'currency',
                            currency: 'BRL',
                          })}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {chosenPsi?.billingNotes && (
                  <p className="mt-1 text-[11px] font-medium text-[#2d4a3e]">
                    Combinado personalizado: {chosenPsi.billingNotes}
                  </p>
                )}
              </div>

              {chosenPsi && (
                <>
                  {/* Modalidade: Online vs Presencial */}
                  {chosenPsi.modalities && chosenPsi.modalities.length > 1 && (
                    <div>
                      <span className="mb-1.5 block text-xs font-semibold text-[#1a2420]">
                        Modalidade do atendimento
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setBookModality('ONLINE')}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] border py-2 text-xs font-semibold transition ${
                            effectiveModality === 'ONLINE'
                              ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                              : 'border-[#d8d4ce] bg-white text-[#1a2420]'
                          }`}
                        >
                          <Video className="h-3.5 w-3.5" />
                          Online (Meet)
                        </button>
                        <button
                          type="button"
                          onClick={() => setBookModality('IN_PERSON')}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-[10px] border py-2 text-xs font-semibold transition ${
                            effectiveModality === 'IN_PERSON'
                              ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                              : 'border-[#d8d4ce] bg-white text-[#1a2420]'
                          }`}
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Presencial
                        </button>
                      </div>
                      {effectiveModality === 'IN_PERSON' && (chosenPsi.clinicAddress || cityStateLabel) && (
                        <p className="mt-1.5 rounded-[8px] bg-[#faf8f5] px-2.5 py-1.5 text-[11px] text-[#6b7b75]">
                          <strong className="text-[#1a2420]">Local:</strong>{' '}
                          {chosenPsi.clinicAddress || cityStateLabel}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <select
                      value={bookType}
                      onChange={(e) => setBookType(e.target.value as 'REGULAR' | 'WELCOME_15MIN')}
                      className="psi-input min-h-[40px] px-3 text-xs"
                    >
                      <option value="REGULAR">
                        Sessão regular ({chosenPsi.sessionDurationMinutes} min)
                      </option>
                      {chosenPsi.offersWelcomeSession && (
                        <option value="WELCOME_15MIN">Acolhimento inicial (15 min)</option>
                      )}
                    </select>
                    {bookType === 'REGULAR' && (
                      <select
                        value={bookWeeks}
                        onChange={(e) => setBookWeeks(Number(e.target.value))}
                        className="psi-input min-h-[40px] px-3 text-xs"
                      >
                        <option value={1}>1 sessão</option>
                        <option value={4}>Horário fixo (4 semanas)</option>
                      </select>
                    )}
                  </div>

                  <BookingCalendar
                    psychologistId={chosenPsi.id}
                    activeWeekdays={Array.from(
                      new Set(chosenPsi.availabilitySlots.map((s) => s.dayOfWeek)),
                    )}
                    sessionType={bookType}
                    durationMinutes={chosenPsi.sessionDurationMinutes}
                    selectedSlotIso={bookSlotIso}
                    onSelectSlot={setBookSlotIso}
                  />
                </>
              )}

              <button
                type="submit"
                disabled={bookingBusy || !bookSlotIso}
                className="psi-btn-primary w-full py-3 text-sm disabled:opacity-50"
              >
                {bookSlotIso ? 'Revisar e confirmar agendamento →' : 'Selecione um horário disponível'}
              </button>
            </form>
          );
        })()}
      </NativeModal>
      {/* MODAL: Confirmação de Cancelamento de Sessão */}
      <NativeModal
        open={Boolean(cancelConfirmSession)}
        onClose={() => !cancellingSession && setCancelConfirmSession(null)}
        title="Confirmar cancelamento da sessão"
      >
        {cancelConfirmSession && (
          <div className="space-y-4 text-sm text-[#6b7b75]">
            <p>
              Deseja realmente cancelar sua sessão com{' '}
              <strong className="text-[#1a2420]">{cancelConfirmSession.psychologist.name}</strong>{' '}
              marcada para{' '}
              <strong className="text-[#1a2420]">
                {new Date(cancelConfirmSession.startsAt).toLocaleString('pt-BR', {
                  weekday: 'short',
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </strong>
              ?
            </p>
            <p className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3 text-xs">
              O horário voltará a ficar disponível na agenda do profissional. Lembre-se da política
              de aviso prévio combinada com seu psicólogo.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={cancellingSession}
                onClick={() => setCancelConfirmSession(null)}
                className="psi-btn-secondary px-4 py-2 text-xs"
              >
                Manter sessão
              </button>
              <button
                type="button"
                disabled={cancellingSession}
                onClick={() => handleCancelSession(cancelConfirmSession.id)}
                className="rounded-[10px] bg-[#c0392b] px-4 py-2 text-xs font-bold text-white hover:bg-[#a93226] disabled:opacity-50"
              >
                {cancellingSession ? 'Cancelando...' : 'Sim, cancelar sessão'}
              </button>
            </div>
          </div>
        )}
      </NativeModal>
    </AppShell>
  );
}
