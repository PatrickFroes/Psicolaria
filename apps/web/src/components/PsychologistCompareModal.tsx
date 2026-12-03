'use client';

import Link from 'next/link';
import React from 'react';
import { Calendar, CheckCircle2, Globe2, MapPin, Video } from 'lucide-react';
import { NativeModal } from './NativeModal';

export interface ComparablePsychologist {
  id: string;
  slug: string;
  name: string;
  crpNumber: string | null;
  pronouns?: string | null;
  headline: string | null;
  approaches: string[];
  specialties: string[];
  targetAudiences?: string[];
  languages?: string[];
  modalities: ('ONLINE' | 'IN_PERSON')[];
  sessionPriceCents: number;
  sessionDurationMinutes: number;
  offersWelcomeSession: boolean;
  welcomeSessionPriceCents: number;
  city: string | null;
  state: string | null;
  introVideoUrl: string | null;
  avatarUrl: string | null;
  cancellationPolicyHours: number;
  availabilitySlots: Array<{ dayOfWeek: number }>;
}

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function PsychologistCompareModal({
  open,
  onClose,
  psychologists,
  onBook,
}: {
  open: boolean;
  onClose: () => void;
  psychologists: ComparablePsychologist[];
  onBook: (psi: ComparablePsychologist) => void;
}) {
  return (
    <NativeModal
      open={open}
      onClose={onClose}
      title={`Comparar Profissionais (${psychologists.length})`}
    >
      {psychologists.length < 2 ? (
        <p className="text-xs text-[#6b7b75]">
          Selecione ao menos 2 profissionais na vitrine para comparar lado a lado.
        </p>
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-[#6b7b75]">
            Comparação ética e objetiva (sem notas ou rankings) para ajudar você a escolher com
            calma quem mais combina com seu momento.
          </p>

          <div
            className={`grid gap-3 ${
              psychologists.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
            }`}
          >
            {psychologists.map((psi) => {
              const days = Array.from(new Set(psi.availabilitySlots.map((s) => s.dayOfWeek)))
                .sort((a, b) => a - b)
                .map((d) => WEEKDAY_SHORT[d])
                .join(', ');

              return (
                <div
                  key={psi.id}
                  className="flex flex-col justify-between rounded-[12px] border border-[#e4e0da] bg-[#faf8f5] p-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#e4e0da] bg-cover text-sm font-bold text-white"
                        style={
                          psi.avatarUrl
                            ? {
                                backgroundImage: `url('${psi.avatarUrl}')`,
                                backgroundPosition: 'center 25%',
                              }
                            : { background: 'linear-gradient(135deg, #2d4a3e, #7a9e8e)' }
                        }
                      >
                        {!psi.avatarUrl && psi.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-editorial truncate text-base font-bold text-[#1a2420]">
                          {psi.name}
                        </h3>
                        <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2d4a3e]">
                          <CheckCircle2 className="h-3 w-3 text-[#3a7d5a]" />
                          CRP {psi.crpNumber}
                          {psi.pronouns ? ` • ${psi.pronouns}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-[8px] bg-white p-2.5 text-xs">
                      <span className="text-[10px] font-bold uppercase text-[#6b7b75]">
                        Valor da sessão
                      </span>
                      <p className="font-editorial text-lg font-bold text-[#2d4a3e]">
                        {formatBRL(psi.sessionPriceCents)}{' '}
                        <span className="font-sans text-[11px] font-normal text-[#6b7b75]">
                          / {psi.sessionDurationMinutes} min
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6b7b75]">
                        {psi.offersWelcomeSession
                          ? `Acolhimento 15 min: ${
                              psi.welcomeSessionPriceCents === 0
                                ? 'Gratuito'
                                : formatBRL(psi.welcomeSessionPriceCents)
                            }`
                          : 'Sem acolhimento 15 min'}
                      </p>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#6b7b75]">
                          Abordagens
                        </span>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {psi.approaches.map((a) => (
                            <span
                              key={a}
                              className="rounded-[4px] bg-[#e8eeea] px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]"
                            >
                              {a}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] font-bold uppercase text-[#6b7b75]">
                          Temas &amp; Especialidades
                        </span>
                        <p className="mt-0.5 text-[11px] text-[#1a2420]">
                          {psi.specialties.slice(0, 4).join(' • ')}
                        </p>
                      </div>

                      {psi.targetAudiences && psi.targetAudiences.length > 0 && (
                        <div>
                          <span className="text-[10px] font-bold uppercase text-[#6b7b75]">
                            Públicos
                          </span>
                          <p className="mt-0.5 text-[11px] text-[#1a2420]">
                            {psi.targetAudiences.join(', ')}
                          </p>
                        </div>
                      )}

                      <div className="space-y-1 border-t border-[#eeebe6] pt-2 text-[11px] text-[#6b7b75]">
                        <p className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
                          {psi.modalities.includes('ONLINE') && psi.modalities.includes('IN_PERSON')
                            ? `Online e Presencial (${psi.city || ''}${psi.state ? `/${psi.state}` : ''})`
                            : psi.modalities.includes('IN_PERSON')
                              ? `Presencial (${psi.city || ''}${psi.state ? `/${psi.state}` : ''})`
                              : 'Online (Google Meet)'}
                        </p>
                        {psi.languages && psi.languages.length > 0 && (
                          <p className="flex items-center gap-1.5">
                            <Globe2 className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
                            {psi.languages.join(', ')}
                          </p>
                        )}
                        <p className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
                          Dias: {days || 'Sob consulta'}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Video className="h-3.5 w-3.5 shrink-0 text-[#2d4a3e]" />
                          {psi.introVideoUrl ? 'Possui vídeo de apresentação' : 'Sem vídeo'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-col gap-1.5 border-t border-[#eeebe6] pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onBook(psi);
                      }}
                      className="psi-btn-primary w-full py-2 text-xs"
                    >
                      Ver agenda e agendar
                    </button>
                    <Link
                      href={`/p/${psi.slug}`}
                      onClick={onClose}
                      className="psi-btn-secondary w-full py-1.5 text-center text-xs text-[#2d4a3e]"
                    >
                      Abrir perfil completo
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </NativeModal>
  );
}
