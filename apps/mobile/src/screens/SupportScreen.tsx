import React, { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CARD_SHADOW, COLORS } from '../theme';
import { CrisisPlanData } from '../types';

export function SupportScreen({ crisisData }: { crisisData: CrisisPlanData | null }) {
  const [breathingStep, setBreathingStep] = useState<'IDLE' | 'INHALE' | 'HOLD' | 'EXHALE'>('IDLE');

  useEffect(() => {
    if (breathingStep === 'IDLE') return;
    const map = {
      INHALE: { next: 'HOLD' as const, ms: 4000 },
      HOLD: { next: 'EXHALE' as const, ms: 7000 },
      EXHALE: { next: 'INHALE' as const, ms: 8000 },
    };
    const t = setTimeout(() => setBreathingStep(map[breathingStep].next), map[breathingStep].ms);
    return () => clearTimeout(t);
  }, [breathingStep]);

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      {/* Respiração 4-7-8 */}
      <View style={[styles.card, CARD_SHADOW, { alignItems: 'center' }]}>
        <Text style={styles.cardTitle}>Respiração Guiada 4-7-8</Text>
        <Text style={[styles.smallText, { textAlign: 'center' }]}>
          Inspire por 4s, segure por 7s e solte devagar por 8s para desacelerar.
        </Text>
        <View
          style={[styles.breathCircle, breathingStep !== 'IDLE' && styles.breathCircleActive]}
        >
          <Text style={[styles.breathText, breathingStep !== 'IDLE' && { color: COLORS.white }]}>
            {breathingStep === 'IDLE' && 'Pronto'}
            {breathingStep === 'INHALE' && 'Inspire (4s)'}
            {breathingStep === 'HOLD' && 'Segure (7s)'}
            {breathingStep === 'EXHALE' && 'Solte (8s)'}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, { width: '100%' }]}
          onPress={() => setBreathingStep((s) => (s === 'IDLE' ? 'INHALE' : 'IDLE'))}
        >
          <Text style={styles.primaryBtnText}>
            {breathingStep === 'IDLE' ? 'Iniciar exercício' : 'Pausar'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Plano de Apoio do Psicólogo */}
      {crisisData?.plans && crisisData.plans.length > 0 ? (
        crisisData.plans.map((p) => (
          <View key={p.id} style={[styles.card, CARD_SHADOW]}>
            <Text style={styles.cardTitle}>
              Plano de Apoio{p.psychologistName ? ` • ${p.psychologistName}` : ''}
            </Text>
            {p.warningSigns ? (
              <Text style={styles.planBlock}>
                <Text style={styles.planKey}>Sinais de alerta: </Text>
                {p.warningSigns}
              </Text>
            ) : null}
            <Text style={styles.planBlock}>
              <Text style={styles.planKey}>Estratégias combinadas:{'\n'}</Text>
              {p.copingStrategies}
            </Text>
            {p.trustedContacts ? (
              <Text style={styles.planBlock}>
                <Text style={styles.planKey}>Rede de apoio: </Text>
                {p.trustedContacts}
              </Text>
            ) : null}
          </View>
        ))
      ) : (
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Seu Plano de Apoio</Text>
          <Text style={styles.smallText}>
            Seu psicólogo pode personalizar estratégias de cuidado para você aqui.
          </Text>
        </View>
      )}

      {/* CVV 188 */}
      <TouchableOpacity
        style={[
          styles.primaryBtn,
          { backgroundColor: COLORS.accent, flexDirection: 'row', gap: 8, justifyContent: 'center' },
        ]}
        onPress={() => Linking.openURL('tel:188')}
      >
        <Ionicons name="call" size={16} color={COLORS.white} />
        <Text style={styles.primaryBtnText}>Ligar para o CVV (188 — 24h gratuito)</Text>
      </TouchableOpacity>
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
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginBottom: 4 },
  smallText: { fontSize: 13, color: COLORS.muted, lineHeight: 19 },
  breathCircle: {
    width: 124,
    height: 124,
    borderRadius: 62,
    borderWidth: 5,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.sageSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 16,
  },
  breathCircleActive: { backgroundColor: COLORS.primary },
  breathText: { fontSize: 14, fontWeight: '800', color: COLORS.primary },
  planBlock: { fontSize: 13, color: COLORS.muted, lineHeight: 20, marginTop: 8 },
  planKey: { fontWeight: '700', color: COLORS.text },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
});
