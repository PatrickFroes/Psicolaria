import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../theme';
import { AftercareBlock, AftercareBlockType } from '../types';

const BLOCK_CATALOG: Array<{ type: AftercareBlockType; label: string }> = [
  { type: 'OPEN_TEXT', label: '+ Texto livre' },
  { type: 'SCALE', label: '+ Escala 0–10' },
  { type: 'SINGLE_CHOICE', label: '+ Escolha única' },
  { type: 'CHECKLIST', label: '+ Checklist' },
  { type: 'BREATHING_TIMER', label: '+ Respiração' },
  { type: 'MEDIA_LINK', label: '+ Link / Vídeo' },
];

export function makeMobileBlock(type: AftercareBlockType): AftercareBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  switch (type) {
    case 'SCALE':
      return {
        id,
        type,
        label: 'Intensidade sentida',
        min: 0,
        max: 10,
        minLabel: 'Baixa',
        maxLabel: 'Alta',
      };
    case 'SINGLE_CHOICE':
    case 'MULTI_CHOICE':
      return { id, type, label: 'Escolha uma opção', options: ['Opção 1', 'Opção 2'] };
    case 'CHECKLIST':
      return { id, type, label: 'Passos combinados', options: ['Passo 1', 'Passo 2'] };
    case 'BREATHING_TIMER':
      return {
        id,
        type,
        label: 'Pausa de respiração guiada',
        inhaleSeconds: 4,
        holdSeconds: 4,
        exhaleSeconds: 6,
        cycles: 4,
      };
    case 'MEDIA_LINK':
      return { id, type, label: 'Material de apoio', url: '' };
    default:
      return { id, type, label: 'Escreva sobre este momento' };
  }
}

export function sanitizeMobileBlocks(blocks: AftercareBlock[]): AftercareBlock[] {
  return blocks
    .map((b) => {
      const clean: AftercareBlock = {
        id: b.id,
        type: b.type,
        label: b.label.trim(),
      };
      if (b.helperText?.trim()) clean.helperText = b.helperText.trim();
      if (b.type === 'SCALE') {
        clean.min = b.min ?? 0;
        clean.max = b.max ?? 10;
        if (b.minLabel?.trim()) clean.minLabel = b.minLabel.trim();
        if (b.maxLabel?.trim()) clean.maxLabel = b.maxLabel.trim();
      }
      if (b.type === 'SINGLE_CHOICE' || b.type === 'MULTI_CHOICE' || b.type === 'CHECKLIST') {
        clean.options = (b.options || []).map((o) => o.trim()).filter(Boolean);
      }
      if (b.type === 'BREATHING_TIMER') {
        clean.inhaleSeconds = b.inhaleSeconds ?? 4;
        clean.holdSeconds = b.holdSeconds ?? 4;
        clean.exhaleSeconds = b.exhaleSeconds ?? 6;
        clean.cycles = b.cycles ?? 4;
      }
      if (b.type === 'MEDIA_LINK' && b.url?.trim()) {
        clean.url = b.url.trim();
      }
      return clean;
    })
    .filter((b) => {
      if (b.label.length < 1) return false;
      if (
        (b.type === 'SINGLE_CHOICE' || b.type === 'MULTI_CHOICE' || b.type === 'CHECKLIST') &&
        (!b.options || b.options.length === 0)
      ) {
        return false;
      }
      if (b.type === 'MEDIA_LINK' && !b.url) return false;
      return true;
    });
}

export function MobileBlocksBuilder({
  blocks,
  onChange,
}: {
  blocks: AftercareBlock[];
  onChange: React.Dispatch<React.SetStateAction<AftercareBlock[]>>;
}) {
  function updateBlock(index: number, patch: Partial<AftercareBlock>) {
    onChange((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Blocos interativos sob medida</Text>
      <View style={styles.catalogRow}>
        {BLOCK_CATALOG.map((item) => (
          <TouchableOpacity
            key={item.type}
            style={styles.addChip}
            onPress={() => onChange((prev) => [...prev, makeMobileBlock(item.type)])}
          >
            <Text style={styles.addChipText}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {blocks.map((blk, idx) => (
        <View key={blk.id} style={styles.blockCard}>
          <View style={styles.blockHeader}>
            <Text style={styles.blockBadge}>
              #{idx + 1} • {blk.type}
            </Text>
            <TouchableOpacity
              onPress={() => onChange((prev) => prev.filter((_, i) => i !== idx))}
            >
              <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
            </TouchableOpacity>
          </View>

          <TextInput
            style={styles.input}
            value={blk.label}
            onChangeText={(v) => updateBlock(idx, { label: v })}
            placeholder="Pergunta ou título do bloco"
            placeholderTextColor={COLORS.subtle}
          />

          {(blk.type === 'SINGLE_CHOICE' ||
            blk.type === 'MULTI_CHOICE' ||
            blk.type === 'CHECKLIST') && (
            <TextInput
              style={styles.input}
              value={(blk.options || []).join(', ')}
              onChangeText={(v) =>
                updateBlock(idx, {
                  options: v.split(',').map((s) => s.trim()),
                })
              }
              placeholder="Opções separadas por vírgula (ex: Manhã, Tarde, Noite)"
              placeholderTextColor={COLORS.subtle}
            />
          )}

          {blk.type === 'MEDIA_LINK' && (
            <TextInput
              style={styles.input}
              autoCapitalize="none"
              value={blk.url || ''}
              onChangeText={(v) => updateBlock(idx, { url: v })}
              placeholder="https://..."
              placeholderTextColor={COLORS.subtle}
            />
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginTop: 8 },
  heading: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  catalogRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  addChip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.sageSoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  addChipText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  blockCard: {
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  blockHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  blockBadge: { fontSize: 10, fontWeight: '700', color: COLORS.primary },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.text,
  },
});
