import React, { useEffect, useState } from 'react';
import {
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { AftercareBlock } from '../types';

export function formatBlockAnswer(block: AftercareBlock, raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (block.type === 'SCALE') {
    return `${raw}/${block.max ?? 10}`;
  }
  if (block.type === 'CHECKLIST' && Array.isArray(raw)) {
    const indices = raw.map(Number);
    const items = block.options || [];
    if (indices.length === 0) return 'Nenhum item marcado ainda';
    return indices
      .map((i) => items[i])
      .filter(Boolean)
      .join(' • ');
  }
  if (Array.isArray(raw)) {
    return raw.length ? raw.join(', ') : null;
  }
  return String(raw);
}

function MobileBreathingBlock({ block }: { block: AftercareBlock }) {
  const inhale = block.inhaleSeconds ?? 4;
  const hold = block.holdSeconds ?? 4;
  const exhale = block.exhaleSeconds ?? 6;
  const targetCycles = block.cycles ?? 4;

  const [phase, setPhase] = useState<'IDLE' | 'INHALE' | 'HOLD' | 'EXHALE'>('IDLE');
  const [cyclesDone, setCyclesDone] = useState(0);

  useEffect(() => {
    if (phase === 'IDLE') return;
    let ms = inhale * 1000;
    let next: 'INHALE' | 'HOLD' | 'EXHALE' = hold > 0 ? 'HOLD' : 'EXHALE';
    if (phase === 'HOLD') {
      ms = hold * 1000;
      next = 'EXHALE';
    } else if (phase === 'EXHALE') {
      ms = exhale * 1000;
      next = 'INHALE';
    }
    const timer = setTimeout(() => {
      if (phase === 'EXHALE') setCyclesDone((c) => c + 1);
      setPhase(next);
    }, ms);
    return () => clearTimeout(timer);
  }, [phase, inhale, hold, exhale]);

  const phaseText =
    phase === 'IDLE'
      ? 'Toque para iniciar'
      : phase === 'INHALE'
        ? `Inspire (${inhale}s)...`
        : phase === 'HOLD'
          ? `Segure (${hold}s)...`
          : `Solte (${exhale}s)...`;

  return (
    <View style={styles.breathBox}>
      <View style={styles.rowCenter}>
        <Ionicons name="leaf-outline" size={16} color={COLORS.primary} />
        <Text style={styles.blockLabel}>{block.label}</Text>
      </View>
      {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
      <Text style={styles.breathMeta}>
        {inhale}s inspirar{hold > 0 ? ` • ${hold}s pausa` : ''} • {exhale}s expirar (meta:{' '}
        {targetCycles} ciclos)
      </Text>
      <View
        style={[
          styles.breathCircle,
          phase === 'INHALE' || phase === 'HOLD' ? styles.breathCircleActive : null,
        ]}
      >
        <Text
          style={[
            styles.breathCircleText,
            phase === 'INHALE' || phase === 'HOLD' ? { color: COLORS.white } : null,
          ]}
        >
          {phaseText}
        </Text>
      </View>
      {cyclesDone > 0 ? (
        <Text style={styles.cyclesText}>
          {cyclesDone} de {targetCycles} ciclo(s) concluído(s)
        </Text>
      ) : null}
      <TouchableOpacity
        style={styles.smallPrimaryBtn}
        onPress={() => {
          if (phase === 'IDLE') {
            setCyclesDone(0);
            setPhase('INHALE');
          } else {
            setPhase('IDLE');
          }
        }}
      >
        <Text style={styles.smallPrimaryBtnText}>
          {phase === 'IDLE' ? 'Iniciar respiração' : 'Pausar'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export function MobileBlocksRenderer({
  blocks,
  values,
  onChange,
}: {
  blocks: AftercareBlock[];
  values: Record<string, unknown>;
  onChange: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
}) {
  if (!blocks || blocks.length === 0) return null;

  return (
    <View style={{ gap: 14 }}>
      {blocks.map((block) => {
        const val = values[block.id];

        if (block.type === 'BREATHING_TIMER') {
          return <MobileBreathingBlock key={block.id} block={block} />;
        }

        if (block.type === 'MEDIA_LINK' && block.url) {
          return (
            <View key={block.id} style={styles.blockCard}>
              <Text style={styles.blockLabel}>{block.label}</Text>
              {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
              <TouchableOpacity
                style={styles.mediaBtn}
                onPress={() => Linking.openURL(block.url!)}
              >
                <Ionicons name="play-circle-outline" size={18} color={COLORS.primary} />
                <Text style={styles.mediaBtnText}>Abrir material de apoio</Text>
              </TouchableOpacity>
            </View>
          );
        }

        if (block.type === 'SCALE') {
          const min = block.min ?? 0;
          const max = block.max ?? 10;
          const step = max - min > 12 ? Math.ceil((max - min) / 10) : 1;
          const nums: number[] = [];
          for (let n = min; n <= max; n += step) nums.push(n);
          if (nums[nums.length - 1] !== max) nums.push(max);
          const current = val !== undefined && val !== '' ? Number(val) : null;

          return (
            <View key={block.id} style={styles.blockCard}>
              <View style={styles.scaleHeader}>
                <Text style={[styles.blockLabel, { flex: 1 }]}>{block.label}</Text>
                {current !== null ? (
                  <View style={styles.scaleBadge}>
                    <Text style={styles.scaleBadgeText}>
                      {current}/{max}
                    </Text>
                  </View>
                ) : null}
              </View>
              {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
              <View style={styles.scaleRow}>
                {nums.map((n) => {
                  const active = current === n;
                  return (
                    <TouchableOpacity
                      key={n}
                      style={[styles.scalePill, active && styles.scalePillActive]}
                      onPress={() => onChange((prev) => ({ ...prev, [block.id]: n }))}
                    >
                      <Text style={[styles.scalePillText, active && { color: COLORS.white }]}>
                        {n}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              {(block.minLabel || block.maxLabel) ? (
                <View style={styles.scaleLegend}>
                  <Text style={styles.legendText}>{block.minLabel || min}</Text>
                  <Text style={styles.legendText}>{block.maxLabel || max}</Text>
                </View>
              ) : null}
            </View>
          );
        }

        if (block.type === 'SINGLE_CHOICE') {
          const currentChoice = typeof val === 'string' ? val : '';
          return (
            <View key={block.id} style={styles.blockCard}>
              <Text style={styles.blockLabel}>{block.label}</Text>
              {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
              <View style={styles.chipWrap}>
                {(block.options || []).map((opt) => {
                  const active = currentChoice === opt;
                  return (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                      onPress={() => onChange((prev) => ({ ...prev, [block.id]: opt }))}
                    >
                      <Text style={[styles.choiceChipText, active && { color: COLORS.white }]}>
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        }

        if (block.type === 'MULTI_CHOICE') {
          const currentArr = Array.isArray(val) ? (val as string[]).map(String) : [];
          return (
            <View key={block.id} style={styles.blockCard}>
              <Text style={styles.blockLabel}>{block.label}</Text>
              {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
              <View style={styles.chipWrap}>
                {(block.options || []).map((opt) => {
                  const active = currentArr.includes(opt);
                  return (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.choiceChip, active && styles.choiceChipActive]}
                      onPress={() => {
                        const next = active
                          ? currentArr.filter((i) => i !== opt)
                          : [...currentArr, opt];
                        onChange((prev) => ({ ...prev, [block.id]: next }));
                      }}
                    >
                      <Text style={[styles.choiceChipText, active && { color: COLORS.white }]}>
                        {opt}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        }

        if (block.type === 'CHECKLIST') {
          const opts = block.options || [];
          const doneArr = Array.isArray(val) ? (val as number[]).map(Number) : [];
          return (
            <View key={block.id} style={styles.blockCard}>
              <Text style={styles.blockLabel}>
                {block.label} ({doneArr.length}/{opts.length})
              </Text>
              {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
              <View style={{ gap: 8, marginTop: 6 }}>
                {opts.map((step, idx) => {
                  const checked = doneArr.includes(idx);
                  return (
                    <TouchableOpacity
                      key={idx}
                      style={styles.checkRow}
                      onPress={() => {
                        const next = checked
                          ? doneArr.filter((i) => i !== idx)
                          : [...doneArr, idx].sort((a, b) => a - b);
                        onChange((prev) => ({ ...prev, [block.id]: next }));
                      }}
                    >
                      <Ionicons
                        name={checked ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={checked ? COLORS.primary : COLORS.muted}
                      />
                      <Text style={[styles.checkText, checked && styles.checkTextDone]}>{step}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        }

        if (block.type === 'SHORT_TEXT') {
          return (
            <View key={block.id} style={styles.blockCard}>
              <Text style={styles.blockLabel}>{block.label}</Text>
              {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
              <TextInput
                style={styles.input}
                value={typeof val === 'string' ? val : ''}
                onChangeText={(txt) => onChange((prev) => ({ ...prev, [block.id]: txt }))}
                placeholder={block.placeholder || 'Escreva sua resposta...'}
                placeholderTextColor={COLORS.subtle}
              />
            </View>
          );
        }

        // OPEN_TEXT
        return (
          <View key={block.id} style={styles.blockCard}>
            <Text style={styles.blockLabel}>{block.label}</Text>
            {block.helperText ? <Text style={styles.helperText}>{block.helperText}</Text> : null}
            <TextInput
              style={[styles.input, styles.textArea]}
              multiline
              textAlignVertical="top"
              value={typeof val === 'string' ? val : ''}
              onChangeText={(txt) => onChange((prev) => ({ ...prev, [block.id]: txt }))}
              placeholder={block.placeholder || 'Escreva livremente...'}
              placeholderTextColor={COLORS.subtle}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  blockCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
  },
  blockLabel: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  helperText: { fontSize: 11, color: COLORS.muted, marginTop: 3 },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    marginTop: 8,
  },
  textArea: { minHeight: 84 },
  scaleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scaleBadge: {
    backgroundColor: COLORS.primary,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  scaleBadgeText: { color: COLORS.white, fontSize: 11, fontWeight: '700' },
  scaleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  scalePill: {
    minWidth: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  scalePillActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  scalePillText: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  scaleLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  legendText: { fontSize: 10, color: COLORS.muted },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  choiceChip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  choiceChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  choiceChipText: { fontSize: 12, fontWeight: '600', color: COLORS.text },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  checkText: { flex: 1, fontSize: 13, color: COLORS.text, lineHeight: 19 },
  checkTextDone: { color: COLORS.muted, textDecorationLine: 'line-through' },
  mediaBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.sageSoft,
    borderRadius: 10,
    paddingVertical: 11,
  },
  mediaBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  breathBox: {
    backgroundColor: COLORS.sageSoft,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#C9D8D0',
    padding: 16,
    alignItems: 'center',
  },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  breathMeta: { fontSize: 11, color: COLORS.muted, marginTop: 4, textAlign: 'center' },
  breathCircle: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: COLORS.white,
    borderWidth: 4,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 14,
    padding: 8,
  },
  breathCircleActive: { backgroundColor: COLORS.primary },
  breathCircleText: { fontSize: 13, fontWeight: '800', color: COLORS.primary, textAlign: 'center' },
  cyclesText: { fontSize: 11, fontWeight: '700', color: COLORS.primary, marginBottom: 8 },
  smallPrimaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  smallPrimaryBtnText: { color: COLORS.white, fontSize: 12, fontWeight: '700' },
});
