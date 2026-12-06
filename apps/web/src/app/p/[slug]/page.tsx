'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Copy,
  Globe2,
  GraduationCap,
  HelpCircle,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { EMERGENCY_RESOURCES } from '@psicolaria/shared';
import { BookingCalendar } from '@/components/BookingCalendar';
import { BookingConfirmationStep } from '@/components/BookingConfirmationStep';
import { IntroVideoPlayer } from '@/components/IntroVideoPlayer';
import { BrandLogo, Navbar } from '@/components/Navbar';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface PublicPsychologistDetail {
  id: string;
  slug: string;
  name: string;
  crpNumber: string | null;
  crpStatus: string;
  headline: string | null;
  bio: string | null;
  education: string | null;
  specialties: string[];
  approaches: string[];
  targetAudiences?: string[];
  languages?: string[];
  pronouns?: string | null;
  firstSessionGuide?: string | null;
  customFaqs?: Array<{ question: string; answer: string }> | null;
  modalities: ('ONLINE' | 'IN_PERSON')[];
  sessionPriceCents: number;
  sessionDurationMinutes: number;
  offersWelcomeSession: boolean;
  welcomeSessionPriceCents: number;
  city: string | null;
  state: string | null;
  clinicAddress?: string | null;
  introVideoUrl: string | null;
  avatarUrl: string | null;
  responseHoursText: string;
  cancellationPolicyHours: number;
  availabilitySlots: Array<{ id: string; dayOfWeek: number; startTime: string; endTime: string }>;
}

