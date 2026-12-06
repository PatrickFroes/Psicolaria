import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  MobileBlocksBuilder,
  sanitizeMobileBlocks,
} from '../components/MobileBlocksBuilder';
import { formatBlockAnswer } from '../components/MobileBlocksRenderer';
import { MobileSessionsCalendar } from '../components/MobileSessionsCalendar';
import { downloadAndShareAuthenticatedFile, mobileFetch } from '../lib/api';
import {
  CARD_SHADOW,
  COLORS,
  centsToInput,
  formatBRL,
  formatDateTime,
  formatShortDate,
  getAvatarColor,
  getInitials,
  toLocalDateKey,
} from '../theme';
import {
  AftercareBlock,
  AftercareTaskItem,
  ContractItem,
  CrisisPlanData,
  FullPsychologistProfile,
  MoodEntryItem,
  PatientIntakeResponse,
  PatientSubTab,
  PreSessionBrief,
  PsychologistPatientCard,
  ReceiptItem,
  RecommendationItem,
  ScheduleBlockItem,
  SessionItem,
  TemplateItem,
} from '../types';

const REC_TYPE_CHIPS: Array<{ label: string; type: 'BOOK' | 'VIDEO' | 'PODCAST' | 'ARTICLE' | 'TOOL' }> = [
  { label: 'Livro', type: 'BOOK' },
  { label: 'Vídeo', type: 'VIDEO' },
  { label: 'Podcast', type: 'PODCAST' },
  { label: 'Artigo', type: 'ARTICLE' },
  { label: 'Ferramenta', type: 'TOOL' },
];

const AGENDA_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Concluída',
  CANCELLED_BY_PATIENT: 'Cancelada',
  CANCELLED_BY_PSYCHOLOGIST: 'Cancelada',
  NO_SHOW: 'Falta',
};

