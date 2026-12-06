'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toLocalDateKey } from './BookingCalendar';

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

export interface CalendarSessionItem {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: string;
  counterpartName: string;
}

interface SessionsCalendarProps {
  sessions: CalendarSessionItem[];
  selectedDateKey: string;
  onSelectDateKey: (dateKey: string) => void;
  /** Opcional (para psicólogo): dias da semana ativos na grade */
  activeWeekdays?: number[];
}

/**
 * Calendário mensal visual de sessões para Psicólogos e Pacientes:
 * exibe os atendimentos direto nos dias do mês e permite clicar em qualquer dia para detalhar.
 */
export function SessionsCalendar({
  sessions,
  selectedDateKey,
  onSelectDateKey,
  activeWeekdays,
}: SessionsCalendarProps) {
  const initialDate = useMemo(() => {
    const parsed = new Date(`${selectedDateKey}T12:00:00`);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [selectedDateKey]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  // Mantém o mês visível sincronizado quando selectedDateKey muda programaticamente
  useEffect(() => {
    const parsed = new Date(`${selectedDateKey}T12:00:00`);
    if (Number.isNaN(parsed.getTime())) return;
    setViewYear(parsed.getFullYear());
    setViewMonth(parsed.getMonth());
  }, [selectedDateKey]);

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, CalendarSessionItem[]>();
    for (const s of sessions) {
      const key = toLocalDateKey(new Date(s.startsAt));
      const existing = map.get(key) || [];
      existing.push(s);
      map.set(key, existing);
    }
    return map;
  }, [sessions]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = first.getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();

    const arr: Array<{ date: Date | null; key: string }> = [];
    for (let i = 0; i < startWeekday; i++) {
      arr.push({ date: null, key: `blank-${i}` });
    }
    for (let d = 1; d <= totalDays; d++) {
      const date = new Date(viewYear, viewMonth, d);
      arr.push({ date, key: toLocalDateKey(date) });
    }
    return arr;
  }, [viewYear, viewMonth]);

  const todayKey = toLocalDateKey(new Date());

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

  return (
    <div className="psi-card p-3.5 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-editorial text-lg font-bold text-[#1a2420] sm:text-xl">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h2>
          <p className="text-[11px] text-[#6b7b75]">
            Clique em um dia para visualizar as sessões e horários
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setViewYear(now.getFullYear());
              setViewMonth(now.getMonth());
              onSelectDateKey(toLocalDateKey(now));
            }}
            className="psi-btn-secondary px-3 py-1.5 text-xs"
          >
            Hoje
          </button>
          <button
            type="button"
            onClick={prevMonth}
            aria-label="Mês anterior"
            className="rounded-[8px] border border-[#e4e0da] bg-white p-1.5 text-[#1a2420] hover:bg-[#f5f3ef]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={nextMonth}
            aria-label="Próximo mês"
            className="rounded-[8px] border border-[#e4e0da] bg-white p-1.5 text-[#1a2420] hover:bg-[#f5f3ef]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mb-2 grid grid-cols-7 text-center text-[11px] font-bold uppercase tracking-wide text-[#6b7b75]">
        {WEEKDAYS_SHORT.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {cells.map((cell) => {
          if (!cell.date) {
            return (
              <div
                key={cell.key}
                className="min-h-[50px] rounded-[8px] bg-[#faf8f5]/40 sm:min-h-[78px] sm:rounded-[10px]"
              />
            );
          }

          const daySessions = sessionsByDay.get(cell.key) || [];
          const isSelected = cell.key === selectedDateKey;
          const isToday = cell.key === todayKey;
          const isWorkingDay =
            !activeWeekdays || activeWeekdays.includes(cell.date.getDay());

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => onSelectDateKey(cell.key)}
              className={`flex min-h-[50px] min-w-0 flex-col items-center justify-start rounded-[8px] border p-1 text-left transition sm:min-h-[78px] sm:items-start sm:rounded-[10px] sm:p-2 ${
                isSelected
                  ? 'border-[#2d4a3e] bg-[#e8eeea]/85 shadow-xs'
                  : isWorkingDay
                    ? 'border-[#eeebe6] bg-white hover:border-[#7a9e8e]'
                    : 'border-[#eeebe6]/60 bg-[#f5f3ef]/70 text-[#9aaba5]'
              }`}
            >
              <div className="flex w-full items-center justify-center sm:justify-between">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                    isToday
                      ? 'bg-[#2d4a3e] text-white'
                      : isSelected
                        ? 'text-[#1e332a]'
                        : 'text-[#1a2420]'
                  }`}
                >
                  {cell.date.getDate()}
                </span>
                {daySessions.length > 0 && (
                  <span className="hidden rounded-full bg-[#2d4a3e] px-1.5 py-0.5 text-[9px] font-bold text-white sm:inline-block">
                    {daySessions.length}
                  </span>
                )}
              </div>

              {/* Indicadores compactos em pontos no mobile (< sm) */}
              {daySessions.length > 0 && (
                <div className="mt-1 flex items-center justify-center gap-0.5 sm:hidden">
                  {daySessions.slice(0, 3).map((s) => {
                    const cancelled = s.status.startsWith('CANCELLED');
                    const completed = s.status === 'COMPLETED';
                    return (
                      <span
                        key={s.id}
                        className={`h-1.5 w-1.5 rounded-full ${
                          cancelled
                            ? 'bg-[#c0392b]'
                            : completed
                              ? 'bg-[#9aaba5]'
                              : 'bg-[#2d4a3e]'
                        }`}
                      />
                    );
                  })}
                </div>
              )}

              {/* Etiquetas completas no desktop/tablet (sm+) */}
              <div className="mt-1.5 hidden w-full space-y-1 sm:block">
                {daySessions.slice(0, 2).map((s) => {
                  const time = new Date(s.startsAt).toLocaleTimeString('pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const cancelled = s.status.startsWith('CANCELLED');
                  const completed = s.status === 'COMPLETED';
                  return (
                    <div
                      key={s.id}
                      className={`truncate rounded-[4px] px-1.5 py-0.5 text-[10px] font-semibold ${
                        cancelled
                          ? 'bg-[#fdecea] text-[#c0392b] line-through'
                          : completed
                            ? 'bg-[#f0ede8] text-[#6b7b75]'
                            : 'bg-[#2d4a3e] text-white'
                      }`}
                    >
                      {time} {s.counterpartName.split(' ')[0]}
                    </div>
                  );
                })}
                {daySessions.length > 2 && (
                  <span className="block text-[9px] font-bold text-[#2d4a3e]">
                    +{daySessions.length - 2} mais
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-[#eeebe6] pt-3 text-[11px] text-[#6b7b75]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[#2d4a3e]" />
          Agendada / Confirmada
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[#f0ede8] border border-[#d8d4ce]" />
          Concluída
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[#fdecea]" />
          Cancelada
        </span>
      </div>
    </div>
  );
}
