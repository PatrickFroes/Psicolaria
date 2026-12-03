import React, { useEffect, useMemo, useState } from 'react';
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
import {
  MobileBlocksBuilder,
  sanitizeMobileBlocks,
} from '../components/MobileBlocksBuilder';
import { mobileFetch } from '../lib/api';
import { CARD_SHADOW, COLORS } from '../theme';
import { AftercareBlock, FullPsychologistProfile, TemplateItem } from '../types';

const DEFAULT_CONTRACT_TEMPLATE = `1. DO ATENDIMENTO E SIGILO
As sessões de psicoterapia com {{PSICOLOGO}} (CRP {{CRP}}) têm duração de {{DURACAO}} e seguem rigorosamente o sigilo profissional previsto no Código de Ética Profissional do Psicólogo (CFP).

2. HONORÁRIOS E FREQUÊNCIA
O valor combinado por sessão para {{PACIENTE}} é de {{VALOR}}, com pagamento acordado diretamente com o profissional.

3. REMARCAÇÕES E CANCELAMENTOS
Caso não possa comparecer, o aviso deve ser feito com antecedência mínima de {{CANCELAMENTO_HORAS}} horas para remarcação sem cobrança.`;

const ACCENT_PRESETS = [
  { hex: '#2D4A3E', name: 'Floresta' },
  { hex: '#1F4E5F', name: 'Petróleo' },
  { hex: '#2B2E34', name: 'Grafite' },
  { hex: '#8C4F38', name: 'Terracota' },
];