const WEEKDAY_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function formatCurrency(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function PsychologistPublicProfilePage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const router = useRouter();
  const { user } = useAuth();

  const [psi, setPsi] = useState<PublicPsychologistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [sessionType, setSessionType] = useState<'REGULAR' | 'WELCOME_15MIN'>('REGULAR');
  const [modality, setModality] = useState<'ONLINE' | 'IN_PERSON'>('ONLINE');
  const [recurringWeeks, setRecurringWeeks] = useState(1);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [confirmingBooking, setConfirmingBooking] = useState(false);
  const [bookingNotes, setBookingNotes] = useState('');
  const [leadMessage, setLeadMessage] = useState('');
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  const [waitlistPeriod, setWaitlistPeriod] = useState<'MORNING' | 'AFTERNOON' | 'EVENING' | 'ANY'>('ANY');
  const [waitlistNote, setWaitlistNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    apiFetch<PublicPsychologistDetail>(`/profiles/psychologists/${slug}`)
      .then((data) => {
        setPsi(data);
        setModality(data.modalities.includes('ONLINE') ? 'ONLINE' : data.modalities[0] || 'ONLINE');
        setNotFound(false);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  async function handleCopyShareUrl() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  function handleReviewBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!psi) return;
    if (!user) {
      router.push('/login');
      return;
    }
    if (user.role !== 'PATIENT') {
      setFeedback({ type: 'err', text: 'Entre com uma conta de Paciente para agendar sessões.' });
      return;
    }
    if (!selectedSlot) {
      setFeedback({ type: 'err', text: 'Escolha um dia e um horário disponível no calendário.' });
      return;
    }
    setFeedback(null);
    setConfirmingBooking(true);
  }

  async function handleConfirmBook() {
    if (!psi || !selectedSlot) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/scheduling/sessions', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: psi.id,
          startsAt: selectedSlot,
          modality,
          sessionType,
          recurringWeeks: sessionType === 'WELCOME_15MIN' ? 1 : recurringWeeks,
          ...(bookingNotes.trim() ? { patientNotesForBooking: bookingNotes.trim() } : {}),
        }),
      });
      setConfirmingBooking(false);
      setFeedback({
        type: 'ok',
        text: 'Sessão confirmada! Redirecionando para o seu espaço na Psicolaria...',
      });
      setTimeout(() => router.push('/dashboard'), 1100);
    } catch (err) {
      setConfirmingBooking(false);
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao confirmar agendamento.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendLead(e: React.FormEvent) {
    e.preventDefault();
    if (!psi || !leadMessage.trim()) return;
    if (!user) {
      router.push('/login');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/messaging/conversations', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: psi.id,
          initialMessage: leadMessage.trim(),
        }),
      });
      setLeadMessage('');
      setFeedback({
        type: 'ok',
        text: 'Mensagem enviada com criptografia AES-256! Acompanhe a resposta no seu painel.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Não foi possível enviar a mensagem.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleJoinWaitlist(e: React.FormEvent) {
    e.preventDefault();
    if (!psi) return;
    if (!user) {
      router.push('/login');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiFetch('/scheduling/waitlist', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: psi.id,
          preferredDays: [1, 2, 3, 4, 5],
          preferredPeriod: waitlistPeriod,
          note: waitlistNote.trim() || undefined,
        }),
      });
      setWaitlistOpen(false);
      setWaitlistNote('');
      setFeedback({
        type: 'ok',
        text: 'Você entrou na lista de espera! O profissional será notificado do seu interesse.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao entrar na lista de espera.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <main className="mx-auto w-[min(1280px,calc(100%-32px))] py-12">
          <div className="h-[460px] animate-pulse rounded-[12px] border border-[#e4e0da] bg-white/75" />
        </main>
      </div>
    );
  }

  if (notFound || !psi) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <main className="mx-auto max-w-lg px-4 py-16 text-center">
          <div className="psi-card p-10">
            <h1 className="font-editorial text-2xl font-bold text-[#1a2420]">
              Perfil profissional não encontrado
            </h1>
            <p className="mt-2 text-sm text-[#6b7b75]">
              Este perfil pode ainda estar aguardando validação de CRP ou o link foi alterado.
            </p>
            <Link
              href="/#buscar"
              className="psi-btn-primary mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar para busca de psicólogos
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const activeWeekdays = Array.from(new Set(psi.availabilitySlots.map((s) => s.dayOfWeek)));
  const initials = psi.name
    .replace(/^(Dra?\.\s*)/i, '')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen">
      <Navbar />

      <main className="mx-auto w-[min(1320px,calc(100%-32px))] pb-16 pt-2">
        {/* Breadcrumb + Copiar link de bio */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/#buscar"
            className="inline-flex items-center gap-2 text-xs font-bold text-[#2d4a3e] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para todos os psicólogos
          </Link>

          <button
            type="button"
            onClick={handleCopyShareUrl}
            className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
          >
            <Copy className="h-3.5 w-3.5 text-[#2d4a3e]" />
            <span>{copied ? 'Link copiado!' : 'Compartilhar perfil'}</span>
          </button>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          {/* COLUNA ESQUERDA: APRESENTAÇÃO EDITORIAL DO PROFISSIONAL */}
          <div className="space-y-6 lg:col-span-7">
            <section className="psi-card overflow-hidden">
              <div className="grid gap-6 p-7 sm:grid-cols-[150px_1fr] sm:items-center">
                <div
                  className="flex h-[150px] w-[150px] shrink-0 items-center justify-center overflow-hidden rounded-[16px] border border-[#e4e0da] bg-cover"
                  style={
                    psi.avatarUrl
                      ? {
                          backgroundImage: `url('${psi.avatarUrl}')`,
                          backgroundPosition: 'center 25%',
                        }
                      : { background: 'linear-gradient(135deg, #2d4a3e, #7a9e8e)' }
                  }
                >
                  {!psi.avatarUrl && (
                    <span className="font-editorial text-4xl font-bold text-white">{initials}</span>
                  )}
                </div>

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#e6f4ec] px-3 py-1 text-xs font-bold text-[#3a7d5a]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      CRP {psi.crpNumber} Verificado
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f5f3ef] px-3 py-1 text-xs font-semibold text-[#6b7b75]">
                      <span className="h-2 w-2 rounded-full bg-[#3a7d5a]" />
                      {psi.modalities.includes('ONLINE') && psi.modalities.includes('IN_PERSON')
                        ? 'Online & Presencial'
                        : psi.modalities.includes('IN_PERSON')
                          ? 'Presencial'
                          : 'Online (Meet)'}
                    </span>
                    {psi.pronouns && (
                      <span className="rounded-full bg-[#f5f3ef] px-2.5 py-1 text-xs font-medium text-[#6b7b75]">
                        {psi.pronouns}
                      </span>
                    )}
                  </div>

                  <h1 className="font-editorial mt-3 text-3xl font-bold leading-tight text-[#1a2420]">
                    {psi.name}
                  </h1>
                  <p className="mt-1.5 text-sm font-medium text-[#6b7b75]">
                    {psi.headline || 'Psicologia Clínica'}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#6b7b75]">
                    {psi.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#2d4a3e]" />
                        {psi.city}
                        {psi.state ? `, ${psi.state}` : ''}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#2d4a3e]" />
                      Sessão de {psi.sessionDurationMinutes} min
                    </span>
                    {psi.languages && psi.languages.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Globe2 className="h-3.5 w-3.5 text-[#2d4a3e]" />
                        {psi.languages.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Selos Objetivos Éticos (sem ranqueamento sensacionalista — padrão CFP) */}
              <div className="grid grid-cols-3 gap-3 border-t border-[#eeebe6] bg-[#faf8f5] px-7 py-4 text-xs">
                <div className="flex items-center gap-2 text-[#1a2420]">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#2d4a3e]" />
                  <span>Registro CRP validado</span>
                </div>
                <div className="flex items-center gap-2 text-[#1a2420]">
                  <Sparkles className="h-4 w-4 shrink-0 text-[#2d4a3e]" />
                  <span>Aftercare contínuo</span>
                </div>
                <div className="flex items-center gap-2 text-[#1a2420]">
                  <CalendarCheck className="h-4 w-4 shrink-0 text-[#2d4a3e]" />
                  <span>Google Agenda &amp; Meet</span>
                </div>
              </div>
            </section>

            {/* Vídeo de apresentação */}
            <section className="psi-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                  <Video className="h-5 w-5 text-[#2d4a3e]" />
                  Vídeo de apresentação
                </h2>
                {psi.introVideoUrl && (
                  <span className="rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[11px] font-bold text-[#2d4a3e]">
                    Conheça {psi.name.split(' ')[0]}
                  </span>
                )}
              </div>

              <div className="mt-4">
                {psi.introVideoUrl ? (
                  <IntroVideoPlayer
                    url={psi.introVideoUrl}
                    title={`Vídeo de apresentação — ${psi.name}`}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] px-6 py-8 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e8eeea] text-[#2d4a3e]">
                      <Video className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-[#1a2420]">
                      Vídeo de apresentação ainda não publicado
                    </p>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-[#6b7b75]">
                      {user?.psychologistProfile?.id === psi.id
                        ? 'Adicione um vídeo curto (30–60s) fazendo upload de MP4/WebM ou colando um link do YouTube/Vimeo no seu painel.'
                        : psi.offersWelcomeSession
                          ? 'Você pode agendar uma sessão de acolhimento de 15 minutos ao lado para conhecer o profissional.'
                          : 'Você pode enviar uma dúvida inicial ao lado antes de escolher seu horário.'}
                    </p>
                    {user?.psychologistProfile?.id === psi.id && (
                      <Link
                        href="/dashboard?tab=profile"
                        className="psi-btn-primary mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                      >
                        Adicionar vídeo no meu perfil →
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* Sobre & Formação */}
            <section className="psi-card space-y-5 p-7">
              <div>
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Sobre o acompanhamento
                </h2>
                <p className="mt-2.5 whitespace-pre-line text-sm leading-[1.8] text-[#6b7b75]">
                  {psi.bio}
                </p>
              </div>

              {psi.education && (
                <div className="border-t border-[#eeebe6] pt-5">
                  <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                    <GraduationCap className="h-4 w-4" />
                    Formação acadêmica
                  </h3>
                  <p className="mt-1.5 text-sm text-[#1a2420]">{psi.education}</p>
                </div>
              )}

              <div className="grid gap-5 border-t border-[#eeebe6] pt-5 sm:grid-cols-2">
                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                    Abordagens
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {psi.approaches.map((ap) => (
                      <span
                        key={ap}
                        className="rounded-[6px] bg-[#e8eeea] px-3 py-1 text-xs font-bold text-[#2d4a3e]"
                      >
                        {ap}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                    Especialidades
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {psi.specialties.map((sp) => (
                      <span
                        key={sp}
                        className="rounded-full border border-[#eeebe6] bg-[#f5f3ef] px-3 py-1 text-xs font-medium text-[#6b7b75]"
                      >
                        {sp}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {psi.targetAudiences && psi.targetAudiences.length > 0 && (
                <div className="border-t border-[#eeebe6] pt-5">
                  <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2d4a3e]">
                    <Users className="h-4 w-4" />
                    Públicos atendidos
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {psi.targetAudiences.map((aud) => (
                      <span
                        key={aud}
                        className="rounded-full bg-[#e8eeea]/70 px-3 py-1 text-xs font-semibold text-[#1e332a]"
                      >
                        {aud}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="border-t border-[#eeebe6] pt-5 text-xs text-[#6b7b75]">
                <p>
                  <strong className="text-[#1a2420]">Dias de atendimento:</strong>{' '}
                  {activeWeekdays.map((d) => WEEKDAY_NAMES[d]).join(', ') || 'Sob consulta'}
                </p>
                {psi.modalities.includes('IN_PERSON') && psi.clinicAddress && (
                  <p className="mt-1">
                    <strong className="text-[#1a2420]">Atendimento presencial:</strong>{' '}
                    {psi.clinicAddress}
                  </p>
                )}
                <p className="mt-1">
                  <strong className="text-[#1a2420]">Política de cancelamento:</strong> aviso com{' '}
                  {psi.cancellationPolicyHours}h de antecedência •{' '}
                  <strong className="text-[#1a2420]">Chat:</strong> {psi.responseHoursText}
                </p>
              </div>
            </section>

            {/* Como funciona minha primeira sessão */}
            {psi.firstSessionGuide && (
              <section className="psi-card p-7">
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Como funciona minha primeira sessão
                </h2>
                <p className="mt-2.5 whitespace-pre-line text-sm leading-[1.8] text-[#6b7b75]">
                  {psi.firstSessionGuide}
                </p>
              </section>
            )}

            {/* Perguntas Frequentes autorais do profissional */}
            {Array.isArray(psi.customFaqs) && psi.customFaqs.length > 0 && (
              <section className="psi-card space-y-3 p-7">
                <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                  <HelpCircle className="h-5 w-5 text-[#2d4a3e]" />
                  Perguntas frequentes
                </h2>
                <div className="divide-y divide-[#eeebe6]">
                  {psi.customFaqs.map((faq, idx) => (
                    <details key={idx} className="group py-3" open={idx === 0}>
                      <summary className="cursor-pointer list-none text-sm font-bold text-[#1a2420] hover:text-[#2d4a3e]">
                        {faq.question}
                      </summary>
                      <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-[#6b7b75]">
                        {faq.answer}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* COLUNA DIREITA STICKY: CALENDÁRIO DE AGENDAMENTO + DÚVIDA + LISTA DE ESPERA */}
          <aside className="lg:col-span-5">
            <div className="sticky top-6 space-y-5">
              <section className="psi-card p-6">
                <div className="mb-4 flex items-end justify-between border-b border-[#eeebe6] pb-4">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#6b7b75]">
                      Valor da sessão
                    </span>
                    <p className="font-editorial text-3xl font-bold text-[#2d4a3e]">
                      {formatCurrency(psi.sessionPriceCents)}
                    </p>
                  </div>
                  {psi.offersWelcomeSession && (
                    <span className="rounded-full bg-[#fef3e2] px-3 py-1 text-[11px] font-bold text-[#c47c2b]">
                      Acolhimento 15 min{' '}
                      {psi.welcomeSessionPriceCents === 0
                        ? 'gratuito'
                        : formatCurrency(psi.welcomeSessionPriceCents)}
                    </span>
                  )}
                </div>

                {feedback && (
                  <div
                    role="alert"
                    className={`mb-4 rounded-[10px] border px-4 py-3 text-xs leading-relaxed ${
                      feedback.type === 'ok'
                        ? 'border-[#3a7d5a]/25 bg-[#e6f4ec] text-[#1e332a]'
                        : 'border-[#c0392b]/25 bg-[#fdecea] text-[#7a3434]'
                    }`}
                  >
                    {feedback.text}
                  </div>
                )}

                {confirmingBooking && selectedSlot ? (
                  <BookingConfirmationStep
                    psychologistName={psi.name}
                    crpNumber={psi.crpNumber}
                    startsAtIso={selectedSlot}
                    sessionType={sessionType}
                    modality={modality}
                    clinicAddress={psi.clinicAddress}
                    cityState={psi.city ? `${psi.city}${psi.state ? `/${psi.state}` : ''}` : null}
                    durationMinutes={psi.sessionDurationMinutes}
                    recurringWeeks={recurringWeeks}
                    priceCents={
                      sessionType === 'WELCOME_15MIN'
                        ? psi.welcomeSessionPriceCents
                        : psi.sessionPriceCents
                    }
                    cancellationPolicyHours={psi.cancellationPolicyHours}
                    bookingNotes={bookingNotes}
                    submitting={submitting}
                    onBack={() => setConfirmingBooking(false)}
                    onConfirm={handleConfirmBook}
                  />
                ) : (
                  <form onSubmit={handleReviewBooking} className="space-y-4">
                    {psi.modalities.length > 1 && (
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'ONLINE' as const, label: 'Online (Meet)' },
                            { id: 'IN_PERSON' as const, label: 'Presencial' },
                          ]
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setModality(m.id)}
                            className={`rounded-[10px] border py-2 text-xs font-bold transition ${
                              modality === m.id
                                ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                                : 'border-[#d8d4ce] bg-[#faf8f5] text-[#1a2420] hover:border-[#2d4a3e]'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <select
                        value={sessionType}
                        onChange={(e) => setSessionType(e.target.value as 'REGULAR' | 'WELCOME_15MIN')}
                        aria-label="Tipo de sessão"
                        className="psi-input min-h-[40px] px-3 text-xs font-semibold"
                      >
                        <option value="REGULAR">
                          Sessão ({psi.sessionDurationMinutes} min)
                        </option>
                        {psi.offersWelcomeSession && (
                          <option value="WELCOME_15MIN">Acolhimento inicial (15 min)</option>
                        )}
                      </select>

                      {sessionType === 'REGULAR' && (
                        <select
                          value={recurringWeeks}
                          onChange={(e) => setRecurringWeeks(Number(e.target.value))}
                          aria-label="Recorrência"
                          className="psi-input min-h-[40px] px-3 text-xs font-semibold"
                        >
                          <option value={1}>1 sessão avulsa</option>
                          <option value={4}>Horário fixo (4 semanas)</option>
                        </select>
                      )}
                    </div>

                    <BookingCalendar
                      psychologistId={psi.id}
                      activeWeekdays={activeWeekdays}
                      sessionType={sessionType}
                      durationMinutes={psi.sessionDurationMinutes}
                      selectedSlotIso={selectedSlot}
                      onSelectSlot={setSelectedSlot}
                    />

                    <input
                      type="text"
                      value={bookingNotes}
                      onChange={(e) => setBookingNotes(e.target.value)}
                      placeholder="Observação opcional antes do encontro (criptografada)..."
                      className="psi-input min-h-[40px] w-full px-3.5 text-xs"
                    />

                    <button
                      type="submit"
                      disabled={submitting || (Boolean(user) && !selectedSlot)}
                      className="psi-btn-primary min-h-[46px] w-full text-sm disabled:opacity-60"
                    >
                      {user
                        ? selectedSlot
                          ? 'Revisar e confirmar agendamento →'
                          : 'Selecione um horário disponível'
                        : 'Entrar para agendar este horário'}
                    </button>
                  </form>
                )}

                {/* Lista de espera */}
                <div className="mt-4 border-t border-[#eeebe6] pt-4 text-center">
                  <button
                    type="button"
                    onClick={() => setWaitlistOpen((v) => !v)}
                    className="text-xs font-bold text-[#2d4a3e] underline underline-offset-4"
                  >
                    Não encontrou seu horário ideal? Entrar na lista de espera
                  </button>

                  {waitlistOpen && (
                    <form
                      onSubmit={handleJoinWaitlist}
                      className="mt-3 space-y-2.5 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-left"
                    >
                      <select
                        value={waitlistPeriod}
                        onChange={(e) =>
                          setWaitlistPeriod(
                            e.target.value as 'MORNING' | 'AFTERNOON' | 'EVENING' | 'ANY',
                          )
                        }
                        className="psi-input min-h-[38px] w-full px-3 text-xs"
                      >
                        <option value="ANY">Qualquer período</option>
                        <option value="MORNING">Manhã</option>
                        <option value="AFTERNOON">Tarde</option>
                        <option value="EVENING">Noite</option>
                      </select>
                      <input
                        type="text"
                        value={waitlistNote}
                        onChange={(e) => setWaitlistNote(e.target.value)}
                        placeholder="Ex: Prefiro terças após 18h..."
                        className="psi-input min-h-[38px] w-full px-3 text-xs"
                      />
                      <button type="submit" disabled={submitting} className="psi-btn-primary w-full py-2 text-xs">
                        Avise-me quando abrir vaga
                      </button>
                    </form>
                  )}
                </div>
              </section>

              {/* Mensagem inicial (Lead) */}
              <form onSubmit={handleSendLead} className="psi-card space-y-3 p-5">
                <p className="flex items-center gap-2 text-xs font-bold text-[#1a2420]">
                  <MessageSquare className="h-4 w-4 text-[#2d4a3e]" />
                  Tirar uma dúvida antes de agendar
                </p>
                <textarea
                  rows={2}
                  value={leadMessage}
                  onChange={(e) => setLeadMessage(e.target.value)}
                  placeholder={`Escreva uma mensagem inicial para ${psi.name.split(' ')[0]}...`}
                  className="psi-input w-full p-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={submitting || !leadMessage.trim()}
                  className="psi-btn-secondary w-full py-2.5 text-xs text-[#2d4a3e] disabled:opacity-50"
                >
                  Enviar mensagem segura
                </button>
              </form>
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t border-[#e4e0da] py-8">
        <div className="mx-auto flex w-[min(1320px,calc(100%-32px))] flex-wrap items-center justify-between gap-4 text-xs text-[#6b7b75]">
          <BrandLogo compact />
          <p>{EMERGENCY_RESOURCES.bannerText} CVV 188.</p>
        </div>
      </footer>
    </div>
  );
}
