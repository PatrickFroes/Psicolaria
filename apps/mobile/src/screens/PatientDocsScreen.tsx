import React, { useState } from 'react';
import {
  Alert,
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
import { MobileBlocksRenderer } from '../components/MobileBlocksRenderer';
import { downloadAndShareAuthenticatedFile, mobileFetch } from '../lib/api';
import { CARD_SHADOW, COLORS, formatBRL, formatShortDate } from '../theme';
import { ContractItem, PendingIntakeItem, ReceiptItem } from '../types';

export function PatientDocsScreen({
  pendingIntakes,
  contracts,
  receipts,
  refreshing,
  onRefresh,
}: {
  pendingIntakes: PendingIntakeItem[];
  contracts: ContractItem[];
  receipts: ReceiptItem[];
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [activeIntake, setActiveIntake] = useState<PendingIntakeItem | null>(null);
  const [intakeResponses, setIntakeResponses] = useState<Record<string, unknown>>({});
  const [intakeFallback, setIntakeFallback] = useState('');
  const [savingIntake, setSavingIntake] = useState(false);

  async function handleAcceptContract(id: string) {
    try {
      await mobileFetch(`/clinical/contracts/${id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ accepted: true }),
      });
      Alert.alert('Contrato aceito!', 'Seu aceite foi registrado e auditado com segurança.');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao aceitar contrato.');
    }
  }

  async function handleDownloadPdf(receipt: ReceiptItem) {
    try {
      await downloadAndShareAuthenticatedFile(
        `/clinical/receipts/${receipt.id}/pdf`,
        `${receipt.receiptNumber}.pdf`,
        'application/pdf',
      );
    } catch (err) {
      Alert.alert('Recibo PDF', err instanceof Error ? err.message : 'Falha ao baixar PDF.');
    }
  }

  async function handleSubmitIntake() {
    if (!activeIntake) return;
    setSavingIntake(true);
    try {
      const hasBlocks = activeIntake.blocks.length > 0;
      await mobileFetch('/clinical/intake', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: activeIntake.psychologistId,
          ...(hasBlocks ? { customResponses: intakeResponses } : {}),
          ...(intakeFallback.trim() ? { mainReason: intakeFallback.trim() } : {}),
        }),
      });
      setActiveIntake(null);
      Alert.alert('Enviado!', 'Questionário de acolhimento salvo com segurança.');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao enviar questionário.');
    } finally {
      setSavingIntake(false);
    }
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Questionários de Acolhimento Inicial */}
        {pendingIntakes.length > 0 && (
          <View style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.sectionHeading}>Questionários de Acolhimento Inicial</Text>
            <View style={{ gap: 10, marginTop: 10 }}>
              {pendingIntakes.map((intake) => (
                <View key={intake.psychologistId} style={styles.subCard}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { flex: 1 }]}>{intake.intakeTitle}</Text>
                    <Text
                      style={[
                        styles.pill,
                        intake.submitted
                          ? { backgroundColor: COLORS.successSoft, color: COLORS.success }
                          : { backgroundColor: COLORS.accentSoft, color: '#9A5F17' },
                      ]}
                    >
                      {intake.submitted ? 'Enviado' : 'Pendente'}
                    </Text>
                  </View>
                  <Text style={styles.smallText}>
                    {intake.psychologistName}
                    {intake.submittedAt ? ` • Respondido em ${formatShortDate(intake.submittedAt)}` : ''}
                  </Text>
                  <TouchableOpacity
                    style={intake.submitted ? styles.outlineBtn : styles.primaryBtn}
                    onPress={() => {
                      setActiveIntake(intake);
                      setIntakeResponses(
                        intake.customResponses ? { ...intake.customResponses } : {},
                      );
                      setIntakeFallback(intake.mainReason || '');
                    }}
                  >
                    <Text style={intake.submitted ? styles.outlineBtnText : styles.primaryBtnText}>
                      {intake.submitted ? 'Rever ou atualizar respostas' : 'Responder agora'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Contratos Terapêuticos */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.sectionHeading}>Contratos Terapêuticos ({contracts.length})</Text>
          {contracts.length === 0 ? (
            <View style={[styles.emptyCard, { marginTop: 10 }]}>
              <Text style={styles.smallText}>Nenhum contrato recebido ainda.</Text>
            </View>
          ) : (
            <View style={{ gap: 10, marginTop: 10 }}>
              {contracts.map((c) => (
                <View key={c.id} style={styles.subCard}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardTitle, { flex: 1 }]}>{c.title}</Text>
                    <Text
                      style={[
                        styles.pill,
                        c.acceptedAt
                          ? { backgroundColor: COLORS.successSoft, color: COLORS.success }
                          : { backgroundColor: COLORS.accentSoft, color: '#9A5F17' },
                      ]}
                    >
                      {c.acceptedAt ? 'Aceito' : 'Aguardando'}
                    </Text>
                  </View>
                  <Text style={styles.smallText}>{c.termsBody}</Text>
                  <Text style={[styles.smallText, { marginTop: 6, fontWeight: '700', color: COLORS.primary }]}>
                    {formatBRL(c.sessionFeeCents)} • Aviso {c.cancellationNoticeHours}h
                    {c.acceptedAt ? ` • Aceito em ${formatShortDate(c.acceptedAt)}` : ''}
                  </Text>
                  {!c.acceptedAt && (
                    <TouchableOpacity
                      style={styles.primaryBtn}
                      onPress={() => handleAcceptContract(c.id)}
                    >
                      <Text style={styles.primaryBtnText}>Aceitar em 1 clique</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>

        {/* Recibos & Declarações (Reembolso / IR) */}
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.sectionHeading}>Recibos & Declarações ({receipts.length})</Text>
          <Text style={styles.smallText}>
            Baixe ou compartilhe o PDF oficial para reembolso do plano de saúde e IR.
          </Text>
          {receipts.length === 0 ? (
            <View style={[styles.emptyCard, { marginTop: 10 }]}>
              <Text style={styles.smallText}>Nenhum recibo emitido ainda.</Text>
            </View>
          ) : (
            <View style={{ gap: 10, marginTop: 10 }}>
              {receipts.map((r) => (
                <View key={r.id} style={[styles.subCard, styles.rowBetween]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>{r.receiptNumber}</Text>
                    <Text style={styles.smallText}>
                      {r.issuerName} • {formatBRL(r.amountCents)}
                    </Text>
                    <Text style={styles.smallText}>Emitido em {formatShortDate(r.issuedAt)}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.pdfBtn}
                    onPress={() => handleDownloadPdf(r)}
                  >
                    <Ionicons name="download-outline" size={15} color={COLORS.white} />
                    <Text style={styles.pdfBtnText}>PDF</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      {/* MODAL: QUESTIONÁRIO DE ACOLHIMENTO */}
      <Modal
        visible={Boolean(activeIntake)}
        animationType="slide"
        onRequestClose={() => setActiveIntake(null)}
      >
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={[styles.cardTitle, { flex: 1 }]}>
              {activeIntake?.intakeTitle || 'Acolhimento Inicial'}
            </Text>
            <TouchableOpacity onPress={() => setActiveIntake(null)} style={{ padding: 6 }}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            {activeIntake ? (
              <>
                <Text style={styles.smallText}>
                  {activeIntake.intakeIntroText ||
                    'Responda no seu ritmo. Apenas seu psicólogo terá acesso.'}
                </Text>
                {activeIntake.blocks.length > 0 ? (
                  <View style={{ marginTop: 14 }}>
                    <MobileBlocksRenderer
                      blocks={activeIntake.blocks}
                      values={intakeResponses}
                      onChange={setIntakeResponses}
                    />
                  </View>
                ) : (
                  <TextInput
                    style={[styles.input, { minHeight: 100, marginTop: 12 }]}
                    multiline
                    textAlignVertical="top"
                    value={intakeFallback}
                    onChangeText={setIntakeFallback}
                    placeholder="O que trouxe você para a psicoterapia?"
                    placeholderTextColor={COLORS.subtle}
                  />
                )}
                <TouchableOpacity
                  style={[styles.primaryBtn, { marginTop: 16 }, savingIntake && { opacity: 0.6 }]}
                  disabled={savingIntake}
                  onPress={handleSubmitIntake}
                >
                  <Text style={styles.primaryBtnText}>
                    {savingIntake ? 'Enviando...' : 'Enviar questionário'}
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </>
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
  subCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 12,
  },
  emptyCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.border,
    padding: 18,
    alignItems: 'center',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sectionHeading: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  cardTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  smallText: { fontSize: 12, color: COLORS.muted, lineHeight: 18, marginTop: 2 },
  pill: {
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
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pdfBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
  modalScreen: { flex: 1, backgroundColor: COLORS.white },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderSoft,
  },
  modalBody: { padding: 16, paddingBottom: 40 },
  input: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
});