function formatTimeOnly(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatAgendaDayTitle(dateKey: string, todayKey: string, tomorrowKey: string) {
  const formatted = new Date(`${dateKey}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  if (dateKey === todayKey) return `Hoje • ${formatted}`;
  if (dateKey === tomorrowKey) return `Amanhã • ${formatted}`;
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function PsychologistAgendaScreen({
  sessions,
  profile,
  refreshing,
  onRefresh,
  onOpenPatient,
  onOpenPatientDocs,
  onOpenAvailability,
}: {
  sessions: SessionItem[];
  profile: FullPsychologistProfile | null;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onOpenPatient: (patientId: string) => void;
  onOpenPatientDocs?: (patientId: string) => void;
  onOpenAvailability?: () => void;
}) {
  const [viewMode, setViewMode] = useState<'timeline' | 'calendar'>('timeline');
  const [periodFilter, setPeriodFilter] = useState<'TODAY' | 'WEEK' | 'UPCOMING' | 'HISTORY' | 'ALL'>(
    'UPCOMING',
  );
  const [agendaSearch, setAgendaSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(15);
  const [selectedCalDate, setSelectedCalDate] = useState(() => toLocalDateKey(new Date()));
  const [dayFreeSlots, setDayFreeSlots] = useState<
    Array<{ startsAt: string; endsAt: string; label: string }>
  >([]);
  const [blocks, setBlocks] = useState<ScheduleBlockItem[]>([]);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockDate, setBlockDate] = useState(() => toLocalDateKey(new Date()));
  const [blockFullDay, setBlockFullDay] = useState(false);
  const [blockStart, setBlockStart] = useState('12:00');
  const [blockEnd, setBlockEnd] = useState('14:00');
  const [blockReason, setBlockReason] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);
  const [slotsVersion, setSlotsVersion] = useState(0);

  const loadBlocks = useCallback(async () => {
    const list = await mobileFetch<ScheduleBlockItem[]>('/scheduling/blocks').catch(() => []);
    setBlocks(list);
  }, []);

  useEffect(() => {
    loadBlocks();
  }, [loadBlocks]);

  useEffect(() => {
    if (!profile?.id || !selectedCalDate) return;
    mobileFetch<{ slots: Array<{ startsAt: string; endsAt: string; label: string }> }>(
      `/scheduling/psychologists/${profile.id}/available-slots?date=${selectedCalDate}&sessionType=REGULAR`,
    )
      .then((res) => setDayFreeSlots(res?.slots || []))
      .catch(() => setDayFreeSlots([]));
  }, [profile?.id, selectedCalDate, sessions.length, blocks.length, slotsVersion]);

  async function handleFullRefresh() {
    await Promise.all([onRefresh(), loadBlocks()]);
    setSlotsVersion((v) => v + 1);
  }

  async function handleComplete(sessionId: string) {
    try {
      await mobileFetch(`/scheduling/sessions/${sessionId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED', paymentTrackingStatus: 'PAID_EXTERNALLY' }),
      });
      Alert.alert('Concluída', 'Sessão marcada como concluída e paga.');
      await handleFullRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar.');
    }
  }

  async function handleMarkNoShow(sessionId: string) {
    try {
      await mobileFetch(`/scheduling/sessions/${sessionId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'NO_SHOW' }),
      });
      Alert.alert('Atualizado', 'Falta registrada na agenda.');
      await handleFullRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar.');
    }
  }

  function handleCancelPsychologistSession(session: SessionItem) {
    Alert.alert(
      'Cancelar sessão?',
      `Deseja cancelar a sessão de ${session.patient.name} em ${formatDateTime(session.startsAt)}?`,
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Sim, cancelar',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileFetch(`/scheduling/sessions/${session.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: 'CANCELLED_BY_PSYCHOLOGIST' }),
              });
              await handleFullRefresh();
            } catch (err) {
              Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao cancelar.');
            }
          },
        },
      ],
    );
  }

  async function handleQuickBlockSlot(slot: { startsAt: string; endsAt: string; label: string }) {
    setSavingBlock(true);
    try {
      await mobileFetch('/scheduling/blocks', {
        method: 'POST',
        body: JSON.stringify({
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          reason: `Horário ocupado (${slot.label})`,
        }),
      });
      Alert.alert('Ocupado!', `Horário ${slot.label} bloqueado na sua agenda.`);
      await handleFullRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao ocupar horário.');
    } finally {
      setSavingBlock(false);
    }
  }

  async function handleSaveBlock() {
    setSavingBlock(true);
    try {
      const start = blockFullDay ? '00:00' : blockStart;
      const end = blockFullDay ? '23:59' : blockEnd;
      const startsAt = new Date(`${blockDate}T${start}:00-03:00`).toISOString();
      const endsAt = new Date(`${blockDate}T${end}:00-03:00`).toISOString();
      await mobileFetch('/scheduling/blocks', {
        method: 'POST',
        body: JSON.stringify({
          startsAt,
          endsAt,
          reason:
            blockReason.trim() || (blockFullDay ? 'Dia inteiro ocupado' : 'Compromisso pessoal'),
        }),
      });
      setBlockModalOpen(false);
      setBlockReason('');
      setBlockFullDay(false);
      Alert.alert('Agenda atualizada', 'Horário ocupado com sucesso.');
      await handleFullRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Verifique o intervalo informado.');
    } finally {
      setSavingBlock(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    try {
      await mobileFetch(`/scheduling/blocks/${blockId}`, { method: 'DELETE' });
      await handleFullRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível liberar o bloqueio.');
    }
  }

  const nowMs = Date.now();
  const todayDate = new Date();
  const todayKey = toLocalDateKey(todayDate);
  const tomorrowDate = new Date(todayDate);
  tomorrowDate.setDate(todayDate.getDate() + 1);
  const tomorrowKey = toLocalDateKey(tomorrowDate);
  const sevenDaysEndMs = nowMs + 7 * 24 * 60 * 60 * 1000;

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

  const isNextInProgress = Boolean(
    nextUpSession && new Date(nextUpSession.startsAt).getTime() <= nowMs,
  );

  const filteredSessions = useMemo(() => {
    const q = agendaSearch.trim().toLowerCase();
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
    const ascending =
      periodFilter === 'TODAY' || periodFilter === 'WEEK' || periodFilter === 'UPCOMING';
    return [...list].sort((a, b) =>
      ascending
        ? new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
        : new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
    );
  }, [sessions, agendaSearch, periodFilter, todayKey, nowMs, sevenDaysEndMs]);

  const groupedByDay = useMemo(() => {
    const map = new Map<string, SessionItem[]>();
    for (const s of filteredSessions.slice(0, visibleCount)) {
      const key = toLocalDateKey(new Date(s.startsAt));
      const arr = map.get(key) || [];
      arr.push(s);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [filteredSessions, visibleCount]);

  const activeWeekdays = useMemo(
    () =>
      profile?.availabilitySlots
        ? Array.from(
            new Set(profile.availabilitySlots.filter((s) => s.isActive).map((s) => s.dayOfWeek)),
          )
        : undefined,
    [profile?.availabilitySlots],
  );

  const daySessions = useMemo(
    () =>
      sessions
        .filter((s) => toLocalDateKey(new Date(s.startsAt)) === selectedCalDate)
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()),
    [sessions, selectedCalDate],
  );

  const dayBlocks = useMemo(
    () =>
      blocks.filter((b) => {
        const bStart = toLocalDateKey(new Date(b.startsAt));
        const bEnd = toLocalDateKey(new Date(b.endsAt));
        return selectedCalDate >= bStart && selectedCalDate <= bEnd;
      }),
    [blocks, selectedCalDate],
  );

  const renderCompactRow = (s: SessionItem) => {
    const isCancelled = s.status.startsWith('CANCELLED');
    const isCompleted = s.status === 'COMPLETED';
    const canJoinMeet = Boolean(s.googleMeetUrl && !isCancelled && !isCompleted);

    return (
      <View key={s.id} style={styles.agendaRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={styles.timeBadge}>
            <Text style={styles.timeBadgeMain}>{formatTimeOnly(s.startsAt)}</Text>
            <Text style={styles.timeBadgeSub}>{s.durationMinutes}m</Text>
          </View>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => onOpenPatient(s.patient.id)}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {s.patient.name}
            </Text>
            <Text style={styles.smallText} numberOfLines={1}>
              {AGENDA_STATUS_LABELS[s.status] || s.status} •{' '}
              {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'}
            </Text>
          </TouchableOpacity>
          {canJoinMeet ? (
            <TouchableOpacity
              style={styles.smallPrimaryBtn}
              onPress={() => Linking.openURL(s.googleMeetUrl!)}
            >
              <Text style={styles.smallPrimaryBtnText}>Meet</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {s.preSessionCheckIn ? (
          <Text style={styles.compactPauta} numberOfLines={2}>
            Pauta ({s.preSessionCheckIn.moodScore}/5): {s.preSessionCheckIn.topTopics}
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          <TouchableOpacity
            style={styles.smallOutlineBtn}
            onPress={() => onOpenPatient(s.patient.id)}
          >
            <Text style={styles.smallOutlineBtnText}>Pasta</Text>
          </TouchableOpacity>
          {!s.receipt && !isCancelled && onOpenPatientDocs ? (
            <TouchableOpacity
              style={styles.softBtn}
              onPress={() => onOpenPatientDocs(s.patient.id)}
            >
              <Text style={styles.softBtnText}>Recibo</Text>
            </TouchableOpacity>
          ) : null}
          {!isCompleted && !isCancelled && (
            <>
              <TouchableOpacity style={styles.softBtn} onPress={() => handleComplete(s.id)}>
                <Text style={styles.softBtnText}>Concluir</Text>
              </TouchableOpacity>
              {s.status !== 'NO_SHOW' && (
                <TouchableOpacity
                  style={styles.smallOutlineBtn}
                  onPress={() => handleMarkNoShow(s.id)}
                >
                  <Text style={styles.smallOutlineBtnText}>Falta</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[styles.smallOutlineBtn, { borderColor: '#E5B4B4' }]}
                onPress={() => handleCancelPsychologistSession(s)}
              >
                <Text style={[styles.smallOutlineBtnText, { color: COLORS.danger }]}>Cancelar</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleFullRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {/* DESTAQUE FIXO: PRÓXIMO ATENDIMENTO (1 toque pro Meet!) */}
        {nextUpSession && (
          <View style={styles.nextHeroCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.nextHeroKicker}>
                {isNextInProgress ? 'EM ANDAMENTO AGORA' : 'PRÓXIMO ATENDIMENTO'}
              </Text>
              <Text style={styles.nextHeroTime}>
                {formatAgendaDayTitle(
                  toLocalDateKey(new Date(nextUpSession.startsAt)),
                  todayKey,
                  tomorrowKey,
                )}{' '}
                • {formatTimeOnly(nextUpSession.startsAt)}
              </Text>
            </View>
            <Text style={styles.nextHeroName}>{nextUpSession.patient.name}</Text>
            <Text style={styles.nextHeroMeta}>
              {nextUpSession.durationMinutes} min •{' '}
              {nextUpSession.modality === 'IN_PERSON' ? 'Presencial' : 'Online (Google Meet)'}
            </Text>
            {nextUpSession.preSessionCheckIn ? (
              <Text style={styles.nextHeroPauta} numberOfLines={2}>
                Pauta: “{nextUpSession.preSessionCheckIn.topTopics}”
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              {nextUpSession.googleMeetUrl ? (
                <TouchableOpacity
                  style={[styles.nextHeroBtnPrimary, { flex: 1 }]}
                  onPress={() => Linking.openURL(nextUpSession.googleMeetUrl!)}
                >
                  <Ionicons name="videocam" size={16} color={COLORS.primary} />
                  <Text style={styles.nextHeroBtnPrimaryText}>Entrar no Meet</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={styles.nextHeroBtnGhost}
                onPress={() => onOpenPatient(nextUpSession.patient.id)}
              >
                <Text style={styles.nextHeroBtnGhostText}>Resumo</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Toggle Agenda Corrida / Calendário + Grade semanal */}
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <TouchableOpacity
            style={[styles.filterChip, viewMode === 'timeline' && styles.filterChipActive]}
            onPress={() => setViewMode('timeline')}
          >
            <Text style={[styles.filterChipText, viewMode === 'timeline' && { color: COLORS.white }]}>
              Agenda Corrida
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterChip, viewMode === 'calendar' && styles.filterChipActive]}
            onPress={() => setViewMode('calendar')}
          >
            <Text style={[styles.filterChipText, viewMode === 'calendar' && { color: COLORS.white }]}>
              Calendário
            </Text>
          </TouchableOpacity>
          {onOpenAvailability ? (
            <TouchableOpacity
              style={[styles.filterChip, { marginLeft: 'auto' }]}
              onPress={onOpenAvailability}
            >
              <Text style={[styles.filterChipText, { color: COLORS.primary }]}>Grade</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {viewMode === 'timeline' ? (
          <>
            <View style={styles.searchWrap}>
              <Ionicons name="search" size={16} color={COLORS.subtle} />
              <TextInput
                style={styles.searchInput}
                value={agendaSearch}
                onChangeText={(v) => {
                  setAgendaSearch(v);
                  setVisibleCount(15);
                }}
                placeholder="Filtrar consultas por paciente..."
                placeholderTextColor={COLORS.subtle}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {(
                [
                  { id: 'TODAY', label: 'Hoje' },
                  { id: 'WEEK', label: '7 dias' },
                  { id: 'UPCOMING', label: 'Próximas' },
                  { id: 'HISTORY', label: 'Histórico' },
                  { id: 'ALL', label: `Todas (${sessions.length})` },
                ] as const
              ).map((f) => (
                <TouchableOpacity
                  key={f.id}
                  style={[styles.filterChip, periodFilter === f.id && styles.filterChipActive]}
                  onPress={() => {
                    setPeriodFilter(f.id);
                    setVisibleCount(15);
                  }}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      periodFilter === f.id && { color: COLORS.white },
                    ]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {groupedByDay.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.smallText}>Nenhuma consulta neste filtro.</Text>
              </View>
            ) : (
              groupedByDay.map(([dateKey, items]) => (
                <View key={dateKey} style={[styles.card, CARD_SHADOW, { padding: 0, overflow: 'hidden' }]}>
                  <View style={styles.dayGroupHeader}>
                    <Text style={styles.dayGroupTitle}>
                      {formatAgendaDayTitle(dateKey, todayKey, tomorrowKey)}
                    </Text>
                    <Text style={styles.pill}>{items.length}</Text>
                  </View>
                  {items.map((s) => renderCompactRow(s))}
                </View>
              ))
            )}

            {filteredSessions.length > visibleCount && (
              <TouchableOpacity
                style={styles.outlineBtn}
                onPress={() => setVisibleCount((c) => c + 15)}
              >
                <Text style={styles.outlineBtnText}>
                  Carregar mais ({filteredSessions.length - visibleCount} restante(s))
                </Text>
              </TouchableOpacity>
            )}
          </>
        ) : (
          <>
            <MobileSessionsCalendar
              sessions={sessions.map((s) => ({
                id: s.id,
                startsAt: s.startsAt,
                durationMinutes: s.durationMinutes,
                status: s.status,
                counterpartName: s.patient.name,
              }))}
              selectedDateKey={selectedCalDate}
              onSelectDateKey={setSelectedCalDate}
              activeWeekdays={activeWeekdays}
            />

            <View style={[styles.card, CARD_SHADOW, { padding: 0, overflow: 'hidden' }]}>
              <View style={styles.dayGroupHeader}>
                <Text style={styles.dayGroupTitle}>
                  {formatAgendaDayTitle(selectedCalDate, todayKey, tomorrowKey)}
                </Text>
                <TouchableOpacity
                  style={styles.smallOutlineBtn}
                  onPress={() => {
                    setBlockDate(selectedCalDate);
                    setBlockModalOpen(true);
                  }}
                >
                  <Text style={styles.smallOutlineBtnText}>+ Ocupar</Text>
                </TouchableOpacity>
              </View>

              {daySessions.length === 0 ? (
                <Text style={[styles.smallText, { padding: 16, textAlign: 'center' }]}>
                  Nenhuma sessão marcada neste dia.
                </Text>
              ) : (
                daySessions.map((s) => renderCompactRow(s))
              )}

              <View style={{ padding: 14, borderTopWidth: 1, borderTopColor: COLORS.borderSoft }}>
                {dayBlocks.length > 0 && (
                  <View style={{ gap: 6, marginBottom: 12 }}>
                    <Text style={styles.sectionLabel}>Bloqueios neste dia ({dayBlocks.length})</Text>
                    {dayBlocks.map((b) => (
                      <View key={b.id} style={styles.blockItemRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.blockTitle}>{b.reason || 'Horário bloqueado'}</Text>
                          <Text style={styles.smallText}>
                            {formatTimeOnly(b.startsAt)} – {formatTimeOnly(b.endsAt)}
                          </Text>
                        </View>
                        <TouchableOpacity
                          style={styles.dangerOutlineBtn}
                          onPress={() => handleDeleteBlock(b.id)}
                        >
                          <Text style={styles.dangerOutlineText}>Liberar</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                <Text style={styles.sectionLabel}>Horários livres (toque para ocupar)</Text>
                {dayFreeSlots.length === 0 ? (
                  <Text style={styles.smallText}>Sem janelas livres restantes neste dia.</Text>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {dayFreeSlots.map((slot) => (
                      <TouchableOpacity
                        key={slot.startsAt}
                        style={styles.tplChip}
                        disabled={savingBlock}
                        onPress={() => handleQuickBlockSlot(slot)}
                      >
                        <Text style={styles.tplChipText}>🔒 {slot.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      <Modal
        visible={blockModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setBlockModalOpen(false)}
      >
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Ocupar horário na agenda</Text>
              <TouchableOpacity onPress={() => setBlockModalOpen(false)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.label}>Data (AAAA-MM-DD)</Text>
            <TextInput
              style={styles.input}
              value={blockDate}
              onChangeText={setBlockDate}
              placeholder="2026-12-05"
            />
            <View style={styles.switchRow}>
              <Text style={styles.smallText}>Ocupar o dia inteiro</Text>
              <Switch
                value={blockFullDay}
                onValueChange={setBlockFullDay}
                trackColor={{ true: COLORS.primary }}
              />
            </View>
            {!blockFullDay && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Início (HH:MM)</Text>
                  <TextInput style={styles.input} value={blockStart} onChangeText={setBlockStart} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Fim (HH:MM)</Text>
                  <TextInput style={styles.input} value={blockEnd} onChangeText={setBlockEnd} />
                </View>
              </View>
            )}
            <Text style={styles.label}>Motivo interno (opcional)</Text>
            <TextInput
              style={styles.input}
              value={blockReason}
              onChangeText={setBlockReason}
              placeholder="Ex: Supervisão, Compromisso pessoal"
            />
            <TouchableOpacity
              style={[styles.primaryBtn, savingBlock && { opacity: 0.6 }]}
              disabled={savingBlock}
              onPress={handleSaveBlock}
            >
              <Text style={styles.primaryBtnText}>
                {savingBlock ? 'Salvando...' : 'Bloquear horário'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

export function PsychologistPatientsScreen({
  psychologistName,
  profile,
  patients,
  templates,
  sessions,
  receipts,
  initialPatientId,
  initialSubTab,
  onClearInitialPatient,
  refreshing,
  onRefresh,
}: {
  psychologistName: string;
  profile: FullPsychologistProfile | null;
  patients: PsychologistPatientCard[];
  templates: TemplateItem[];
  sessions: SessionItem[];
  receipts: ReceiptItem[];
  initialPatientId: string | null;
  initialSubTab?: PatientSubTab;
  onClearInitialPatient: () => void;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(initialPatientId);
  const [subTab, setSubTab] = useState<PatientSubTab>(initialSubTab || 'brief');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'ATTENTION' | 'UPCOMING'>('ALL');
  const [sortBy, setSortBy] = useState<'NEXT' | 'ATTENTION' | 'NAME'>('NEXT');

  // Dados da pasta do paciente selecionado
  const [loadingPatient, setLoadingPatient] = useState(false);
  const [brief, setBrief] = useState<PreSessionBrief | null>(null);
  const [moodEntries, setMoodEntries] = useState<MoodEntryItem[]>([]);
  const [tasks, setTasks] = useState<AftercareTaskItem[]>([]);
  const [recs, setRecs] = useState<RecommendationItem[]>([]);
  const [intake, setIntake] = useState<PatientIntakeResponse | null>(null);
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const seqRef = useRef(0);

  // Criar tarefa sob medida no celular
  const [composerOpen, setComposerOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCategoryLabel, setTaskCategoryLabel] = useState('');
  const [taskPathway, setTaskPathway] = useState('');
  const [taskFrequency, setTaskFrequency] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskResourceUrl, setTaskResourceUrl] = useState('');
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [saveTaskTemplate, setSaveTaskTemplate] = useState(false);
  const [blocks, setBlocks] = useState<AftercareBlock[]>([]);
  const [sendingTask, setSendingTask] = useState(false);
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});

  // Criar recomendação
  const [recTitle, setRecTitle] = useState('');
  const [recType, setRecType] = useState<'BOOK' | 'VIDEO' | 'PODCAST' | 'ARTICLE' | 'TOOL'>('TOOL');
  const [recTypeLabel, setRecTypeLabel] = useState('Ferramenta');
  const [recDesc, setRecDesc] = useState('');
  const [recUrl, setRecUrl] = useState('');
  const [saveRecTemplate, setSaveRecTemplate] = useState(false);
  const [sendingRec, setSendingRec] = useState(false);

  // Plano de cuidado (crise)
  const [warningSigns, setWarningSigns] = useState('');
  const [copingStrategies, setCopingStrategies] = useState('');
  const [trustedContacts, setTrustedContacts] = useState('');
  const [savingCrisis, setSavingCrisis] = useState(false);

  // Combinados individuais
  const [priceInput, setPriceInput] = useState('');
  const [durInput, setDurInput] = useState('');
  const [cancelInput, setCancelInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [savingCare, setSavingCare] = useState(false);

  // Contratos & Recibos do paciente
  const [contractFormOpen, setContractFormOpen] = useState(false);
  const [contractTitle, setContractTitle] = useState('Contrato Terapêutico Psicolaria');
  const [contractTerms, setContractTerms] = useState('');
  const [contractFeeInput, setContractFeeInput] = useState('');
  const [contractCancelInput, setContractCancelInput] = useState('24');
  const [sendingContract, setSendingContract] = useState(false);

  const [receiptSessionId, setReceiptSessionId] = useState<string | null>(null);
  const [payerName, setPayerName] = useState('');
  const [payerCpf, setPayerCpf] = useState('');
  const [receiptAmountInput, setReceiptAmountInput] = useState('');
  const [receiptTaxRegime, setReceiptTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>(
    'PF_RECEITA_SAUDE',
  );
  const [receiptDesc, setReceiptDesc] = useState('Sessão de psicoterapia individual');
  const [issuingReceipt, setIssuingReceipt] = useState(false);

  useEffect(() => {
    if (initialPatientId) {
      setSelectedId(initialPatientId);
      setSubTab(initialSubTab || 'brief');
      onClearInitialPatient();
    }
  }, [initialPatientId, initialSubTab, onClearInitialPatient]);

  const selectedPatient = patients.find((p) => p.patientId === selectedId) || null;

  const patientSessions = useMemo(
    () => (selectedPatient ? sessions.filter((s) => s.patient.id === selectedPatient.patientId) : []),
    [sessions, selectedPatient],
  );

  const patientReceipts = useMemo(() => {
    if (!selectedPatient) return [];
    const sessionIds = new Set(patientSessions.map((s) => s.id));
    return receipts.filter(
      (r) =>
        r.patientId === selectedPatient.patientId ||
        (r.sessionId ? sessionIds.has(r.sessionId) : false),
    );
  }, [receipts, selectedPatient, patientSessions]);

  const loadPatientData = useCallback(async (pid: string) => {
    const seq = ++seqRef.current;
    setBrief(null);
    setMoodEntries([]);
    setTasks([]);
    setRecs([]);
    setIntake(null);
    setContracts([]);
    setWarningSigns('');
    setCopingStrategies('');
    setTrustedContacts('');
    setFeedbackDrafts({});
    setComposerOpen(false);
    setContractFormOpen(false);
    setReceiptSessionId(null);
    setPayerCpf('');
    setLoadingPatient(true);
    try {
      const [briefRes, moodRes, tasksRes, recsRes, intakeRes, crisisRes, contractsRes] =
        await Promise.all([
          mobileFetch<PreSessionBrief>(`/aftercare/pre-session-brief/${pid}`).catch(() => null),
          mobileFetch<MoodEntryItem[]>(`/aftercare/mood?patientId=${pid}`).catch(() => []),
          mobileFetch<AftercareTaskItem[]>(`/aftercare/tasks?patientId=${pid}`).catch(() => []),
          mobileFetch<RecommendationItem[]>(`/aftercare/recommendations?patientId=${pid}`).catch(
            () => [],
          ),
          mobileFetch<PatientIntakeResponse | null>(`/clinical/intake/${pid}`).catch(() => null),
          mobileFetch<CrisisPlanData>(`/aftercare/crisis-plan?patientId=${pid}`).catch(() => null),
          mobileFetch<ContractItem[]>(`/clinical/contracts?patientId=${pid}`).catch(() => []),
        ]);
      if (seqRef.current !== seq) return;
      setBrief(briefRes);
      setMoodEntries(moodRes);
      setTasks(tasksRes);
      setRecs(recsRes);
      setIntake(intakeRes);
      setContracts(contractsRes);
      const firstPlan = crisisRes?.plans?.[0];
      if (firstPlan) {
        setWarningSigns(firstPlan.warningSigns || '');
        setCopingStrategies(firstPlan.copingStrategies || '');
        setTrustedContacts(firstPlan.trustedContacts || '');
      }
    } finally {
      if (seqRef.current === seq) setLoadingPatient(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadPatientData(selectedId);
  }, [selectedId, loadPatientData]);

  useEffect(() => {
    if (!selectedPatient) return;
    setPriceInput(
      selectedPatient.customSessionPriceCents !== null &&
        selectedPatient.customSessionPriceCents !== undefined
        ? centsToInput(selectedPatient.customSessionPriceCents)
        : '',
    );
    setDurInput(
      selectedPatient.customSessionDurationMinutes
        ? String(selectedPatient.customSessionDurationMinutes)
        : '',
    );
    setCancelInput(
      selectedPatient.customCancellationNoticeHours
        ? String(selectedPatient.customCancellationNoticeHours)
        : '',
    );
    setNotesInput(selectedPatient.billingNotes || '');

    // Pre-fill contract defaults using saved clinic template + dynamic placeholders
    const effFee = selectedPatient.effectiveSessionPriceCents ?? profile?.sessionPriceCents ?? 22000;
    const effCancel =
      selectedPatient.effectiveCancellationNoticeHours ?? profile?.cancellationPolicyHours ?? 24;
    const effDur =
      selectedPatient.effectiveSessionDurationMinutes ?? profile?.sessionDurationMinutes ?? 50;
    setContractFeeInput(centsToInput(effFee));
    setContractCancelInput(String(effCancel));
    setContractTitle(
      profile?.defaultContractTitle || `Contrato Terapêutico — ${psychologistName}`,
    );
    const rawTpl =
      profile?.defaultContractTerms ||
      `Contrato terapêutico individual para {{PACIENTE}}. Sessões com duração de {{DURACAO}} e valor combinado de {{VALOR}}. Remarcações ou cancelamentos devem ser comunicados com antecedência mínima de {{CANCELAMENTO_HORAS}} horas. O sigilo profissional segue integralmente o Código de Ética do Psicólogo (CRP {{CRP}}).`;
    setContractTerms(
      rawTpl
        .replace(/\{\{PACIENTE\}\}/g, selectedPatient.name)
        .replace(/\{\{VALOR\}\}/g, formatBRL(effFee))
        .replace(/\{\{DURACAO\}\}/g, `${effDur} minutos`)
        .replace(/\{\{CANCELAMENTO_HORAS\}\}/g, String(effCancel))
        .replace(/\{\{PSICOLOGO\}\}/g, psychologistName)
        .replace(/\{\{CRP\}\}/g, profile?.crpNumber || 'Verificado'),
    );
  }, [selectedPatient, profile, psychologistName]);

  async function handleSendTask() {
    if (!selectedId || taskTitle.trim().length < 2 || taskDesc.trim().length < 2) {
      Alert.alert('Campos obrigatórios', 'Preencha título e orientação da atividade.');
      return;
    }
    setSendingTask(true);
    try {
      const cleanBlocks = sanitizeMobileBlocks(blocks);
      await mobileFetch('/aftercare/tasks', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedId,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          category: cleanBlocks.length > 0 ? 'WORKSHEET' : 'REFLECTION',
          ...(taskCategoryLabel.trim() ? { customCategoryLabel: taskCategoryLabel.trim() } : {}),
          ...(taskPathway.trim() ? { pathwayName: taskPathway.trim() } : {}),
          ...(taskFrequency.trim() ? { frequencyLabel: taskFrequency.trim() } : {}),
          ...(taskDueDate.trim()
            ? { dueDate: new Date(`${taskDueDate.trim()}T23:59:00-03:00`).toISOString() }
            : {}),
          ...(taskResourceUrl.trim() ? { resourceUrl: taskResourceUrl.trim() } : {}),
          ...(cleanBlocks.length > 0 ? { customBlocks: cleanBlocks } : {}),
          allowMultipleEntries: allowMultiple,
          saveAsTemplate: saveTaskTemplate,
        }),
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskCategoryLabel('');
      setTaskPathway('');
      setTaskFrequency('');
      setTaskDueDate('');
      setTaskResourceUrl('');
      setAllowMultiple(false);
      setSaveTaskTemplate(false);
      setBlocks([]);
      setComposerOpen(false);
      Alert.alert('Enviado!', 'Atividade adicionada ao Aftercare do paciente.');
      await Promise.all([loadPatientData(selectedId), onRefresh()]);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível criar atividade.');
    } finally {
      setSendingTask(false);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!selectedId) return;
    Alert.alert('Excluir atividade', 'Deseja remover esta atividade do Aftercare do paciente?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            await mobileFetch(`/aftercare/tasks/${taskId}`, { method: 'DELETE' });
            await Promise.all([loadPatientData(selectedId), onRefresh()]);
          } catch (err) {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao excluir.');
          }
        },
      },
    ]);
  }

  async function handleSendFeedback(taskId: string) {
    const text = (feedbackDrafts[taskId] || '').trim();
    if (!selectedId || text.length < 2) return;
    try {
      await mobileFetch(`/aftercare/tasks/${taskId}/feedback`, {
        method: 'PATCH',
        body: JSON.stringify({ feedback: text }),
      });
      setFeedbackDrafts((prev) => ({ ...prev, [taskId]: '' }));
      await Promise.all([loadPatientData(selectedId), onRefresh()]);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao enviar retorno.');
    }
  }

  async function handleSendRec() {
    if (!selectedId || recTitle.trim().length < 2) return;
    setSendingRec(true);
    try {
      await mobileFetch('/aftercare/recommendations', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedId,
          title: recTitle.trim(),
          type: recType,
          ...(recTypeLabel.trim() ? { customTypeLabel: recTypeLabel.trim() } : {}),
          ...(recDesc.trim() ? { description: recDesc.trim() } : {}),
          ...(recUrl.trim() ? { url: recUrl.trim() } : {}),
          saveAsTemplate: saveRecTemplate,
        }),
      });
      setRecTitle('');
      setRecDesc('');
      setRecUrl('');
      setSaveRecTemplate(false);
      await Promise.all([loadPatientData(selectedId), onRefresh()]);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Verifique os campos.');
    } finally {
      setSendingRec(false);
    }
  }

  async function handleSaveCrisisPlan() {
    if (!selectedId || copingStrategies.trim().length < 5) {
      Alert.alert('Campo obrigatório', 'Descreva as estratégias combinadas (mín. 5 caracteres).');
      return;
    }
    setSavingCrisis(true);
    try {
      await mobileFetch('/aftercare/crisis-plan', {
        method: 'PUT',
        body: JSON.stringify({
          patientId: selectedId,
          ...(warningSigns.trim() ? { warningSigns: warningSigns.trim() } : {}),
          copingStrategies: copingStrategies.trim(),
          ...(trustedContacts.trim() ? { trustedContacts: trustedContacts.trim() } : {}),
        }),
      });
      Alert.alert('Salvo!', 'Plano de cuidado atualizado para o paciente.');
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao salvar plano.');
    } finally {
      setSavingCrisis(false);
    }
  }

  async function handleSaveCareSettings() {
    if (!selectedId) return;
    setSavingCare(true);
    try {
      const parsedPrice = priceInput.trim()
        ? Math.round(
            Number.parseFloat(priceInput.replace(/[^\d.,]/g, '').replace(',', '.')) * 100,
          )
        : null;
      await mobileFetch(`/profiles/psychologist/patients/${selectedId}/care-settings`, {
        method: 'PATCH',
        body: JSON.stringify({
          customSessionPriceCents:
            parsedPrice !== null && !Number.isNaN(parsedPrice) ? parsedPrice : null,
          customSessionDurationMinutes: durInput.trim() ? Number(durInput) : null,
          customCancellationNoticeHours: cancelInput.trim() ? Number(cancelInput) : null,
          billingNotes: notesInput.trim() || null,
        }),
      });
      Alert.alert('Salvo!', 'Combinados individuais atualizados.');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Verifique os valores.');
    } finally {
      setSavingCare(false);
    }
  }

  async function handleSendContract() {
    if (!selectedId || contractTerms.trim().length < 30) {
      Alert.alert('Texto curto', 'Os termos do contrato precisam ter ao menos 30 caracteres.');
      return;
    }
    setSendingContract(true);
    try {
      const feeCents = Math.round(
        Number.parseFloat((contractFeeInput || '0').replace(/[^\d.,]/g, '').replace(',', '.')) *
          100,
      );
      await mobileFetch('/clinical/contracts', {
        method: 'POST',
        body: JSON.stringify({
          patientId: selectedId,
          title: contractTitle.trim() || 'Contrato Terapêutico Psicolaria',
          termsBody: contractTerms.trim(),
          ...(Number.isFinite(feeCents) && feeCents >= 0 ? { sessionFeeCents: feeCents } : {}),
          cancellationNoticeHours: Number(contractCancelInput) || 24,
        }),
      });
      setContractFormOpen(false);
      Alert.alert('Enviado!', 'Contrato disponibilizado para aceite do paciente.');
      await Promise.all([loadPatientData(selectedId), onRefresh()]);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível enviar contrato.');
    } finally {
      setSendingContract(false);
    }
  }

  function openReceiptForm(session: SessionItem) {
    setReceiptSessionId(session.id);
    setPayerName(session.patient.name);
    setPayerCpf(''); // Nunca reaproveitar CPF de outra sessão/paciente
    setReceiptAmountInput(centsToInput(session.priceCents));
    setReceiptDesc(`Sessão de psicoterapia (${session.durationMinutes} min)`);
  }

  async function handleIssueReceipt() {
    if (!receiptSessionId || !selectedId) return;
    const cleanCpf = payerCpf.replace(/\D/g, '');
    if (cleanCpf.length > 0 && cleanCpf.length !== 11) {
      Alert.alert('CPF inválido', 'Informe exatamente 11 dígitos ou deixe em branco.');
      return;
    }
    setIssuingReceipt(true);
    try {
      const amountCents = Math.round(
        Number.parseFloat((receiptAmountInput || '0').replace(/[^\d.,]/g, '').replace(',', '.')) *
          100,
      );
      await mobileFetch('/clinical/receipts', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: receiptSessionId,
          ...(payerName.trim().length >= 2 ? { payerName: payerName.trim() } : {}),
          ...(cleanCpf.length === 11 ? { payerCpf: cleanCpf } : {}),
          taxRegime: receiptTaxRegime,
          ...(receiptDesc.trim().length >= 3 ? { serviceDescription: receiptDesc.trim() } : {}),
          ...(Number.isFinite(amountCents) && amountCents >= 0 ? { amountCents } : {}),
        }),
      });
      setReceiptSessionId(null);
      setPayerCpf('');
      Alert.alert('Recibo emitido!', 'O recibo fiscal já está disponível para o paciente.');
      await Promise.all([loadPatientData(selectedId), onRefresh()]);
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao emitir recibo.');
    } finally {
      setIssuingReceipt(false);
    }
  }

  async function handleCompleteFromCare(sessionId: string) {
    try {
      await mobileFetch(`/scheduling/sessions/${sessionId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED', paymentTrackingStatus: 'PAID_EXTERNALLY' }),
      });
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao concluir.');
    }
  }

  // NÍVEL 1: CARTEIRA ESCALÁVEL DE PACIENTES
  if (!selectedPatient) {
    const q = search.trim().toLowerCase();
    const sevenDaysMs = Date.now() + 7 * 24 * 60 * 60 * 1000;
    const filtered = patients
      .filter((p) => {
        if (q && !`${p.name} ${p.email} ${p.billingNotes || ''}`.toLowerCase().includes(q)) {
          return false;
        }
        if (filter === 'ATTENTION') {
          return (
            (p.aftercareStats.pendingFeedbackCount || 0) > 0 ||
            p.contractStatus === 'PENDING' ||
            (p.pendingPaymentCount || 0) > 0
          );
        }
        if (filter === 'UPCOMING') {
          return Boolean(p.nextSession && new Date(p.nextSession.startsAt).getTime() <= sevenDaysMs);
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'NAME') return a.name.localeCompare(b.name, 'pt-BR');
        if (sortBy === 'ATTENTION') {
          const score = (p: PsychologistPatientCard) =>
            (p.aftercareStats.pendingFeedbackCount || 0) * 3 +
            (p.pendingPaymentCount || 0) * 2 +
            (p.contractStatus === 'PENDING' ? 1 : 0);
          return score(b) - score(a);
        }
        const tA = a.nextSession ? new Date(a.nextSession.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
        const tB = b.nextSession ? new Date(b.nextSession.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
        return tA - tB;
      });

    return (
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={16} color={COLORS.subtle} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar paciente por nome ou combinado..."
            placeholderTextColor={COLORS.subtle}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              { id: 'ALL', label: `Todos (${patients.length})` },
              { id: 'ATTENTION', label: 'Pendências' },
              { id: 'UPCOMING', label: 'Próx. 7 dias' },
            ] as const
          ).map((f) => (
            <TouchableOpacity
              key={f.id}
              style={[styles.filterChip, filter === f.id && styles.filterChipActive]}
              onPress={() => setFilter(f.id)}
            >
              <Text style={[styles.filterChipText, filter === f.id && { color: COLORS.white }]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[styles.smallText, { marginTop: 0 }]}>Ordenar:</Text>
          {(
            [
              { id: 'NEXT', label: 'Próx. sessão' },
              { id: 'ATTENTION', label: 'Pendências' },
              { id: 'NAME', label: 'A–Z' },
            ] as const
          ).map((s) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.sortPill, sortBy === s.id && styles.sortPillActive]}
              onPress={() => setSortBy(s.id)}
            >
              <Text style={[styles.sortPillText, sortBy === s.id && { color: COLORS.primary }]}>
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.smallText}>Nenhum paciente encontrado.</Text>
          </View>
        ) : (
          filtered.map((p) => (
            <TouchableOpacity
              key={p.patientId}
              style={[styles.patientRowCard, CARD_SHADOW]}
              onPress={() => {
                setSelectedId(p.patientId);
                setSubTab('brief');
              }}
            >
              <View style={[styles.avatar, { backgroundColor: getAvatarColor(p.patientId) }]}>
                <Text style={styles.avatarText}>{getInitials(p.name)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{p.name}</Text>
                <Text style={styles.smallText}>
                  {p.effectiveSessionPriceCents !== undefined
                    ? formatBRL(p.effectiveSessionPriceCents)
                    : 'Padrão'}{' '}
                  • {p.effectiveSessionDurationMinutes || 50} min • Aftercare{' '}
                  {p.aftercareStats.completionRate}%
                </Text>
                {p.nextSession ? (
                  <Text style={styles.nextSessionText}>
                    Próx.: {formatDateTime(p.nextSession.startsAt)}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                  {(p.aftercareStats.pendingFeedbackCount || 0) > 0 && (
                    <Text style={styles.warnBadge}>
                      {p.aftercareStats.pendingFeedbackCount} retorno(s)
                    </Text>
                  )}
                  {p.contractStatus === 'PENDING' && (
                    <Text style={styles.warnBadge}>Contrato pendente</Text>
                  )}
                  {(p.pendingPaymentCount || 0) > 0 && (
                    <Text style={styles.warnBadge}>
                      {p.pendingPaymentCount} pagto pendente
                    </Text>
                  )}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.subtle} />
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    );
  }

  // NÍVEL 2: PASTA COMPLETA DO PACIENTE (7 ABAS)
  const sessionsWithoutReceipt = patientSessions.filter(
    (s) => !s.receipt && !s.status.startsWith('CANCELLED'),
  );

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={
        <RefreshControl
          refreshing={loadingPatient}
          onRefresh={() => loadPatientData(selectedPatient.patientId)}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <TouchableOpacity style={styles.backBar} onPress={() => setSelectedId(null)}>
        <Ionicons name="arrow-back" size={18} color={COLORS.primary} />
        <Text style={styles.backBarText}>Voltar para Carteira ({patients.length})</Text>
      </TouchableOpacity>

      <View style={[styles.card, CARD_SHADOW]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            style={[styles.avatar, { backgroundColor: getAvatarColor(selectedPatient.patientId) }]}
          >
            <Text style={styles.avatarText}>{getInitials(selectedPatient.name)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { fontSize: 17 }]}>{selectedPatient.name}</Text>
            <Text style={styles.smallText}>
              {selectedPatient.effectiveSessionPriceCents !== undefined
                ? formatBRL(selectedPatient.effectiveSessionPriceCents)
                : ''}{' '}
              • {selectedPatient.effectiveSessionDurationMinutes || 50} min
              {selectedPatient.billingNotes ? ` • ${selectedPatient.billingNotes}` : ''}
            </Text>
          </View>
        </View>
      </View>

      {/* 7 Abas do Paciente */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {(
          [
            { id: 'brief', label: 'Resumo' },
            { id: 'aftercare', label: `Aftercare (${tasks.length})` },
            { id: 'recs', label: `Materiais (${recs.length})` },
            { id: 'intake', label: 'Acolhimento' },
            { id: 'crisis', label: 'Plano de Cuidado' },
            { id: 'care', label: 'Combinados' },
            { id: 'docs', label: 'Docs & Recibos' },
          ] as Array<{ id: PatientSubTab; label: string }>
        ).map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.filterChip, subTab === t.id && styles.filterChipActive]}
            onPress={() => setSubTab(t.id)}
          >
            <Text style={[styles.filterChipText, subTab === t.id && { color: COLORS.white }]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loadingPatient && !brief && tasks.length === 0 ? (
        <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 24 }} />
      ) : null}

      {/* 1. RESUMO PRÉ-SESSÃO */}
      {subTab === 'brief' && brief && (
        <View style={{ gap: 12 }}>
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.sectionLabel}>Próximo encontro</Text>
            {brief.nextSession ? (
              <>
                <Text style={styles.cardTitle}>
                  {formatDateTime(brief.nextSession.startsAt)} (
                  {brief.nextSession.modality === 'IN_PERSON' ? 'Presencial' : 'Online'})
                </Text>
                {brief.nextSession.preSessionCheckIn ? (
                  <View style={styles.checkInBox}>
                    <Text style={styles.checkInLabel}>
                      Pauta (Humor {brief.nextSession.preSessionCheckIn.moodScore}/5):
                    </Text>
                    <Text style={styles.smallText}>
                      {brief.nextSession.preSessionCheckIn.topTopics}
                    </Text>
                    {brief.nextSession.preSessionCheckIn.highlightOfWeek ? (
                      <Text style={[styles.smallText, { fontStyle: 'italic', marginTop: 4 }]}>
                        Destaque: {brief.nextSession.preSessionCheckIn.highlightOfWeek}
                      </Text>
                    ) : null}
                  </View>
                ) : (
                  <Text style={styles.smallText}>Ainda sem pauta enviada.</Text>
                )}
                {brief.nextSession.googleMeetUrl ? (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => Linking.openURL(brief.nextSession!.googleMeetUrl!)}
                  >
                    <Text style={styles.primaryBtnText}>Entrar no Google Meet</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            ) : (
              <Text style={styles.smallText}>Nenhuma sessão futura agendada.</Text>
            )}
          </View>

          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.sectionLabel}>
              Humor compartilhado ({brief.moodSummary.count} registro(s) • 14 dias)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <View style={styles.kpiMini}>
                <Text style={styles.kpiLabel}>Humor</Text>
                <Text style={styles.kpiVal}>{brief.moodSummary.avgMood ?? '—'}</Text>
              </View>
              <View style={styles.kpiMini}>
                <Text style={styles.kpiLabel}>Ansiedade</Text>
                <Text style={styles.kpiVal}>{brief.moodSummary.avgAnxiety ?? '—'}</Text>
              </View>
              <View style={styles.kpiMini}>
                <Text style={styles.kpiLabel}>Energia</Text>
                <Text style={styles.kpiVal}>{brief.moodSummary.avgEnergy ?? '—'}</Text>
              </View>
            </View>

            {/* Gráfico de barras visuais dos últimos 7 registros compartilhados */}
            {moodEntries.length > 0 && (
              <View style={styles.moodBarsWrap}>
                {moodEntries
                  .slice(0, 7)
                  .reverse()
                  .map((m) => (
                    <View key={m.id} style={styles.moodBarCol}>
                      <Text style={styles.moodBarVal}>{m.moodScore}</Text>
                      <View style={styles.moodBarTrack}>
                        <View
                          style={[
                            styles.moodBarFill,
                            { height: `${Math.max(16, (m.moodScore / 5) * 100)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.moodBarDate}>
                        {formatShortDate(m.createdAt).slice(0, 5)}
                      </Text>
                    </View>
                  ))}
              </View>
            )}

            {brief.moodSummary.topTags.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                {brief.moodSummary.topTags.map((t) => (
                  <Text key={t.tag} style={styles.pill}>
                    #{t.tag} ({t.count})
                  </Text>
                ))}
              </View>
            )}

            {brief.moodSummary.recentNotes.length > 0 && (
              <View style={{ gap: 6, marginTop: 10 }}>
                {brief.moodSummary.recentNotes.slice(0, 3).map((n, i) => (
                  <View key={i} style={styles.entryBox}>
                    <Text style={styles.entryDate}>
                      {formatShortDate(n.createdAt)} • Humor {n.moodScore}/5
                    </Text>
                    {n.note ? <Text style={styles.smallText}>“{n.note}”</Text> : null}
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.sectionLabel}>
              Aftercare ({brief.aftercareSummary.completionRate}% concluído •{' '}
              {brief.aftercareSummary.totalContinuousEntries} registro(s))
            </Text>
            {brief.aftercareSummary.recentTasks.slice(0, 3).map((t) => (
              <View key={t.id} style={[styles.entryBox, { marginTop: 6 }]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.entryDate, { flex: 1 }]}>{t.title}</Text>
                  <Text style={styles.pill}>{t.status}</Text>
                </View>
                {t.patientReflection ? (
                  <Text style={[styles.smallText, { fontStyle: 'italic' }]}>
                    “{t.patientReflection}”
                  </Text>
                ) : null}
              </View>
            ))}
          </View>

          {brief.recentRecommendations.some((r) => r.patientNote || r.isFavorite) && (
            <View style={[styles.card, CARD_SHADOW]}>
              <Text style={styles.sectionLabel}>Destaques nos Materiais</Text>
              {brief.recentRecommendations
                .filter((r) => r.patientNote || r.isFavorite)
                .slice(0, 3)
                .map((r) => (
                  <View key={r.id} style={[styles.entryBox, { marginTop: 6 }]}>
                    <Text style={styles.entryDate}>
                      {r.isFavorite ? '★ ' : ''}
                      {r.title} ({r.typeLabel})
                    </Text>
                    {r.patientNote ? (
                      <Text style={[styles.smallText, { fontStyle: 'italic' }]}>
                        “{r.patientNote}”
                      </Text>
                    ) : null}
                  </View>
                ))}
            </View>
          )}
        </View>
      )}

      {/* 2. AFTERCARE DO PACIENTE */}
      {subTab === 'aftercare' && (
        <View style={{ gap: 12 }}>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => setComposerOpen((v) => !v)}
          >
            <Text style={styles.primaryBtnText}>
              {composerOpen ? 'Fechar editor' : '+ Criar atividade sob medida'}
            </Text>
          </TouchableOpacity>

          {composerOpen && (
            <View style={[styles.card, CARD_SHADOW]}>
              {templates.filter((t) => t.kind === 'TASK').length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 6, marginBottom: 10 }}
                >
                  {templates
                    .filter((t) => t.kind === 'TASK')
                    .map((tpl) => (
                      <TouchableOpacity
                        key={tpl.id}
                        style={styles.tplChip}
                        onPress={() => {
                          setTaskTitle(tpl.title);
                          setTaskDesc(tpl.description || '');
                          setTaskCategoryLabel(tpl.customCategoryLabel || '');
                          setTaskFrequency(tpl.frequencyLabel || '');
                          setAllowMultiple(Boolean(tpl.allowMultipleEntries));
                          setBlocks(Array.isArray(tpl.customBlocks) ? tpl.customBlocks : []);
                        }}
                      >
                        <Text style={styles.tplChipText}>Modelo: {tpl.title}</Text>
                      </TouchableOpacity>
                    ))}
                </ScrollView>
              )}

              <TextInput
                style={styles.input}
                value={taskTitle}
                onChangeText={setTaskTitle}
                placeholder="Título da atividade *"
                placeholderTextColor={COLORS.subtle}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={taskCategoryLabel}
                  onChangeText={setTaskCategoryLabel}
                  placeholder="Etiqueta (ex: Rotina)"
                  placeholderTextColor={COLORS.subtle}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={taskFrequency}
                  onChangeText={setTaskFrequency}
                  placeholder="Frequência (ex: 3x/sem)"
                  placeholderTextColor={COLORS.subtle}
                />
              </View>
              <TextInput
                style={styles.input}
                value={taskPathway}
                onChangeText={setTaskPathway}
                placeholder="Trilha / fase do cuidado (opcional)"
                placeholderTextColor={COLORS.subtle}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={taskDueDate}
                  onChangeText={setTaskDueDate}
                  placeholder="Prazo AAAA-MM-DD"
                  placeholderTextColor={COLORS.subtle}
                />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  autoCapitalize="none"
                  value={taskResourceUrl}
                  onChangeText={setTaskResourceUrl}
                  placeholder="Link apoio https://..."
                  placeholderTextColor={COLORS.subtle}
                />
              </View>
              <TextInput
                style={[styles.input, { minHeight: 74 }]}
                multiline
                textAlignVertical="top"
                value={taskDesc}
                onChangeText={setTaskDesc}
                placeholder="Orientação para o paciente *"
                placeholderTextColor={COLORS.subtle}
              />
              <View style={styles.switchRow}>
                <Text style={styles.smallText}>Permitir múltiplos registros (contínuo)</Text>
                <Switch
                  value={allowMultiple}
                  onValueChange={setAllowMultiple}
                  trackColor={{ true: COLORS.primary }}
                />
              </View>
              <View style={styles.switchRow}>
                <Text style={styles.smallText}>Salvar também na minha Biblioteca</Text>
                <Switch
                  value={saveTaskTemplate}
                  onValueChange={setSaveTaskTemplate}
                  trackColor={{ true: COLORS.primary }}
                />
              </View>

              <MobileBlocksBuilder blocks={blocks} onChange={setBlocks} />

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 14 }, sendingTask && { opacity: 0.6 }]}
                disabled={sendingTask}
                onPress={handleSendTask}
              >
                <Text style={styles.primaryBtnText}>
                  {sendingTask
                    ? 'Enviando...'
                    : `Enviar para ${selectedPatient.name.split(' ')[0]}`}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {tasks.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.smallText}>Nenhuma atividade enviada para este paciente.</Text>
            </View>
          ) : (
            tasks.map((t) => (
              <View key={t.id} style={[styles.card, CARD_SHADOW]}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { flex: 1 }]}>{t.title}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.pill}>{t.status}</Text>
                    <TouchableOpacity onPress={() => handleDeleteTask(t.id)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
                {(t.customCategoryLabel || t.pathwayName || t.frequencyLabel) && (
                  <Text style={[styles.smallText, { color: COLORS.primary, fontWeight: '600' }]}>
                    {[t.customCategoryLabel, t.pathwayName, t.frequencyLabel]
                      .filter(Boolean)
                      .join(' • ')}
                  </Text>
                )}
                <Text style={styles.smallText}>{t.description}</Text>

                {/* Respostas de atividade única (worksheetResponses) */}
                {t.worksheetResponses &&
                  Object.keys(t.worksheetResponses).length > 0 &&
                  (t.customBlocks || []).length > 0 && (
                    <View style={styles.entriesWrap}>
                      <Text style={styles.sectionLabel}>Respostas do paciente</Text>
                      <View style={styles.entryBox}>
                        {(t.customBlocks || []).map((b) => {
                          const ans = formatBlockAnswer(b, t.worksheetResponses?.[b.id]);
                          if (!ans) return null;
                          return (
                            <Text key={b.id} style={styles.smallText}>
                              <Text style={{ fontWeight: '700', color: COLORS.text }}>{b.label}: </Text>
                              {ans}
                            </Text>
                          );
                        })}
                      </View>
                    </View>
                  )}

                {/* Registros de atividade contínua */}
                {t.entries && t.entries.length > 0 ? (
                  <View style={styles.entriesWrap}>
                    <Text style={styles.sectionLabel}>Registros ({t.entries.length})</Text>
                    {t.entries.slice(0, 5).map((e) => (
                      <View key={e.id} style={styles.entryBox}>
                        <Text style={styles.entryDate}>{formatDateTime(e.entryDate)}</Text>
                        {(t.customBlocks || []).map((b) => {
                          const ans = formatBlockAnswer(b, e.responses?.[b.id]);
                          if (!ans) return null;
                          return (
                            <Text key={b.id} style={styles.smallText}>
                              <Text style={{ fontWeight: '700', color: COLORS.text }}>{b.label}: </Text>
                              {ans}
                            </Text>
                          );
                        })}
                        {e.reflection ? (
                          <Text style={[styles.smallText, { fontStyle: 'italic' }]}>
                            “{e.reflection}”
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                ) : null}

                {t.patientReflection ? (
                  <Text style={[styles.smallText, { fontStyle: 'italic', marginTop: 6 }]}>
                    Relato: “{t.patientReflection}”
                  </Text>
                ) : null}

                {t.psychologistFeedback ? (
                  <View style={styles.checkInBox}>
                    <Text style={styles.checkInLabel}>Seu retorno:</Text>
                    <Text style={styles.smallText}>{t.psychologistFeedback}</Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                    <TextInput
                      style={[styles.input, { flex: 1, marginBottom: 0 }]}
                      value={feedbackDrafts[t.id] || ''}
                      onChangeText={(v) => setFeedbackDrafts((prev) => ({ ...prev, [t.id]: v }))}
                      placeholder="Escrever retorno..."
                      placeholderTextColor={COLORS.subtle}
                    />
                    <TouchableOpacity
                      style={styles.smallPrimaryBtn}
                      onPress={() => handleSendFeedback(t.id)}
                    >
                      <Text style={styles.smallPrimaryBtnText}>Enviar</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      )}

      {/* 3. RECOMENDAÇÕES / MATERIAIS */}
      {subTab === 'recs' && (
        <View style={{ gap: 12 }}>
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.cardTitle}>Indicar material</Text>

            {templates.filter((t) => t.kind === 'RECOMMENDATION').length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, marginVertical: 8 }}
              >
                {templates
                  .filter((t) => t.kind === 'RECOMMENDATION')
                  .map((tpl) => (
                    <TouchableOpacity
                      key={tpl.id}
                      style={styles.tplChip}
                      onPress={() => {
                        setRecTitle(tpl.title);
                        setRecDesc(tpl.description || '');
                        setRecUrl(tpl.url || '');
                        if (tpl.customTypeLabel) setRecTypeLabel(tpl.customTypeLabel);
                      }}
                    >
                      <Text style={styles.tplChipText}>Modelo: {tpl.title}</Text>
                    </TouchableOpacity>
                  ))}
              </ScrollView>
            )}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, marginVertical: 6 }}
            >
              {REC_TYPE_CHIPS.map((c) => (
                <TouchableOpacity
                  key={c.type}
                  style={[styles.filterChip, recType === c.type && styles.filterChipActive]}
                  onPress={() => {
                    setRecType(c.type);
                    setRecTypeLabel(c.label);
                  }}
                >
                  <Text
                    style={[styles.filterChipText, recType === c.type && { color: COLORS.white }]}
                  >
                    {c.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TextInput
              style={styles.input}
              value={recTitle}
              onChangeText={setRecTitle}
              placeholder="Título (livro, vídeo, podcast...) *"
              placeholderTextColor={COLORS.subtle}
            />
            <TextInput
              style={styles.input}
              value={recTypeLabel}
              onChangeText={setRecTypeLabel}
              placeholder="Etiqueta livre (ex: Podcast, Filme, Leitura)"
              placeholderTextColor={COLORS.subtle}
            />
            <TextInput
              style={styles.input}
              autoCapitalize="none"
              value={recUrl}
              onChangeText={setRecUrl}
              placeholder="Link opcional https://..."
              placeholderTextColor={COLORS.subtle}
            />
            <TextInput
              style={styles.input}
              value={recDesc}
              onChangeText={setRecDesc}
              placeholder="Motivo da indicação"
              placeholderTextColor={COLORS.subtle}
            />
            <View style={styles.switchRow}>
              <Text style={styles.smallText}>Salvar na minha Biblioteca</Text>
              <Switch
                value={saveRecTemplate}
                onValueChange={setSaveRecTemplate}
                trackColor={{ true: COLORS.primary }}
              />
            </View>
            <TouchableOpacity
              style={[styles.primaryBtn, sendingRec && { opacity: 0.6 }]}
              disabled={sendingRec}
              onPress={handleSendRec}
            >
              <Text style={styles.primaryBtnText}>
                {sendingRec ? 'Enviando...' : 'Enviar recomendação'}
              </Text>
            </TouchableOpacity>
          </View>

          {recs.map((r) => (
            <View key={r.id} style={[styles.card, CARD_SHADOW]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  {r.isFavorite ? '★ ' : ''}
                  {r.title}
                </Text>
                <Text style={styles.pill}>{r.customTypeLabel || r.type}</Text>
              </View>
              {r.description ? <Text style={styles.smallText}>{r.description}</Text> : null}
              {r.url ? (
                <TouchableOpacity onPress={() => Linking.openURL(r.url!)} style={{ marginTop: 4 }}>
                  <Text style={[styles.smallText, { color: COLORS.primary, fontWeight: '700' }]}>
                    Abrir link ↗
                  </Text>
                </TouchableOpacity>
              ) : null}
              {r.patientNote ? (
                <Text
                  style={[
                    styles.smallText,
                    { fontStyle: 'italic', marginTop: 6, color: COLORS.primary },
                  ]}
                >
                  Insight do paciente: “{r.patientNote}”
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      )}

      {/* 4. ACOLHIMENTO INICIAL */}
      {subTab === 'intake' && (
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Respostas de Acolhimento Inicial</Text>
          {!intake ? (
            <Text style={styles.smallText}>
              {selectedPatient.name} ainda não respondeu ao questionário de chegada.
            </Text>
          ) : (
            <View style={{ gap: 8, marginTop: 8 }}>
              <Text style={styles.smallText}>
                Respondido em {formatShortDate(intake.submittedAt)}
              </Text>
              {intake.blocksSnapshot.map((b) => {
                const ans = formatBlockAnswer(b, intake.customResponses?.[b.id]);
                if (!ans) return null;
                return (
                  <View key={b.id} style={styles.entryBox}>
                    <Text style={styles.checkInLabel}>{b.label}</Text>
                    <Text style={styles.smallText}>{ans}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* 5. PLANO DE CUIDADO (CRISE / APOIO) */}
      {subTab === 'crisis' && (
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Plano de Cuidado de {selectedPatient.name}</Text>
          <Text style={styles.smallText}>
            Fica acessível rapidamente na aba Apoio do aplicativo do paciente.
          </Text>
          <Text style={styles.label}>Sinais de alerta</Text>
          <TextInput
            style={[styles.input, { minHeight: 68 }]}
            multiline
            textAlignVertical="top"
            value={warningSigns}
            onChangeText={setWarningSigns}
            placeholder="Ex: Insônia por mais de 2 noites, aperto no peito..."
            placeholderTextColor={COLORS.subtle}
          />
          <Text style={styles.label}>Estratégias combinadas *</Text>
          <TextInput
            style={[styles.input, { minHeight: 96 }]}
            multiline
            textAlignVertical="top"
            value={copingStrategies}
            onChangeText={setCopingStrategies}
            placeholder="Ex: Respiração 4-7-8, caminhada de 10 minutos, anotar pensamentos..."
            placeholderTextColor={COLORS.subtle}
          />
          <Text style={styles.label}>Contatos de confiança / Rede de apoio</Text>
          <TextInput
            style={[styles.input, { minHeight: 68 }]}
            multiline
            textAlignVertical="top"
            value={trustedContacts}
            onChangeText={setTrustedContacts}
            placeholder="Ex: Irmã Marina (11) 99999-0000 • CVV 188"
            placeholderTextColor={COLORS.subtle}
          />
          <TouchableOpacity
            style={[styles.primaryBtn, savingCrisis && { opacity: 0.6 }]}
            disabled={savingCrisis}
            onPress={handleSaveCrisisPlan}
          >
            <Text style={styles.primaryBtnText}>
              {savingCrisis ? 'Salvando...' : 'Salvar Plano de Cuidado'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 6. COMBINADOS & SESSÕES DO PACIENTE */}
      {subTab === 'care' && (
        <View style={{ gap: 12 }}>
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.cardTitle}>Combinados de {selectedPatient.name}</Text>
            <Text style={styles.smallText}>
              Deixe em branco para usar o valor padrão do seu perfil.
            </Text>
            <Text style={styles.label}>Valor da sessão (R$)</Text>
            <TextInput
              style={styles.input}
              value={priceInput}
              onChangeText={setPriceInput}
              placeholder="Ex: 150,00"
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Duração (min)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={durInput}
                  onChangeText={setDurInput}
                  placeholder="50"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Cancelamento (h)</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={cancelInput}
                  onChangeText={setCancelInput}
                  placeholder="24"
                />
              </View>
            </View>
            <Text style={styles.label}>Observações do combinado</Text>
            <TextInput
              style={styles.input}
              value={notesInput}
              onChangeText={setNotesInput}
              placeholder="Ex: Valor social, quinzenal..."
            />
            <TouchableOpacity
              style={[styles.primaryBtn, savingCare && { opacity: 0.6 }]}
              disabled={savingCare}
              onPress={handleSaveCareSettings}
            >
              <Text style={styles.primaryBtnText}>
                {savingCare ? 'Salvando...' : 'Salvar combinados'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.sectionLabel}>
              Sessões de {selectedPatient.name.split(' ')[0]} ({patientSessions.length})
            </Text>
            {patientSessions.length === 0 ? (
              <Text style={styles.smallText}>Nenhuma sessão registrada ainda.</Text>
            ) : (
              patientSessions.slice(0, 8).map((s) => (
                <View key={s.id} style={[styles.entryBox, { marginTop: 8 }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.entryDate}>{formatDateTime(s.startsAt)}</Text>
                    <Text style={styles.pill}>{AGENDA_STATUS_LABELS[s.status] || s.status}</Text>
                  </View>
                  <Text style={styles.smallText}>
                    {formatBRL(s.priceCents)} • {s.durationMinutes} min •{' '}
                    {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                    {s.status !== 'COMPLETED' && !s.status.startsWith('CANCELLED') && (
                      <TouchableOpacity
                        style={styles.softBtn}
                        onPress={() => handleCompleteFromCare(s.id)}
                      >
                        <Text style={styles.softBtnText}>Concluir & Pago</Text>
                      </TouchableOpacity>
                    )}
                    {!s.receipt && !s.status.startsWith('CANCELLED') && (
                      <TouchableOpacity
                        style={styles.smallOutlineBtn}
                        onPress={() => {
                          openReceiptForm(s);
                          setSubTab('docs');
                        }}
                      >
                        <Text style={styles.smallOutlineBtnText}>Emitir recibo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              ))
            )}
          </View>
        </View>
      )}

      {/* 7. CONTRATOS & RECIBOS DO PACIENTE */}
      {subTab === 'docs' && (
        <View style={{ gap: 12 }}>
          {/* Contratos */}
          <View style={[styles.card, CARD_SHADOW]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Contratos ({contracts.length})</Text>
              <TouchableOpacity
                style={styles.smallOutlineBtn}
                onPress={() => setContractFormOpen((v) => !v)}
              >
                <Text style={styles.smallOutlineBtnText}>
                  {contractFormOpen ? 'Fechar' : '+ Novo contrato'}
                </Text>
              </TouchableOpacity>
            </View>

            {contractFormOpen && (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.label}>Título do contrato</Text>
                <TextInput
                  style={styles.input}
                  value={contractTitle}
                  onChangeText={setContractTitle}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Valor (R$)</Text>
                    <TextInput
                      style={styles.input}
                      value={contractFeeInput}
                      onChangeText={setContractFeeInput}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Aviso cancel. (h)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={contractCancelInput}
                      onChangeText={setContractCancelInput}
                    />
                  </View>
                </View>
                <Text style={styles.label}>Termos</Text>
                <TextInput
                  style={[styles.input, { minHeight: 110 }]}
                  multiline
                  textAlignVertical="top"
                  value={contractTerms}
                  onChangeText={setContractTerms}
                />
                <TouchableOpacity
                  style={[styles.primaryBtn, sendingContract && { opacity: 0.6 }]}
                  disabled={sendingContract}
                  onPress={handleSendContract}
                >
                  <Text style={styles.primaryBtnText}>
                    {sendingContract ? 'Enviando...' : 'Enviar para aceite do paciente'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {contracts.length === 0 ? (
              <Text style={[styles.smallText, { marginTop: 8 }]}>
                Nenhum contrato enviado ainda para {selectedPatient.name.split(' ')[0]}.
              </Text>
            ) : (
              contracts.map((c) => (
                <View key={c.id} style={[styles.entryBox, { marginTop: 8 }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.entryDate, { flex: 1 }]}>{c.title}</Text>
                    <Text
                      style={[
                        styles.pill,
                        c.acceptedAt
                          ? { backgroundColor: COLORS.successSoft, color: COLORS.success }
                          : { backgroundColor: COLORS.accentSoft, color: '#9A5F17' },
                      ]}
                    >
                      {c.acceptedAt ? 'Aceito' : 'Pendente'}
                    </Text>
                  </View>
                  <Text style={styles.smallText}>
                    {formatBRL(c.sessionFeeCents)} • Aviso {c.cancellationNoticeHours}h
                    {c.acceptedAt ? ` • Aceito em ${formatShortDate(c.acceptedAt)}` : ''}
                  </Text>
                </View>
              ))
            )}
          </View>

          {/* Emitir Recibo PDF */}
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.cardTitle}>Emitir Recibo Fiscal</Text>
            {sessionsWithoutReceipt.length === 0 ? (
              <Text style={styles.smallText}>
                Todas as sessões ativas deste paciente já possuem recibo emitido.
              </Text>
            ) : (
              <View style={{ gap: 8, marginTop: 8 }}>
                <Text style={styles.smallText}>Toque em uma sessão para emitir o recibo:</Text>
                {sessionsWithoutReceipt.map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={[
                      styles.entryBox,
                      receiptSessionId === s.id && { borderColor: COLORS.primary, borderWidth: 1.5 },
                    ]}
                    onPress={() => openReceiptForm(s)}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.entryDate}>{formatDateTime(s.startsAt)}</Text>
                      <Text style={styles.pill}>{formatBRL(s.priceCents)}</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {receiptSessionId && (
              <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.borderSoft }}>
                <Text style={styles.label}>Nome do pagador</Text>
                <TextInput style={styles.input} value={payerName} onChangeText={setPayerName} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>CPF pagador (11 díg.)</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="numeric"
                      value={payerCpf}
                      onChangeText={setPayerCpf}
                      placeholder="Opcional"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.label}>Valor (R$)</Text>
                    <TextInput
                      style={styles.input}
                      value={receiptAmountInput}
                      onChangeText={setReceiptAmountInput}
                    />
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  {(
                    [
                      { id: 'PF_RECEITA_SAUDE', label: 'Autônomo (CPF)' },
                      { id: 'PJ_NFSE', label: 'Clínica (CNPJ)' },
                    ] as const
                  ).map((r) => (
                    <TouchableOpacity
                      key={r.id}
                      style={[
                        styles.filterChip,
                        { flex: 1, alignItems: 'center' },
                        receiptTaxRegime === r.id && styles.filterChipActive,
                      ]}
                      onPress={() => setReceiptTaxRegime(r.id)}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          receiptTaxRegime === r.id && { color: COLORS.white },
                        ]}
                      >
                        {r.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Descrição do serviço</Text>
                <TextInput style={styles.input} value={receiptDesc} onChangeText={setReceiptDesc} />
                <TouchableOpacity
                  style={[styles.primaryBtn, issuingReceipt && { opacity: 0.6 }]}
                  disabled={issuingReceipt}
                  onPress={handleIssueReceipt}
                >
                  <Text style={styles.primaryBtnText}>
                    {issuingReceipt ? 'Emitindo...' : 'Confirmar emissão do recibo'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Recibos emitidos para este paciente */}
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.cardTitle}>Recibos Emitidos ({patientReceipts.length})</Text>
            {patientReceipts.length === 0 ? (
              <Text style={styles.smallText}>Nenhum recibo emitido ainda para este paciente.</Text>
            ) : (
              patientReceipts.map((r) => (
                <View key={r.id} style={[styles.entryBox, { marginTop: 8 }]}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.entryDate}>{r.receiptNumber}</Text>
                      <Text style={styles.smallText}>
                        {formatBRL(r.amountCents)} • {r.payerName} • {formatShortDate(r.issuedAt)}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.smallPrimaryBtn}
                      onPress={() =>
                        downloadAndShareAuthenticatedFile(
                          `/clinical/receipts/${r.id}/pdf`,
                          `${r.receiptNumber}.pdf`,
                          'application/pdf',
                        ).catch((err) =>
                          Alert.alert('PDF', err instanceof Error ? err.message : 'Falha ao abrir PDF.'),
                        )
                      }
                    >
                      <Text style={styles.smallPrimaryBtnText}>PDF</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
  },
  emptyCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    padding: 20,
    alignItems: 'center',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  smallText: { fontSize: 12, color: COLORS.muted, lineHeight: 18, marginTop: 2 },
  pill: {
    backgroundColor: COLORS.sageSoft,
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  warnBadge: {
    backgroundColor: COLORS.accentSoft,
    color: '#9A5F17',
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
    overflow: 'hidden',
  },
  blockItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
  },
  blockTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  dangerOutlineBtn: {
    borderWidth: 1,
    borderColor: '#E5B4B4',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  dangerOutlineText: { fontSize: 11, fontWeight: '700', color: COLORS.danger },
  checkInBox: { marginTop: 8, backgroundColor: COLORS.sageSoft, borderRadius: 10, padding: 10 },
  checkInLabel: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  smallPrimaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallPrimaryBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  smallOutlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  smallOutlineBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  softBtn: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  softBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.text },
  filterChip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterChipText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  sortPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.bgSoft,
  },
  sortPillActive: {
    backgroundColor: COLORS.sageSoft,
  },
  sortPillText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  patientRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  nextSessionText: { fontSize: 11, fontWeight: '700', color: COLORS.primary, marginTop: 2 },
  backBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  backBarText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  kpiMini: {
    flex: 1,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
  },
  kpiLabel: { fontSize: 10, color: COLORS.muted },
  kpiVal: { fontSize: 18, fontWeight: '800', color: COLORS.primary, marginTop: 2 },
  moodBarsWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  moodBarCol: { flex: 1, alignItems: 'center', gap: 3 },
  moodBarVal: { fontSize: 10, fontWeight: '700', color: COLORS.primary },
  moodBarTrack: {
    width: '75%',
    height: 54,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  moodBarFill: { width: '100%', backgroundColor: COLORS.primary, borderRadius: 6 },
  moodBarDate: { fontSize: 9, color: COLORS.subtle },
  tplChip: {
    backgroundColor: COLORS.sageSoft,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tplChipText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  input: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    marginBottom: 8,
  },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 6, marginBottom: 4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 6,
  },
  entriesWrap: { marginTop: 10, gap: 6 },
  entryBox: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 10,
  },
  entryDate: { fontSize: 11, fontWeight: '700', color: COLORS.text, marginBottom: 2 },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 36, 32, 0.45)',
    justifyContent: 'flex-end',
  },
  dialogBox: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 28,
  },
  nextHeroCard: {
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    padding: 16,
  },
  nextHeroKicker: { fontSize: 10, fontWeight: '800', color: COLORS.sageSoft, letterSpacing: 0.6 },
  nextHeroTime: { fontSize: 11, fontWeight: '700', color: COLORS.white },
  nextHeroName: { fontSize: 19, fontWeight: '800', color: COLORS.white, marginTop: 4 },
  nextHeroMeta: { fontSize: 12, color: COLORS.sageSoft, marginTop: 2 },
  nextHeroPauta: { fontSize: 12, color: COLORS.white, fontStyle: 'italic', marginTop: 6 },
  nextHeroBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.white,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  nextHeroBtnPrimaryText: { color: COLORS.primary, fontSize: 13, fontWeight: '800' },
  nextHeroBtnGhost: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  nextHeroBtnGhostText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  dayGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bgSoft,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
  },
  dayGroupTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
    textTransform: 'uppercase',
  },
  agendaRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
  },
  timeBadge: {
    backgroundColor: COLORS.sageSoft,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    alignItems: 'center',
  },
  timeBadgeMain: { fontSize: 12, fontWeight: '800', color: COLORS.primaryDark },
  timeBadgeSub: { fontSize: 10, fontWeight: '600', color: COLORS.muted },
  compactPauta: {
    marginTop: 6,
    fontSize: 12,
    color: COLORS.primary,
    backgroundColor: COLORS.sageSoft,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
});
