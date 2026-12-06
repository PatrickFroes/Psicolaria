import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { mobileFetch } from '../lib/api';
import { CARD_SHADOW, COLORS, formatDateTime } from '../theme';

interface CrpQueueItem {
  id: string;
  crpNumber: string | null;
  crpStatus: string;
  isDirectoryListed?: boolean;
  city: string | null;
  state: string | null;
  user: { name: string; email: string; createdAt: string };
}

interface AuditLogItem {
  id: string;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: string;
}

const MOBILE_CRP_STATUS_LABELS: Record<string, string> = {
  NOT_SUBMITTED: 'Não enviado',
  PENDING: 'Em análise',
  VERIFIED: 'Verificado',
  REJECTED: 'Rejeitado',
};

const MOBILE_ROLE_LABELS: Record<string, string> = {
  PATIENT: 'Paciente',
  PSYCHOLOGIST: 'Psicólogo',
  ADMIN: 'Admin',
};

export function AdminScreen({ mode }: { mode: 'crp' | 'audit' }) {
  const [queue, setQueue] = useState<CrpQueueItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [q, l] = await Promise.all([
        mobileFetch<CrpQueueItem[]>('/profiles/admin/crp-queue').catch(() => []),
        mobileFetch<AuditLogItem[]>('/profiles/admin/audit-logs?limit=30').catch(() => []),
      ]);
      setQueue(q);
      setLogs(l);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function review(psychologistId: string, status: 'VERIFIED' | 'REJECTED') {
    try {
      await mobileFetch(`/profiles/admin/crp/${psychologistId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          notes:
            status === 'VERIFIED'
              ? 'CRP conferido no cadastro e-Psi/CFP.'
              : 'Documento inconsistente.',
        }),
      });
      Alert.alert(
        'CRP atualizado',
        `Status alterado para ${MOBILE_CRP_STATUS_LABELS[status] || status} e registrado na auditoria.`,
      );
      await loadData();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar CRP.');
    }
  }

  async function toggleDirectory(psychologistId: string, nextListed: boolean) {
    try {
      await mobileFetch(`/profiles/admin/psychologists/${psychologistId}/directory`, {
        method: 'PATCH',
        body: JSON.stringify({ isDirectoryListed: nextListed }),
      });
      await loadData();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar vitrine.');
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadData} />}
      showsVerticalScrollIndicator={false}
    >
      {loading && queue.length === 0 && logs.length === 0 ? (
        <ActivityIndicator color={COLORS.primary} style={{ marginTop: 28 }} />
      ) : null}

      {mode === 'crp' && (
        <View style={{ gap: 10 }}>
          {queue.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.smallText}>Nenhum profissional cadastrado na fila.</Text>
            </View>
          ) : (
            queue.map((item) => (
              <View key={item.id} style={[styles.card, CARD_SHADOW]}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{item.user.name}</Text>
                  <Text
                    style={[
                      styles.pill,
                      item.crpStatus === 'VERIFIED'
                        ? { backgroundColor: COLORS.successSoft, color: COLORS.success }
                        : item.crpStatus === 'PENDING'
                          ? { backgroundColor: COLORS.accentSoft, color: '#9A5F17' }
                          : null,
                    ]}
                  >
                    {MOBILE_CRP_STATUS_LABELS[item.crpStatus] || item.crpStatus}
                  </Text>
                </View>
                <Text style={styles.smallText}>
                  {item.user.email} • CRP: {item.crpNumber || 'Não informado'} •{' '}
                  {item.city || 'Brasil'}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  {item.crpStatus !== 'VERIFIED' && item.crpNumber ? (
                    <TouchableOpacity
                      style={[styles.primaryBtn, { flex: 1 }]}
                      onPress={() => review(item.id, 'VERIFIED')}
                    >
                      <Text style={styles.primaryBtnText}>Aprovar CRP</Text>
                    </TouchableOpacity>
                  ) : null}
                  {item.crpStatus === 'PENDING' ? (
                    <TouchableOpacity
                      style={styles.dangerBtn}
                      onPress={() => review(item.id, 'REJECTED')}
                    >
                      <Text style={styles.dangerBtnText}>Rejeitar</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={[
                      styles.dangerBtn,
                      { borderColor: item.isDirectoryListed === false ? COLORS.accent : COLORS.border },
                    ]}
                    onPress={() => toggleDirectory(item.id, item.isDirectoryListed === false)}
                  >
                    <Text
                      style={{
                        color: item.isDirectoryListed === false ? '#9A5F17' : COLORS.muted,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {item.isDirectoryListed === false ? 'Oculto da vitrine' : 'Na vitrine'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      {mode === 'audit' && (
        <View style={{ gap: 8 }}>
          {logs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.smallText}>Nenhum registro de auditoria encontrado.</Text>
            </View>
          ) : (
            logs.map((l) => (
              <View key={l.id} style={[styles.card, CARD_SHADOW]}>
                <View style={styles.rowBetween}>
                  <Text style={styles.actionCode}>{l.action}</Text>
                  <Text style={styles.pill}>
                    {l.actorRole ? MOBILE_ROLE_LABELS[l.actorRole] || l.actorRole : 'Visitante'}
                  </Text>
                </View>
                <Text style={styles.smallText}>
                  {l.resourceType} • {formatDateTime(l.createdAt)}
                </Text>
              </View>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 10 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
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
  actionCode: { fontSize: 12, fontWeight: '800', color: COLORS.primary, flex: 1 },
  smallText: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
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
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  dangerBtn: {
    borderWidth: 1,
    borderColor: '#E5B4B4',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dangerBtnText: { color: COLORS.danger, fontSize: 12, fontWeight: '700' },
});
