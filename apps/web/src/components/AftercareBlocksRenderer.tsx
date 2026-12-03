'use client';

import React, { useEffect, useState } from 'react';
import { Play, Wind } from 'lucide-react';
import { AftercareBlock } from '@psicolaria/shared';
import { IntroVideoPlayer } from './IntroVideoPlayer';

export function formatAftercareBlockAnswer(block: AftercareBlock, raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (block.type === 'SCALE') {
    return `${raw} / ${block.max ?? 10}${
      block.minLabel || block.maxLabel
        ? ` (${block.minLabel || ''} ↔ ${block.maxLabel || ''})`
        : ''
    }`;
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

function ConfigurableBreathingTimer({
  label,
  helperText,
  inhaleSeconds = 4,
  holdSeconds = 4,
  exhaleSeconds = 6,
  targetCycles = 4,
}: {
  label: string;
  helperText?: string;
  inhaleSeconds?: number;
  holdSeconds?: number;
  exhaleSeconds?: number;
  targetCycles?: number;
}) {
  const [phase, setPhase] = useState<'IDLE' | 'INHALE' | 'HOLD' | 'EXHALE'>('IDLE');
  const [cyclesDone, setCyclesDone] = useState(0);

  useEffect(() => {
    if (phase === 'IDLE') return;
    let ms = inhaleSeconds * 1000;
    let next: 'INHALE' | 'HOLD' | 'EXHALE' = holdSeconds > 0 ? 'HOLD' : 'EXHALE';

    if (phase === 'HOLD') {
      ms = holdSeconds * 1000;
      next = 'EXHALE';
    } else if (phase === 'EXHALE') {
      ms = exhaleSeconds * 1000;
      next = 'INHALE';
    }

    const timer = setTimeout(() => {
      if (phase === 'EXHALE') {
        setCyclesDone((c) => c + 1);
      }
      setPhase(next);
    }, ms);
    return () => clearTimeout(timer);
  }, [phase, inhaleSeconds, holdSeconds, exhaleSeconds]);

  const phaseText =
    phase === 'IDLE'
      ? 'Toque para iniciar'
      : phase === 'INHALE'
        ? `Inspire (${inhaleSeconds}s)...`
        : phase === 'HOLD'
          ? `Segure (${holdSeconds}s)...`
          : `Expire (${exhaleSeconds}s)...`;

  const circleScale =
    phase === 'INHALE' || phase === 'HOLD'
      ? 'scale-110 bg-[#2d4a3e] text-white'
      : phase === 'EXHALE'
        ? 'scale-95 bg-[#e8eeea] text-[#1e332a]'
        : 'scale-100 bg-white text-[#2d4a3e]';

  return (
    <div className="rounded-[12px] border border-[#2d4a3e]/25 bg-[#e8eeea]/55 p-4 text-center">
      <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1e332a]">
        <Wind className="h-4 w-4 text-[#2d4a3e]" />
        {label}
      </p>
      {helperText && <p className="mt-1 text-[11px] text-[#6b7b75]">{helperText}</p>}
      <p className="mt-1 text-[10px] text-[#6b7b75]">
        Ritmo configurado: {inhaleSeconds}s inspirar
        {holdSeconds > 0 ? ` • ${holdSeconds}s pausa` : ''} • {exhaleSeconds}s expirar (meta:{' '}
        {targetCycles} ciclos)
      </p>

      <div className="my-4 flex flex-col items-center">
        <div
          className={`flex h-28 w-28 items-center justify-center rounded-full border-4 border-[#2d4a3e]/30 px-3 text-center text-xs font-bold shadow-xs transition-all duration-1000 ${circleScale}`}
        >
          {phaseText}
        </div>
        {cyclesDone > 0 && (
          <p className="mt-2 text-[11px] font-semibold text-[#2d4a3e]">
            {cyclesDone} de {targetCycles} ciclo(s) completo(s)
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          if (phase === 'IDLE') {
            setCyclesDone(0);
            setPhase('INHALE');
          } else {
            setPhase('IDLE');
          }
        }}
        className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
      >
        <Play className="h-3.5 w-3.5" />
        {phase === 'IDLE' ? 'Iniciar pausa guiada' : 'Pausar'}
      </button>
    </div>
  );
}

export function AftercareBlocksRenderer({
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
    <div className="space-y-4">
      {blocks.map((block) => {
        const val = values[block.id];

        if (block.type === 'BREATHING_TIMER') {
          return (
            <ConfigurableBreathingTimer
              key={block.id}
              label={block.label}
              helperText={block.helperText}
              inhaleSeconds={block.inhaleSeconds}
              holdSeconds={block.holdSeconds}
              exhaleSeconds={block.exhaleSeconds}
              targetCycles={block.cycles}
            />
          );
        }

        if (block.type === 'MEDIA_LINK' && block.url) {
          return (
            <div key={block.id} className="space-y-1.5">
              <p className="text-xs font-bold text-[#1a2420]">{block.label}</p>
              {block.helperText && <p className="text-[11px] text-[#6b7b75]">{block.helperText}</p>}
              <IntroVideoPlayer url={block.url} title={block.label} compact />
            </div>
          );
        }

        if (block.type === 'SCALE') {
          const min = block.min ?? 0;
          const max = block.max ?? 10;
          const numericVal =
            val !== undefined && val !== '' ? Number(val) : Math.round((min + max) / 2);
          return (
            <div
              key={block.id}
              className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#1a2420]">{block.label}</label>
                <span className="rounded-full bg-[#2d4a3e] px-2.5 py-0.5 text-xs font-bold text-white">
                  {numericVal}/{max}
                </span>
              </div>
              {block.helperText && (
                <p className="mt-0.5 text-[11px] text-[#6b7b75]">{block.helperText}</p>
              )}
              <input
                type="range"
                min={min}
                max={max}
                value={numericVal}
                onChange={(e) =>
                  onChange((prev) => ({ ...prev, [block.id]: Number(e.target.value) }))
                }
                className="mt-2.5 w-full accent-[#2d4a3e]"
              />
              <div className="mt-1 flex justify-between text-[10px] text-[#6b7b75]">
                <span>
                  {min} {block.minLabel ? `• ${block.minLabel}` : ''}
                </span>
                <span>
                  {max} {block.maxLabel ? `• ${block.maxLabel}` : ''}
                </span>
              </div>
            </div>
          );
        }

        if (block.type === 'SINGLE_CHOICE') {
          const currentChoice = typeof val === 'string' ? val : '';
          return (
            <div
              key={block.id}
              className="space-y-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
            >
              <p className="text-xs font-bold text-[#1a2420]">{block.label}</p>
              {block.helperText && <p className="text-[11px] text-[#6b7b75]">{block.helperText}</p>}
              <div className="flex flex-wrap gap-2">
                {(block.options || []).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => onChange((prev) => ({ ...prev, [block.id]: opt }))}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                      currentChoice === opt
                        ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                        : 'border-[#d8d4ce] bg-white text-[#1a2420] hover:border-[#2d4a3e]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'MULTI_CHOICE') {
          const currentArr = Array.isArray(val) ? (val as string[]).map(String) : [];
          return (
            <div
              key={block.id}
              className="space-y-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
            >
              <p className="text-xs font-bold text-[#1a2420]">{block.label}</p>
              {block.helperText && <p className="text-[11px] text-[#6b7b75]">{block.helperText}</p>}
              <div className="flex flex-wrap gap-2">
                {(block.options || []).map((opt) => {
                  const selected = currentArr.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        const next = selected
                          ? currentArr.filter((i) => i !== opt)
                          : [...currentArr, opt];
                        onChange((prev) => ({ ...prev, [block.id]: next }));
                      }}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                          : 'border-[#d8d4ce] bg-white text-[#1a2420] hover:border-[#2d4a3e]'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        }

        if (block.type === 'CHECKLIST') {
          const opts = block.options || [];
          const doneArr = Array.isArray(val) ? (val as number[]).map(Number) : [];
          return (
            <div
              key={block.id}
              className="space-y-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
            >
              <p className="text-xs font-bold text-[#2d4a3e]">
                {block.label} ({doneArr.length}/{opts.length})
              </p>
              {block.helperText && <p className="text-[11px] text-[#6b7b75]">{block.helperText}</p>}
              {opts.map((step, idx) => {
                const checked = doneArr.includes(idx);
                return (
                  <label key={idx} className="flex cursor-pointer items-start gap-2.5 text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = checked
                          ? doneArr.filter((i) => i !== idx)
                          : [...doneArr, idx].sort((a, b) => a - b);
                        onChange((prev) => ({ ...prev, [block.id]: next }));
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                    />
                    <span className={checked ? 'text-[#6b7b75] line-through' : 'text-[#1a2420]'}>
                      {step}
                    </span>
                  </label>
                );
              })}
            </div>
          );
        }

        if (block.type === 'SHORT_TEXT') {
          return (
            <div key={block.id}>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">{block.label}</label>
              {block.helperText && (
                <p className="mb-1 text-[11px] text-[#6b7b75]">{block.helperText}</p>
              )}
              <input
                type="text"
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange((prev) => ({ ...prev, [block.id]: e.target.value }))}
                placeholder={block.placeholder || 'Escreva sua resposta...'}
                className="psi-input min-h-[40px] w-full bg-white px-3 text-sm"
              />
            </div>
          );
        }

        return (
          <div key={block.id}>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">{block.label}</label>
            {block.helperText && (
              <p className="mb-1 text-[11px] text-[#6b7b75]">{block.helperText}</p>
            )}
            <textarea
              rows={3}
              value={typeof val === 'string' ? val : ''}
              onChange={(e) => onChange((prev) => ({ ...prev, [block.id]: e.target.value }))}
              placeholder={block.placeholder || 'Escreva livremente...'}
              className="psi-input w-full bg-white p-3 text-sm"
            />
          </div>
        );
      })}
    </div>
  );
}
