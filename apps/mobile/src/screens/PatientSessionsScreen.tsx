import React, { useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { MobileBookingModal } from '../components/MobileBookingModal';
import { MobileSessionsCalendar } from '../components/MobileSessionsCalendar';
import { downloadAndShareAuthenticatedFile, mobileFetch } from '../lib/api';
import {
  CARD_SHADOW,
  COLORS,
  formatBRL,
  formatDateTime,
  toLocalDateKey,
} from '../theme';
import { LinkedPsychologistItem, PsychologistSummary, SessionItem } from '../types';

const PATIENT_MOBILE_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Concluída',
  CANCELLED_BY_PATIENT: 'Cancelada por você',
  CANCELLED_BY_PSYCHOLOGIST: 'Cancelada pelo psicólogo',
  NO_SHOW: 'Falta',
};

export function PatientSessionsScreen({
  sessions,
  linkedPsychologists,
  googleCalendarConnected,
  refreshing,
  onRefresh,
  onExplore,
}: {
  sessions: SessionItem[];
  linkedPsychologists: LinkedPsychologistItem[];
  googleCalendarConnected: boolean;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onExplore: () => void;
}) {
  const [viewMode, setViewMode] = useState<'calendar' | 'list'>('calendar');
  const [selectedCalDate, setSelectedCalDate] = useState(() => {
    const next = sessions.find((s) => s.status === 'SCHEDULED' || s.status === 'CONFIRMED');
    return next ? toLocalDateKey(new Date(next.startsAt)) : toLocalDateKey(new Date());
  });

  const [inviteCode, setInviteCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  // Agendamento rápido com psicólogo vinculado
  const [bookingPsi, setBookingPsi] = useState<PsychologistSummary | null>(null);

  // Pauta pré-sessão
  const [checkInSession, setCheckInSession] = useState<SessionItem | null>(null);
  const [checkInMood, setCheckInMood] = useState(3);
  const [checkInTopics, setCheckInTopics] = useState('');
  const [checkInHighlight, setCheckInHighlight] = useState('');
  const [savingCheckIn, setSavingCheckIn] = useState(false);

  const daySessions = useMemo(
    () => sessions.filter((s) => toLocalDateKey(new Date(s.startsAt)) === selectedCalDate),
    [sessions, selectedCalDate],
  );

  async function handleConnectCalendar() {
    try {
      const res = await mobileFetch<{ url: string }>(
        '/integrations/google-calendar/connect-url?client=MOBILE',
      );
      await WebBrowser.openAuthSessionAsync(res.url, 'psicolaria://calendar/connected');
      await onRefresh();
    } catch (err) {
      Alert.alert(
        'Google Agenda',
        err instanceof Error
          ? err.message
          : 'A sincronização automática com o Google Agenda ainda não está ativa neste ambiente.',
      );
    }
  }

  async function handleRedeemInvite() {
    if (!inviteCode.trim()) return;
    setRedeeming(true);
    try {
      const res = await mobileFetch<{ psychologistName: string }>(
        '/profiles/patient/redeem-invite',
        {
          method: 'POST',
          body: JSON.stringify({ inviteCode: inviteCode.trim() }),
        },
      );
      setInviteCode('');
      Alert.alert('Vínculo criado!', `Você agora está vinculado(a) a ${res.psychologistName}.`);
      await onRefresh();
    } catch (err) {
      Alert.alert('Código inválido', err instanceof Error ? err.message : 'Verifique o código.');
    } finally {
      setRedeeming(false);
    }
  }

  async function handleDownloadIcs(session: SessionItem) {
    try {
      await downloadAndShareAuthenticatedFile(
        `/scheduling/sessions/${session.id}/ics`,
        `sessao-${session.id.slice(0, 6)}.ics`,
        'text/calendar',
      );
    } catch (err) {
      Alert.alert('.ICS', err instanceof Error ? err.message : 'Falha ao exportar convite.');
    }
  }

  async function handleSaveCheckIn() {
    if (!checkInSession || checkInTopics.trim().length < 2) return;
    setSavingCheckIn(true);
    try {
      await mobileFetch('/aftercare/pre-session-checkin', {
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
      Alert.alert('Pauta enviada!', 'Seu psicólogo já consegue ler sua pauta no Resumo Pré-Sessão.');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível enviar a pauta.');
    } finally {
      setSavingCheckIn(false);
    }
  }

  async function handleCancelSession(session: SessionItem) {
    Alert.alert(
      'Cancelar sessão?',
      `Deseja cancelar o encontro com ${session.psychologist.name} em ${formatDateTime(session.startsAt)}?`,
      [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Cancelar sessão',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileFetch(`/scheduling/sessions/${session.id}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ status: 'CANCELLED_BY_PATIENT' }),
              });
              await onRefresh();
            } catch (err) {
              Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao cancelar.');
            }
          },
        },
      ],
    );
  }

  const renderSessionCard = (s: SessionItem) => {
    const isUpcoming = s.status === 'SCHEDULED' || s.status === 'CONFIRMED';
    const isFuture = new Date(s.startsAt).getTime() > Date.now();
    return (
      <View key={s.id} style={[styles.card, CARD_SHADOW]}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>{s.psychologist.name}</Text>
          <Text style={styles.statusBadge}>{PATIENT_MOBILE_STATUS_LABELS[s.status] || s.status}</Text>
        </View>
        <Text style={styles.smallText}>
          {formatDateTime(s.startsAt)} • {s.durationMinutes} min •{' '}
          {s.modality === 'IN_PERSON' ? 'Presencial' : 'Online'}
        </Text>

        {s.preSessionCheckIn ? (
          <View style={styles.checkInBox}>
            <Text style={styles.checkInLabel}>
              Pauta enviada (Humor {s.preSessionCheckIn.moodScore}/5):
            </Text>
            <Text style={styles.smallText}>{s.preSessionCheckIn.topTopics}</Text>
          </View>
        ) : null}

        <View style={[styles.actionRow, { flexWrap: 'wrap' }]}>
          {isUpcoming && s.googleMeetUrl ? (
            <TouchableOpacity
              style={styles.smallPrimaryBtn}
              onPress={() => Linking.openURL(s.googleMeetUrl!)}
            >
              <Text style={styles.smallPrimaryBtnText}>Google Meet</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.smallOutlineBtn} onPress={() => handleDownloadIcs(s)}>
            <Text style={styles.smallOutlineBtnText}>.ICS</Text>
          </TouchableOpacity>
          {isUpcoming && (
            <>
              <TouchableOpacity
                style={styles.smallOutlineBtn}
                onPress={() => {
                  setCheckInSession(s);
                  setCheckInMood(s.preSessionCheckIn?.moodScore || 3);
                  setCheckInTopics(s.preSessionCheckIn?.topTopics || '');
                  setCheckInHighlight(s.preSessionCheckIn?.highlightOfWeek || '');
                }}
              >
                <Text style={styles.smallOutlineBtnText}>Pauta</Text>
              </TouchableOpacity>
              {isFuture && (
                <TouchableOpacity
                  style={styles.dangerMiniBtn}
                  onPress={() => handleCancelSession(s)}
                >
                  <Text style={styles.dangerMiniText}>Cancelar</Text>
                </TouchableOpacity>
              )}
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Toggle Visão Calendário / Lista + Novo agendamento */}
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <TouchableOpacity
            style={[styles.filterChip, viewMode === 'calendar' && styles.filterChipActive]}
            onPress={() => setViewMode('calendar')}
          >
            <Text style={[styles.filterChipText, viewMode === 'calendar' && { color: COLORS.white }]}>
              Calendário
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterChip, viewMode === 'list' && styles.filterChipActive]}
            onPress={() => setViewMode('list')}
          >
            <Text style={[styles.filterChipText, viewMode === 'list' && { color: COLORS.white }]}>
              Todas ({sessions.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.smallPrimaryBtn, { marginLeft: 'auto', paddingVertical: 7 }]}
            onPress={() => {
              if (linkedPsychologists[0]) setBookingPsi(linkedPsychologists[0].psychologist);
              else onExplore();
            }}
          >
            <Text style={styles.smallPrimaryBtnText}>+ Agendar</Text>
          </TouchableOpacity>
        </View>

        {viewMode === 'calendar' ? (
          <>
            <MobileSessionsCalendar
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

            <View style={{ gap: 10 }}>
              <Text style={styles.sectionHeading}>
                Sessões em {selectedCalDate.split('-').reverse().join('/')}
              </Text>
              {daySessions.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.smallText}>Nenhuma sessão agendada neste dia.</Text>
                </View>
              ) : (
                daySessions.map((s) => renderSessionCard(s))
              )}
            </View>
          </>
        ) : sessions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.smallText}>
              Você ainda não tem sessões marcadas. Explore psicólogos na aba Explorar!
            </Text>
          </View>
        ) : (
          sessions.map((s) => renderSessionCard(s))
        )}

        {/* Psicólogos vinculados — agendar em 1 toque */}
        {linkedPsychologists.length > 0 && (
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.sectionLabel}>Seus psicólogos vinculados</Text>
            {linkedPsychologists.map((rel) => (
              <View key={rel.relationshipId} style={styles.linkedRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{rel.psychologist.name}</Text>
                  <Text style={styles.smallText}>
                    {formatBRL(rel.psychologist.sessionPriceCents)} •{' '}
                    {rel.psychologist.sessionDurationMinutes} min
                    {rel.billingNotes ? ` • ${rel.billingNotes}` : ''}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.smallPrimaryBtn}
                  onPress={() => setBookingPsi(rel.psychologist)}
                >
                  <Text style={styles.smallPrimaryBtnText}>Agendar</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}

        <TouchableOpacity style={styles.outlineBtn} onPress={handleConnectCalendar}>
          <Text style={styles.outlineBtnText}>
            {googleCalendarConnected
              ? 'Google Agenda Conectado ✓'
              : 'Sincronizar com Google Agenda'}
          </Text>
        </TouchableOpacity>

        {/* Resgatar código de convite */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Código do seu psicólogo</Text>
          <Text style={styles.smallText}>
            Já faz terapia com um profissional na Psicolaria? Vincule-se diretamente:
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              autoCapitalize="characters"
              value={inviteCode}
              onChangeText={setInviteCode}
              placeholder="Ex: PSI-DRAANA"
              placeholderTextColor={COLORS.subtle}
            />
            <TouchableOpacity
              style={styles.smallPrimaryBtn}
              disabled={redeeming}
              onPress={handleRedeemInvite}
            >
              <Text style={styles.smallPrimaryBtnText}>{redeeming ? '...' : 'Vincular'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* MODAL: PAUTA PRÉ-SESSÃO */}
      <Modal
        visible={Boolean(checkInSession)}
        transparent
        animationType="slide"
        onRequestClose={() => setCheckInSession(null)}
      >
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogBox}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Pauta Pré-Sessão</Text>
              <TouchableOpacity onPress={() => setCheckInSession(null)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.label}>Humor da semana ({checkInMood}/5)</Text>
            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <TouchableOpacity
                  key={n}
                  style={[styles.moodPill, checkInMood === n && styles.moodPillActive]}
                  onPress={() => setCheckInMood(n)}
                >
                  <Text style={[styles.moodPillText, checkInMood === n && { color: COLORS.white }]}>
                    {n}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>O que você não quer esquecer de falar?</Text>
            <TextInput
              style={[styles.input, { minHeight: 80 }]}
              multiline
              textAlignVertical="top"
              value={checkInTopics}
              onChangeText={setCheckInTopics}
              placeholder="Principais temas desta semana..."
              placeholderTextColor={COLORS.subtle}
            />
            <Text style={styles.label}>Destaque da semana (opcional)</Text>
            <TextInput
              style={styles.input}
              value={checkInHighlight}
              onChangeText={setCheckInHighlight}
              placeholder="Uma conquista ou aprendizado..."
              placeholderTextColor={COLORS.subtle}
            />
            <TouchableOpacity
              style={[styles.primaryBtn, savingCheckIn && { opacity: 0.6 }]}
              disabled={savingCheckIn}
              onPress={handleSaveCheckIn}
            >
              <Text style={styles.primaryBtnText}>
                {savingCheckIn ? 'Enviando...' : 'Enviar pauta segura'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* MODAL: AGENDAR COM PSICÓLOGO VINCULADO */}
      <MobileBookingModal
        visible={Boolean(bookingPsi)}
        psychologist={bookingPsi}
        onClose={() => setBookingPsi(null)}
        onSuccess={onRefresh}
      />
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  filterChip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterChipText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primary,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  sectionHeading: { fontSize: 14, fontWeight: '800', color: COLORS.text },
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
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  statusBadge: {
    backgroundColor: COLORS.sageSoft,
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  smallText: { fontSize: 12, color: COLORS.muted, lineHeight: 18, marginTop: 2 },
  checkInBox: {
    marginTop: 10,
    backgroundColor: COLORS.sageSoft,
    borderRadius: 10,
    padding: 10,
  },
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
  dangerMiniBtn: {
    borderWidth: 1,
    borderColor: '#E5B4B4',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  dangerMiniText: { color: COLORS.danger, fontSize: 12, fontWeight: '700' },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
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
  moodPill: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodPillActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  moodPillText: { fontSize: 14, fontWeight: '800', color: COLORS.text },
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
});
