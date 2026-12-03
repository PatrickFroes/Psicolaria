'use client';

import React from 'react';
import { ArrowLeft, CalendarCheck, CheckCircle2, Clock, MapPin, ShieldCheck, Video } from 'lucide-react';

interface BookingConfirmationStepProps {
  psychologistName: string;
  crpNumber: string | null;
  startsAtIso: string;
  sessionType: 'REGULAR' | 'WELCOME_15MIN';
  modality?: 'ONLINE' | 'IN_PERSON';
  clinicAddress?: string | null;
  cityState?: string | null;
  durationMinutes: number;
  recurringWeeks: number;
  priceCents: number;
  cancellationPolicyHours: number;
  bookingNotes?: string;
  submitting: boolean;
  onBack: () => void;
  onConfirm: () => void;
}

function formatBRL(cents: number) {
  if (cents === 0) return 'Gratuito';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function BookingConfirmationStep({
  psychologistName,
  crpNumber,
  startsAtIso,
  sessionType,
  modality = 'ONLINE',
  clinicAddress,
  cityState,
  durationMinutes,
  recurringWeeks,
  priceCents,
  cancellationPolicyHours,
  bookingNotes,
  submitting,
  onBack,
  onConfirm,
}: BookingConfirmationStepProps) {
  const startDate = new Date(startsAtIso);
  const effectiveDuration = sessionType === 'WELCOME_15MIN' ? 15 : durationMinutes;
  const effectiveWeeks = sessionType === 'WELCOME_15MIN' ? 1 : recurringWeeks;

  const formattedDate = startDate.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const formattedTime = startDate.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-4 rounded-[12px] border border-[#2d4a3e]/30 bg-[#faf8f5] p-5">
      <div className="flex items-start justify-between gap-2 border-b border-[#e4e0da] pb-3">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#2d4a3e]">
            Etapa 2 de 2 • Revisão
          </span>
          <h3 className="font-editorial mt-1.5 text-lg font-bold text-[#1a2420]">
            Confirme os dados do seu agendamento
          </h3>
        </div>
      </div>

      <dl className="space-y-2.5 text-xs">
        <div className="flex items-start justify-between gap-3">
          <dt className="text-[#6b7b75]">Profissional</dt>
          <dd className="text-right font-bold text-[#1a2420]">
            {psychologistName}
            {crpNumber && (
              <span className="block text-[11px] font-normal text-[#6b7b75]">CRP {crpNumber}</span>
            )}
          </dd>
        </div>

        <div className="flex items-start justify-between gap-3">
          <dt className="flex items-center gap-1 text-[#6b7b75]">
            <CalendarCheck className="h-3.5 w-3.5 text-[#2d4a3e]" />
            Data e horário
          </dt>
          <dd className="text-right font-bold capitalize text-[#1a2420]">
            {formattedDate}
            <span className="block text-[#2d4a3e]">às {formattedTime}</span>
          </dd>
        </div>

        <div className="flex items-start justify-between gap-3">
          <dt className="flex items-center gap-1 text-[#6b7b75]">
            <Clock className="h-3.5 w-3.5 text-[#2d4a3e]" />
            Modalidade e tipo
          </dt>
          <dd className="text-right font-semibold text-[#1a2420]">
            {sessionType === 'WELCOME_15MIN'
              ? 'Acolhimento inicial (15 min)'
              : `Sessão regular (${effectiveDuration} min)`}
            <span className="block text-[11px] font-normal text-[#6b7b75]">
              {modality === 'IN_PERSON'
                ? `Presencial${cityState ? ` (${cityState})` : ''}`
                : 'Online (Google Meet)'}{' '}
              • {effectiveWeeks > 1 ? `Horário fixo (${effectiveWeeks} semanas)` : 'Sessão avulsa'}
            </span>
          </dd>
        </div>

        {modality === 'IN_PERSON' && (clinicAddress || cityState) && (
          <div className="flex items-start justify-between gap-3">
            <dt className="flex items-center gap-1 text-[#6b7b75]">
              <MapPin className="h-3.5 w-3.5 text-[#2d4a3e]" />
              Local
            </dt>
            <dd className="text-right font-medium text-[#1a2420]">
              {clinicAddress || cityState}
            </dd>
          </div>
        )}

        <div className="flex items-start justify-between gap-3 border-t border-[#e4e0da] pt-2.5">
          <dt className="font-semibold text-[#1a2420]">Valor por sessão</dt>
          <dd className="text-right">
            <span className="font-editorial text-lg font-bold text-[#2d4a3e]">
              {formatBRL(priceCents)}
            </span>
            <span className="block text-[10px] text-[#6b7b75]">
              {priceCents === 0
                ? 'Sem custo'
                : 'Combinado direto com o profissional (sem cobrança online)'}
            </span>
          </dd>
        </div>

        {bookingNotes?.trim() && (
          <div className="rounded-[8px] border border-[#e4e0da] bg-white p-2.5">
            <dt className="text-[10px] font-bold uppercase tracking-wider text-[#6b7b75]">
              Sua observação (criptografada)
            </dt>
            <dd className="mt-1 text-xs text-[#1a2420]">“{bookingNotes.trim()}”</dd>
          </div>
        )}
      </dl>

      <div className="space-y-1.5 rounded-[10px] bg-[#e8eeea]/70 p-3 text-[11px] text-[#1e332a]">
        <p className="flex items-center gap-1.5 font-semibold">
          {modality === 'IN_PERSON' ? (
            <>
              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
              Atendimento presencial no consultório com convite automático de agenda.
            </>
          ) : (
            <>
              <Video className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
              Link de videochamada (Google Meet) e convite de agenda gerados automaticamente.
            </>
          )}
        </p>
        <p className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
          Política de cancelamento: aviso com {cancellationPolicyHours}h de antecedência.
        </p>
      </div>

      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
        <button
          type="button"
          disabled={submitting}
          onClick={onBack}
          className="psi-btn-secondary inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 text-xs disabled:opacity-50 sm:w-auto"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar e alterar
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={onConfirm}
          className="psi-btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 px-5 text-xs disabled:opacity-60"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{submitting ? 'Confirmando na agenda...' : 'Confirmar agendamento agora'}</span>
        </button>
      </div>
    </div>
  );
}
