'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { apiFetch } from '@/lib/api';

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function findFirstAvailableDate(today: Date, weekdays: number[]): Date {
  const probe = new Date(today);
  for (let i = 0; i < 31; i++) {
    if (weekdays.length === 0 || weekdays.includes(probe.getDay())) {
      return probe;
    }
    probe.setDate(probe.getDate() + 1);
  }
  return new Date(today);
}

interface BookingCalendarProps {
  psychologistId: string;
  /** Dias da semana (0..6) em que o psicólogo possui atendimento configurado */
  activeWeekdays: number[];
  sessionType: 'REGULAR' | 'WELCOME_15MIN';
  /** Duração efetiva da sessão (inclui combinado personalizado do paciente, quando houver) */
  durationMinutes?: number;
  selectedSlotIso: string;
  onSelectSlot: (slotIso: string) => void;
}

/**
 * Calendário visual mensal para o Paciente:
 * - Habilita SOMENTE datas futuras nos dias em que o psicólogo atende.
 * - Ao escolher um dia, busca em tempo real APENAS os horários livres (descontando sessões e Google FreeBusy).
 */
export function BookingCalendar({
  psychologistId,
  activeWeekdays,
  sessionType,
  durationMinutes,
  selectedSlotIso,
  onSelectSlot,
}: BookingCalendarProps) {
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  // Chave primitiva estável evita que re-renders do componente pai reiniciem o dia selecionado
  const activeWeekdaysKey = useMemo(
    () =>
      Array.from(new Set(activeWeekdays))
        .sort((a, b) => a - b)
        .join(','),
    [activeWeekdays],
  );

  const stableActiveWeekdays = useMemo(
    () => (activeWeekdaysKey ? activeWeekdaysKey.split(',').map(Number) : []),
    [activeWeekdaysKey],
  );

  const onSelectSlotRef = useRef(onSelectSlot);
  onSelectSlotRef.current = onSelectSlot;

  const initialDate = useMemo(
    () => findFirstAvailableDate(today, stableActiveWeekdays),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() =>
    toLocalDateKey(initialDate),
  );

  const [slots, setSlots] = useState<Array<{ startsAt: string; endsAt: string; label: string }>>(
    [],
  );
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Só redefine a data inicial quando o PSICÓLOGO ou os DIAS ATIVOS reais mudarem
  const prevContextRef = useRef(`${psychologistId}|${activeWeekdaysKey}`);
  useEffect(() => {
    const nextContext = `${psychologistId}|${activeWeekdaysKey}`;
    if (prevContextRef.current === nextContext) return;
    prevContextRef.current = nextContext;

    const first = findFirstAvailableDate(today, stableActiveWeekdays);
    setSelectedDateKey(toLocalDateKey(first));
    setViewYear(first.getFullYear());
    setViewMonth(first.getMonth());
  }, [psychologistId, activeWeekdaysKey, stableActiveWeekdays, today]);

  // Busca horários livres apenas quando muda psicólogo, data escolhida ou tipo de sessão
  useEffect(() => {
    if (!psychologistId || !selectedDateKey) return;
    let cancelled = false;
    setLoadingSlots(true);
    onSelectSlotRef.current('');

    const durQuery =
      sessionType === 'REGULAR' && durationMinutes ? `&durationMinutes=${durationMinutes}` : '';
    apiFetch<{ slots: Array<{ startsAt: string; endsAt: string; label: string }> }>(
      `/scheduling/psychologists/${psychologistId}/available-slots?date=${selectedDateKey}&sessionType=${sessionType}${durQuery}`,
    )
      .then((res) => {
        if (!cancelled) setSlots(res.slots);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [psychologistId, selectedDateKey, sessionType, durationMinutes]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ date: Date | null; key: string }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ date: null, key: `empty-${i}` });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(viewYear, viewMonth, d);
      cells.push({ date, key: toLocalDateKey(date) });
    }
    return cells;
  }, [viewYear, viewMonth]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const todayKey = toLocalDateKey(today);
  const canGoPrev =
    viewYear > today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth > today.getMonth());

  const selectedSlotObj = slots.find((s) => s.startsAt === selectedSlotIso) || null;

  return (
    <div className="space-y-3">
      <div className="grid gap-4 rounded-[12px] border border-[#e4e0da] bg-[#faf8f5] p-4 sm:grid-cols-[1.15fr_0.85fr]">
        {/* Grade Mensal */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <span className="font-editorial text-base font-bold text-[#1a2420]">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={prevMonth}
                aria-label="Mês anterior"
                className="rounded-[8px] border border-[#e4e0da] bg-white p-1.5 text-[#1a2420] transition hover:bg-[#e8eeea] disabled:opacity-35"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={nextMonth}
                aria-label="Próximo mês"
                className="rounded-[8px] border border-[#e4e0da] bg-white p-1.5 text-[#1a2420] transition hover:bg-[#e8eeea]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-bold uppercase text-[#6b7b75]">
            {WEEKDAYS_SHORT.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell) => {
              if (!cell.date) {
                return <span key={cell.key} className="h-9" />;
              }
              const isPast = cell.date < today;
              const worksThisWeekday =
                stableActiveWeekdays.length === 0 ||
                stableActiveWeekdays.includes(cell.date.getDay());
              const disabled = isPast || !worksThisWeekday;
              const isSelected = cell.key === selectedDateKey;
              const isToday = cell.key === todayKey;

              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedDateKey(cell.key)}
                  className={`relative flex h-9 flex-col items-center justify-center rounded-[8px] text-xs font-semibold transition ${
                    isSelected
                      ? 'bg-[#2d4a3e] text-white shadow-xs'
                      : disabled
                        ? 'cursor-not-allowed text-[#b8b0a5]/70'
                        : 'bg-white text-[#1a2420] hover:border hover:border-[#2d4a3e] hover:bg-[#e8eeea]'
                  } ${isToday && !isSelected ? 'ring-1 ring-[#2d4a3e]/40' : ''}`}
                >
                  <span>{cell.date.getDate()}</span>
                  {!disabled && !isSelected && (
                    <span className="mt-0.5 h-1 w-1 rounded-full bg-[#3a7d5a]" />
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-2.5 flex items-center gap-2 text-[10px] text-[#6b7b75]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#3a7d5a]" />
            Dias com agenda aberta do profissional
          </p>
        </div>

        {/* Horários Disponíveis do Dia Selecionado */}
        <div className="flex flex-col border-t border-[#e4e0da] pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#1a2420]">
            <Clock className="h-3.5 w-3.5 text-[#2d4a3e]" />
            Horários livres em{' '}
            {new Date(`${selectedDateKey}T12:00:00`).toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: '2-digit',
            })}
          </p>

          {loadingSlots ? (
            <div className="grid grid-cols-2 gap-2">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-9 animate-pulse rounded-[8px] bg-white" />
              ))}
            </div>
          ) : slots.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-[10px] border border-dashed border-[#d8d4ce] bg-white/70 p-4 text-center text-xs text-[#6b7b75]">
              Nenhum horário livre nesta data. Escolha outro dia com ponto verde.
            </div>
          ) : (
            <div className="grid max-h-[210px] grid-cols-2 gap-2 overflow-y-auto pr-1">
              {slots.map((slot) => {
                const selected = selectedSlotIso === slot.startsAt;
                return (
                  <button
                    key={slot.startsAt}
                    type="button"
                    onClick={() => onSelectSlot(slot.startsAt)}
                    className={`rounded-[8px] border py-2 text-xs font-bold transition ${
                      selected
                        ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                        : 'border-[#d8d4ce] bg-white text-[#1a2420] hover:border-[#2d4a3e] hover:bg-[#e8eeea]'
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {selectedSlotObj && (
        <div className="flex items-center gap-2 rounded-[10px] border border-[#3a7d5a]/30 bg-[#e6f4ec] px-3.5 py-2 text-xs font-semibold text-[#1e332a]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#3a7d5a]" />
          <span>
            Selecionado:{' '}
            <strong>
              {new Date(`${selectedDateKey}T12:00:00`).toLocaleDateString('pt-BR', {
                weekday: 'short',
                day: '2-digit',
                month: '2-digit',
              })}{' '}
              às {selectedSlotObj.label}
            </strong>
          </span>
        </div>
      )}
    </div>
  );
}
