'use client';

import React, { useState } from 'react';
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  CircleDot,
  Copy,
  Eye,
  Link2,
  ListChecks,
  Plus,
  SlidersHorizontal,
  Trash2,
  Type,
  Wind,
} from 'lucide-react';
import { AftercareBlock, AftercareBlockType } from '@psicolaria/shared';

const BLOCK_PALETTE: Array<{
  type: AftercareBlockType;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'OPEN_TEXT', label: 'Pergunta aberta', hint: 'Texto livre longo', icon: AlignLeft },
  { type: 'SHORT_TEXT', label: 'Texto curto', hint: 'Frase, hora ou palavra', icon: Type },
  { type: 'SCALE', label: 'Escala livre', hint: 'Ex: 0–10 com seus rótulos', icon: SlidersHorizontal },
  { type: 'SINGLE_CHOICE', label: 'Escolha única', hint: 'Suas opções (1 escolha)', icon: CircleDot },
  { type: 'MULTI_CHOICE', label: 'Múltipla escolha', hint: 'Chips selecionáveis', icon: CheckSquare },
  { type: 'CHECKLIST', label: 'Checklist', hint: 'Passos marcáveis', icon: ListChecks },
  { type: 'BREATHING_TIMER', label: 'Temporizador', hint: 'Respiração / pausa', icon: Wind },
  { type: 'MEDIA_LINK', label: 'Mídia / Link', hint: 'Vídeo, áudio ou texto', icon: Link2 },
];

export function makeAftercareBlock(type: AftercareBlockType): AftercareBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  switch (type) {
    case 'OPEN_TEXT':
      return { id, type, label: '', placeholder: 'Escreva com liberdade...' };
    case 'SHORT_TEXT':
      return { id, type, label: '', placeholder: 'Resposta curta...' };
    case 'SCALE':
      return { id, type, label: '', min: 0, max: 10, minLabel: 'Baixo', maxLabel: 'Alto' };
    case 'SINGLE_CHOICE':
    case 'MULTI_CHOICE':
      return { id, type, label: '', options: ['Opção 1', 'Opção 2'] };
    case 'CHECKLIST':
      return { id, type, label: 'Passos combinados', options: ['Primeiro passo'] };
    case 'BREATHING_TIMER':
      return {
        id,
        type,
        label: 'Pausa respiratória guiada',
        inhaleSeconds: 4,
        holdSeconds: 4,
        exhaleSeconds: 6,
        cycles: 4,
      };
    case 'MEDIA_LINK':
      return { id, type, label: 'Material de apoio', url: '' };
  }
}

export function sanitizeAftercareBlocks(blocks: AftercareBlock[]): AftercareBlock[] {
  const sanitized: AftercareBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const cleanLabel = b.label.trim();
    if (!cleanLabel) {
      throw new Error(`Preencha o título/pergunta do bloco #${i + 1} antes de salvar.`);
    }
    const cleaned: AftercareBlock = {
      id: b.id,
      type: b.type,
      label: cleanLabel,
      ...(b.helperText?.trim() ? { helperText: b.helperText.trim() } : {}),
      ...(b.placeholder?.trim() ? { placeholder: b.placeholder.trim() } : {}),
    };

    if (b.type === 'SCALE') {
      const min = Number(b.min ?? 0);
      const max = Number(b.max ?? 10);
      if (min >= max) {
        throw new Error(`Na escala "${cleanLabel}", o valor mínimo deve ser menor que o máximo.`);
      }
      cleaned.min = min;
      cleaned.max = max;
      if (b.minLabel?.trim()) cleaned.minLabel = b.minLabel.trim();
      if (b.maxLabel?.trim()) cleaned.maxLabel = b.maxLabel.trim();
    }

    if (b.type === 'SINGLE_CHOICE' || b.type === 'MULTI_CHOICE' || b.type === 'CHECKLIST') {
      const cleanOpts = (b.options || []).map((o) => o.trim()).filter(Boolean);
      if (cleanOpts.length === 0) {
        throw new Error(`Adicione pelo menos uma opção/item no bloco "${cleanLabel}".`);
      }
      cleaned.options = cleanOpts;
    }

    if (b.type === 'BREATHING_TIMER') {
      cleaned.inhaleSeconds = Math.max(1, Math.min(15, Number(b.inhaleSeconds ?? 4)));
      cleaned.holdSeconds = Math.max(0, Math.min(15, Number(b.holdSeconds ?? 4)));
      cleaned.exhaleSeconds = Math.max(1, Math.min(20, Number(b.exhaleSeconds ?? 6)));
      cleaned.cycles = Math.max(1, Math.min(20, Number(b.cycles ?? 4)));
    }

    if (b.type === 'MEDIA_LINK') {
      const cleanUrl = b.url?.trim();
      if (!cleanUrl) {
        throw new Error(`Informe o link no bloco de mídia "${cleanLabel}".`);
      }
      cleaned.url = cleanUrl;
    }

    sanitized.push(cleaned);
  }
  return sanitized;
}

