import React, { useMemo, useState } from 'react';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mobileFetch, shareTextFile } from '../lib/api';
import { CARD_SHADOW, COLORS, formatBRL, formatShortDate } from '../theme';
import { PsychologistPatientCard, SessionItem } from '../types';

const MOBILE_FINANCE_SESSION_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Concluída',
  CANCELLED_BY_PATIENT: 'Cancelada (paciente)',
  CANCELLED_BY_PSYCHOLOGIST: 'Cancelada (psicólogo)',
  NO_SHOW: 'Falta',
};

const MOBILE_FINANCE_PAYMENT_LABELS: Record<string, string> = {
  PAID_EXTERNALLY: 'Pago',
  PENDING: 'Pendente',
  NOT_APPLICABLE: 'Gratuito',
};

export function PsychologistFinanceScreen({
  sessions,
  patients,
  refreshing,
  onRefresh,
  onOpenPatient,
  onOpenPatientDocs,
}: {
  sessions: SessionItem[];
  patients: PsychologistPatientCard[];
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onOpenPatient?: (patientId: string) => void;
  onOpenPatientDocs: (patientId: string) => void;
}) {
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'PAID' | 'NO_RECEIPT'>('ALL');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const q = search.trim().toLowerCase();

  const scopedSessions = useMemo(
    () => (!q ? sessions : sessions.filter((s) => s.patient.name.toLowerCase().includes(q))),
    [sessions, q],
  );

  const metrics = useMemo(() => {
    const active = scopedSessions.filter((s) => !s.status.startsWith('CANCELLED'));
    const paidCents = active
      .filter((s) => s.paymentTrackingStatus === 'PAID_EXTERNALLY')
      .reduce((acc, s) => acc + s.priceCents, 0);
    const pendingCents = active
      .filter((s) => s.paymentTrackingStatus === 'PENDING')
      .reduce((acc, s) => acc + s.priceCents, 0);
    const completed = scopedSessions.filter((s) => s.status === 'COMPLETED').length;
    const noShow = scopedSessions.filter((s) => s.status === 'NO_SHOW').length;
    const attendance = completed + noShow > 0 ? Math.round((completed / (completed + noShow)) * 100) : 100;
    const receiptsCount = scopedSessions.filter((s) => Boolean(s.receipt)).length;
    const projectedCents = paidCents + pendingCents;
    const paidPct = projectedCents > 0 ? Math.round((paidCents / projectedCents) * 100) : 0;
    const avgAftercare =
      patients.length > 0
        ? Math.round(
            patients.reduce((acc, p) => acc + (p.aftercareStats?.completionRate || 0), 0) /
              patients.length,
          )
        : 0;
    return {
      paidCents,
      pendingCents,
      projectedCents,
      paidPct,
      attendance,
      avgAftercare,
      receiptsCount,
    };
  }, [scopedSessions, patients]);

  async function handleExportCsv() {
    try {
      const headers = [
        'Data_Sessao',
        'Paciente',
        'Status_Sessao',
        'Status_Pagamento',
        'Valor_BRL',
        'Numero_Recibo',
      ];
      const rows = sessions
        .filter((s) => !s.status.startsWith('CANCELLED'))
        .map((s) => [
          new Date(s.startsAt).toLocaleDateString('pt-BR'),
          `"${s.patient.name.replace(/"/g, '""')}"`,
          MOBILE_FINANCE_SESSION_LABELS[s.status] || s.status,
          MOBILE_FINANCE_PAYMENT_LABELS[s.paymentTrackingStatus] || s.paymentTrackingStatus,
          (s.priceCents / 100).toFixed(2).replace('.', ','),
          s.receipt?.receiptNumber || 'NAO_EMITIDO',
        ]);
      const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
      const filename = `psicolaria-receita-saude-${new Date().toISOString().slice(0, 10)}.csv`;
      await shareTextFile(csv, filename, 'text/csv');
    } catch (err) {
      Alert.alert('Exportar CSV', err instanceof Error ? err.message : 'Falha ao exportar CSV.');
    }
  }

  const visibleSessions = useMemo(() => {
    return scopedSessions.filter((s) => {
      if (filter === 'PENDING') return s.paymentTrackingStatus === 'PENDING' && !s.status.startsWith('CANCELLED');
      if (filter === 'PAID') return s.paymentTrackingStatus === 'PAID_EXTERNALLY';
      if (filter === 'NO_RECEIPT') return !s.receipt && !s.status.startsWith('CANCELLED');
      return true;
    });
  }, [scopedSessions, filter]);

  async function togglePaid(session: SessionItem) {
    const isPaid = session.paymentTrackingStatus === 'PAID_EXTERNALLY';
    const nextPayment = isPaid ? 'PENDING' : 'PAID_EXTERNALLY';
    setUpdatingId(session.id);
    try {
      await mobileFetch(`/scheduling/sessions/${session.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: session.status,
          paymentTrackingStatus: nextPayment,
        }),
      });
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar pagamento.');
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      showsVerticalScrollIndicator={false}
    >
      {/* KPIs 2x2 */}
      <View style={styles.kpiGrid}>
        <View style={[styles.kpiCard, CARD_SHADOW]}>
          <Text style={styles.kpiLabel}>Recebido (Pago)</Text>
          <Text style={[styles.kpiVal, { color: COLORS.primary }]}>
            {formatBRL(metrics.paidCents)}
          </Text>
          <Text style={styles.kpiSub}>{metrics.receiptsCount} recibo(s)</Text>
        </View>
        <View style={[styles.kpiCard, CARD_SHADOW]}>
          <Text style={styles.kpiLabel}>A Receber</Text>
          <Text style={[styles.kpiVal, { color: COLORS.accent }]}>
            {formatBRL(metrics.pendingCents)}
          </Text>
          <Text style={styles.kpiSub}>Pendente de baixa</Text>
        </View>
        <View style={[styles.kpiCard, CARD_SHADOW]}>
          <Text style={styles.kpiLabel}>Previsão Total</Text>
          <Text style={styles.kpiVal}>{formatBRL(metrics.projectedCents)}</Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${metrics.paidPct}%` }]} />
          </View>
          <Text style={styles.kpiSub}>{metrics.paidPct}% realizado</Text>
        </View>
        <View style={[styles.kpiCard, CARD_SHADOW]}>
          <Text style={styles.kpiLabel}>Comparecimento</Text>
          <Text style={styles.kpiVal}>{metrics.attendance}%</Text>
          <Text style={styles.kpiSub}>Aftercare: {metrics.avgAftercare}%</Text>
        </View>
      </View>

      <TouchableOpacity style={styles.csvBtn} onPress={handleExportCsv}>
        <Ionicons name="download-outline" size={16} color={COLORS.white} />
        <Text style={styles.primaryBtnText}>Exportar CSV (Receita Saúde / Excel)</Text>
      </TouchableOpacity>

      {/* Busca por paciente */}
      <View style={styles.searchWrap}>
        <Ionicons name="search" size={16} color={COLORS.subtle} />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Filtrar lançamentos por paciente..."
          placeholderTextColor={COLORS.subtle}
        />
      </View>

      {/* Filtros de status */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {(
          [
            { id: 'ALL', label: 'Todos' },
            { id: 'PENDING', label: 'A Receber' },
            { id: 'PAID', label: 'Pagos' },
            { id: 'NO_RECEIPT', label: 'Sem Recibo' },
          ] as const
        ).map((f) => (
          <TouchableOpacity
            key={f.id}
            style={[styles.chip, filter === f.id && styles.chipActive]}
            onPress={() => setFilter(f.id)}
          >
            <Text style={[styles.chipText, filter === f.id && { color: COLORS.white }]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {visibleSessions.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.smallText}>Nenhum lançamento neste filtro.</Text>
        </View>
      ) : (
        visibleSessions.map((s) => {
          const isPaid = s.paymentTrackingStatus === 'PAID_EXTERNALLY';
          return (
            <View key={s.id} style={[styles.card, CARD_SHADOW]}>
              <View style={styles.rowBetween}>
                <TouchableOpacity
                  style={{ flex: 1 }}
                  disabled={!onOpenPatient}
                  onPress={() => onOpenPatient?.(s.patient.id)}
                >
                  <Text style={styles.cardTitle}>{s.patient.name}</Text>
                  <Text style={styles.smallText}>
                    {formatShortDate(s.startsAt)} • {formatBRL(s.priceCents)}
                    {s.receipt ? ` • ${s.receipt.receiptNumber}` : ''}
                  </Text>
                </TouchableOpacity>
                <Text
                  style={[
                    styles.statusPill,
                    isPaid
                      ? { backgroundColor: COLORS.successSoft, color: COLORS.success }
                      : { backgroundColor: COLORS.accentSoft, color: '#9A5F17' },
                  ]}
                >
                  {MOBILE_FINANCE_PAYMENT_LABELS[s.paymentTrackingStatus] || s.paymentTrackingStatus}
                </Text>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[styles.outlineBtn, { flex: 1 }]}
                  disabled={updatingId === s.id}
                  onPress={() => togglePaid(s)}
                >
                  <Text style={styles.outlineBtnText}>
                    {isPaid ? 'Marcar Pendente' : 'Dar Baixa (Pago)'}
                  </Text>
                </TouchableOpacity>
                {!s.receipt && !s.status.startsWith('CANCELLED') && (
                  <TouchableOpacity
                    style={styles.primaryBtn}
                    onPress={() => onOpenPatientDocs(s.patient.id)}
                  >
                    <Text style={styles.primaryBtnText}>Recibo</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    flexBasis: '46%',
    flexGrow: 1,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  kpiLabel: { fontSize: 10, fontWeight: '700', color: COLORS.muted, textTransform: 'uppercase' },
  kpiVal: { fontSize: 19, fontWeight: '800', color: COLORS.text, marginTop: 4 },
  kpiSub: { fontSize: 11, color: COLORS.subtle, marginTop: 2 },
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
  chip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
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
  smallText: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  statusPill: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 12, fontWeight: '700' },
  progressTrack: {
    height: 5,
    borderRadius: 99,
    backgroundColor: '#EDE9E3',
    overflow: 'hidden',
    marginTop: 6,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.primary, borderRadius: 99 },
  csvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
  },
});
