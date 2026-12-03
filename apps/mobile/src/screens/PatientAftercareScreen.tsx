import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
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
  formatBlockAnswer,
  MobileBlocksRenderer,
} from '../components/MobileBlocksRenderer';
import { mobileFetch } from '../lib/api';
import { CARD_SHADOW, COLORS, formatDateTime, formatShortDate } from '../theme';
import {
  AftercareTaskItem,
  MOOD_TAGS,
  MoodEntryItem,
  PendingIntakeItem,
  RecommendationItem,
} from '../types';

const DIFFICULTY_OPTS = [
  { v: 1, label: 'Leve' },
  { v: 2, label: 'Tranquila' },
  { v: 3, label: 'Moderada' },
  { v: 4, label: 'Desafiadora' },
  { v: 5, label: 'Intensa' },
];

export function PatientAftercareScreen({
  tasks,
  recommendations,
  moods,
  pendingIntakes,
  refreshing,
  onRefresh,
}: {
  tasks: AftercareTaskItem[];
  recommendations: RecommendationItem[];
  moods: MoodEntryItem[];
  pendingIntakes: PendingIntakeItem[];
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [section, setSection] = useState<'TASKS' | 'MOOD' | 'RECS'>('TASKS');
  const [taskFilter, setTaskFilter] = useState<'ACTIVE' | 'COMPLETED' | 'ALL'>('ACTIVE');
  const [recFilter, setRecFilter] = useState<'ALL' | 'FAVORITES' | 'SAVED' | 'COMPLETED'>('ALL');
  const [togglingCheckId, setTogglingCheckId] = useState<string | null>(null);

  // Modal de tarefa (única ou novo registro contínuo)
  const [activeTask, setActiveTask] = useState<AftercareTaskItem | null>(null);
  const [taskModalMode, setTaskModalMode] = useState<'SINGLE' | 'NEW_ENTRY'>('SINGLE');
  const [responsesDraft, setResponsesDraft] = useState<Record<string, unknown>>({});
  const [reflectionDraft, setReflectionDraft] = useState('');
  const [difficultyDraft, setDifficultyDraft] = useState<number | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [expandedEntries, setExpandedEntries] = useState<Record<string, boolean>>({});

  // Modal de Acolhimento Inicial
  const [activeIntake, setActiveIntake] = useState<PendingIntakeItem | null>(null);
  const [intakeResponses, setIntakeResponses] = useState<Record<string, unknown>>({});
  const [intakeFallback, setIntakeFallback] = useState('');
  const [savingIntake, setSavingIntake] = useState(false);

  // Diário Emocional
  const [moodScore, setMoodScore] = useState(4);
  const [anxietyScore, setAnxietyScore] = useState(2);
  const [energyScore, setEnergyScore] = useState(3);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [moodNote, setMoodNote] = useState('');
  const [shareMood, setShareMood] = useState(true);
  const [savingMood, setSavingMood] = useState(false);

  // Resgatar código de convite direto
  const [inviteCode, setInviteCode] = useState('');
  const [redeemingInvite, setRedeemingInvite] = useState(false);

  // Recomendações — modal de anotação
  const [noteRec, setNoteRec] = useState<RecommendationItem | null>(null);
  const [recNoteText, setRecNoteText] = useState('');

  const unsubmittedIntakes = pendingIntakes.filter((i) => !i.submitted);
  const submittedIntakes = pendingIntakes.filter((i) => i.submitted);
  const completedCount = tasks.filter((t) => t.status === 'COMPLETED').length;
  const progressPct = tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  const visibleTasks = tasks.filter((t) => {
    if (taskFilter === 'ACTIVE') return t.status !== 'COMPLETED';
    if (taskFilter === 'COMPLETED') return t.status === 'COMPLETED';
    return true;
  });

  const visibleRecs = recommendations.filter((r) => {
    if (recFilter === 'FAVORITES') return r.isFavorite;
    if (recFilter === 'SAVED') return r.status === 'SAVED' || r.status === 'IN_PROGRESS';
    if (recFilter === 'COMPLETED') return r.status === 'COMPLETED';
    return true;
  });

  async function handleToggleChecklistInline(
    task: AftercareTaskItem,
    blockId: string,
    optionIndex: number,
  ) {
    const key = `${task.id}:${blockId}:${optionIndex}`;
    setTogglingCheckId(key);
    try {
      const currentResponses = { ...(task.worksheetResponses || {}) };
      const existing = Array.isArray(currentResponses[blockId])
        ? (currentResponses[blockId] as number[])
        : [];
      const nextArr = existing.includes(optionIndex)
        ? existing.filter((x) => x !== optionIndex)
        : [...existing, optionIndex];
      currentResponses[blockId] = nextArr;
      await mobileFetch(`/aftercare/tasks/${task.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: task.status === 'PENDING' ? 'IN_PROGRESS' : task.status,
          worksheetResponses: currentResponses,
        }),
      });
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível marcar item.');
    } finally {
      setTogglingCheckId(null);
    }
  }

  async function handleCompleteContinuousCycle(task: AftercareTaskItem) {
    try {
      await mobileFetch(`/aftercare/tasks/${task.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      Alert.alert('Ciclo concluído!', 'Atividade marcada como concluída.');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao concluir.');
    }
  }

  function openTask(task: AftercareTaskItem, mode: 'SINGLE' | 'NEW_ENTRY') {
    setActiveTask(task);
    setTaskModalMode(mode);
    if (mode === 'NEW_ENTRY') {
      setResponsesDraft({});
      setReflectionDraft('');
      setDifficultyDraft(null);
    } else {
      setResponsesDraft(task.worksheetResponses ? { ...task.worksheetResponses } : {});
      setReflectionDraft(task.patientReflection || '');
      setDifficultyDraft(task.difficultyRating ?? null);
    }
  }

  async function saveTask(targetStatus: 'IN_PROGRESS' | 'COMPLETED') {
    if (!activeTask) return;
    setSavingTask(true);
    try {
      if (taskModalMode === 'NEW_ENTRY') {
        await mobileFetch(`/aftercare/tasks/${activeTask.id}/entries`, {
          method: 'POST',
          body: JSON.stringify({
            responses: responsesDraft,
            reflection: reflectionDraft.trim() || undefined,
            ...(difficultyDraft ? { difficultyRating: difficultyDraft } : {}),
          }),
        });
        setExpandedEntries((prev) => ({ ...prev, [activeTask.id]: true }));
        Alert.alert('Registro salvo!', 'Sua nova entrada datada foi adicionada à linha do tempo.');
      } else {
        await mobileFetch(`/aftercare/tasks/${activeTask.id}/progress`, {
          method: 'PATCH',
          body: JSON.stringify({
            status: targetStatus,
            patientReflection: reflectionDraft.trim() || undefined,
            ...(Object.keys(responsesDraft).length > 0
              ? { worksheetResponses: responsesDraft }
              : {}),
            ...(difficultyDraft ? { difficultyRating: difficultyDraft } : {}),
          }),
        });
        Alert.alert(
          'Aftercare',
          targetStatus === 'COMPLETED'
            ? 'Atividade concluída e sincronizada com seu psicólogo!'
            : 'Rascunho salvo com segurança!',
        );
      }
      setActiveTask(null);
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleDeleteEntry(taskId: string, entryId: string) {
    try {
      await mobileFetch(`/aftercare/tasks/${taskId}/entries/${entryId}`, { method: 'DELETE' });
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível excluir.');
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
      Alert.alert('Enviado!', 'Seu questionário de chegada foi enviado com segurança.');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível enviar.');
    } finally {
      setSavingIntake(false);
    }
  }

  async function handleSaveMood() {
    setSavingMood(true);
    try {
      await mobileFetch('/aftercare/mood', {
        method: 'POST',
        body: JSON.stringify({
          moodScore,
          anxietyScore,
          energyScore,
          tags: selectedTags,
          note: moodNote.trim() || undefined,
          sharedWithPsychologist: shareMood,
        }),
      });
      setMoodNote('');
      setSelectedTags([]);
      Alert.alert('Diário Emocional', 'Registro salvo com segurança!');
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao salvar humor.');
    } finally {
      setSavingMood(false);
    }
  }

  async function handleRedeemInviteInline() {
    if (!inviteCode.trim()) return;
    setRedeemingInvite(true);
    try {
      const res = await mobileFetch<{ psychologistName: string }>(
        '/profiles/patient/redeem-invite',
        {
          method: 'POST',
          body: JSON.stringify({ inviteCode: inviteCode.trim() }),
        },
      );
      setInviteCode('');
      Alert.alert('Vínculo criado!', `Você agora está vinculado(a) a ${res.psychologistName}.`);
      await onRefresh();
    } catch (err) {
      Alert.alert('Código inválido', err instanceof Error ? err.message : 'Verifique o código.');
    } finally {
      setRedeemingInvite(false);
    }
  }

  async function updateRec(
    rec: RecommendationItem,
    patch: { status?: 'SAVED' | 'IN_PROGRESS' | 'COMPLETED'; isFavorite?: boolean; patientNote?: string },
  ) {
    try {
      await mobileFetch(`/aftercare/recommendations/${rec.id}/interact`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await onRefresh();
    } catch (err) {
      Alert.alert('Erro', err instanceof Error ? err.message : 'Não foi possível atualizar.');
    }
  }

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        {/* Alerta de Questionário de Acolhimento Inicial pendente */}
        {unsubmittedIntakes.map((intake) => (
          <View key={intake.psychologistId} style={[styles.intakeBanner, CARD_SHADOW]}>
            <Text style={styles.intakeKicker}>Acolhimento Inicial • {intake.psychologistName}</Text>
            <Text style={styles.intakeTitle}>{intake.intakeTitle}</Text>
            <Text style={styles.smallText}>
              {intake.intakeIntroText ||
                'Seu psicólogo preparou algumas perguntas para conhecer você melhor antes das sessões.'}
            </Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                setActiveIntake(intake);
                setIntakeResponses(intake.customResponses ? { ...intake.customResponses } : {});
                setIntakeFallback(intake.mainReason || '');
              }}
            >
              <Text style={styles.primaryBtnText}>Responder agora</Text>
            </TouchableOpacity>
          </View>
        ))}

        {/* Card de progresso */}
        <View style={[styles.progressCard, CARD_SHADOW]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.kicker}>Seu progresso no Aftercare</Text>
            <Text style={styles.progressTitle}>
              {completedCount} de {tasks.length} concluída(s)
            </Text>
          </View>
          <View style={styles.pctBadge}>
            <Text style={styles.pctText}>{progressPct}%</Text>
          </View>
        </View>

        {/* Sub-navegação interna */}
        <View style={styles.segmentRow}>
          {(
            [
              { id: 'TASKS', label: `Atividades (${tasks.length})` },
              { id: 'MOOD', label: `Diário (${moods.length})` },
              { id: 'RECS', label: `Materiais (${recommendations.length})` },
            ] as const
          ).map((s) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.segmentBtn, section === s.id && styles.segmentActive]}
              onPress={() => setSection(s.id)}
            >
              <Text style={[styles.segmentText, section === s.id && { color: COLORS.white }]}>
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* SEÇÃO 1: ATIVIDADES */}
        {section === 'TASKS' && (
          <View style={{ gap: 12 }}>
            <View style={styles.filterRow}>
              {(
                [
                  { id: 'ACTIVE', label: 'Ativas' },
                  { id: 'COMPLETED', label: 'Concluídas' },
                  { id: 'ALL', label: 'Todas' },
                ] as const
              ).map((f) => (
                <TouchableOpacity
                  key={f.id}
                  style={[styles.filterPill, taskFilter === f.id && styles.filterPillActive]}
                  onPress={() => setTaskFilter(f.id)}
                >
                  <Text
                    style={[styles.filterPillText, taskFilter === f.id && { color: COLORS.white }]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {visibleTasks.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.smallText}>Nenhuma atividade neste filtro.</Text>
              </View>
            ) : (
              visibleTasks.map((task) => {
                const blocks = task.customBlocks || [];
                const entries = task.entries || [];
                const entriesOpen = Boolean(expandedEntries[task.id]);

                return (
                  <View key={task.id} style={[styles.card, CARD_SHADOW]}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.badgesRow}>
                        {task.allowMultipleEntries && (
                          <View style={styles.continuousBadge}>
                            <Ionicons name="repeat" size={11} color={COLORS.white} />
                            <Text style={styles.continuousBadgeText}>
                              Contínuo ({entries.length})
                            </Text>
                          </View>
                        )}
                        {task.customCategoryLabel ? (
                          <Text style={styles.tagBadge}>{task.customCategoryLabel}</Text>
                        ) : null}
                        {task.pathwayName ? (
                          <Text style={styles.tagBadge}>{task.pathwayName}</Text>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.statusPill,
                          task.status === 'COMPLETED'
                            ? { backgroundColor: COLORS.successSoft, color: COLORS.success }
                            : task.status === 'IN_PROGRESS'
                              ? { backgroundColor: COLORS.infoSoft, color: COLORS.info }
                              : { backgroundColor: COLORS.accentSoft, color: '#9A5F17' },
                        ]}
                      >
                        {task.status === 'COMPLETED'
                          ? 'Concluída'
                          : task.status === 'IN_PROGRESS'
                            ? 'Em andamento'
                            : 'Pendente'}
                      </Text>
                    </View>

                    <Text style={styles.cardTitle}>{task.title}</Text>
                    <Text style={styles.smallText}>{task.description}</Text>

                    {/* Checklists interativos direto no card (para tarefas não-contínuas) */}
                    {!task.allowMultipleEntries &&
                      blocks
                        .filter((b) => b.type === 'CHECKLIST' && (b.options?.length || 0) > 0)
                        .map((b) => {
                          const checked = Array.isArray(task.worksheetResponses?.[b.id])
                            ? (task.worksheetResponses?.[b.id] as number[])
                            : [];
                          return (
                            <View key={b.id} style={styles.inlineCheckBox}>
                              <Text style={styles.inlineCheckTitle}>{b.label}</Text>
                              {(b.options || []).map((opt, idx) => {
                                const isDone = checked.includes(idx);
                                const busy = togglingCheckId === `${task.id}:${b.id}:${idx}`;
                                return (
                                  <TouchableOpacity
                                    key={idx}
                                    style={styles.inlineCheckRow}
                                    disabled={busy}
                                    onPress={() => handleToggleChecklistInline(task, b.id, idx)}
                                  >
                                    <Ionicons
                                      name={isDone ? 'checkbox' : 'square-outline'}
                                      size={18}
                                      color={isDone ? COLORS.primary : COLORS.subtle}
                                    />
                                    <Text
                                      style={[
                                        styles.inlineCheckText,
                                        isDone && {
                                          textDecorationLine: 'line-through',
                                          color: COLORS.subtle,
                                        },
                                      ]}
                                    >
                                      {opt}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          );
                        })}

                    {task.psychologistFeedback ? (
                      <View style={styles.feedbackBox}>
                        <Text style={styles.feedbackLabel}>Retorno do seu psicólogo:</Text>
                        <Text style={styles.feedbackText}>{task.psychologistFeedback}</Text>
                      </View>
                    ) : null}

                    {/* Histórico de entradas contínuas */}
                    {task.allowMultipleEntries && entries.length > 0 && (
                      <View style={styles.entriesBox}>
                        <TouchableOpacity
                          style={styles.entriesHeader}
                          onPress={() =>
                            setExpandedEntries((prev) => ({
                              ...prev,
                              [task.id]: !prev[task.id],
                            }))
                          }
                        >
                          <Text style={styles.entriesTitle}>
                            Registros anteriores ({entries.length})
                          </Text>
                          <Ionicons
                            name={entriesOpen ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={COLORS.primary}
                          />
                        </TouchableOpacity>
                        {entriesOpen &&
                          entries.map((entry) => (
                            <View key={entry.id} style={styles.entryItem}>
                              <View style={styles.entryTop}>
                                <Text style={styles.entryDate}>
                                  {formatDateTime(entry.entryDate)}
                                </Text>
                                <TouchableOpacity
                                  onPress={() => handleDeleteEntry(task.id, entry.id)}
                                >
                                  <Text style={styles.deleteLink}>Excluir</Text>
                                </TouchableOpacity>
                              </View>
                              {blocks.map((b) => {
                                const ans = formatBlockAnswer(b, entry.responses?.[b.id]);
                                if (!ans) return null;
                                return (
                                  <Text key={b.id} style={styles.entryAns}>
                                    <Text style={{ fontWeight: '700' }}>{b.label}: </Text>
                                    {ans}
                                  </Text>
                                );
                              })}
                              {entry.reflection ? (
                                <Text style={styles.entryReflection}>“{entry.reflection}”</Text>
                              ) : null}
                            </View>
                          ))}
                      </View>
                    )}

                    <View style={styles.cardActions}>
                      {task.allowMultipleEntries ? (
                        <>
                          <TouchableOpacity
                            style={[styles.primaryBtn, { flex: 1 }]}
                            onPress={() => openTask(task, 'NEW_ENTRY')}
                          >
                            <Text style={styles.primaryBtnText}>+ Novo registro</Text>
                          </TouchableOpacity>
                          {task.status !== 'COMPLETED' && (
                            <TouchableOpacity
                              style={styles.outlineBtn}
                              onPress={() => handleCompleteContinuousCycle(task)}
                            >
                              <Text style={styles.outlineBtnText}>Concluir ciclo</Text>
                            </TouchableOpacity>
                          )}
                        </>
                      ) : (
                        <TouchableOpacity
                          style={[
                            task.status === 'COMPLETED' ? styles.outlineBtn : styles.primaryBtn,
                            { flex: 1 },
                          ]}
                          onPress={() => openTask(task, 'SINGLE')}
                        >
                          <Text
                            style={
                              task.status === 'COMPLETED'
                                ? styles.outlineBtnText
                                : styles.primaryBtnText
                            }
                          >
                            {task.status === 'COMPLETED'
                              ? 'Rever ou editar respostas'
                              : blocks.length > 0
                                ? `Abrir atividade (${blocks.length} blocos)`
                                : 'Responder atividade'}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}

            {/* Questionários de Acolhimento já enviados (rever/editar) */}
            {submittedIntakes.length > 0 && (
              <View style={[styles.card, CARD_SHADOW]}>
                <Text style={styles.kicker}>Acolhimento inicial enviado</Text>
                {submittedIntakes.map((intake) => (
                  <View key={intake.psychologistId} style={styles.submittedIntakeRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.inlineCheckTitle}>{intake.intakeTitle}</Text>
                      <Text style={styles.smallText}>
                        {intake.psychologistName}
                        {intake.submittedAt ? ` • ${formatShortDate(intake.submittedAt)}` : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.outlineBtn}
                      onPress={() => {
                        setActiveIntake(intake);
                        setIntakeResponses(
                          intake.customResponses ? { ...intake.customResponses } : {},
                        );
                        setIntakeFallback(intake.mainReason || '');
                      }}
                    >
                      <Text style={styles.outlineBtnText}>Rever</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* Resgatar código do psicólogo */}
            <View style={[styles.card, CARD_SHADOW]}>
              <Text style={styles.kicker}>Código do seu psicólogo</Text>
              <Text style={styles.smallText}>
                Já faz terapia com um profissional na Psicolaria? Vincule-se diretamente aqui:
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  autoCapitalize="characters"
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  placeholder="Ex: PSI-DRAANA"
                  placeholderTextColor={COLORS.subtle}
                />
                <TouchableOpacity
                  style={[styles.primaryBtn, { paddingHorizontal: 16, marginTop: 0 }]}
                  disabled={redeemingInvite}
                  onPress={handleRedeemInviteInline}
                >
                  <Text style={styles.primaryBtnText}>
                    {redeemingInvite ? '...' : 'Vincular'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* SEÇÃO 2: DIÁRIO EMOCIONAL COMPLETO */}
        {section === 'MOOD' && (
          <View style={{ gap: 12 }}>
            <View style={[styles.card, CARD_SHADOW]}>
              <Text style={styles.cardTitle}>Registrar como estou hoje</Text>

              {(
                [
                  { label: 'Humor', val: moodScore, set: setMoodScore, color: COLORS.primary },
                  { label: 'Ansiedade', val: anxietyScore, set: setAnxietyScore, color: COLORS.accent },
                  { label: 'Energia', val: energyScore, set: setEnergyScore, color: COLORS.info },
                ] as const
              ).map((metric) => (
                <View key={metric.label} style={{ marginTop: 10 }}>
                  <Text style={styles.metricLabel}>
                    {metric.label}: {metric.val}/5
                  </Text>
                  <View style={styles.moodRow}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <TouchableOpacity
                        key={n}
                        style={[
                          styles.moodPill,
                          metric.val === n && { backgroundColor: metric.color, borderColor: metric.color },
                        ]}
                        onPress={() => metric.set(n)}
                      >
                        <Text
                          style={[styles.moodPillText, metric.val === n && { color: COLORS.white }]}
                        >
                          {n}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ))}

              <Text style={[styles.metricLabel, { marginTop: 12 }]}>Contexto do dia</Text>
              <View style={styles.chipWrap}>
                {MOOD_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <TouchableOpacity
                      key={tag}
                      style={[styles.tagChip, active && styles.tagChipActive]}
                      onPress={() =>
                        setSelectedTags((prev) =>
                          prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                        )
                      }
                    >
                      <Text style={[styles.tagChipText, active && { color: COLORS.white }]}>
                        {tag}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                style={[styles.input, { minHeight: 74, marginTop: 12 }]}
                multiline
                textAlignVertical="top"
                value={moodNote}
                onChangeText={setMoodNote}
                placeholder="Anote pensamentos, emoções ou conquistas de hoje..."
                placeholderTextColor={COLORS.subtle}
              />

              <View style={styles.switchRow}>
                <Text style={styles.smallText}>Compartilhar com meu psicólogo</Text>
                <Switch
                  value={shareMood}
                  onValueChange={setShareMood}
                  trackColor={{ true: COLORS.primary }}
                />
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, savingMood && { opacity: 0.6 }]}
                disabled={savingMood}
                onPress={handleSaveMood}
              >
                <Text style={styles.primaryBtnText}>
                  {savingMood ? 'Salvando...' : 'Salvar registro emocional'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Gráfico visual de evolução do humor (últimos 7 registros) */}
            {moods.length > 0 && (
              <View style={[styles.card, CARD_SHADOW]}>
                <Text style={styles.kicker}>Evolução recente do humor</Text>
                <View style={styles.moodBarsWrap}>
                  {moods
                    .slice(0, 7)
                    .reverse()
                    .map((m) => (
                      <View key={m.id} style={styles.moodBarCol}>
                        <Text style={styles.moodBarVal}>{m.moodScore}</Text>
                        <View style={styles.moodBarTrack}>
                          <View
                            style={[
                              styles.moodBarFill,
                              { height: `${Math.max(16, (m.moodScore / 5) * 100)}%` },
                            ]}
                          />
                        </View>
                        <Text style={styles.moodBarDate}>
                          {formatShortDate(m.createdAt).slice(0, 5)}
                        </Text>
                      </View>
                    ))}
                </View>
              </View>
            )}

            {moods.slice(0, 8).map((m) => (
              <View key={m.id} style={[styles.card, CARD_SHADOW]}>
                <View style={styles.cardTopRow}>
                  <Text style={styles.cardTitle}>
                    Humor {m.moodScore}/5
                    {m.anxietyScore ? ` • Ans. ${m.anxietyScore}/5` : ''}
                    {m.energyScore ? ` • Ener. ${m.energyScore}/5` : ''}
                  </Text>
                  <Text style={styles.smallText}>{formatShortDate(m.createdAt)}</Text>
                </View>
                {m.tags && m.tags.length > 0 ? (
                  <Text style={styles.tagLine}>{m.tags.join(' • ')}</Text>
                ) : null}
                {m.note ? <Text style={styles.smallText}>{m.note}</Text> : null}
              </View>
            ))}
          </View>
        )}

        {/* SEÇÃO 3: RECOMENDAÇÕES */}
        {section === 'RECS' && (
          <View style={{ gap: 12 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {(
                [
                  { id: 'ALL', label: `Todas (${recommendations.length})` },
                  { id: 'FAVORITES', label: 'Favoritas' },
                  { id: 'SAVED', label: 'Para ver' },
                  { id: 'COMPLETED', label: 'Concluídas' },
                ] as const
              ).map((f) => (
                <TouchableOpacity
                  key={f.id}
                  style={[styles.filterPill, recFilter === f.id && styles.filterPillActive]}
                  onPress={() => setRecFilter(f.id)}
                >
                  <Text
                    style={[styles.filterPillText, recFilter === f.id && { color: COLORS.white }]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {visibleRecs.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.smallText}>
                  {recommendations.length === 0
                    ? 'Quando seu psicólogo indicar livros, vídeos ou podcasts, eles aparecerão aqui.'
                    : 'Nenhum material neste filtro.'}
                </Text>
              </View>
            ) : (
              visibleRecs.map((rec) => (
                <View key={rec.id} style={[styles.card, CARD_SHADOW]}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.tagBadge}>{rec.customTypeLabel || rec.type}</Text>
                    <TouchableOpacity
                      onPress={() => updateRec(rec, { isFavorite: !rec.isFavorite })}
                    >
                      <Ionicons
                        name={rec.isFavorite ? 'heart' : 'heart-outline'}
                        size={20}
                        color={rec.isFavorite ? COLORS.accent : COLORS.subtle}
                      />
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.cardTitle, { marginTop: 6 }]}>{rec.title}</Text>
                  {rec.description ? <Text style={styles.smallText}>{rec.description}</Text> : null}
                  {rec.patientNote ? (
                    <Text style={styles.insightBox}>Seu insight: “{rec.patientNote}”</Text>
                  ) : null}

                  <View style={styles.recActions}>
                    {(['SAVED', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => (
                      <TouchableOpacity
                        key={st}
                        style={[
                          styles.statusMiniBtn,
                          rec.status === st && styles.statusMiniBtnActive,
                        ]}
                        onPress={() => updateRec(rec, { status: st })}
                      >
                        <Text
                          style={[
                            styles.statusMiniText,
                            rec.status === st && { color: COLORS.white },
                          ]}
                        >
                          {st === 'SAVED' ? 'Para ver' : st === 'IN_PROGRESS' ? 'Vendo' : 'Feito'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <View style={styles.recLinksRow}>
                    {rec.url ? (
                      <TouchableOpacity onPress={() => Linking.openURL(rec.url!)}>
                        <Text style={styles.linkText}>Abrir material ↗</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() => {
                        setNoteRec(rec);
                        setRecNoteText(rec.patientNote || '');
                      }}
                    >
                      <Text style={styles.linkText}>
                        {rec.patientNote ? 'Editar insight' : '+ Anotar insight'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* MODAL: INTERAÇÃO COM ATIVIDADE MODULAR / CONTÍNUA */}
      <Modal
        visible={Boolean(activeTask)}
        animationType="slide"
        onRequestClose={() => setActiveTask(null)}
      >
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={[styles.cardTitle, { flex: 1, marginBottom: 0 }]}>
              {taskModalMode === 'NEW_ENTRY'
                ? `Novo registro — ${activeTask?.title}`
                : activeTask?.title}
            </Text>
            <TouchableOpacity onPress={() => setActiveTask(null)} style={{ padding: 6 }}>
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            {activeTask ? (
              <>
                <Text style={styles.smallText}>{activeTask.description}</Text>

                {activeTask.customBlocks && activeTask.customBlocks.length > 0 ? (
                  <View style={{ marginTop: 14 }}>
                    <MobileBlocksRenderer
                      blocks={activeTask.customBlocks}
                      values={responsesDraft}
                      onChange={setResponsesDraft}
                    />
                  </View>
                ) : null}

                <Text style={[styles.metricLabel, { marginTop: 16 }]}>
                  Como você se sentiu ao fazer esta proposta?
                </Text>
                <View style={styles.chipWrap}>
                  {DIFFICULTY_OPTS.map((opt) => {
                    const active = difficultyDraft === opt.v;
                    return (
                      <TouchableOpacity
                        key={opt.v}
                        style={[styles.tagChip, active && styles.tagChipActive]}
                        onPress={() => setDifficultyDraft(active ? null : opt.v)}
                      >
                        <Text style={[styles.tagChipText, active && { color: COLORS.white }]}>
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.metricLabel, { marginTop: 14 }]}>
                  Comentário / reflexão (opcional)
                </Text>
                <TextInput
                  style={[styles.input, { minHeight: 84 }]}
                  multiline
                  textAlignVertical="top"
                  value={reflectionDraft}
                  onChangeText={setReflectionDraft}
                  placeholder="Algo que queira levar para a próxima sessão..."
                  placeholderTextColor={COLORS.subtle}
                />

                {taskModalMode === 'NEW_ENTRY' ? (
                  <TouchableOpacity
                    style={[styles.primaryBtn, savingTask && { opacity: 0.6 }]}
                    disabled={savingTask}
                    onPress={() => saveTask('IN_PROGRESS')}
                  >
                    <Text style={styles.primaryBtnText}>
                      {savingTask ? 'Salvando...' : 'Salvar registro de hoje'}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <View style={{ gap: 8, marginTop: 8 }}>
                    <TouchableOpacity
                      style={styles.outlineBtn}
                      disabled={savingTask}
                      onPress={() => saveTask('IN_PROGRESS')}
                    >
                      <Text style={styles.outlineBtnText}>Salvar rascunho</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.primaryBtn, savingTask && { opacity: 0.6 }]}
                      disabled={savingTask}
                      onPress={() => saveTask('COMPLETED')}
                    >
                      <Text style={styles.primaryBtnText}>
                        {savingTask ? 'Salvando...' : 'Concluir atividade'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {/* MODAL: ACOLHIMENTO INICIAL */}
      <Modal
        visible={Boolean(activeIntake)}
        animationType="slide"
        onRequestClose={() => setActiveIntake(null)}
      >
        <View style={styles.modalScreen}>
          <View style={styles.modalHeader}>
            <Text style={[styles.cardTitle, { flex: 1, marginBottom: 0 }]}>
              {activeIntake?.intakeTitle}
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
                    placeholder="O que trouxe você para a psicoterapia neste momento?"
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

      {/* MODAL: ANOTAR INSIGHT NA RECOMENDAÇÃO */}
      <Modal
        visible={Boolean(noteRec)}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteRec(null)}
      >
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogBox}>
            <Text style={styles.cardTitle}>{noteRec?.title}</Text>
            <TextInput
              style={[styles.input, { minHeight: 80 }]}
              multiline
              textAlignVertical="top"
              value={recNoteText}
              onChangeText={setRecNoteText}
              placeholder="O que chamou sua atenção neste material?"
              placeholderTextColor={COLORS.subtle}
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <TouchableOpacity
                style={[styles.outlineBtn, { flex: 1, marginTop: 0 }]}
                onPress={() => setNoteRec(null)}
              >
                <Text style={styles.outlineBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]}
                onPress={async () => {
                  if (noteRec) {
                    await updateRec(noteRec, { patientNote: recNoteText.trim() });
                    setNoteRec(null);
                  }
                }}
              >
                <Text style={styles.primaryBtnText}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 36, gap: 12 },
  intakeBanner: {
    backgroundColor: COLORS.sageSoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#C9D8D0',
    padding: 16,
  },
  intakeKicker: { fontSize: 11, fontWeight: '800', color: COLORS.primary, textTransform: 'uppercase' },
  intakeTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text, marginVertical: 4 },
  progressCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: { fontSize: 11, fontWeight: '700', color: COLORS.primary, textTransform: 'uppercase' },
  progressTitle: { fontSize: 18, fontWeight: '800', color: COLORS.text, marginTop: 2 },
  pctBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 4,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.sageSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pctText: { fontSize: 14, fontWeight: '800', color: COLORS.primary },
  segmentRow: { flexDirection: 'row', gap: 6 },
  segmentBtn: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: '#EAE6DF',
    paddingVertical: 10,
    alignItems: 'center',
  },
  segmentActive: { backgroundColor: COLORS.primary },
  segmentText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  filterRow: { flexDirection: 'row', gap: 8 },
  filterPill: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  filterPillActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  filterPillText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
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
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  continuousBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  continuousBadgeText: { color: COLORS.white, fontSize: 10, fontWeight: '700' },
  tagBadge: {
    backgroundColor: COLORS.sageSoft,
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  statusPill: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text, marginTop: 6, marginBottom: 4 },
  smallText: { fontSize: 13, color: COLORS.muted, lineHeight: 19 },
  feedbackBox: {
    marginTop: 10,
    backgroundColor: COLORS.successSoft,
    borderRadius: 10,
    padding: 10,
  },
  feedbackLabel: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  feedbackText: { fontSize: 12, color: COLORS.primaryDark, marginTop: 2 },
  entriesBox: {
    marginTop: 10,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
    gap: 8,
  },
  entriesHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  entriesTitle: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  entryItem: {
    backgroundColor: COLORS.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 10,
    gap: 4,
  },
  entryTop: { flexDirection: 'row', justifyContent: 'space-between' },
  entryDate: { fontSize: 11, fontWeight: '700', color: COLORS.text },
  deleteLink: { fontSize: 11, fontWeight: '700', color: COLORS.danger },
  entryAns: { fontSize: 12, color: COLORS.text },
  entryReflection: { fontSize: 12, fontStyle: 'italic', color: COLORS.muted },
  cardActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 8,
  },
  outlineBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  metricLabel: { fontSize: 12, fontWeight: '700', color: COLORS.text, marginBottom: 6 },
  moodRow: { flexDirection: 'row', gap: 8 },
  moodPill: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodPillText: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: {
    borderRadius: 99,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  tagChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  tagChipText: { fontSize: 12, fontWeight: '600', color: COLORS.muted },
  input: {
    backgroundColor: COLORS.bgSoft,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  tagLine: { fontSize: 11, fontWeight: '700', color: COLORS.primary, marginBottom: 4 },
  insightBox: {
    marginTop: 8,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 8,
    padding: 8,
    fontSize: 12,
    fontStyle: 'italic',
    color: COLORS.primaryDark,
  },
  recActions: { flexDirection: 'row', gap: 6, marginTop: 10 },
  statusMiniBtn: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bgSoft,
    paddingVertical: 7,
    alignItems: 'center',
  },
  statusMiniBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  statusMiniText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  recLinksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  linkText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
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
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 36, 32, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  dialogBox: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    padding: 18,
    gap: 8,
  },
  inlineCheckBox: {
    marginTop: 10,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.borderSoft,
    padding: 10,
    gap: 6,
  },
  inlineCheckTitle: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  inlineCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  inlineCheckText: { fontSize: 13, color: COLORS.text, flex: 1 },
  submittedIntakeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderSoft,
  },
  moodBarsWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 10,
  },
  moodBarCol: { flex: 1, alignItems: 'center', gap: 3 },
  moodBarVal: { fontSize: 10, fontWeight: '700', color: COLORS.primary },
  moodBarTrack: {
    width: '75%',
    height: 56,
    backgroundColor: COLORS.bgSoft,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  moodBarFill: { width: '100%', backgroundColor: COLORS.primary, borderRadius: 6 },
  moodBarDate: { fontSize: 9, color: COLORS.subtle },
});
