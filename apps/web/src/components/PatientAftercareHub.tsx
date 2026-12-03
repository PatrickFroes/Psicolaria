'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ExternalLink,
  Heart,
  ListChecks,
  MessageCircleHeart,
  Play,
  Plus,
  Repeat,
  Save,
  Smile,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AftercareBlock,
  MOOD_CONTEXT_TAGS,
  RECOMMENDATION_TYPE_LABELS,
  WORKSHEET_DEFINITIONS,
  WorksheetType,
} from '@psicolaria/shared';
import { ApiError, apiFetch } from '@/lib/api';
import {
  AftercareBlocksRenderer,
  formatAftercareBlockAnswer,
} from './AftercareBlocksRenderer';
import { IntroVideoPlayer } from './IntroVideoPlayer';
import { NativeModal } from './NativeModal';

export interface PatientAftercareTaskEntry {
  id: string;
  entryDate: string;
  responses: Record<string, unknown>;
  reflection: string | null;
  difficultyRating: number | null;
}

export interface PatientAftercareTask {
  id: string;
  title: string;
  description: string;
  category: string;
  customCategoryLabel?: string | null;
  worksheetType: WorksheetType | null;
  pathwayName: string | null;
  frequencyLabel?: string | null;
  resourceUrl?: string | null;
  checklistItems?: string[];
  customBlocks?: AftercareBlock[];
  allowMultipleEntries?: boolean;
  entries?: PatientAftercareTaskEntry[];
  checklistCompleted?: number[];
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
  dueDate: string | null;
  patientReflection: string | null;
  worksheetResponses: Record<string, unknown> | null;
  difficultyRating?: number | null;
  psychologistFeedback?: string | null;
  psychologistFeedbackAt?: string | null;
  psychologistName?: string;
}

export interface PatientRecommendation {
  id: string;
  title: string;
  type: string;
  customTypeLabel?: string | null;
  description: string | null;
  url: string | null;
  status?: 'SAVED' | 'IN_PROGRESS' | 'COMPLETED';
  isFavorite?: boolean;
  patientNote?: string | null;
  psychologist?: { user: { name: string } };
}

export interface PatientMoodItem {
  id: string;
  moodScore: number;
  anxietyScore: number | null;
  energyScore: number | null;
  note: string | null;
  tags?: string[];
  sharedWithPsychologist: boolean;
  createdAt: string;
}

const DIFFICULTY_OPTIONS = [
  { value: 1, label: 'Muito leve' },
  { value: 2, label: 'Tranquila' },
  { value: 3, label: 'Moderada' },
  { value: 4, label: 'Desafiadora' },
  { value: 5, label: 'Intensa' },
];