export function PsychologistTemplatesScreen({
  psychologistName,
  profile,
  templates,
  refreshing,
  onReload,
}: {
  psychologistName: string;
  profile: FullPsychologistProfile | null;
  templates: TemplateItem[];
  refreshing: boolean;
  onReload: () => Promise<void>;
}) {
  const [section, setSection] = useState<'library' | 'intake' | 'contract' | 'receipt'>('library');

  // 1. Biblioteca
  const [libSearch, setLibSearch] = useState('');
  const [libKind, setLibKind] = useState<'ALL' | 'TASK' | 'RECOMMENDATION'>('ALL');

  // 2. Acolhimento Inicial
  const [intakeEnabled, setIntakeEnabled] = useState(false);
  const [intakeTitle, setIntakeTitle] = useState('Questionário de Acolhimento Inicial');
  const [intakeIntro, setIntakeIntro] = useState('');
  const [intakeBlocks, setIntakeBlocks] = useState<AftercareBlock[]>([]);
  const [savingIntake, setSavingIntake] = useState(false);

  // 3. Contrato Padrão
  const [contractTitle, setContractTitle] = useState('');
  const [contractTerms, setContractTerms] = useState(DEFAULT_CONTRACT_TEMPLATE);
  const [savingContract, setSavingContract] = useState(false);

  // 4. Recibo PDF
  const [taxRegime, setTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>('PF_RECEITA_SAUDE');
  const [clinicLegalName, setClinicLegalName] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [cnpjOrCpf, setCnpjOrCpf] = useState('');
  const [receiptDesc, setReceiptDesc] = useState(
    'Sessão de Psicoterapia Individual ({{DURACAO}}, {{MODALIDADE}}) realizada em {{DATA}}',
  );
  const [receiptFooter, setReceiptFooter] = useState(
    'Recibo válido para reembolso de plano de saúde e organização fiscal (Receita Saúde / IR).',
  );
  const [accentColor, setAccentColor] = useState('#2D4A3E');
  const [savingReceipt, setSavingReceipt] = useState(false);

  useEffect(() => {
    mobileFetch<{
      intakeEnabled: boolean;
      intakeTitle: string;
      intakeIntroText: string;
      intakeBlocks: AftercareBlock[];
    }>('/clinical/intake-template/me')
      .then((tpl) => {
        if (!tpl) return;
        setIntakeEnabled(Boolean(tpl.intakeEnabled));
        setIntakeTitle(tpl.intakeTitle || 'Questionário de Acolhimento Inicial');
        setIntakeIntro(tpl.intakeIntroText || '');
        setIntakeBlocks(Array.isArray(tpl.intakeBlocks) ? tpl.intakeBlocks : []);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    if (!profile) return;
    setContractTitle(profile.defaultContractTitle || `Contrato Terapêutico — ${psychologistName}`);
    setContractTerms(profile.defaultContractTerms || DEFAULT_CONTRACT_TEMPLATE);
    setTaxRegime(profile.taxRegime || 'PF_RECEITA_SAUDE');
    setClinicLegalName(profile.clinicLegalName || psychologistName);
    setClinicAddress(profile.clinicAddress || '');
    setCnpjOrCpf(profile.cnpjOrCpf || '');
    setReceiptDesc(
      profile.defaultReceiptDescription ||
        'Sessão de Psicoterapia Individual ({{DURACAO}}, {{MODALIDADE}}) realizada em {{DATA}}',
    );
    setReceiptFooter(
      profile.receiptFooterNotes ||
        'Recibo válido para reembolso de plano de saúde e organização fiscal (Receita Saúde / IR).',
    );
    setAccentColor(profile.receiptAccentColor || '#2D4A3E');
  }, [profile, psychologistName]);

  const filteredTemplates = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (libKind !== 'ALL' && t.kind !== libKind) return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''} ${t.customCategoryLabel || ''} ${t.customTypeLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [templates, libSearch, libKind]);

  async function handleDeleteTemplate(id: string) {
    Alert.alert('Remover modelo', 'Deseja remover este modelo da sua biblioteca pessoal?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          try {
            await mobileFetch(`/aftercare/templates/${id}`, { method: 'DELETE' });
            await onReload();
          } catch (err) {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao remover.');
          }
        },
      },
    ]);
  }

  async function handleSaveIntake() {
    setSavingIntake(true);
    try {
      const clean = sanitizeMobileBlocks(intakeBlocks);
      await mobileFetch('/clinical/intake-template/me', {
        method: 'PUT',
        body: JSON.stringify({
          intakeEnabled,
          intakeTitle: intakeTitle.trim() || 'Questionário de Acolhimento Inicial',
          intakeIntroText: intakeIntro.trim() || undefined,
          intakeBlocks: clean,
        }),
      });
      Alert.alert(
        'Salvo!',
        intakeEnabled
          ? 'Questionário de Acolhimento Inicial salvo e ativado para seus pacientes.'
          : 'Configuração de Acolhimento Inicial salva (desativado).',
      );
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao salvar questionário.');
    } finally {
      setSavingIntake(false);
    }
  }

  async function handleSaveContract() {
    setSavingContract(true);
    try {
      await mobileFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          defaultContractTitle: contractTitle.trim(),
          defaultContractTerms: contractTerms.trim(),
        }),
      });
      Alert.alert('Salvo!', 'Modelo padrão de contrato atualizado.');
      await onReload();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao salvar contrato.');
    } finally {
      setSavingContract(false);
    }
  }

  async function handleSaveReceipt() {
    setSavingReceipt(true);
    try {
      await mobileFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          taxRegime,
          clinicLegalName: clinicLegalName.trim() || undefined,
          clinicAddress: clinicAddress.trim(),
          cnpjOrCpf: cnpjOrCpf.trim() || undefined,
          defaultReceiptDescription: receiptDesc.trim() || undefined,
          receiptFooterNotes: receiptFooter.trim() || undefined,
          receiptAccentColor: accentColor,
        }),
      });
      Alert.alert('Salvo!', 'Identidade e modelo do Recibo PDF atualizados.');
      await onReload();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao salvar modelo.');
    } finally {
      setSavingReceipt(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onReload} />}
      showsVerticalScrollIndicator={false}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {(
          [
            { id: 'library', label: `Biblioteca (${templates.length})` },
            { id: 'intake', label: 'Acolhimento Inicial' },
            { id: 'contract', label: 'Modelo Contrato' },
            { id: 'receipt', label: 'Recibo PDF' },
          ] as const
        ).map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.tabPill, section === t.id && styles.tabPillActive]}
            onPress={() => setSection(t.id)}
          >
            <Text style={[styles.tabPillText, section === t.id && { color: COLORS.white }]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* 1. BIBLIOTECA DE AFTERCARE */}
      {section === 'library' && (
        <View style={{ gap: 10 }}>
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={16} color={COLORS.subtle} />
            <TextInput
              style={styles.searchInput}
              value={libSearch}
              onChangeText={setLibSearch}
              placeholder="Buscar nos seus modelos..."
              placeholderTextColor={COLORS.subtle}
            />
          </View>

          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(
              [
                { id: 'ALL', label: 'Todos' },
                { id: 'TASK', label: 'Atividades' },
                { id: 'RECOMMENDATION', label: 'Materiais' },
              ] as const
            ).map((k) => (
              <TouchableOpacity
                key={k.id}
                style={[styles.smallChip, libKind === k.id && styles.smallChipActive]}
                onPress={() => setLibKind(k.id)}
              >
                <Text style={[styles.smallChipText, libKind === k.id && { color: COLORS.white }]}>
                  {k.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {filteredTemplates.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.smallText}>
                {templates.length === 0
                  ? 'Ao criar uma atividade ou material para um paciente, marque “Salvar na minha Biblioteca” para reutilizar aqui.'
                  : 'Nenhum modelo encontrado neste filtro.'}
              </Text>
            </View>
          ) : (
            filteredTemplates.map((tpl) => (
              <View key={tpl.id} style={[styles.card, CARD_SHADOW]}>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                    <Text style={styles.badge}>
                      {tpl.kind === 'TASK'
                        ? tpl.customCategoryLabel || 'Atividade'
                        : tpl.customTypeLabel || tpl.recommendationType || 'Material'}
                    </Text>
                    {tpl.allowMultipleEntries && <Text style={styles.badgeInfo}>Contínuo</Text>}
                    {Array.isArray(tpl.customBlocks) && tpl.customBlocks.length > 0 && (
                      <Text style={styles.badgeMuted}>{tpl.customBlocks.length} bloco(s)</Text>
                    )}
                  </View>
                  <TouchableOpacity onPress={() => handleDeleteTemplate(tpl.id)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
                  </TouchableOpacity>
                </View>
                <Text style={[styles.cardTitle, { marginTop: 6 }]}>{tpl.title}</Text>
                {tpl.description ? <Text style={styles.smallText}>{tpl.description}</Text> : null}
              </View>
            ))
          )}
        </View>
      )}

      {/* 2. QUESTIONÁRIO DE ACOLHIMENTO INICIAL */}
      {section === 'intake' && (
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Questionário de Acolhimento Inicial</Text>
          <Text style={styles.smallText}>
            Envie perguntas personalizadas para novos pacientes responderem antes da primeira sessão.
          </Text>
          <View style={styles.switchRow}>
            <Text style={styles.labelInline}>Ativar para novos pacientes</Text>
            <Switch
              value={intakeEnabled}
              onValueChange={setIntakeEnabled}
              trackColor={{ true: COLORS.primary }}
            />
          </View>
          <Text style={styles.label}>Título do questionário</Text>
          <TextInput style={styles.input} value={intakeTitle} onChangeText={setIntakeTitle} />
          <Text style={styles.label}>Mensagem de boas-vindas</Text>
          <TextInput
            style={[styles.input, { minHeight: 74 }]}
            multiline
            textAlignVertical="top"
            value={intakeIntro}
            onChangeText={setIntakeIntro}
            placeholder="Explique o objetivo das perguntas..."
            placeholderTextColor={COLORS.subtle}
          />
          <MobileBlocksBuilder blocks={intakeBlocks} onChange={setIntakeBlocks} />
          <TouchableOpacity
            style={[styles.primaryBtn, { marginTop: 14 }, savingIntake && { opacity: 0.6 }]}
            disabled={savingIntake}
            onPress={handleSaveIntake}
          >
            <Text style={styles.primaryBtnText}>
              {savingIntake ? 'Salvando...' : 'Salvar questionário de acolhimento'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 3. MODELO PADRÃO DE CONTRATO */}
      {section === 'contract' && (
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Modelo Padrão de Contrato</Text>
          <Text style={styles.smallText}>
            Variáveis preenchidas automaticamente ao enviar para cada paciente:
            {'\n'}
            {'{{PACIENTE}}, {{VALOR}}, {{DURACAO}}, {{CANCELAMENTO_HORAS}}, {{PSICOLOGO}}, {{CRP}}'}
          </Text>
          <Text style={styles.label}>Título padrão</Text>
          <TextInput style={styles.input} value={contractTitle} onChangeText={setContractTitle} />
          <Text style={styles.label}>Texto padrão das cláusulas</Text>
          <TextInput
            style={[styles.input, { minHeight: 160 }]}
            multiline
            textAlignVertical="top"
            value={contractTerms}
            onChangeText={setContractTerms}
          />
          <TouchableOpacity
            style={[styles.primaryBtn, savingContract && { opacity: 0.6 }]}
            disabled={savingContract}
            onPress={handleSaveContract}
          >
            <Text style={styles.primaryBtnText}>
              {savingContract ? 'Salvando...' : 'Salvar modelo de contrato'}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 4. MODELO DE RECIBO PDF */}
      {section === 'receipt' && (
        <View style={[styles.card, CARD_SHADOW]}>
          <Text style={styles.cardTitle}>Identidade & Modelo do Recibo PDF</Text>
          <Text style={styles.label}>Regime fiscal padrão</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(
              [
                { id: 'PF_RECEITA_SAUDE', label: 'PF (Receita Saúde)' },
                { id: 'PJ_NFSE', label: 'PJ (CNPJ / Clínica)' },
              ] as const
            ).map((r) => (
              <TouchableOpacity
                key={r.id}
                style={[styles.choiceBtn, taxRegime === r.id && styles.choiceBtnActive]}
                onPress={() => setTaxRegime(r.id)}
              >
                <Text style={[styles.choiceText, taxRegime === r.id && { color: COLORS.white }]}>
                  {r.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Nome / Razão Social no cabeçalho</Text>
          <TextInput
            style={styles.input}
            value={clinicLegalName}
            onChangeText={setClinicLegalName}
          />
          <Text style={styles.label}>CPF ou CNPJ do emissor</Text>
          <TextInput style={styles.input} value={cnpjOrCpf} onChangeText={setCnpjOrCpf} />
          <Text style={styles.label}>Endereço profissional</Text>
          <TextInput style={styles.input} value={clinicAddress} onChangeText={setClinicAddress} />
          <Text style={styles.label}>Descrição padrão do serviço</Text>
          <TextInput style={styles.input} value={receiptDesc} onChangeText={setReceiptDesc} />
          <Text style={styles.label}>Observações no rodapé do PDF</Text>
          <TextInput
            style={[styles.input, { minHeight: 74 }]}
            multiline
            textAlignVertical="top"
            value={receiptFooter}
            onChangeText={setReceiptFooter}
          />

          <Text style={styles.label}>Cor de destaque do PDF</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {ACCENT_PRESETS.map((c) => (
              <TouchableOpacity
                key={c.hex}
                style={[
                  styles.colorChip,
                  accentColor.toUpperCase() === c.hex && { borderColor: c.hex, borderWidth: 2 },
                ]}
                onPress={() => setAccentColor(c.hex)}
              >
                <View style={[styles.colorDot, { backgroundColor: c.hex }]} />
                <Text style={styles.colorName}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, { marginTop: 14 }, savingReceipt && { opacity: 0.6 }]}
            disabled={savingReceipt}
            onPress={handleSaveReceipt}
          >
            <Text style={styles.primaryBtnText}>
              {savingReceipt ? 'Salvando...' : 'Salvar modelo de recibo PDF'}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  tabPill: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tabPillActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  tabPillText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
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
  smallChip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  smallChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  smallChipText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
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
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  smallText: { fontSize: 12, color: COLORS.muted, lineHeight: 18, marginTop: 2 },
  badge: {
    backgroundColor: COLORS.sageSoft,
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeInfo: {
    backgroundColor: COLORS.infoSoft,
    color: COLORS.info,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeMuted: {
    backgroundColor: COLORS.bgSoft,
    color: COLORS.muted,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  labelInline: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  label: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginTop: 10, marginBottom: 4 },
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
  choiceBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    backgroundColor: COLORS.bgSoft,
  },
  choiceBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  choiceText: { fontSize: 11, fontWeight: '700', color: COLORS.text },
  colorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  colorDot: { width: 14, height: 14, borderRadius: 7 },
  colorName: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
});
