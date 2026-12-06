import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CARD_SHADOW, COLORS, toLocalDateKey } from '../theme';

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export interface MobileCalendarSession {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: string;
  counterpartName: string;
}

export function MobileSessionsCalendar({
  sessions,
  selectedDateKey,
  onSelectDateKey,
  activeWeekdays,
}: {
  sessions: MobileCalendarSession[];
  selectedDateKey: string;
  onSelectDateKey: (dateKey: string) => void;
  activeWeekdays?: number[];
}) {
  const initialDate = useMemo(() => {
    const parsed = new Date(`${selectedDateKey}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [selectedDateKey]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    const parsed = new Date(`${selectedDateKey}T12:00:00`);
    if (Number.isNaN(parsed.getTime())) return;
    setViewYear(parsed.getFullYear());
    setViewMonth(parsed.getMonth());
  }, [selectedDateKey]);

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, MobileCalendarSession[]>();
    for (const s of sessions) {
      const key = toLocalDateKey(new Date(s.startsAt));
      const existing = map.get(key) || [];
      existing.push(s);
      map.set(key, existing);
    }
    return map;
  }, [sessions]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = first.getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr: Array<{ date: Date | null; key: string }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      arr.push({ date: null, key: `blank-${i}` });
    }
    for (let d = 1; d <= totalDays; d += 1) {
      const date = new Date(viewYear, viewMonth, d);
      arr.push({ date, key: toLocalDateKey(date) });
    }
    while (arr.length % 7 !== 0) {
      arr.push({ date: null, key: `trail-${arr.length}` });
    }
    return arr;
  }, [viewYear, viewMonth]);

  const todayKey = toLocalDateKey(new Date());

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  return (
    <View style={[styles.card, CARD_SHADOW]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.monthTitle}>
            {MONTH_NAMES[viewMonth]} {viewYear}
          </Text>
          <Text style={styles.subHint}>Toque em um dia para ver sessões e horários</Text>
        </View>
        <View style={styles.navRow}>
          <TouchableOpacity
            style={styles.todayBtn}
            onPress={() => {
              const now = new Date();
              setViewYear(now.getFullYear());
              setViewMonth(now.getMonth());
              onSelectDateKey(toLocalDateKey(now));
            }}
          >
            <Text style={styles.todayText}>Hoje</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.arrowBtn} onPress={prevMonth}>
            <Ionicons name="chevron-back" size={16} color={COLORS.text} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.arrowBtn} onPress={nextMonth}>
            <Ionicons name="chevron-forward" size={16} color={COLORS.text} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS_SHORT.map((w) => (
          <Text key={w} style={styles.weekLabel}>
            {w}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell) => {
          if (!cell.date) {
            return <View key={cell.key} style={styles.blankCell} />;
          }
          const daySessions = sessionsByDay.get(cell.key) || [];
          const isSelected = cell.key === selectedDateKey;
          const isToday = cell.key === todayKey;
          const isWorkingDay = !activeWeekdays || activeWeekdays.includes(cell.date.getDay());

          return (
            <TouchableOpacity
              key={cell.key}
              style={[
                styles.dayCell,
                isWorkingDay ? styles.dayCellWork : styles.dayCellOff,
                isSelected && styles.dayCellSelected,
              ]}
              onPress={() => onSelectDateKey(cell.key)}
            >
              <View style={[styles.dayNumWrap, isToday && styles.dayNumToday]}>
                <Text
                  style={[
                    styles.dayNum,
                    !isWorkingDay && { color: COLORS.subtle },
                    isToday && { color: COLORS.white },
                  ]}
                >
                  {cell.date.getDate()}
                </Text>
              </View>
              {daySessions.length > 0 && (
                <View style={styles.dotsRow}>
                  {daySessions.slice(0, 3).map((s) => {
                    const color = s.status.startsWith('CANCELLED')
                      ? COLORS.danger
                      : s.status === 'COMPLETED'
                        ? COLORS.subtle
                        : COLORS.primary;
                    return <View key={s.id} style={[styles.dot, { backgroundColor: color }]} />;
                  })}
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.primary }]} />
          <Text style={styles.legendText}>Agendada</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.subtle }]} />
          <Text style={styles.legendText}>Concluída</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: COLORS.danger }]} />
          <Text style={styles.legendText}>Cancelada</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  monthTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  subHint: { fontSize: 11, color: COLORS.muted },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  todayBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: COLORS.bgSoft,
  },
  todayText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  arrowBtn: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 5,
    backgroundColor: COLORS.white,
  },
  weekRow: { flexDirection: 'row', marginBottom: 4 },
  weekLabel: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.muted,
    textTransform: 'uppercase',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  blankCell: { width: '14.285%', height: 46 },
  dayCell: {
    width: '14.285%',
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 3,
  },
  dayCellWork: { backgroundColor: 'transparent' },
  dayCellOff: { backgroundColor: '#FAF8F5' },
  dayCellSelected: {
    backgroundColor: COLORS.sageSoft,
    borderColor: COLORS.primary,
  },
  dayNumWrap: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayNumToday: { backgroundColor: COLORS.primary },
  dayNum: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  dotsRow: { flexDirection: 'row', gap: 2.5 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  legendRow: {
    flexDirection: 'row',
    gap: 14,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendText: { fontSize: 11, color: COLORS.muted },
});