export function PatientAftercareHub({
  tasks,
  recommendations,
  moods,
  onReload,
  onNotify,
}: {
  tasks: PatientAftercareTask[];
  recommendations: PatientRecommendation[];
  moods: PatientMoodItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [taskFilter, setTaskFilter] = useState<'ACTIVE' | 'COMPLETED' | 'ALL'>('ACTIVE');
  const [recFilter, setRecFilter] = useState<'ALL' | 'FAVORITE' | 'SAVED' | 'COMPLETED'>('ALL');

  // Modal de interação com tarefa (modo padrão OU modo novo registro contínuo)
  const [activeTask, setActiveTask] = useState<PatientAftercareTask | null>(null);
  const [modalMode, setModalMode] = useState<'SINGLE' | 'NEW_ENTRY'>('SINGLE');
  const [reflection, setReflection] = useState('');
  const [responsesDraft, setResponsesDraft] = useState<Record<string, unknown>>({});
  const [legacyChecklistDraft, setLegacyChecklistDraft] = useState<number[]>([]);
  const [difficultyDraft, setDifficultyDraft] = useState<number | null>(null);
  const [savingTask, setSavingTask] = useState(false);
  const [expandedEntries, setExpandedEntries] = useState<Record<string, boolean>>({});
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  // Interação em recomendações
  const [expandedRecNotes, setExpandedRecNotes] = useState<Record<string, boolean>>({});
  const [recNoteDrafts, setRecNoteDrafts] = useState<Record<string, string>>({});
  const [expandedVideoRecs, setExpandedVideoRecs] = useState<Record<string, boolean>>({});
  const [savingRecId, setSavingRecId] = useState<string | null>(null);

  // Diário emocional
  const [moodScore, setMoodScore] = useState(4);
  const [anxietyScore, setAnxietyScore] = useState(2);
  const [energyScore, setEnergyScore] = useState(3);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [moodNote, setMoodNote] = useState('');
  const [shareMood, setShareMood] = useState(true);
  const [savingMood, setSavingMood] = useState(false);

  function openTaskModal(task: PatientAftercareTask, mode: 'SINGLE' | 'NEW_ENTRY' = 'SINGLE') {
    setActiveTask(task);
    setModalMode(mode);
    if (mode === 'NEW_ENTRY') {
      setReflection('');
      setResponsesDraft({});
      setLegacyChecklistDraft([]);
      setDifficultyDraft(null);
    } else {
      setReflection(task.patientReflection || '');
      setResponsesDraft(task.worksheetResponses ? { ...task.worksheetResponses } : {});
      setLegacyChecklistDraft(task.checklistCompleted || []);
      setDifficultyDraft(task.difficultyRating ?? null);
    }
  }

  async function saveNewContinuousEntry() {
    if (!activeTask) return;
    setSavingTask(true);
    try {
      await apiFetch(`/aftercare/tasks/${activeTask.id}/entries`, {
        method: 'POST',
        body: JSON.stringify({
          responses: responsesDraft,
          reflection: reflection.trim() || undefined,
          ...(difficultyDraft ? { difficultyRating: difficultyDraft } : {}),
        }),
      });
      setActiveTask(null);
      setExpandedEntries((prev) => ({ ...prev, [activeTask.id]: true }));
      onNotify('Novo registro salvo na linha do tempo com criptografia AES-256-GCM!');
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Erro ao salvar novo registro.');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleDeleteTaskEntry(taskId: string, entryId: string) {
    setDeletingEntryId(entryId);
    try {
      await apiFetch(`/aftercare/tasks/${taskId}/entries/${entryId}`, {
        method: 'DELETE',
      });
      onNotify('Registro removido do histórico desta atividade.');
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Não foi possível remover o registro.');
    } finally {
      setDeletingEntryId(null);
    }
  }

  async function handleCompleteContinuousCycle(task: PatientAftercareTask) {
    try {
      await apiFetch(`/aftercare/tasks/${task.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'COMPLETED' }),
      });
      onNotify('Ciclo desta atividade marcado como concluído!');
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Não foi possível concluir o ciclo.');
    }
  }

  async function toggleCustomBlockChecklistOnCard(
    task: PatientAftercareTask,
    blockId: string,
    stepIdx: number,
  ) {
    const existingResponses = task.worksheetResponses ? { ...task.worksheetResponses } : {};
    const prevArr = Array.isArray(existingResponses[blockId])
      ? (existingResponses[blockId] as number[]).map(Number)
      : [];
    const nextArr = prevArr.includes(stepIdx)
      ? prevArr.filter((i) => i !== stepIdx)
      : [...prevArr, stepIdx].sort((a, b) => a - b);

    existingResponses[blockId] = nextArr;

    try {
      await apiFetch(`/aftercare/tasks/${task.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: task.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
          worksheetResponses: existingResponses,
        }),
      });
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Não foi possível atualizar o passo.');
    }
  }

  async function toggleLegacyCardChecklistStep(task: PatientAftercareTask, stepIndex: number) {
    const current = task.checklistCompleted || [];
    const next = current.includes(stepIndex)
      ? current.filter((i) => i !== stepIndex)
      : [...current, stepIndex].sort((a, b) => a - b);

    try {
      await apiFetch(`/aftercare/tasks/${task.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: task.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
          checklistCompleted: next,
        }),
      });
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Não foi possível atualizar o passo.');
    }
  }

  async function saveTaskInteraction(targetStatus: 'IN_PROGRESS' | 'COMPLETED') {
    if (!activeTask) return;
    setSavingTask(true);
    try {
      const hasResponses = Object.keys(responsesDraft).length > 0;
      await apiFetch(`/aftercare/tasks/${activeTask.id}/progress`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: targetStatus,
          patientReflection: reflection.trim() || undefined,
          ...(hasResponses ? { worksheetResponses: responsesDraft } : {}),
          ...(activeTask.checklistItems && activeTask.checklistItems.length > 0
            ? { checklistCompleted: legacyChecklistDraft }
            : {}),
          ...(difficultyDraft ? { difficultyRating: difficultyDraft } : {}),
        }),
      });
      setActiveTask(null);
      onNotify(
        targetStatus === 'COMPLETED'
          ? 'Atividade concluída e sincronizada com seu psicólogo!'
          : 'Rascunho salvo com segurança! Você pode continuar quando quiser.',
      );
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Erro ao salvar progresso.');
    } finally {
      setSavingTask(false);
    }
  }

  async function updateRecommendation(
    rec: PatientRecommendation,
    patch: { status?: 'SAVED' | 'IN_PROGRESS' | 'COMPLETED'; isFavorite?: boolean; patientNote?: string },
  ) {
    setSavingRecId(rec.id);
    try {
      await apiFetch(`/aftercare/recommendations/${rec.id}/interact`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (patch.patientNote !== undefined) {
        onNotify('Sua anotação sobre o material foi salva com criptografia AES-256!');
      }
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Erro ao atualizar recomendação.');
    } finally {
      setSavingRecId(null);
    }
  }

  async function handleSaveMood(e: React.FormEvent) {
    e.preventDefault();
    setSavingMood(true);
    try {
      await apiFetch('/aftercare/mood', {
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
      onNotify('Registro emocional salvo com criptografia AES-256-GCM!');
      await onReload();
    } catch (err) {
      onNotify(err instanceof ApiError ? err.message : 'Erro ao salvar diário emocional.');
    } finally {
      setSavingMood(false);
    }
  }

  const filteredTasks = tasks.filter((t) => {
    if (taskFilter === 'ACTIVE') return t.status !== 'COMPLETED';
    if (taskFilter === 'COMPLETED') return t.status === 'COMPLETED';
    return true;
  });

  const filteredRecs = recommendations.filter((r) => {
    if (recFilter === 'FAVORITE') return Boolean(r.isFavorite);
    if (recFilter === 'SAVED') return (r.status || 'SAVED') !== 'COMPLETED';
    if (recFilter === 'COMPLETED') return r.status === 'COMPLETED';
    return true;
  });

  const activeCustomBlocks = activeTask?.customBlocks || [];
  const legacyWorksheetDef =
    activeCustomBlocks.length === 0 && activeTask?.worksheetType
      ? WORKSHEET_DEFINITIONS[activeTask.worksheetType]
      : null;

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-12">
        {/* COLUNA ESQUERDA: ATIVIDADES PERSONALIZADAS + RECOMENDAÇÕES */}
        <div className="space-y-6 lg:col-span-7">
          <section className="psi-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                <ClipboardCheck className="h-5 w-5 text-[#2d4a3e]" />
                Suas Atividades de Aftercare
              </h2>

              <div className="inline-flex rounded-[8px] border border-[#e4e0da] bg-[#faf8f5] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'ACTIVE', label: `Ativas (${tasks.filter((t) => t.status !== 'COMPLETED').length})` },
                    { id: 'COMPLETED', label: `Concluídas (${tasks.filter((t) => t.status === 'COMPLETED').length})` },
                    { id: 'ALL', label: 'Todas' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTaskFilter(f.id)}
                    className={`rounded-[6px] px-2.5 py-1 font-bold transition ${
                      taskFilter === f.id
                        ? 'bg-[#2d4a3e] text-white'
                        : 'text-[#6b7b75] hover:text-[#1a2420]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-4">
              {filteredTasks.length === 0 ? (
                <div className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-6 text-center text-xs text-[#6b7b75]">
                  {taskFilter === 'ACTIVE'
                    ? 'Você está em dia com todas as atividades combinadas com seu psicólogo!'
                    : 'Nenhuma atividade encontrada neste filtro.'}
                </div>
              ) : (
                filteredTasks.map((task) => {
                  const customBlocks = task.customBlocks || [];
                  const cardChecklists = customBlocks.filter(
                    (b) => b.type === 'CHECKLIST' && (b.options?.length ?? 0) > 0,
                  );
                  const cardMediaBlocks = customBlocks.filter(
                    (b) => b.type === 'MEDIA_LINK' && b.url,
                  );
                  const legacySteps = task.checklistItems || [];
                  const legacyDone = task.checklistCompleted || [];

                  return (
                    <article
                      key={task.id}
                      className="rounded-[12px] border border-[#e4e0da] bg-[#faf8f5] p-5 transition hover:border-[#2d4a3e]/40"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {task.allowMultipleEntries && (
                              <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#2d4a3e] px-2 py-0.5 text-[10px] font-bold text-white">
                                <Repeat className="h-3 w-3" />
                                Registro contínuo ({task.entries?.length || 0})
                              </span>
                            )}
                            {task.customCategoryLabel && (
                              <span className="rounded-[4px] bg-[#e8eeea] px-2 py-0.5 text-[10px] font-bold text-[#1e332a]">
                                {task.customCategoryLabel}
                              </span>
                            )}
                            {task.pathwayName && (
                              <span className="rounded-[4px] bg-white px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                                Tema: {task.pathwayName}
                              </span>
                            )}
                            {task.frequencyLabel && (
                              <span className="text-[10px] font-medium text-[#6b7b75]">
                                • {task.frequencyLabel}
                              </span>
                            )}
                          </div>

                          <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                            {task.title}
                          </h3>
                          <p className="whitespace-pre-line text-xs leading-relaxed text-[#6b7b75]">
                            {task.description}
                          </p>
                          {task.dueDate && (
                            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6b7b75]">
                              <Calendar className="h-3 w-3 text-[#2d4a3e]" />
                              Revisão sugerida: {new Date(task.dueDate).toLocaleDateString('pt-BR')}
                            </p>
                          )}
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            task.status === 'COMPLETED'
                              ? 'bg-[#e6f4ec] text-[#2d6a4f]'
                              : task.status === 'IN_PROGRESS'
                                ? 'bg-[#e8f1f5] text-[#24556b]'
                                : 'bg-[#fef3e2] text-[#9a5f17]'
                          }`}
                        >
                          {task.status === 'COMPLETED'
                            ? 'Concluída'
                            : task.status === 'IN_PROGRESS'
                              ? 'Em andamento'
                              : 'Pendente'}
                        </span>
                      </div>

                      {/* Checklists modulares clicáveis direto no cartão */}
                      {cardChecklists.map((blk) => {
                        const opts = blk.options || [];
                        const rawDone = task.worksheetResponses?.[blk.id];
                        const doneArr = Array.isArray(rawDone) ? rawDone.map(Number) : [];
                        const pct = opts.length > 0 ? Math.round((doneArr.length / opts.length) * 100) : 0;

                        return (
                          <div
                            key={blk.id}
                            className="mt-3.5 rounded-[10px] border border-[#e4e0da] bg-white p-3.5"
                          >
                            <div className="mb-2 flex items-center justify-between text-[11px]">
                              <span className="inline-flex items-center gap-1.5 font-bold text-[#2d4a3e]">
                                <ListChecks className="h-3.5 w-3.5" />
                                {blk.label} ({doneArr.length}/{opts.length})
                              </span>
                              <span className="font-bold text-[#2d4a3e]">{pct}%</span>
                            </div>
                            <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e8eeea]">
                              <div
                                className="h-full rounded-full bg-[#2d4a3e] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="space-y-1.5">
                              {opts.map((stepLabel, idx) => {
                                const checked = doneArr.includes(idx);
                                return (
                                  <label
                                    key={idx}
                                    className="flex cursor-pointer items-start gap-2.5 rounded-[8px] px-1.5 py-1 text-xs transition hover:bg-[#faf8f5]"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        toggleCustomBlockChecklistOnCard(task, blk.id, idx)
                                      }
                                      className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                                    />
                                    <span
                                      className={
                                        checked ? 'text-[#6b7b75] line-through' : 'text-[#1a2420]'
                                      }
                                    >
                                      {stepLabel}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}

                      {/* Checklist legado se existir */}
                      {legacySteps.length > 0 && (
                        <div className="mt-3.5 rounded-[10px] border border-[#e4e0da] bg-white p-3.5">
                          <div className="mb-2 flex items-center justify-between text-[11px]">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#2d4a3e]">
                              <ListChecks className="h-3.5 w-3.5" />
                              Passos ({legacyDone.length}/{legacySteps.length})
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {legacySteps.map((stepLabel, idx) => {
                              const checked = legacyDone.includes(idx);
                              return (
                                <label
                                  key={idx}
                                  className="flex cursor-pointer items-start gap-2.5 rounded-[8px] px-1.5 py-1 text-xs transition hover:bg-[#faf8f5]"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleLegacyCardChecklistStep(task, idx)}
                                    className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                                  />
                                  <span
                                    className={
                                      checked ? 'text-[#6b7b75] line-through' : 'text-[#1a2420]'
                                    }
                                  >
                                    {stepLabel}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Mídias anexadas em blocos customizados ou resourceUrl */}
                      {cardMediaBlocks.map((mb) => (
                        <div key={mb.id} className="mt-3">
                          <IntroVideoPlayer url={mb.url!} title={mb.label} compact />
                        </div>
                      ))}
                      {task.resourceUrl && (
                        <div className="mt-3">
                          <IntroVideoPlayer
                            url={task.resourceUrl}
                            title={`Material de apoio — ${task.title}`}
                            compact
                          />
                        </div>
                      )}

                      {/* Retorno acolhedor do psicólogo */}
                      {task.psychologistFeedback && (
                        <div className="mt-3 rounded-[10px] border border-[#3a7d5a]/25 bg-[#e6f4ec]/80 p-3 text-xs text-[#1e332a]">
                          <p className="flex items-center gap-1.5 font-bold text-[#2d4a3e]">
                            <MessageCircleHeart className="h-3.5 w-3.5" />
                            Retorno de {task.psychologistName || 'seu psicólogo'}:
                          </p>
                          <p className="mt-1 leading-relaxed">{task.psychologistFeedback}</p>
                        </div>
                      )}

                      {/* Histórico de registros contínuos datados */}
                      {task.allowMultipleEntries && (task.entries?.length || 0) > 0 && (
                        <div className="mt-3 rounded-[10px] border border-[#e4e0da] bg-white p-3.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedEntries((prev) => ({
                                ...prev,
                                [task.id]: !prev[task.id],
                              }))
                            }
                            className="flex w-full items-center justify-between text-left text-xs font-bold text-[#2d4a3e]"
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Repeat className="h-3.5 w-3.5" />
                              Seus registros anteriores ({task.entries?.length || 0})
                            </span>
                            {expandedEntries[task.id] ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>

                          {expandedEntries[task.id] && (
                            <div className="mt-3 space-y-2.5 border-t border-[#eeebe6] pt-3">
                              {(task.entries || []).map((entry) => (
                                <div
                                  key={entry.id}
                                  className="rounded-[8px] border border-[#eeebe6] bg-[#faf8f5] p-3 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-[#1a2420]">
                                      {new Date(entry.entryDate).toLocaleString('pt-BR', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                      {entry.difficultyRating
                                        ? ` • ${DIFFICULTY_OPTIONS.find((d) => d.value === entry.difficultyRating)?.label || `${entry.difficultyRating}/5`}`
                                        : ''}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={deletingEntryId === entry.id}
                                      onClick={() => handleDeleteTaskEntry(task.id, entry.id)}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7a3434] hover:underline disabled:opacity-50"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Excluir
                                    </button>
                                  </div>
                                  {customBlocks.length > 0 && (
                                    <div className="mt-1.5 space-y-1">
                                      {customBlocks.map((blk) => {
                                        const formatted = formatAftercareBlockAnswer(
                                          blk,
                                          entry.responses?.[blk.id],
                                        );
                                        if (!formatted) return null;
                                        return (
                                          <p key={blk.id} className="text-[11px] text-[#1a2420]">
                                            <span className="font-semibold text-[#2d4a3e]">
                                              {blk.label}:
                                            </span>{' '}
                                            {formatted}
                                          </p>
                                        );
                                      })}
                                    </div>
                                  )}
                                  {entry.reflection && (
                                    <p className="mt-1.5 italic text-[#6b7b75]">
                                      “{entry.reflection}”
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {task.patientReflection && (
                        <p className="mt-3 rounded-[8px] border border-[#eeebe6] bg-white p-2.5 text-xs italic text-[#6b7b75]">
                          Seu relato: “{task.patientReflection}”
                        </p>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {task.allowMultipleEntries ? (
                          <>
                            <button
                              type="button"
                              onClick={() => openTaskModal(task, 'NEW_ENTRY')}
                              className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Novo registro de hoje</span>
                            </button>
                            {task.status !== 'COMPLETED' && (
                              <button
                                type="button"
                                onClick={() => handleCompleteContinuousCycle(task)}
                                className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Concluir ciclo
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openTaskModal(task, 'SINGLE')}
                            className={
                              task.status === 'COMPLETED'
                                ? 'psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]'
                                : 'psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs'
                            }
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              {task.status === 'COMPLETED'
                                ? 'Rever ou editar minhas respostas'
                                : customBlocks.length > 0
                                  ? task.status === 'IN_PROGRESS'
                                    ? `Continuar atividade (${customBlocks.length} bloco${customBlocks.length === 1 ? '' : 's'})`
                                    : `Abrir atividade (${customBlocks.length} bloco${customBlocks.length === 1 ? '' : 's'})`
                                  : 'Responder e registrar progresso'}
                            </span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </section>

          {/* RECOMENDAÇÕES CURADAS INTERATIVAS */}
          <section className="psi-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                <BookOpen className="h-5 w-5 text-[#2d4a3e]" />
                Recomendações do seu Psicólogo
              </h2>

              <div className="inline-flex rounded-[8px] border border-[#e4e0da] bg-[#faf8f5] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'ALL', label: 'Todas' },
                    { id: 'FAVORITE', label: 'Favoritas' },
                    { id: 'SAVED', label: 'Para ver' },
                    { id: 'COMPLETED', label: 'Concluídas' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRecFilter(f.id)}
                    className={`rounded-[6px] px-2.5 py-1 font-bold transition ${
                      recFilter === f.id
                        ? 'bg-[#2d4a3e] text-white'
                        : 'text-[#6b7b75] hover:text-[#1a2420]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {filteredRecs.length === 0 ? (
                <p className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-5 text-center text-xs text-[#6b7b75]">
                  Nenhuma recomendação neste filtro ainda.
                </p>
              ) : (
                filteredRecs.map((rec) => {
                  const recStatus = rec.status || 'SAVED';
                  const isVideoLink =
                    rec.url &&
                    (/youtu\.?be|vimeo\.com|\.(mp4|webm)/i.test(rec.url) || rec.type === 'VIDEO');
                  const noteOpen = Boolean(expandedRecNotes[rec.id]);
                  const draftNote =
                    recNoteDrafts[rec.id] !== undefined
                      ? recNoteDrafts[rec.id]
                      : rec.patientNote || '';

                  return (
                    <article
                      key={rec.id}
                      className="space-y-3 rounded-[12px] border border-[#e4e0da] bg-white p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-[#eeebe6] bg-[#f5f3ef] px-2.5 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                              {rec.customTypeLabel || RECOMMENDATION_TYPE_LABELS[rec.type] || rec.type}
                            </span>
                            {rec.psychologist?.user.name && (
                              <span className="text-[10px] text-[#6b7b75]">
                                indicado por {rec.psychologist.user.name}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 text-sm font-bold text-[#1a2420]">{rec.title}</h3>
                          {rec.description && (
                            <p className="mt-1 text-xs leading-relaxed text-[#6b7b75]">
                              {rec.description}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={savingRecId === rec.id}
                          onClick={() => updateRecommendation(rec, { isFavorite: !rec.isFavorite })}
                          aria-label="Favoritar recomendação"
                          className="rounded-full border border-[#e4e0da] p-2 transition hover:border-[#c47c2b]"
                        >
                          <Heart
                            className={`h-4 w-4 ${
                              rec.isFavorite ? 'fill-[#c47c2b] text-[#c47c2b]' : 'text-[#9aaba5]'
                            }`}
                          />
                        </button>
                      </div>

                      {rec.url && isVideoLink && expandedVideoRecs[rec.id] && (
                        <IntroVideoPlayer url={rec.url} title={rec.title} compact />
                      )}

                      <div className="flex flex-wrap items-center gap-2 border-t border-[#eeebe6] pt-3">
                        <div className="inline-flex rounded-[8px] border border-[#e4e0da] bg-[#faf8f5] p-0.5 text-[11px]">
                          {(
                            [
                              { id: 'SAVED', label: 'Para ver' },
                              { id: 'IN_PROGRESS', label: 'Vendo' },
                              { id: 'COMPLETED', label: 'Concluído' },
                            ] as const
                          ).map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              disabled={savingRecId === rec.id}
                              onClick={() => updateRecommendation(rec, { status: st.id })}
                              className={`rounded-[6px] px-2.5 py-1 font-semibold transition ${
                                recStatus === st.id
                                  ? 'bg-[#2d4a3e] text-white'
                                  : 'text-[#6b7b75] hover:text-[#1a2420]'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>

                        {rec.url && isVideoLink && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedVideoRecs((prev) => ({
                                ...prev,
                                [rec.id]: !prev[rec.id],
                              }))
                            }
                            className="psi-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-[11px] text-[#2d4a3e]"
                          >
                            <Play className="h-3 w-3" />
                            {expandedVideoRecs[rec.id] ? 'Ocultar player' : 'Assistir aqui'}
                          </button>
                        )}

                        {rec.url && (
                          <a
                            href={rec.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#1e332a] hover:underline"
                          >
                            Abrir link
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRecNotes((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))
                          }
                          className="ml-auto text-xs font-semibold text-[#2d4a3e] underline underline-offset-2"
                        >
                          {rec.patientNote ? 'Ver/editar insights' : '+ Anotar insight'}
                        </button>
                      </div>

                      {!noteOpen && rec.patientNote && (
                        <p className="rounded-[8px] bg-[#faf8f5] p-2.5 text-xs italic text-[#6b7b75]">
                          Seu insight: “{rec.patientNote}”
                        </p>
                      )}

                      {noteOpen && (
                        <div className="space-y-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3">
                          <textarea
                            rows={2}
                            value={draftNote}
                            onChange={(e) =>
                              setRecNoteDrafts((prev) => ({ ...prev, [rec.id]: e.target.value }))
                            }
                            placeholder="O que chamou sua atenção neste material?"
                            className="psi-input w-full bg-white p-2.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={savingRecId === rec.id}
                            onClick={() => {
                              updateRecommendation(rec, { patientNote: draftNote.trim() });
                              setExpandedRecNotes((prev) => ({ ...prev, [rec.id]: false }));
                            }}
                            className="psi-btn-primary px-3.5 py-1.5 text-[11px]"
                          >
                            Salvar insight
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* COLUNA DIREITA: DIÁRIO EMOCIONAL */}
        <div className="space-y-5 lg:col-span-5">
          <form onSubmit={handleSaveMood} className="psi-card space-y-4 p-6">
            <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
              <Smile className="h-5 w-5 text-[#2d4a3e]" />
              Diário Emocional
            </h2>

            <div className="space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1a2420]">
                  <span>Humor hoje</span>
                  <span className="rounded-full bg-[#e8eeea] px-2 py-0.5 text-[11px] font-bold text-[#2d4a3e]">
                    {moodScore}/5
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={moodScore}
                  onChange={(e) => setMoodScore(Number(e.target.value))}
                  className="w-full accent-[#2d4a3e]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1a2420]">
                  <span>Ansiedade / tensão</span>
                  <span className="rounded-full bg-[#fef3e2] px-2 py-0.5 text-[11px] font-bold text-[#9a5f17]">
                    {anxietyScore}/5
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={anxietyScore}
                  onChange={(e) => setAnxietyScore(Number(e.target.value))}
                  className="w-full accent-[#c47c2b]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-[#1a2420]">
                  <span>Energia física e mental</span>
                  <span className="rounded-full bg-[#e8f1f5] px-2 py-0.5 text-[11px] font-bold text-[#24556b]">
                    {energyScore}/5
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={energyScore}
                  onChange={(e) => setEnergyScore(Number(e.target.value))}
                  className="w-full accent-[#24556b]"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-[#1a2420]">
                O que mais influenciou seu dia?
              </span>
              <div className="flex flex-wrap gap-1.5">
                {MOOD_CONTEXT_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedTags((prev) =>
                          prev.includes(tag)
                            ? prev.filter((t) => t !== tag)
                            : prev.length < 8
                              ? [...prev, tag]
                              : prev,
                        )
                      }
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                          : 'border-[#e4e0da] bg-[#faf8f5] text-[#6b7b75] hover:border-[#2d4a3e]'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <textarea
              rows={3}
              value={moodNote}
              onChange={(e) => setMoodNote(e.target.value)}
              placeholder="Anote brevemente algum pensamento, emoção ou conquista de hoje..."
              className="psi-input w-full p-3 text-sm"
            />

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[#6b7b75]">
              <input
                type="checkbox"
                checked={shareMood}
                onChange={(e) => setShareMood(e.target.checked)}
                className="accent-[#2d4a3e]"
              />
              Compartilhar este registro com meu psicólogo
            </label>

            <button
              type="submit"
              disabled={savingMood}
              className="psi-btn-primary w-full py-2.5 text-sm disabled:opacity-60"
            >
              {savingMood ? 'Salvando...' : 'Salvar registro emocional'}
            </button>
          </form>

          <div className="psi-card p-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
              Últimos registros ({moods.length})
            </h3>
            {moods.length === 0 ? (
              <p className="mt-3 text-xs text-[#6b7b75]">
                Seus check-ins emocionais aparecerão aqui para acompanhar sua evolução.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {moods.slice(0, 6).map((m) => (
                  <div
                    key={m.id}
                    className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between font-bold text-[#1a2420]">
                      <span>
                        Humor {m.moodScore}/5
                        {m.anxietyScore ? ` • Ansiedade ${m.anxietyScore}/5` : ''}
                        {m.energyScore ? ` • Energia ${m.energyScore}/5` : ''}
                      </span>
                      <span className="font-normal text-[#6b7b75]">
                        {new Date(m.createdAt).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    {m.tags && m.tags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {m.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#2d4a3e]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {m.note && <p className="mt-1.5 text-[#6b7b75]">{m.note}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL INTERATIVO: RENDERIZA OS BLOCOS SOB MEDIDA DO PSICÓLOGO */}
      <NativeModal
        open={Boolean(activeTask)}
        onClose={() => setActiveTask(null)}
        title={
          activeTask
            ? modalMode === 'NEW_ENTRY'
              ? `Novo registro — ${activeTask.title}`
              : activeTask.title
            : 'Atividade de Aftercare'
        }
      >
        {activeTask && (
          <div className="space-y-5">
            {modalMode === 'NEW_ENTRY' && (
              <div className="rounded-[10px] border border-[#2d4a3e]/20 bg-[#e8eeea]/50 px-3.5 py-2.5 text-xs text-[#1e332a]">
                <strong>Registro contínuo:</strong> cada envio cria uma nova entrada datada na linha do tempo desta proposta, sem apagar registros anteriores.
              </div>
            )}

            <p className="whitespace-pre-line rounded-[10px] bg-[#faf8f5] p-3.5 text-xs leading-relaxed text-[#6b7b75]">
              {activeTask.description}
            </p>

            {/* BLOCOS MODULARES PERSONALIZADOS */}
            {activeCustomBlocks.length > 0 && (
              <AftercareBlocksRenderer
                blocks={activeCustomBlocks}
                values={responsesDraft}
                onChange={setResponsesDraft}
              />
            )}

            {/* Compatibilidade com fichas legadas já existentes no banco */}
            {legacyWorksheetDef && (
              <div className="space-y-3 rounded-[12px] border border-[#2d4a3e]/20 bg-[#e8eeea]/35 p-4">
                <p className="font-editorial text-base font-bold text-[#1a2420]">
                  {legacyWorksheetDef.title}
                </p>
                {legacyWorksheetDef.fields.map((field) => (
                  <div key={field.key}>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      {field.label}
                    </label>
                    <textarea
                      rows={2}
                      value={String(responsesDraft[field.key] ?? '')}
                      onChange={(e) =>
                        setResponsesDraft((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      placeholder={field.placeholder}
                      className="psi-input w-full bg-white p-2.5 text-sm"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Checklist legado no modal */}
            {activeTask.checklistItems && activeTask.checklistItems.length > 0 && (
              <div className="space-y-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4">
                <p className="text-xs font-bold text-[#2d4a3e]">
                  Passos ({legacyChecklistDraft.length}/{activeTask.checklistItems.length}):
                </p>
                {activeTask.checklistItems.map((step, idx) => {
                  const checked = legacyChecklistDraft.includes(idx);
                  return (
                    <label key={idx} className="flex cursor-pointer items-start gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setLegacyChecklistDraft((prev) =>
                            prev.includes(idx)
                              ? prev.filter((i) => i !== idx)
                              : [...prev, idx].sort((a, b) => a - b),
                          )
                        }
                        className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                      />
                      <span className={checked ? 'text-[#6b7b75] line-through' : 'text-[#1a2420]'}>
                        {step}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            {/* Como foi fazer esta atividade */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                Como você se sentiu ao fazer esta proposta? (opcional)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setDifficultyDraft((prev) => (prev === opt.value ? null : opt.value))
                    }
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      difficultyDraft === opt.value
                        ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                        : 'border-[#e4e0da] bg-white text-[#6b7b75] hover:border-[#2d4a3e]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reflexão aberta */}
            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Comentário / reflexão geral (opcional, criptografado AES-256)
              </label>
              <textarea
                rows={3}
                value={reflection}
                onChange={(e) => setReflection(e.target.value)}
                placeholder="Algo mais que queira levar para a próxima sessão..."
                className="psi-input w-full p-3 text-sm"
              />
            </div>

            {modalMode === 'NEW_ENTRY' ? (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  disabled={savingTask}
                  onClick={() => setActiveTask(null)}
                  className="psi-btn-secondary inline-flex min-h-[44px] items-center justify-center px-4 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingTask}
                  onClick={saveNewContinuousEntry}
                  className="psi-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-5 text-xs disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>
                    {savingTask ? 'Salvando registro...' : 'Salvar registro de hoje com segurança'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <button
                  type="button"
                  disabled={savingTask}
                  onClick={() => saveTaskInteraction('IN_PROGRESS')}
                  className="psi-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 text-xs text-[#2d4a3e] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar rascunho
                </button>
                <button
                  type="button"
                  disabled={savingTask}
                  onClick={() => saveTaskInteraction('COMPLETED')}
                  className="psi-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-5 text-xs disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {savingTask ? 'Salvando...' : 'Concluir e compartilhar com meu psicólogo'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </NativeModal>
    </>
  );
}