export function AftercareBlocksEditor({
  blocks,
  onChange,
  heading = 'Blocos interativos',
  subtitle = 'Adicione quantos blocos quiser em qualquer ordem — zero modelos fechados.',
  previewLabel = 'o paciente',
}: {
  blocks: AftercareBlock[];
  onChange: React.Dispatch<React.SetStateAction<AftercareBlock[]>>;
  heading?: string;
  subtitle?: string;
  previewLabel?: string;
}) {
  const [showPreview, setShowPreview] = useState(false);

  function addBlock(type: AftercareBlockType) {
    if (blocks.length >= 25) return;
    onChange((prev) => [...prev, makeAftercareBlock(type)]);
  }

  function updateBlock(id: string, patch: Partial<AftercareBlock>) {
    onChange((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    onChange((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }

  function duplicateBlock(block: AftercareBlock) {
    if (blocks.length >= 25) return;
    const copy: AftercareBlock = {
      ...block,
      id: `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      options: block.options ? [...block.options] : undefined,
    };
    onChange((prev) => [...prev, copy]);
  }

  function removeBlock(id: string) {
    onChange((prev) => prev.filter((b) => b.id !== id));
  }

  return (
    <div className="space-y-3 rounded-[12px] border border-[#2d4a3e]/20 bg-[#faf8f5] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[#1a2420]">
            {heading} ({blocks.length}/25)
          </p>
          <p className="text-[11px] text-[#6b7b75]">{subtitle}</p>
        </div>
        {blocks.length > 0 && (
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="psi-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-[#2d4a3e]"
          >
            <Eye className="h-3.5 w-3.5" />
            {showPreview ? 'Voltar a editar' : 'Prévia do paciente'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {BLOCK_PALETTE.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.type}
              type="button"
              onClick={() => addBlock(item.type)}
              className="flex flex-col items-start rounded-[10px] border border-[#e4e0da] bg-white p-2.5 text-left transition hover:border-[#2d4a3e] hover:bg-[#e8eeea]/50"
            >
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#1a2420]">
                <Icon className="h-3.5 w-3.5 text-[#2d4a3e]" />
                + {item.label}
              </span>
              <span className="mt-0.5 text-[10px] text-[#6b7b75]">{item.hint}</span>
            </button>
          );
        })}
      </div>

      {showPreview && blocks.length > 0 ? (
        <div className="space-y-3 rounded-[10px] border border-[#2d4a3e]/30 bg-white p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#2d4a3e]">
            Prévia — Como {previewLabel} vai interagir
          </p>
          {blocks.map((b, idx) => (
            <div key={b.id} className="rounded-[8px] border border-[#eeebe6] bg-[#faf8f5] p-3">
              <p className="text-xs font-bold text-[#1a2420]">
                {idx + 1}. {b.label || '(Defina o título deste bloco)'}
              </p>
              {b.helperText && <p className="mt-0.5 text-[11px] text-[#6b7b75]">{b.helperText}</p>}
              {b.type === 'OPEN_TEXT' && (
                <div className="mt-2 h-14 rounded-[8px] border border-[#e4e0da] bg-white p-2 text-[11px] text-[#9aaba5]">
                  {b.placeholder || 'Campo de escrita livre...'}
                </div>
              )}
              {b.type === 'SHORT_TEXT' && (
                <div className="mt-2 h-9 rounded-[8px] border border-[#e4e0da] bg-white px-2.5 py-2 text-[11px] text-[#9aaba5]">
                  {b.placeholder || 'Resposta curta...'}
                </div>
              )}
              {b.type === 'SCALE' && (
                <div className="mt-2">
                  <div className="h-2 rounded-full bg-[#e8eeea]" />
                  <div className="mt-1 flex justify-between text-[10px] text-[#6b7b75]">
                    <span>
                      {b.min ?? 0} {b.minLabel ? `• ${b.minLabel}` : ''}
                    </span>
                    <span>
                      {b.max ?? 10} {b.maxLabel ? `• ${b.maxLabel}` : ''}
                    </span>
                  </div>
                </div>
              )}
              {(b.type === 'SINGLE_CHOICE' || b.type === 'MULTI_CHOICE') && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(b.options || []).map((opt, oi) => (
                    <span
                      key={oi}
                      className="rounded-full border border-[#d8d4ce] bg-white px-2.5 py-1 text-[11px] text-[#1a2420]"
                    >
                      {opt}
                    </span>
                  ))}
                </div>
              )}
              {b.type === 'CHECKLIST' && (
                <ul className="mt-2 space-y-1 text-xs text-[#6b7b75]">
                  {(b.options || []).map((opt, oi) => (
                    <li key={oi}>☐ {opt}</li>
                  ))}
                </ul>
              )}
              {b.type === 'BREATHING_TIMER' && (
                <p className="mt-2 text-xs font-semibold text-[#2d4a3e]">
                  Temporizador guiado: {b.inhaleSeconds ?? 4}s inspirar • {b.holdSeconds ?? 4}s
                  pausa • {b.exhaleSeconds ?? 6}s expirar ({b.cycles ?? 4} ciclos)
                </p>
              )}
              {b.type === 'MEDIA_LINK' && (
                <p className="mt-2 truncate text-xs text-[#2d4a3e] underline">
                  {b.url || 'Link de mídia/apoio'}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        blocks.length > 0 && (
          <div className="space-y-3 pt-1">
            {blocks.map((block, idx) => {
              const paletteMeta = BLOCK_PALETTE.find((p) => p.type === block.type);
              return (
                <div
                  key={block.id}
                  className="space-y-3 rounded-[10px] border border-[#e4e0da] bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eeebe6] pb-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                      Bloco #{idx + 1} • {paletteMeta?.label || block.type}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveBlock(idx, -1)}
                        title="Mover para cima"
                        className="rounded-[6px] border border-[#e4e0da] p-1 text-[#6b7b75] hover:bg-[#faf8f5] disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === blocks.length - 1}
                        onClick={() => moveBlock(idx, 1)}
                        title="Mover para baixo"
                        className="rounded-[6px] border border-[#e4e0da] p-1 text-[#6b7b75] hover:bg-[#faf8f5] disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateBlock(block)}
                        title="Duplicar bloco"
                        className="rounded-[6px] border border-[#e4e0da] p-1 text-[#6b7b75] hover:bg-[#faf8f5]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeBlock(block.id)}
                        title="Remover bloco"
                        className="rounded-[6px] border border-[#e4e0da] p-1 text-[#7a3434] hover:bg-[#fdecea]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#1a2420]">
                        Pergunta / Título do bloco *
                      </label>
                      <input
                        type="text"
                        required
                        value={block.label}
                        onChange={(e) => updateBlock(block.id, { label: e.target.value })}
                        placeholder="Escreva com as suas palavras..."
                        className="psi-input min-h-[38px] w-full px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#6b7b75]">
                        Nota de apoio (opcional)
                      </label>
                      <input
                        type="text"
                        value={block.helperText || ''}
                        onChange={(e) => updateBlock(block.id, { helperText: e.target.value })}
                        placeholder="Ex: Responda no seu tempo..."
                        className="psi-input min-h-[38px] w-full px-3 text-xs"
                      />
                    </div>
                  </div>

                  {block.type === 'SCALE' && (
                    <div className="grid gap-2 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Mínimo</label>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          value={block.min ?? 0}
                          onChange={(e) => updateBlock(block.id, { min: Number(e.target.value) })}
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Máximo</label>
                        <input
                          type="number"
                          min={2}
                          max={100}
                          value={block.max ?? 10}
                          onChange={(e) => updateBlock(block.id, { max: Number(e.target.value) })}
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Rótulo inicial</label>
                        <input
                          type="text"
                          value={block.minLabel || ''}
                          onChange={(e) => updateBlock(block.id, { minLabel: e.target.value })}
                          placeholder="Ex: Calmo"
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Rótulo final</label>
                        <input
                          type="text"
                          value={block.maxLabel || ''}
                          onChange={(e) => updateBlock(block.id, { maxLabel: e.target.value })}
                          placeholder="Ex: Intenso"
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {(block.type === 'SINGLE_CHOICE' ||
                    block.type === 'MULTI_CHOICE' ||
                    block.type === 'CHECKLIST') && (
                    <div className="space-y-2 rounded-[8px] bg-[#faf8f5] p-3">
                      <p className="text-[11px] font-bold text-[#1a2420]">
                        {block.type === 'CHECKLIST'
                          ? 'Itens marcáveis do checklist:'
                          : 'Opções que o paciente poderá escolher:'}
                      </p>
                      {(block.options || []).map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => {
                              const nextOpts = [...(block.options || [])];
                              nextOpts[optIdx] = e.target.value;
                              updateBlock(block.id, { options: nextOpts });
                            }}
                            placeholder={`Item ${optIdx + 1}`}
                            className="psi-input min-h-[34px] flex-1 bg-white px-2.5 text-xs"
                          />
                          {(block.options || []).length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateBlock(block.id, {
                                  options: (block.options || []).filter((_, j) => j !== optIdx),
                                })
                              }
                              className="text-xs text-[#7a3434] hover:underline"
                            >
                              Remover
                            </button>
                          )}
                        </div>
                      ))}
                      {(block.options || []).length < 20 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(block.id, { options: [...(block.options || []), ''] })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2d4a3e] hover:underline"
                        >
                          <Plus className="h-3 w-3" />
                          Adicionar {block.type === 'CHECKLIST' ? 'passo' : 'opção'}
                        </button>
                      )}
                    </div>
                  )}

                  {block.type === 'BREATHING_TIMER' && (
                    <div className="grid gap-2 sm:grid-cols-4">
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Inspirar (s)</label>
                        <input
                          type="number"
                          min={1}
                          max={15}
                          value={block.inhaleSeconds ?? 4}
                          onChange={(e) =>
                            updateBlock(block.id, { inhaleSeconds: Number(e.target.value) })
                          }
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Segurar (s)</label>
                        <input
                          type="number"
                          min={0}
                          max={15}
                          value={block.holdSeconds ?? 4}
                          onChange={(e) =>
                            updateBlock(block.id, { holdSeconds: Number(e.target.value) })
                          }
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Expirar (s)</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={block.exhaleSeconds ?? 6}
                          onChange={(e) =>
                            updateBlock(block.id, { exhaleSeconds: Number(e.target.value) })
                          }
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] font-bold text-[#6b7b75]">Ciclos</label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={block.cycles ?? 4}
                          onChange={(e) => updateBlock(block.id, { cycles: Number(e.target.value) })}
                          className="psi-input min-h-[36px] w-full px-2.5 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {block.type === 'MEDIA_LINK' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#6b7b75]">
                        URL (YouTube/Vimeo embutido, áudio, música ou leitura) *
                      </label>
                      <input
                        type="url"
                        required
                        value={block.url || ''}
                        onChange={(e) => updateBlock(block.id, { url: e.target.value })}
                        placeholder="https://..."
                        className="psi-input min-h-[38px] w-full px-3 text-xs"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
