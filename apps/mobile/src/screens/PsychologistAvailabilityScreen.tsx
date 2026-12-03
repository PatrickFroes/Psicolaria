import React, { useEffect, useState } from 'react';
import {
  Alert,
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
import { mobileFetch } from '../lib/api';
import { CARD_SHADOW, COLORS, formatShortDate } from '../theme';
import { FullPsychologistProfile, WaitlistEntryItem } from '../types';

const WEEKDAYS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const PERIOD_LABELS: Record<string, string> = {
  MORNING: 'Manhã',
  AFTERNOON: 'Tarde',
  EVENING: 'Noite',
  ANY: 'Qualquer período',
};

interface DayGridItem {
  dayOfWeek: number;
  enabled: boolean;
  ranges: Array<{ startTime: string; endTime: string }>;
}

export function PsychologistAvailabilityScreen({
  profile,
  waitlist,
  refreshing,
  onReload,
}: {
  profile: FullPsychologistProfile | null;
  waitlist: WaitlistEntryItem[];
  refreshing: boolean;
  onReload: () => Promise<void>;
}) {
  const [grid, setGrid] = useState<DayGridItem[]>(
    [0, 1, 2, 3, 4, 5, 6].map((d) => ({
      dayOfWeek: d,
      enabled: d >= 1 && d <= 5,
      ranges: [{ startTime: '09:00', endTime: '18:00' }],
    })),
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    const byDay = new Map<number, Array<{ startTime: string; endTime: string }>>();
    for (const s of profile.availabilitySlots || []) {
      if (!s.isActive) continue;
      const list = byDay.get(s.dayOfWeek) || [];
      list.push({ startTime: s.startTime.slice(0, 5), endTime: s.endTime.slice(0, 5) });
      byDay.set(s.dayOfWeek, list);
    }
    setGrid(
      [0, 1, 2, 3, 4, 5, 6].map((d) => {
        const list = byDay.get(d) || [];
        return {
          dayOfWeek: d,
          enabled: list.length > 0,
          ranges: list.length > 0 ? list : [{ startTime: '09:00', endTime: '18:00' }],
        };
      }),
    );
  }, [profile]);

  function addRange(dayOfWeek: number) {
    setGrid((prev) =>
      prev.map((d) =>
        d.dayOfWeek === dayOfWeek
          ? { ...d, enabled: true, ranges: [...d.ranges, { startTime: '14:00', endTime: '18:00' }] }
          : d,
      ),
    );
  }

  function removeRange(dayOfWeek: number, idx: number) {
    setGrid((prev) =>
      prev.map((d) => {
        if (d.dayOfWeek !== dayOfWeek) return d;
        const next = d.ranges.filter((_, i) => i !== idx);
        return {
          ...d,
          ranges: next.length > 0 ? next : [{ startTime: '09:00', endTime: '18:00' }],
          enabled: next.length > 0 ? d.enabled : false,
        };
      }),
    );
  }

  function updateRange(dayOfWeek: number, idx: number, field: 'startTime' | 'endTime', val: string) {
    setGrid((prev) =>
      prev.map((d) =>
        d.dayOfWeek === dayOfWeek
          ? {
              ...d,
              ranges: d.ranges.map((r, i) => (i === idx ? { ...r, [field]: val } : r)),
            }
          : d,
      ),
    );
  }

  async function handleSave() {
    setSaving(true);
    try {
      const slots: Array<{ dayOfWeek: number; startTime: string; endTime: string; isActive: boolean }> = [];
      for (const day of grid) {
        if (!day.enabled) continue;
        for (const range of day.ranges) {
          const start = range.startTime.trim().slice(0, 5);
          const end = range.endTime.trim().slice(0, 5);
          if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
            throw new Error(`Use o formato HH:MM em ${WEEKDAYS[day.dayOfWeek]}.`);
          }
          if (start >= end) {
            throw new Error(
              `Em ${WEEKDAYS[day.dayOfWeek]}, o início (${start}) deve ser anterior ao fim (${end}).`,
            );
          }
          slots.push({ dayOfWeek: day.dayOfWeek, startTime: start, endTime: end, isActive: true });
        }
      }
      await mobileFetch('/scheduling/availability', {
        method: 'PUT',
        body: JSON.stringify({ slots }),
      });
      Alert.alert(
        'Grade salva!',
        `${slots.length} faixa(s) ativa(s) já estão disponíveis para seus pacientes.`,
      );
      await onReload();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Verifique os horários.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onReload} />}
      showsVerticalScrollIndicator={false}
    >
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Grade Semanal Recorrente</Text>
        <Text style={styles.smallText}>
          Você pode adicionar múltiplas faixas no mesmo dia (ex: manhã e tarde).
        </Text>

        <View style={{ gap: 10, marginTop: 12 }}>
          {grid.map((day) => (
            <View key={day.dayOfWeek} style={styles.dayBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.dayName}>{WEEKDAYS[day.dayOfWeek]}</Text>
                <Switch
                  value={day.enabled}
                  trackColor={{ true: COLORS.primary }}
                  onValueChange={(v) =>
                    setGrid((prev) =>
                      prev.map((d) => (d.dayOfWeek === day.dayOfWeek ? { ...d, enabled: v } : d)),
                    )
                  }
                />
              </View>

              {day.enabled && (
                <View style={{ gap: 6, marginTop: 8 }}>
                  {day.ranges.map((range, idx) => (
                    <View key={idx} style={styles.rangeRow}>
                      <TextInput
                        style={styles.timeInput}
                        value={range.startTime}
                        onChangeText={(v) => updateRange(day.dayOfWeek, idx, 'startTime', v)}
                        placeholder="09:00"
                      />
                      <Text style={styles.smallText}>até</Text>
                      <TextInput
                        style={styles.timeInput}
                        value={range.endTime}
                        onChangeText={(v) => updateRange(day.dayOfWeek, idx, 'endTime', v)}
                        placeholder="18:00"
                      />
                      {day.ranges.length > 1 && (
                        <TouchableOpacity
                          onPress={() => removeRange(day.dayOfWeek, idx)}
                          style={{ padding: 4 }}
                        >
                          <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}
                  <TouchableOpacity
                    style={styles.addRangeBtn}
                    onPress={() => addRange(day.dayOfWeek)}
                  >
                    <Ionicons name="add" size={14} color={COLORS.primary} />
                    <Text style={styles.addRangeText}>Adicionar outra faixa</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={[styles.primaryBtn, saving && { opacity: 0.6 }]}
          disabled={saving}
          onPress={handleSave}
        >
          <Text style={styles.primaryBtnText}>
            {saving ? 'Salvando grade...' : 'Salvar horários de atendimento'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Lista de Espera */}
      <View style={[styles.card, CARD_SHADOW]}>
        <Text style={styles.cardTitle}>Lista de Espera ({waitlist.length})</Text>
        <Text style={styles.smallText}>
          Interessados que deixaram preferência de dia e período no seu perfil.
        </Text>
        {waitlist.length === 0 ? (
          <View style={[styles.emptyCard, { marginTop: 10 }]}>
            <Text style={styles.smallText}>Nenhum paciente na lista de espera no momento.</Text>
          </View>
        ) : (
          <View style={{ gap: 8, marginTop: 10 }}>
            {waitlist.map((w) => (
              <View key={w.id} style={styles.waitItem}>
                <View style={styles.rowBetween}>
                  <Text style={styles.dayName}>{w.patientName}</Text>
                  <Text style={styles.pill}>{PERIOD_LABELS[w.preferredPeriod] || w.preferredPeriod}</Text>
                </View>
                <Text style={styles.smallText}>
                  Dias: {(w.preferredDays || []).map((d) => WEEKDAYS[d]?.slice(0, 3)).join(', ')} •{' '}
                  {formatShortDate(w.createdAt)}
                </Text>
                {w.note ? <Text style={[styles.smallText, { fontStyle: 'italic' }]}>“{w.note}”</Text> : null}
              </View>
            ))}
          </View>
        )}
      </View>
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
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    padding: 16,
    alignItems: 'center',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  smallText: { fontSize: 12, color: COLORS.muted, lineHeight: 18, marginTop: 2 },
  dayBox: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 12,
  },
  dayName: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  rangeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeInput: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: COLORS.text,
    textAlign: 'center',
  },
  addRangeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  addRangeText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  waitItem: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 12,
  },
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
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 14,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
});
