import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mobileFetch } from '../lib/api';
import { COLORS, formatBRL, toLocalDateKey } from '../theme';
import { PsychologistSummary } from '../types';

interface AvailableSlot {
  startsAt: string;
  endsAt: string;
  label: string;
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function MobileBookingModal({
  visible,
  psychologist,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  psychologist: PsychologistSummary | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [step, setStep] = useState<'PICK' | 'CONFIRM'>('PICK');
  const [modality, setModality] = useState<'ONLINE' | 'IN_PERSON'>('ONLINE');
  const [sessionType, setSessionType] = useState<'REGULAR' | 'WELCOME_15MIN'>('REGULAR');
  const [weeks, setWeeks] = useState<1 | 4>(1);
  const [selectedDateKey, setSelectedDateKey] = useState<string>('');
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeWeekdays = useMemo(() => {
    if (!psychologist) return [];
    return Array.from(new Set((psychologist.availabilitySlots || []).map((s) => s.dayOfWeek)));
  }, [psychologist]);

  const candidateDays = useMemo(() => {
    const out: Array<{ key: string; weekday: string; dayNum: string; monthShort: string }> = [];
    const base = new Date();
    base.setHours(12, 0, 0, 0);
    for (let i = 0; i < 28 && out.length < 14; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      if (activeWeekdays.length === 0 || activeWeekdays.includes(d.getDay())) {
        out.push({
          key: toLocalDateKey(d),
          weekday: WEEKDAY_SHORT[d.getDay()],
          dayNum: String(d.getDate()).padStart(2, '0'),
          monthShort: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''),
        });
      }
    }
    return out;
  }, [activeWeekdays]);

  useEffect(() => {
    if (!visible || !psychologist) return;
    setStep('PICK');
    setSessionType('REGULAR');
    setWeeks(1);
    setSelectedSlot(null);
    const defaultMod = psychologist.modalities.includes('ONLINE')
      ? 'ONLINE'
      : psychologist.modalities[0] || 'ONLINE';
    setModality(defaultMod);
    if (candidateDays.length > 0) {
      setSelectedDateKey(candidateDays[0].key);
    }
  }, [visible, psychologist, candidateDays]);

  useEffect(() => {
    if (!visible || !psychologist || !selectedDateKey) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedSlot(null);
    const durQuery =
      sessionType === 'REGULAR' && psychologist.sessionDurationMinutes
        ? `&durationMinutes=${psychologist.sessionDurationMinutes}`
        : '';
    mobileFetch<{ slots: AvailableSlot[] }>(
      `/scheduling/psychologists/${psychologist.id}/available-slots?date=${selectedDateKey}&sessionType=${sessionType}${durQuery}`,
    )
      .then((res) => {
        if (!cancelled) setSlots(res.slots || []);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, psychologist, selectedDateKey, sessionType]);

  if (!psychologist) return null;

  const effectivePriceCents =
    sessionType === 'WELCOME_15MIN'
      ? psychologist.welcomeSessionPriceCents
      : psychologist.sessionPriceCents;
  const effectiveDuration =
    sessionType === 'WELCOME_15MIN' ? 15 : psychologist.sessionDurationMinutes;
  const cityState = [psychologist.city, psychologist.state].filter(Boolean).join('/');

  async function handleConfirm() {
    if (!psychologist || !selectedSlot) return;
    setSubmitting(true);
    try {
      await mobileFetch('/scheduling/sessions', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: psychologist.id,
          startsAt: selectedSlot.startsAt,
          modality,
          sessionType,
          recurringWeeks: sessionType === 'WELCOME_15MIN' ? 1 : weeks,
        }),
      });
      Alert.alert(
        'Sessão confirmada!',
        `Agendado com ${psychologist.name} para ${new Date(selectedSlot.startsAt).toLocaleString('pt-BR')}.`,
      );
      onSuccess();
      onClose();
    } catch (err) {
      setStep('PICK');
      Alert.alert('Não foi possível agendar', err instanceof Error ? err.message : 'Tente outro horário.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>
                {step === 'CONFIRM' ? 'Confirmar agendamento' : `Agendar com ${psychologist.name}`}
              </Text>
              <Text style={styles.sheetSub}>
                CRP {psychologist.crpNumber || 'Verificado'} • {formatBRL(effectivePriceCents)}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            {step === 'PICK' ? (
              <View style={{ gap: 14 }}>
                {/* Modalidade */}
                {psychologist.modalities.length > 1 && (
                  <View>
                    <Text style={styles.label}>Modalidade</Text>
                    <View style={styles.segmentRow}>
                      <TouchableOpacity
                        style={[styles.segmentBtn, modality === 'ONLINE' && styles.segmentActive]}
                        onPress={() => setModality('ONLINE')}
                      >
                        <Ionicons
                          name="videocam-outline"
                          size={15}
                          color={modality === 'ONLINE' ? COLORS.white : COLORS.text}
                        />
                        <Text
                          style={[
                            styles.segmentText,
                            modality === 'ONLINE' && { color: COLORS.white },
                          ]}
                        >
                          Online (Meet)
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.segmentBtn, modality === 'IN_PERSON' && styles.segmentActive]}
                        onPress={() => setModality('IN_PERSON')}
                      >
                        <Ionicons
                          name="location-outline"
                          size={15}
                          color={modality === 'IN_PERSON' ? COLORS.white : COLORS.text}
                        />
                        <Text
                          style={[
                            styles.segmentText,
                            modality === 'IN_PERSON' && { color: COLORS.white },
                          ]}
                        >
                          Presencial
                        </Text>
                      </TouchableOpacity>
                    </View>
                    {modality === 'IN_PERSON' && (psychologist.clinicAddress || cityState) ? (
                      <Text style={styles.addressHint}>
                        Local: {psychologist.clinicAddress || cityState}
                      </Text>
                    ) : null}
                  </View>
                )}

                {/* Tipo de sessão */}
                {psychologist.offersWelcomeSession && (
                  <View>
                    <Text style={styles.label}>Tipo de encontro</Text>
                    <View style={styles.segmentRow}>
                      <TouchableOpacity
                        style={[
                          styles.segmentBtn,
                          sessionType === 'REGULAR' && styles.segmentActive,
                        ]}
                        onPress={() => setSessionType('REGULAR')}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            sessionType === 'REGULAR' && { color: COLORS.white },
                          ]}
                        >
                          Regular ({psychologist.sessionDurationMinutes} min)
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.segmentBtn,
                          sessionType === 'WELCOME_15MIN' && styles.segmentActive,
                        ]}
                        onPress={() => setSessionType('WELCOME_15MIN')}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            sessionType === 'WELCOME_15MIN' && { color: COLORS.white },
                          ]}
                        >
                          Acolhimento 15m
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Frequência */}
                {sessionType === 'REGULAR' && (
                  <View style={styles.segmentRow}>
                    <TouchableOpacity
                      style={[styles.segmentBtn, weeks === 1 && styles.segmentActive]}
                      onPress={() => setWeeks(1)}
                    >
                      <Text style={[styles.segmentText, weeks === 1 && { color: COLORS.white }]}>
                        1 sessão
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.segmentBtn, weeks === 4 && styles.segmentActive]}
                      onPress={() => setWeeks(4)}
                    >
                      <Text style={[styles.segmentText, weeks === 4 && { color: COLORS.white }]}>
                        Fixo (4 semanas)
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                {/* Datas disponíveis */}
                <View>
                  <Text style={styles.label}>Escolha o dia</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                  >
                    {candidateDays.map((d) => {
                      const active = selectedDateKey === d.key;
                      return (
                        <TouchableOpacity
                          key={d.key}
                          style={[styles.dayCard, active && styles.dayCardActive]}
                          onPress={() => setSelectedDateKey(d.key)}
                        >
                          <Text style={[styles.dayWeek, active && { color: COLORS.sageSoft }]}>
                            {d.weekday}
                          </Text>
                          <Text style={[styles.dayNum, active && { color: COLORS.white }]}>
                            {d.dayNum}
                          </Text>
                          <Text style={[styles.dayMonth, active && { color: COLORS.sageSoft }]}>
                            {d.monthShort}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Horários livres */}
                <View>
                  <Text style={styles.label}>Horários livres</Text>
                  {loadingSlots ? (
                    <ActivityIndicator color={COLORS.primary} style={{ marginVertical: 16 }} />
                  ) : slots.length === 0 ? (
                    <Text style={styles.emptyText}>
                      Nenhum horário livre neste dia. Experimente outra data acima.
                    </Text>
                  ) : (
                    <View style={styles.slotsWrap}>
                      {slots.map((slot) => {
                        const active = selectedSlot?.startsAt === slot.startsAt;
                        return (
                          <TouchableOpacity
                            key={slot.startsAt}
                            style={[styles.slotChip, active && styles.slotChipActive]}
                            onPress={() => setSelectedSlot(slot)}
                          >
                            <Text style={[styles.slotText, active && { color: COLORS.white }]}>
                              {slot.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>

                <TouchableOpacity
                  style={[styles.primaryBtn, !selectedSlot && styles.btnDisabled]}
                  disabled={!selectedSlot}
                  onPress={() => setStep('CONFIRM')}
                >
                  <Text style={styles.primaryBtnText}>
                    {selectedSlot
                      ? `Revisar horário (${selectedSlot.label}) →`
                      : 'Selecione um horário'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={{ gap: 14 }}>
                <View style={styles.summaryBox}>
                  <Text style={styles.summaryRow}>
                    <Text style={styles.summaryKey}>Profissional: </Text>
                    {psychologist.name}
                  </Text>
                  <Text style={styles.summaryRow}>
                    <Text style={styles.summaryKey}>Data e hora: </Text>
                    {selectedSlot
                      ? new Date(selectedSlot.startsAt).toLocaleString('pt-BR', {
                          weekday: 'long',
                          day: '2-digit',
                          month: 'long',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </Text>
                  <Text style={styles.summaryRow}>
                    <Text style={styles.summaryKey}>Modalidade: </Text>
                    {modality === 'IN_PERSON'
                      ? `Presencial — ${psychologist.clinicAddress || cityState || 'Consultório'}`
                      : 'Online (Google Meet)'}
                  </Text>
                  <Text style={styles.summaryRow}>
                    <Text style={styles.summaryKey}>Duração: </Text>
                    {effectiveDuration} minutos
                    {sessionType === 'REGULAR' && weeks > 1 ? ` (${weeks} semanas fixas)` : ''}
                  </Text>
                  <Text style={styles.summaryRow}>
                    <Text style={styles.summaryKey}>Valor por sessão: </Text>
                    {effectivePriceCents === 0 ? 'Gratuito' : formatBRL(effectivePriceCents)}
                  </Text>
                  <Text style={styles.policyNote}>
                    Cancelamento ou remarcação sem cobrança com antecedência mínima de{' '}
                    {psychologist.cancellationPolicyHours ?? 24} horas.
                  </Text>
                </View>

                <View style={styles.confirmActions}>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    disabled={submitting}
                    onPress={() => setStep('PICK')}
                  >
                    <Text style={styles.secondaryBtnText}>← Alterar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
                    disabled={submitting}
                    onPress={handleConfirm}
                  >
                    <Text style={styles.primaryBtnText}>
                      {submitting ? 'Confirmando...' : 'Confirmar agendamento'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 36, 32, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    maxHeight: '88%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
    marginBottom: 14,
  },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  sheetSub: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  closeBtn: { padding: 6 },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 6 },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingVertical: 11,
  },
  segmentActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  segmentText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  addressHint: { fontSize: 11, color: COLORS.muted, marginTop: 6 },
  dayCard: {
    width: 60,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dayCardActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  dayWeek: { fontSize: 10, fontWeight: '700', color: COLORS.muted },
  dayNum: { fontSize: 17, fontWeight: '800', color: COLORS.text, marginVertical: 2 },
  dayMonth: { fontSize: 10, color: COLORS.muted },
  slotsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slotChip: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  slotChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  slotText: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  emptyText: { fontSize: 12, color: COLORS.muted, textAlign: 'center', paddingVertical: 14 },
  summaryBox: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 8,
  },
  summaryRow: { fontSize: 13, color: COLORS.text, lineHeight: 19 },
  summaryKey: { fontWeight: '700', color: COLORS.primary },
  policyNote: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  confirmActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  btnDisabled: { opacity: 0.45 },
});
