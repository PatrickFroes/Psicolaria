'use client';

import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Link2,
  ListFilter,
  Lock,
  Plus,
  Search,
  UserX,
  Video,
  XCircle,
} from 'lucide-react';
import { toLocalDateKey } from './BookingCalendar';
import { NativeModal } from './NativeModal';
import { SessionsCalendar } from './SessionsCalendar';

export interface AgendaSessionItem {
  id: string;
  startsAt: string;
  durationMinutes: number;
  modality?: 'ONLINE' | 'IN_PERSON';
  status: string;
  priceCents: number;
  paymentTrackingStatus: string;
  googleMeetUrl: string | null;
  patient: { id: string; name: string };
  preSessionCheckIn: {
    moodScore: number;
    topTopics: string;
    highlightOfWeek: string | null;
  } | null;
  receipt: { id: string; receiptNumber: string } | null;
}

export interface AgendaBlockItem {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

const STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Concluída',
  CANCELLED_BY_PATIENT: 'Cancelada (pac.)',
  CANCELLED_BY_PSYCHOLOGIST: 'Cancelada',
  NO_SHOW: 'Falta',
};

const PAGE_SIZE = 15;

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatDayHeading(dateKey: string, todayKey: string, tomorrowKey: string) {
  const formatted = new Date(`${dateKey}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
  });
  if (dateKey === todayKey) return `Hoje • ${formatted}`;
  if (dateKey === tomorrowKey) return `Amanhã • ${formatted}`;
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function PsychologistAgendaPanel({
  sessions,
  scheduleBlocks,
  activeWeekdays,
  selectedCalDate,
  onSelectCalDate,
  dayFreeSlots,
  blockStartTime,
  blockEndTime,
  blockFullDay,
  blockReason,
  savingBlock,
  onChangeBlockStartTime,
  onChangeBlockEndTime,
  onChangeBlockFullDay,
  onChangeBlockReason,
  onQuickBlockSlot,
  onCreateManualBlock,
  onDeleteBlock,
  onCompleteSession,
  onUpdateSessionStatus,
  onSaveMeetingUrl,
  onOpenNewSession,
  onOpenPatient,
  onOpenReceipt,
  onOpenAvailability,
}: {
  sessions: AgendaSessionItem[];
  scheduleBlocks: AgendaBlockItem[];
  activeWeekdays: number[];
  selectedCalDate: string;
  onSelectCalDate: (key: string) => void;
  dayFreeSlots: Array<{ startsAt: string; endsAt: string; label: string }>;
  blockStartTime: string;
  blockEndTime: string;
  blockFullDay: boolean;
  blockReason: string;
  savingBlock: boolean;
  onChangeBlockStartTime: (v: string) => void;
  onChangeBlockEndTime: (v: string) => void;
  onChangeBlockFullDay: (v: boolean) => void;
  onChangeBlockReason: (v: string) => void;
  onQuickBlockSlot: (slot: { startsAt: string; endsAt: string; label: string }) => void;
  onCreateManualBlock: (e: React.FormEvent) => void;
  onDeleteBlock: (blockId: string) => void;
  onCompleteSession: (sessionId: string) => void;
  onUpdateSessionStatus?: (
    sessionId: string,
    status: 'NO_SHOW' | 'CANCELLED_BY_PSYCHOLOGIST',
  ) => void;
  onSaveMeetingUrl?: (sessionId: string, currentStatus: string, url: string) => Promise<void>;
  onOpenNewSession?: () => void;
  onOpenPatient: (patientId: string) => void;
  onOpenReceipt: (patientId: string, sessionId: string) => void;
  onOpenAvailability: () => void;
}) {
  const [viewMode, setViewMode] = useState<'timeline' | 'calendar'>('timeline');
  const [periodFilter, setPeriodFilter] = useState<'TODAY' | 'WEEK' | 'UPCOMING' | 'HISTORY' | 'ALL'>(
    'UPCOMING',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [blockPanelOpen, setBlockPanelOpen] = useState(false);
  const [confirmCancelSession, setConfirmCancelSession] = useState<AgendaSessionItem | null>(null);
  const [meetEditSession, setMeetEditSession] = useState<AgendaSessionItem | null>(null);
  const [meetUrlDraft, setMeetUrlDraft] = useState('');
  const [savingMeetUrl, setSavingMeetUrl] = useState(false);

  const nowMs = Date.now();
  const todayDate = new Date();
  const todayKey = toLocalDateKey(todayDate);
  const tomorrowDate = new Date(todayDate);
  tomorrowDate.setDate(todayDate.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrowDate);
  const sevenDaysEndMs = nowMs + 7 * 24 * 60 * 60 * 1000;

  // Próximo atendimento imediato (em andamento ou mais próximo futuro) — 1 clique pro Meet!
  const nextUpSession = useMemo(() => {
    const active = sessions
      .filter((s) => {
        if (s.status !== 'SCHEDULED' && s.status !== 'CONFIRMED') return false;
        const endMs = new Date(s.startsAt).getTime() + (s.durationMinutes || 50) * 60 * 1000;
        return endMs >= nowMs;
      })
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    return active[0] || null;
  }, [sessions, nowMs]);

  const isNextInProgress = useMemo(() => {
    if (!nextUpSession) return false;
    const startMs = new Date(nextUpSession.startsAt).getTime();
    return startMs <= nowMs;
  }, [nextUpSession, nowMs]);

  // Contagens rápidas para os filtros
  const counts = useMemo(() => {
    let today = 0;
    let week = 0;
    let upcoming = 0;
    let history = 0;
    for (const s of sessions) {
      const startMs = new Date(s.startsAt).getTime();
      const endMs = startMs + (s.durationMinutes || 50) * 60 * 1000;
      const key = toLocalDateKey(new Date(s.startsAt));
      const isCancelled = s.status.startsWith('CANCELLED');
      const isActiveUpcoming =
        (s.status === 'SCHEDULED' || s.status === 'CONFIRMED') && endMs >= nowMs;

      if (key === todayKey && !isCancelled) today += 1;
      if (isActiveUpcoming) {
        upcoming += 1;
        if (startMs <= sevenDaysEndMs) week += 1;
      }
      if (s.status === 'COMPLETED' || s.status === 'NO_SHOW' || isCancelled || endMs < nowMs) {
        history += 1;
      }
    }
    return { today, week, upcoming, history, all: sessions.length };
  }, [sessions, todayKey, nowMs, sevenDaysEndMs]);

  // Lista filtrada, buscável, ordenada e paginada
  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = sessions.filter((s) => {
      if (q && !s.patient.name.toLowerCase().includes(q)) return false;
      const startMs = new Date(s.startsAt).getTime();
      const endMs = startMs + (s.durationMinutes || 50) * 60 * 1000;
      const key = toLocalDateKey(new Date(s.startsAt));
      const isCancelled = s.status.startsWith('CANCELLED');
      const isActiveUpcoming =
        (s.status === 'SCHEDULED' || s.status === 'CONFIRMED') && endMs >= nowMs;

      if (periodFilter === 'TODAY') return key === todayKey && !isCancelled;
      if (periodFilter === 'WEEK') return isActiveUpcoming && startMs <= sevenDaysEndMs;
      if (periodFilter === 'UPCOMING') return isActiveUpcoming;
      if (periodFilter === 'HISTORY') {
        return s.status === 'COMPLETED' || s.status === 'NO_SHOW' || isCancelled || endMs < nowMs;
      }
      return true;
    });

    // Próximas em ordem cronológica crescente; histórico do mais recente para o mais antigo
    const ascending =
      periodFilter === 'TODAY' || periodFilter === 'WEEK' || periodFilter === 'UPCOMING';
    return [...list].sort((a, b) =>
      ascending
        ? new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
        : new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
    );
  }, [sessions, searchQuery, periodFilter, todayKey, nowMs, sevenDaysEndMs]);

  const pagedSessions = useMemo(
    () => filteredSessions.slice(0, visibleCount),
    [filteredSessions, visibleCount],
  );

  // Agrupamento por data na visão Agenda Corrida
  const groupedByDay = useMemo(() => {
    const map = new Map<string, AgendaSessionItem[]>();
    for (const s of pagedSessions) {
      const key = toLocalDateKey(new Date(s.startsAt));
      const arr = map.get(key) || [];
      arr.push(s);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [pagedSessions]);

  // Dados do dia selecionado na visão Calendário
  const daySessions = useMemo(
    () =>
      sessions
        .filter((s) => toLocalDateKey(new Date(s.startsAt)) === selectedCalDate)
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()),
    [sessions, selectedCalDate],
  );

  const dayBlocks = useMemo(
    () =>
      scheduleBlocks.filter((b) => {
        const bStart = toLocalDateKey(new Date(b.startsAt));
        const bEnd = toLocalDateKey(new Date(b.endsAt));
        return selectedCalDate >= bStart && selectedCalDate <= bEnd;
      }),
    [scheduleBlocks, selectedCalDate],
  );

  // Linha compacta e escaneável de atendimento (escala para dezenas de consultas sem poluir!)
  function renderCompactSessionRow(s: AgendaSessionItem) {
    const isCancelled = s.status.startsWith('CANCELLED');
    const isCompleted = s.status === 'COMPLETED';
    const canJoinMeet = Boolean(s.googleMeetUrl && !isCancelled && !isCompleted);

    return (
      <div
        key={s.id}
        className={`flex flex-col gap-2.5 px-3.5 py-3 transition sm:flex-row sm:items-center sm:justify-between sm:px-4 ${
          isCancelled ? 'bg-[#faf8f5]/60 opacity-75' : 'bg-white hover:bg-[#faf8f5]/70'
        }`}
      >
        <div className="flex min-w-0 items-start gap-3">
          {/* Horário fixo à esquerda — fácil de escanear a agenda do dia */}
          <div className="shrink-0 rounded-[8px] bg-[#e8eeea] px-2.5 py-1.5 text-center">
            <span className="block text-xs font-extrabold leading-none text-[#1e332a]">
              {formatTime(s.startsAt)}
            </span>
            <span className="mt-0.5 block text-[10px] font-semibold text-[#5f6b66]">
              {s.durationMinutes}m
            </span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenPatient(s.patient.id)}
                className="truncate text-left text-sm font-bold text-[#1a2420] hover:text-[#2d4a3e] hover:underline"
              >
                {s.patient.name}
              </button>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  isCancelled
                    ? 'bg-[#fdecea] text-[#c0392b]'
                    : isCompleted
                      ? 'bg-[#f0ede8] text-[#5f6b66]'
                      : 'bg-[#e6f4ec] text-[#2d6a4f]'
                }`}
              >
                {STATUS_LABELS[s.status] || s.status}
              </span>
              <span className="text-[11px] text-[#6b7b75]">
                • {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'}
              </span>
            </div>

            {s.preSessionCheckIn && (
              <p className="mt-1 line-clamp-1 text-xs text-[#2d4a3e]">
                <strong>Pauta ({s.preSessionCheckIn.moodScore}/5):</strong>{' '}
                {s.preSessionCheckIn.topTopics}
              </p>
            )}
          </div>
        </div>

        {/* Ações diretas em 1 clique */}
        <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
          {canJoinMeet ? (
            <a
              href={s.googleMeetUrl!}
              target="_blank"
              rel="noreferrer"
              className="psi-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
            >
              <Video className="h-3.5 w-3.5" />
              Entrar
            </a>
          ) : (
            onSaveMeetingUrl &&
            s.modality !== 'IN_PERSON' &&
            !isCancelled &&
            !isCompleted && (
              <button
                type="button"
                onClick={() => {
                  setMeetEditSession(s);
                  setMeetUrlDraft(s.googleMeetUrl || '');
                }}
                className="psi-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#2d4a3e]"
                title="Adicionar link da sala de videochamada"
              >
                <Link2 className="h-3.5 w-3.5" />
                Link sala
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => onOpenPatient(s.patient.id)}
            className="psi-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#2d4a3e]"
            title="Abrir pasta e Resumo Pré-Sessão"
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Pasta
          </button>
          {!s.receipt && !isCancelled && (
            <button
              type="button"
              onClick={() => onOpenReceipt(s.patient.id, s.id)}
              className="psi-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
              title="Emitir recibo desta sessão"
            >
              <FileText className="h-3.5 w-3.5" />
              Recibo
            </button>
          )}
          {!isCompleted && !isCancelled && (
            <>
              <button
                type="button"
                onClick={() => onCompleteSession(s.id)}
                className="inline-flex items-center gap-1 rounded-[8px] bg-[#f0ede8] px-2.5 py-1.5 text-xs font-semibold text-[#1a2420] hover:bg-[#e4e0da]"
                title="Marcar sessão como concluída e paga"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#3a7d5a]" />
                Concluir
              </button>
              {onUpdateSessionStatus && s.status !== 'NO_SHOW' && (
                <button
                  type="button"
                  onClick={() => onUpdateSessionStatus(s.id, 'NO_SHOW')}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[#e4e0da] bg-white px-2 py-1.5 text-xs font-semibold text-[#6b7b75] hover:border-[#c47c2b] hover:text-[#9a5f17]"
                  title="Registrar falta do paciente"
                >
                  <UserX className="h-3.5 w-3.5" />
                  Falta
                </button>
              )}
              {onUpdateSessionStatus && (
                <button
                  type="button"
                  onClick={() => setConfirmCancelSession(s)}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[#c0392b]/25 bg-white px-2 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#fdecea]"
                  title="Cancelar esta sessão"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancelar
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* DESTAQUE FIXO: PRÓXIMO ATENDIMENTO (acesso imediato ao Meet sem procurar!) */}
      {nextUpSession && (
        <section className="rounded-[14px] border border-[#2d4a3e]/25 bg-[#2d4a3e] p-4 text-white shadow-[0_4px_16px_rgba(26,36,32,0.12)] sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#e8eeea]">
                  <Clock className="h-3 w-3" />
                  {isNextInProgress ? 'Em andamento agora' : 'Próximo atendimento'}
                </span>
                <span className="text-xs font-semibold text-white/85">
                  {formatDayHeading(
                    toLocalDateKey(new Date(nextUpSession.startsAt)),
                    todayKey,
                    tomorrowKey,
                  )}{' '}
                  às {formatTime(nextUpSession.startsAt)}
                </span>
              </div>

              <h2 className="font-editorial mt-1.5 truncate text-xl font-bold text-white">
                {nextUpSession.patient.name}
              </h2>
              <p className="mt-0.5 text-xs text-white/80">
                {nextUpSession.durationMinutes} min •{' '}
                {nextUpSession.modality === 'IN_PERSON' ? 'Presencial' : 'Online (Google Meet)'}
                {nextUpSession.preSessionCheckIn
                  ? ` • Pauta: “${nextUpSession.preSessionCheckIn.topTopics}”`
                  : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              {nextUpSession.googleMeetUrl && (
                <a
                  href={nextUpSession.googleMeetUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-[10px] bg-white px-4 py-2.5 text-xs font-extrabold text-[#1e332a] shadow-xs transition hover:bg-[#f0ede8]"
                >
                  <Video className="h-4 w-4 text-[#2d4a3e]" />
                  Entrar no Meet
                </a>
              )}
              <button
                type="button"
                onClick={() => onOpenPatient(nextUpSession.patient.id)}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/30 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20"
              >
                <ClipboardCheck className="h-4 w-4" />
                Resumo Pré-Sessão
              </button>
            </div>
          </div>
        </section>
      )}

      {/* BARRA DE CONTROLE: Agenda Corrida vs Calendário + Grade Semanal */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-[10px] border border-[#e4e0da] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-bold transition ${
              viewMode === 'timeline'
                ? 'bg-[#2d4a3e] text-white'
                : 'text-[#6b7b75] hover:text-[#1a2420]'
            }`}
          >
            <ListFilter className="h-3.5 w-3.5" />
            Agenda Corrida
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-xs font-bold transition ${
              viewMode === 'calendar'
                ? 'bg-[#2d4a3e] text-white'
                : 'text-[#6b7b75] hover:text-[#1a2420]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            Calendário &amp; Bloqueios
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenNewSession && (
            <button
              type="button"
              onClick={onOpenNewSession}
              className="psi-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova sessão
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAvailability}
            className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]"
          >
            <Clock className="h-3.5 w-3.5" />
            Grade semanal
          </button>
        </div>
      </div>

      {/* MODO 1: AGENDA CORRIDA (AGRUPADA POR DIA + BUSCA + FILTROS + PAGINAÇÃO) */}
      {viewMode === 'timeline' ? (
        <div className="space-y-4">
          <div className="psi-card space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9aaba5]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  placeholder="Filtrar consultas por nome do paciente..."
                  className="psi-input min-h-[38px] w-full pr-3 pl-9 text-xs"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'TODAY', label: `Hoje (${counts.today})` },
                    { id: 'WEEK', label: `7 dias (${counts.week})` },
                    { id: 'UPCOMING', label: `Próximas (${counts.upcoming})` },
                    { id: 'HISTORY', label: `Histórico (${counts.history})` },
                    { id: 'ALL', label: `Todas (${counts.all})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setPeriodFilter(f.id);
                      setVisibleCount(PAGE_SIZE);
                    }}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-bold transition ${
                      periodFilter === f.id
                        ? 'bg-[#2d4a3e] text-white'
                        : 'border border-[#e4e0da] bg-[#faf8f5] text-[#6b7b75] hover:text-[#1a2420]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {groupedByDay.length === 0 ? (
            <div className="psi-card p-8 text-center text-xs text-[#6b7b75]">
              Nenhuma consulta encontrada neste filtro.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedByDay.map(([dateKey, items]) => (
                <section
                  key={dateKey}
                  className="overflow-hidden rounded-[12px] border border-[#e4e0da] bg-white shadow-[0_1px_4px_rgba(26,36,32,0.05)]"
                >
                  <div className="flex items-center justify-between border-b border-[#eeebe6] bg-[#faf8f5] px-4 py-2.5">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#2d4a3e]">
                      {formatDayHeading(dateKey, todayKey, tomorrowKey)}
                    </h3>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#6b7b75]">
                      {items.length} sessão(ões)
                    </span>
                  </div>
                  <div className="divide-y divide-[#eeebe6]">
                    {items.map((s) => renderCompactSessionRow(s))}
                  </div>
                </section>
              ))}

              {filteredSessions.length > visibleCount && (
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="psi-btn-secondary px-5 py-2.5 text-xs text-[#2d4a3e]"
                  >
                    Carregar mais ({filteredSessions.length - visibleCount} restante(s))
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* MODO 2: CALENDÁRIO MENSAL + PAINEL COMPACTO DO DIA + BLOQUEIOS */
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <SessionsCalendar
              sessions={sessions.map((s) => ({
                id: s.id,
                startsAt: s.startsAt,
                durationMinutes: s.durationMinutes,
                status: s.status,
                counterpartName: s.patient.name,
              }))}
              selectedDateKey={selectedCalDate}
              onSelectDateKey={onSelectCalDate}
              activeWeekdays={activeWeekdays}
            />
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="psi-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#eeebe6] bg-[#faf8f5] px-4 py-3">
                <h3 className="font-editorial text-base font-bold text-[#1a2420]">
                  {formatDayHeading(selectedCalDate, todayKey, tomorrowKey)}
                </h3>
                <button
                  type="button"
                  onClick={() => setBlockPanelOpen((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-[8px] border border-[#e4e0da] bg-white px-2.5 py-1 text-[11px] font-bold text-[#2d4a3e]"
                >
                  <Lock className="h-3 w-3" />
                  {blockPanelOpen ? 'Ocultar bloqueios' : 'Ocupar horário'}
                </button>
              </div>

              {daySessions.length === 0 ? (
                <p className="p-5 text-center text-xs text-[#6b7b75]">
                  Nenhuma sessão marcada neste dia.
                </p>
              ) : (
                <div className="divide-y divide-[#eeebe6]">
                  {daySessions.map((s) => renderCompactSessionRow(s))}
                </div>
              )}

              {/* Bloqueios manuais ativos neste dia */}
              {dayBlocks.length > 0 && (
                <div className="space-y-2 border-t border-[#eeebe6] bg-[#faf8f5]/60 p-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[#c47c2b]">
                    <Lock className="h-3.5 w-3.5" />
                    Horários bloqueados neste dia ({dayBlocks.length})
                  </p>
                  {dayBlocks.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 rounded-[10px] border border-[#c47c2b]/25 bg-[#fef3e2]/65 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-[#1a2420]">
                          {formatTime(b.startsAt)} – {formatTime(b.endsAt)}
                        </p>
                        <p className="truncate text-[11px] text-[#6b7b75]">
                          {b.reason || 'Compromisso pessoal'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingBlock}
                        onClick={() => onDeleteBlock(b.id)}
                        className="shrink-0 rounded-[8px] border border-[#e4e0da] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7a3434] hover:bg-[#fdecea] disabled:opacity-50"
                      >
                        Liberar
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Painel expansível de bloqueios e janelas livres (limpa a tela do dia!) */}
              {blockPanelOpen && (
                <div className="space-y-4 border-t border-[#eeebe6] p-4">
                  <div>
                    <p className="mb-1 text-xs font-bold text-[#2d4a3e]">
                      Horários livres (1 clique para ocupar)
                    </p>
                    {dayFreeSlots.length === 0 ? (
                      <p className="text-xs text-[#9aaba5]">Sem janelas livres restantes.</p>
                    ) : (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {dayFreeSlots.map((slot) => (
                          <button
                            key={slot.startsAt}
                            type="button"
                            disabled={savingBlock}
                            onClick={() => onQuickBlockSlot(slot)}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[#e4e0da] bg-[#e8eeea]/70 px-2.5 py-1 text-[11px] font-semibold text-[#1e332a] hover:border-[#c47c2b] hover:bg-[#fef3e2]"
                          >
                            <Lock className="h-2.5 w-2.5" />
                            {slot.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <form
                    onSubmit={onCreateManualBlock}
                    className="space-y-2.5 border-t border-[#eeebe6] pt-3"
                  >
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1a2420]">
                      <input
                        type="checkbox"
                        checked={blockFullDay}
                        onChange={(e) => onChangeBlockFullDay(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#2d4a3e]"
                      />
                      <span>
                        Ocupar o dia inteiro ({selectedCalDate.split('-').reverse().join('/')})
                      </span>
                    </label>

                    {!blockFullDay && (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#6b7b75]">
                        <span>Das</span>
                        <input
                          type="time"
                          required
                          value={blockStartTime}
                          onChange={(e) => onChangeBlockStartTime(e.target.value)}
                          className="psi-input px-2.5 py-1 text-xs"
                        />
                        <span>às</span>
                        <input
                          type="time"
                          required
                          value={blockEndTime}
                          onChange={(e) => onChangeBlockEndTime(e.target.value)}
                          className="psi-input px-2.5 py-1 text-xs"
                        />
                      </div>
                    )}

                    <input
                      type="text"
                      value={blockReason}
                      onChange={(e) => onChangeBlockReason(e.target.value)}
                      placeholder="Motivo interno opcional (ex: Supervisão)"
                      maxLength={120}
                      className="psi-input min-h-[38px] w-full px-3 text-xs"
                    />

                    <button
                      type="submit"
                      disabled={savingBlock}
                      className="psi-btn-secondary w-full py-2 text-xs text-[#2d4a3e] disabled:opacity-50"
                    >
                      {savingBlock ? 'Salvando...' : 'Confirmar bloqueio'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <NativeModal
        open={Boolean(confirmCancelSession)}
        onClose={() => setConfirmCancelSession(null)}
        title="Confirmar cancelamento"
      >
        {confirmCancelSession && (
          <div className="space-y-4 text-sm text-[#6b7b75]">
            <p>
              Deseja cancelar a sessão de{' '}
              <strong className="text-[#1a2420]">{confirmCancelSession.patient.name}</strong> em{' '}
              <strong className="text-[#1a2420]">
                {new Date(confirmCancelSession.startsAt).toLocaleString('pt-BR', {
                  day: '2-digit',
                  month: '2-digit',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </strong>
              ? O horário ficará livre novamente na sua agenda.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmCancelSession(null)}
                className="psi-btn-secondary px-4 py-2 text-xs"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmCancelSession.id;
                  setConfirmCancelSession(null);
                  onUpdateSessionStatus?.(id, 'CANCELLED_BY_PSYCHOLOGIST');
                }}
                className="rounded-[10px] bg-[#c0392b] px-4 py-2 text-xs font-bold text-white hover:bg-[#a93226]"
              >
                Sim, cancelar sessão
              </button>
            </div>
          </div>
        )}
      </NativeModal>
      <NativeModal
        open={Boolean(meetEditSession)}
        onClose={() => !savingMeetUrl && setMeetEditSession(null)}
        title="Link da sala de videochamada"
      >
        {meetEditSession && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!onSaveMeetingUrl) return;
              setSavingMeetUrl(true);
              try {
                await onSaveMeetingUrl(meetEditSession.id, meetEditSession.status, meetUrlDraft.trim());
                setMeetEditSession(null);
              } finally {
                setSavingMeetUrl(false);
              }
            }}
            className="space-y-4 text-sm"
          >
            <p className="text-xs text-[#6b7b75]">
              Cole o link da sala (Google Meet, Zoom, Whereby ou Teams) para a sessão com{' '}
              <strong className="text-[#1a2420]">{meetEditSession.patient.name}</strong>.
            </p>
            <input
              type="url"
              required
              value={meetUrlDraft}
              onChange={(e) => setMeetUrlDraft(e.target.value)}
              placeholder="https://meet.google.com/abc-defg-hij"
              className="psi-input min-h-[42px] w-full px-3.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingMeetUrl}
                onClick={() => setMeetEditSession(null)}
                className="psi-btn-secondary px-4 py-2 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingMeetUrl}
                className="psi-btn-primary px-4 py-2 text-xs disabled:opacity-50"
              >
                {savingMeetUrl ? 'Salvando...' : 'Salvar link'}
              </button>
            </div>
          </form>
        )}
      </NativeModal>
    </div>
  );
}
