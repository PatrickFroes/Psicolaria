'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  GitCompareArrows,
  Heart,
  LayoutGrid,
  MessageSquare,
  Search,
  SlidersHorizontal,
  UsersRound,
} from 'lucide-react';
import {
  APPROACHES,
  EMERGENCY_RESOURCES,
  LANGUAGE_SUGGESTIONS,
  recommendApproaches,
  SPECIALTIES,
  TARGET_AUDIENCE_SUGGESTIONS,
} from '@psicolaria/shared';
import { BookingCalendar } from '@/components/BookingCalendar';
import { BookingConfirmationStep } from '@/components/BookingConfirmationStep';
import { IntroVideoBadge, IntroVideoPlayer } from '@/components/IntroVideoPlayer';
import { BrandLogo, Navbar } from '@/components/Navbar';
import { NativeModal } from '@/components/NativeModal';
import { PsychologistCompareModal } from '@/components/PsychologistCompareModal';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface PublicPsychologist {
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

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const HERO_STUDIO_IMG =
  'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=1100&q=80';
const MATCH_PLANT_IMG =
  'https://images.unsplash.com/photo-1501004318641-b39e6451bec6?auto=format&fit=crop&w=520&q=80';

function getInitials(name: string) {
  return name
    .replace(/^(Dra?\.\s*)/i, '')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

function formatCurrency(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function HomePage() {
  const { user } = useAuth();
  const router = useRouter();

  const [psychologists, setPsychologists] = useState<PublicPsychologist[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [specialty, setSpecialty] = useState('');
  const [approach, setApproach] = useState('');
  const [modalityFilter, setModalityFilter] = useState<'' | 'ONLINE' | 'IN_PERSON'>('');
  const [cityFilter, setCityFilter] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [maxPriceCents, setMaxPriceCents] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'' | 'MORNING' | 'AFTERNOON' | 'EVENING'>('');
  const [onlyWelcome, setOnlyWelcome] = useState(false);
  const [sortBy, setSortBy] = useState<'RELEVANCE' | 'PRICE_ASC' | 'PRICE_DESC' | 'WELCOME_FIRST'>('RELEVANCE');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  // Tradutor de Abordagens (Match orientado)
  const [quizStyle, setQuizStyle] = useState<
    'PRACTICAL' | 'DEEP_REFLECTION' | 'RELATIONSHIPS' | 'UNSURE' | null
  >(null);

  // Modal de Agendamento / Mensagem
  const [selectedPsi, setSelectedPsi] = useState<PublicPsychologist | null>(null);
  const [sessionType, setSessionType] = useState<'REGULAR' | 'WELCOME_15MIN'>('REGULAR');
  const [bookingModality, setBookingModality] = useState<'ONLINE' | 'IN_PERSON'>('ONLINE');
  const [recurringWeeks, setRecurringWeeks] = useState(1);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [confirmingBooking, setConfirmingBooking] = useState(false);
  const [bookingNotes, setBookingNotes] = useState('');
  const [leadMessage, setLeadMessage] = useState('');
  const [actionFeedback, setActionFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Carrega favoritos persistidos (localStorage para visitantes + banco para paciente logado)
  useEffect(() => {
    let localMap: Record<string, boolean> = {};
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('psicolaria_favorites');
        if (raw) localMap = JSON.parse(raw) as Record<string, boolean>;
      } catch {
        // ignora
      }
    }
    setFavorites(localMap);

    if (user?.role === 'PATIENT') {
      apiFetch<{ psychologistIds: string[] }>('/profiles/patient/favorites')
        .then((res) => {
          const merged: Record<string, boolean> = {};
          for (const id of res.psychologistIds) merged[id] = true;
          setFavorites(merged);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem('psicolaria_favorites', JSON.stringify(merged));
          }
        })
        .catch(() => {});
    }
  }, [user?.role]);

  async function toggleFavorite(psiId: string) {
    const nextVal = !favorites[psiId];
    const nextMap = { ...favorites, [psiId]: nextVal };
    if (!nextVal) delete nextMap[psiId];
    setFavorites(nextMap);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('psicolaria_favorites', JSON.stringify(nextMap));
    }
    if (user?.role === 'PATIENT') {
      try {
        await apiFetch(`/profiles/patient/favorites/${psiId}`, {
          method: nextVal ? 'POST' : 'DELETE',
        });
      } catch {
        // mantém otimista
      }
    }
  }

  function toggleCompare(psiId: string) {
    setCompareIds((prev) => {
      if (prev.includes(psiId)) return prev.filter((id) => id !== psiId);
      if (prev.length >= 3) return [...prev.slice(1), psiId];
      return [...prev, psiId];
    });
  }

  const loadPsychologists = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (specialty) params.set('specialty', specialty);
      if (approach) params.set('approach', approach);
      if (modalityFilter) params.set('modality', modalityFilter);
      if (cityFilter.trim()) params.set('city', cityFilter.trim());
      if (audienceFilter) params.set('audience', audienceFilter);
      if (languageFilter) params.set('language', languageFilter);
      if (maxPriceCents) params.set('maxPriceCents', maxPriceCents);
      if (dayOfWeek !== '') params.set('dayOfWeek', dayOfWeek);
      if (periodFilter) params.set('period', periodFilter);
      if (onlyWelcome) params.set('offersWelcomeSession', 'true');
      if (sortBy !== 'RELEVANCE') params.set('sort', sortBy);

      const data = await apiFetch<{ items: PublicPsychologist[] }>(
        `/profiles/psychologists?${params.toString()}`,
      );
      setPsychologists(data.items);
    } catch {
      setPsychologists([]);
    } finally {
      setLoading(false);
    }
  }, [
    q,
    specialty,
    approach,
    modalityFilter,
    cityFilter,
    audienceFilter,
    languageFilter,
    maxPriceCents,
    dayOfWeek,
    periodFilter,
    onlyWelcome,
    sortBy,
  ]);

  useEffect(() => {
    loadPsychologists();
  }, [loadPsychologists]);

  function handleReviewBookSession(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPsi) return;
    if (!user) {
      router.push('/login');
      return;
    }
    if (user.role !== 'PATIENT') {
      setActionFeedback({ type: 'err', text: 'Entre com uma conta de Paciente para agendar sessões.' });
      return;
    }
    if (!selectedSlot) {
      setActionFeedback({ type: 'err', text: 'Selecione um horário disponível.' });
      return;
    }
    setActionFeedback(null);
    setConfirmingBooking(true);
  }

  async function handleConfirmBookSession() {
    if (!selectedPsi || !selectedSlot) return;
    setSubmitting(true);
    setActionFeedback(null);
    try {
      await apiFetch('/scheduling/sessions', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: selectedPsi.id,
          startsAt: selectedSlot,
          modality: bookingModality,
          sessionType,
          recurringWeeks: sessionType === 'WELCOME_15MIN' ? 1 : recurringWeeks,
          ...(bookingNotes.trim() ? { patientNotesForBooking: bookingNotes.trim() } : {}),
        }),
      });
      setConfirmingBooking(false);
      setActionFeedback({
        type: 'ok',
        text: 'Sessão agendada com sucesso! Redirecionando para o seu espaço...',
      });
      setTimeout(() => {
        setSelectedPsi(null);
        router.push('/dashboard');
      }, 1000);
    } catch (err) {
      setConfirmingBooking(false);
      setActionFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao agendar sessão.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendLeadMessage() {
    if (!selectedPsi || !leadMessage.trim()) return;
    if (!user) {
      router.push('/login');
      return;
    }
    setSubmitting(true);
    setActionFeedback(null);
    try {
      await apiFetch('/messaging/conversations', {
        method: 'POST',
        body: JSON.stringify({
          psychologistId: selectedPsi.id,
          initialMessage: leadMessage.trim(),
        }),
      });
      setLeadMessage('');
      setActionFeedback({
        type: 'ok',
        text: 'Mensagem enviada com criptografia AES-256! Acompanhe no seu espaço.',
      });
    } catch (err) {
      setActionFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao enviar mensagem.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const recommended = quizStyle ? recommendApproaches({ stylePreference: quizStyle }) : [];

  return (
    <div id="top" className="min-h-screen">
      <Navbar />

      {/* HERO — fiel ao guia de design editorial do protótipo */}
      <section className="py-8 lg:py-12">
        <div className="mx-auto grid w-[min(1440px,calc(100%-32px))] items-center gap-12 lg:grid-cols-[0.88fr_1.12fr] lg:gap-16">
          <div className="max-w-[490px]">
            <span className="mb-7 inline-flex rounded-[4px] bg-[#e8eeea] px-2.5 py-1.5 text-[0.68rem] font-extrabold uppercase tracking-[0.06em] text-[#596661]">
              Plataforma modular de cuidado
            </span>

            <h1 className="font-editorial text-[2.85rem] font-bold leading-[1.08] text-[#1a2420] sm:text-[3.75rem] lg:text-[4.05rem]">
              Tecnologia para conexões, cuidado e autonomia.
            </h1>

            <p className="mt-7 max-w-[410px] text-[1rem] leading-[1.8] text-[#6b7b75]">
              Uma experiência leve para encontrar psicólogos verificados no CRP, agendar com Google
              Agenda &amp; Meet e dar continuidade à sua jornada no Aftercare.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-6">
              <a
                href="#buscar"
                className="psi-btn-primary inline-flex min-h-[50px] items-center justify-center px-8 text-[0.98rem]"
              >
                Encontrar psicólogo
              </a>
              <a
                href="#como-funciona"
                className="inline-flex min-h-[44px] items-center gap-3 text-sm font-bold text-[#1e332a] transition hover:text-[#2d4a3e]"
              >
                <span>Como funciona</span>
                <span aria-hidden="true">→</span>
              </a>
            </div>
          </div>

          {/* Visual Editorial + Cards Flutuantes */}
          <div className="relative h-[420px] sm:h-[510px]">
            <div
              className="absolute inset-0 overflow-hidden rounded-[10px] border border-[#e4e0da] shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)]"
              style={{
                background: `linear-gradient(90deg, rgba(255,255,255,0.82), rgba(255,255,255,0.08)), url('${HERO_STUDIO_IMG}') center / cover`,
              }}
            />

            {/* Floating Top Card: Compatibilidade */}
            <div className="absolute right-4 top-5 flex w-[min(205px,76%)] items-center justify-between rounded-[10px] border border-[#e4e0da] bg-white/95 px-4 py-4 shadow-[0_4px_16px_rgba(26,36,32,0.08)] sm:right-6 sm:top-7 sm:px-5 sm:py-5">
              <div>
                <span className="block text-xs font-bold text-[#6b7b75]">Compatibilidade</span>
                <strong className="mt-1.5 block text-[1.75rem] font-bold leading-none text-[#1a2420] sm:text-[2rem]">
                  94%
                </strong>
              </div>
              <span
                className="h-10 w-10 shrink-0 rounded-full border-[6px] border-[#dce7e4] border-t-[#2d4a3e] sm:h-11 sm:w-11"
                aria-hidden="true"
              />
            </div>

            {/* Floating Bottom Card */}
            <div className="absolute bottom-5 left-4 flex w-[min(235px,86%)] items-center gap-3 rounded-[10px] border border-[#e4e0da] bg-white/95 px-4 py-3.5 shadow-[0_4px_16px_rgba(26,36,32,0.08)] sm:bottom-8 sm:left-6 sm:gap-3.5 sm:px-5 sm:py-4">
              <span className="h-8 w-8 shrink-0 rounded-[8px] bg-[#e8eeea]" aria-hidden="true" />
              <span className="text-xs font-bold leading-snug text-[#6b7b75]">
                Aftercare contínuo e dados protegidos pela LGPD
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* COMO FUNCIONA — Trust Panel split com foto à esquerda */}
      <section id="como-funciona" className="py-10">
        <div className="mx-auto w-[min(1440px,calc(100%-32px))]">
          <div className="grid overflow-hidden rounded-[10px] border border-[#e4e0da] bg-white/85 shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)] lg:grid-cols-[0.82fr_1.18fr]">
            <div
              className="min-h-[260px] lg:min-h-[330px]"
              aria-hidden="true"
              style={{
                background: `linear-gradient(90deg, rgba(255,255,255,0.08), rgba(255,255,255,0.72)), url('${HERO_STUDIO_IMG}') center / cover`,
              }}
            />
            <div className="p-8 sm:p-11">
              <span className="mb-3 inline-block text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[#1a2420]">
                Como funciona
              </span>
              <h2 className="font-editorial max-w-[600px] text-[1.75rem] font-bold leading-[1.18] text-[#1a2420] sm:text-[2.1rem]">
                Uma base simples para transformar descoberta em continuidade.
              </h2>

              <div className="mt-9 grid gap-7 sm:grid-cols-3">
                <div>
                  <span className="mb-5 inline-flex h-[54px] w-[54px] items-center justify-center rounded-full bg-[#eef3f1] text-[#2d4a3e]">
                    <UsersRound className="h-6 w-6" />
                  </span>
                  <h3 className="font-editorial text-[1.1rem] font-bold text-[#1a2420]">
                    Match orientado
                  </h3>
                  <p className="mt-2.5 text-[0.92rem] leading-[1.65] text-[#6b7b75]">
                    Descoberta por afinidade, abordagem, CRP verificado e horários livres reais.
                  </p>
                </div>

                <div>
                  <span className="mb-5 inline-flex h-[54px] w-[54px] items-center justify-center rounded-full bg-[#eef3f1] text-[#2d4a3e]">
                    <BookOpen className="h-6 w-6" />
                  </span>
                  <h3 className="font-editorial text-[1.1rem] font-bold text-[#1a2420]">
                    Aftercare vivo
                  </h3>
                  <p className="mt-2.5 text-[0.92rem] leading-[1.65] text-[#6b7b75]">
                    Tarefas, fichas interativas, recomendações e diário emocional entre sessões.
                  </p>
                </div>

                <div>
                  <span className="mb-5 inline-flex h-[54px] w-[54px] items-center justify-center rounded-full bg-[#eef3f1] text-[#2d4a3e]">
                    <LayoutGrid className="h-6 w-6" />
                  </span>
                  <h3 className="font-editorial text-[1.1rem] font-bold text-[#1a2420]">
                    Espaço modular
                  </h3>
                  <p className="mt-2.5 text-[0.92rem] leading-[1.65] text-[#6b7b75]">
                    Google Agenda &amp; Meet, notas privadas AES-256, contratos e recibos fiscais.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DESCUBRA / PSICÓLOGOS VERIFICADOS */}
      <section id="buscar" className="py-12">
        <div id="psicologos" className="mx-auto w-[min(1440px,calc(100%-32px))]">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-[640px]">
              <span className="mb-3 inline-block text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[#1a2420]">
                Descubra
              </span>
              <h2 className="font-editorial text-[1.9rem] font-bold leading-[1.18] text-[#1a2420] sm:text-[2.2rem]">
                Profissionais verificados e caminhos que fazem sentido para você
              </h2>
            </div>
            {(q ||
              specialty ||
              approach ||
              modalityFilter ||
              cityFilter ||
              audienceFilter ||
              languageFilter ||
              maxPriceCents ||
              dayOfWeek !== '' ||
              periodFilter ||
              onlyWelcome ||
              onlyFavorites ||
              sortBy !== 'RELEVANCE') && (
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setSpecialty('');
                  setApproach('');
                  setModalityFilter('');
                  setCityFilter('');
                  setAudienceFilter('');
                  setLanguageFilter('');
                  setMaxPriceCents('');
                  setDayOfWeek('');
                  setPeriodFilter('');
                  setOnlyWelcome(false);
                  setOnlyFavorites(false);
                  setSortBy('RELEVANCE');
                }}
                className="text-sm font-bold text-[#1e332a] underline underline-offset-4 hover:text-[#2d4a3e]"
              >
                Limpar filtros
              </button>
            )}
          </div>

          {/* Toolbar de Busca Customizável */}
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <div className="relative w-full min-w-0 sm:min-w-[240px] sm:flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9aaba5]" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar por nome, cidade, abordagem, tema ou idioma..."
                aria-label="Buscar psicólogos"
                className="psi-input min-h-[46px] w-full pl-11 pr-4 text-sm"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'RELEVANCE' | 'PRICE_ASC' | 'PRICE_DESC' | 'WELCOME_FIRST',
                )
              }
              aria-label="Ordenar profissionais"
              className="psi-input min-h-[46px] w-full px-3.5 text-xs font-semibold text-[#1a2420] sm:w-auto"
            >
              <option value="RELEVANCE">Ordenar: Padrão</option>
              <option value="PRICE_ASC">Menor valor da sessão</option>
              <option value="PRICE_DESC">Maior valor da sessão</option>
              <option value="WELCOME_FIRST">Acolhimento 15 min primeiro</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex min-h-[46px] items-center gap-1.5 rounded-[10px] border px-4 text-xs font-bold transition ${
                onlyFavorites
                  ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                  : 'border-[#d8d4ce] bg-white text-[#1a2420] hover:border-[#2d4a3e]'
              }`}
            >
              <Heart className={`h-4 w-4 ${onlyFavorites ? 'fill-white' : 'text-[#2d4a3e]'}`} />
              <span>Favoritos ({Object.values(favorites).filter(Boolean).length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="psi-btn-secondary inline-flex min-h-[46px] items-center justify-center gap-2 px-5 text-sm"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#2d4a3e]" />
              <span>Filtros avançados</span>
            </button>
          </div>

          {showFilters && (
            <div className="psi-card mb-8 grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <select
                value={modalityFilter}
                onChange={(e) => setModalityFilter(e.target.value as '' | 'ONLINE' | 'IN_PERSON')}
                aria-label="Filtrar por modalidade"
                className="psi-input min-h-[42px] px-3 text-sm"
              >
                <option value="">Online ou Presencial</option>
                <option value="ONLINE">Atendimento Online</option>
                <option value="IN_PERSON">Atendimento Presencial</option>
              </select>

              <input
                type="text"
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                placeholder="Cidade (ex: Curitiba, São Paulo)"
                aria-label="Filtrar por cidade"
                className="psi-input min-h-[42px] px-3 text-sm"
              />

              <select
                value={maxPriceCents}
                onChange={(e) => setMaxPriceCents(e.target.value)}
                aria-label="Filtrar por valor máximo"
                className="psi-input min-h-[42px] px-3 text-sm"
              >
                <option value="">Qualquer valor de sessão</option>
                <option value="15000">Até R$ 150</option>
                <option value="18000">Até R$ 180</option>
                <option value="22000">Até R$ 220</option>
                <option value="30000">Até R$ 300</option>
              </select>

              <select
                value={approach}
                onChange={(e) => setApproach(e.target.value)}
                aria-label="Filtrar por abordagem"
                className="psi-input min-h-[42px] px-3 text-sm"
              >
                <option value="">Todas abordagens</option>
                {APPROACHES.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name.split(' (')[0]}
                  </option>
                ))}
              </select>

              <select
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                aria-label="Filtrar por especialidade"
                className="psi-input min-h-[42px] px-3 text-sm"
              >
                <option value="">Todas especialidades / temas</option>
                {SPECIALTIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={audienceFilter}
                onChange={(e) => setAudienceFilter(e.target.value)}
                aria-label="Filtrar por público atendido"
                className="psi-input min-h-[42px] px-3 text-sm"
              >
                <option value="">Todos os públicos</option>
                {TARGET_AUDIENCE_SUGGESTIONS.map((aud) => (
                  <option key={aud} value={aud}>
                    Público: {aud}
                  </option>
                ))}
              </select>

              <select
                value={languageFilter}
                onChange={(e) => setLanguageFilter(e.target.value)}
                aria-label="Filtrar por idioma"
                className="psi-input min-h-[42px] px-3 text-sm"
              >
                <option value="">Qualquer idioma</option>
                {LANGUAGE_SUGGESTIONS.map((lang) => (
                  <option key={lang} value={lang}>
                    Idioma: {lang}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value)}
                  aria-label="Filtrar por dia disponível"
                  className="psi-input min-h-[42px] px-2.5 text-xs"
                >
                  <option value="">Dia</option>
                  {WEEKDAYS.map((d, idx) => (
                    <option key={d} value={idx}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={periodFilter}
                  onChange={(e) =>
                    setPeriodFilter(e.target.value as '' | 'MORNING' | 'AFTERNOON' | 'EVENING')
                  }
                  aria-label="Filtrar por período do dia"
                  className="psi-input min-h-[42px] px-2.5 text-xs"
                >
                  <option value="">Período</option>
                  <option value="MORNING">Manhã</option>
                  <option value="AFTERNOON">Tarde</option>
                  <option value="EVENING">Noite</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#d8d4ce] bg-white px-3.5 py-2 text-xs font-semibold text-[#1a2420] sm:col-span-2 lg:col-span-4">
                <input
                  type="checkbox"
                  checked={onlyWelcome}
                  onChange={(e) => setOnlyWelcome(e.target.checked)}
                  className="h-4 w-4 accent-[#2d4a3e]"
                />
                <span>Mostrar apenas profissionais que oferecem sessão de acolhimento (15 min)</span>
              </label>
            </div>
          )}

          {/* Grid de Profissionais — cards editoriais com foto no topo + badge Online */}
          {loading ? (
            <div className="grid gap-6 md:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-[340px] animate-pulse rounded-[10px] border border-[#e4e0da] bg-white/80"
                />
              ))}
            </div>
          ) : psychologists.length === 0 ? (
            <div className="psi-card p-10 text-center">
              <p className="font-editorial text-xl font-semibold text-[#1a2420]">
                Nenhum profissional encontrado com estes filtros.
              </p>
              <p className="mt-1 text-sm text-[#6b7b75]">
                Experimente ampliar a abordagem ou o dia da semana.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {(onlyFavorites ? psychologists.filter((p) => favorites[p.id]) : psychologists).map(
                (psi) => {
                  const isFav = Boolean(favorites[psi.id]);
                  const isCompared = compareIds.includes(psi.id);
                  return (
                    <article
                      key={psi.id}
                      className={`group relative flex flex-col overflow-hidden rounded-[10px] border bg-white shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_4px_16px_rgba(26,36,32,0.09)] ${
                        isCompared ? 'border-[#2d4a3e] ring-1 ring-[#2d4a3e]/30' : 'border-[#e4e0da]'
                      }`}
                    >
                      <Link
                        href={`/p/${psi.slug}`}
                        className="relative flex h-[200px] w-full items-center justify-center bg-cover bg-center"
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
                          <span className="font-editorial text-5xl font-bold text-white/90">
                            {getInitials(psi.name)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleFavorite(psi.id);
                          }}
                          aria-label="Favoritar profissional"
                          className="absolute right-4 top-4 rounded-full bg-black/20 p-2 text-white backdrop-blur-xs transition hover:bg-black/35"
                        >
                          <Heart className={`h-5 w-5 ${isFav ? 'fill-white' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            toggleCompare(psi.id);
                          }}
                          className={`absolute left-4 top-4 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold backdrop-blur-xs transition ${
                            isCompared
                              ? 'bg-[#2d4a3e] text-white'
                              : 'bg-white/85 text-[#1a2420] hover:bg-white'
                          }`}
                        >
                          <GitCompareArrows className="h-3 w-3" />
                          {isCompared ? 'Comparando' : 'Comparar'}
                        </button>
                      <span className="absolute bottom-3 left-4 inline-flex items-center gap-1 rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-bold text-[#2d4a3e] shadow-xs">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#3a7d5a]" />
                        CRP {psi.crpNumber}
                      </span>
                      {psi.introVideoUrl && (
                        <span className="absolute bottom-3 right-4">
                          <IntroVideoBadge />
                        </span>
                      )}
                    </Link>

                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <Link
                            href={`/p/${psi.slug}`}
                            className="font-editorial text-[1.22rem] font-bold leading-snug text-[#1a2420] hover:text-[#2d4a3e] hover:underline"
                          >
                            {psi.name}
                          </Link>
                          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[#6b7b75]">
                            <span className="h-2 w-2 rounded-full bg-[#3a7d5a]" />
                            {psi.modalities.includes('ONLINE') ? 'Online' : 'Presencial'}
                          </span>
                        </div>

                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#6b7b75]">
                          {psi.headline || psi.bio}
                        </p>

                        <div className="mt-4 flex flex-wrap gap-1.5">
                          {psi.approaches.map((ap) => (
                            <span
                              key={ap}
                              className="rounded-[4px] bg-[#e8eeea] px-2.5 py-1 text-[11px] font-bold text-[#2d4a3e]"
                            >
                              {ap}
                            </span>
                          ))}
                          {psi.specialties.slice(0, 2).map((sp) => (
                            <span
                              key={sp}
                              className="rounded-[4px] bg-[#edf2f1] px-2.5 py-1 text-[11px] font-medium text-[#667076]"
                            >
                              {sp}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#eeebe6] pt-4">
                        <div>
                          <span className="text-base font-bold text-[#2d4a3e]">
                            {formatCurrency(psi.sessionPriceCents)}
                          </span>
                          <span className="ml-1 text-[11px] text-[#6b7b75]">
                            / {psi.sessionDurationMinutes} min
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/p/${psi.slug}`}
                            className="psi-btn-secondary px-3 py-2 text-xs text-[#2d4a3e]"
                          >
                            Perfil
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPsi(psi);
                              setActionFeedback(null);
                              setConfirmingBooking(false);
                              setSessionType('REGULAR');
                              setBookingModality(
                                psi.modalities.includes('ONLINE') ? 'ONLINE' : psi.modalities[0] || 'ONLINE',
                              );
                            }}
                            className="psi-btn-primary px-3.5 py-2 text-xs"
                          >
                            Agendar
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* SEU RITMO / MATCH ORIENTADO (Tradutor de Abordagens no estilo match-container) */}
      <section id="match" className="py-10">
        <div className="mx-auto w-[min(1440px,calc(100%-32px))]">
          <div className="grid items-center gap-10 rounded-[10px] border border-[#e4e0da] bg-white/85 p-8 shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)] lg:grid-cols-[0.95fr_1.2fr_0.75fr] lg:p-10">
            <div>
              <span className="mb-3 inline-block text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[#1a2420]">
                Seu ritmo • Tradutor de Abordagens
              </span>
              <h2 className="font-editorial text-[1.9rem] font-bold leading-[1.18] text-[#1a2420]">
                Não sabe por onde começar? A gente traduz para você.
              </h2>
              <p className="mt-3 text-sm leading-[1.7] text-[#6b7b75]">
                Escolha o estilo de acompanhamento que mais combina com o seu momento e filtre
                automaticamente os profissionais ideais.
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                { key: 'PRACTICAL' as const, label: 'Ferramentas práticas, foco no presente e exercícios (TCC / ACT)' },
                { key: 'DEEP_REFLECTION' as const, label: 'Escuta profunda, história de vida e autoconhecimento' },
                { key: 'RELATIONSHIPS' as const, label: 'Relacionamentos, limites, família ou casal' },
                { key: 'UNSURE' as const, label: 'Ainda não tenho certeza — quero acolhimento inicial' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setQuizStyle(opt.key)}
                  className={`w-full rounded-[10px] border px-4 py-3 text-left text-xs font-semibold transition ${
                    quizStyle === opt.key
                      ? 'border-[#2d4a3e] bg-[#e8eeea] text-[#1e332a]'
                      : 'border-[#e4e0da] bg-[#faf8f5] text-[#1a2420] hover:border-[#7a9e8e]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {recommended.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 pt-1">
                  {recommended.map((rec) => (
                    <button
                      key={rec.code}
                      type="button"
                      onClick={() => {
                        setApproach(rec.code);
                        setShowFilters(true);
                        document.getElementById('buscar')?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="psi-btn-primary px-3.5 py-2 text-xs"
                    >
                      Filtrar {rec.code} →
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              className="hidden h-[190px] w-full rounded-[10px] border border-[#e4e0da] bg-cover bg-center lg:block"
              style={{ backgroundImage: `url('${MATCH_PLANT_IMG}')` }}
              aria-hidden="true"
            />
          </div>
        </div>
      </section>

      {/* CTA BANNER — fiel ao cta-container */}
      <section className="py-10">
        <div className="mx-auto w-[min(1440px,calc(100%-32px))]">
          <div className="grid items-center gap-6 rounded-[10px] border border-[#e4e0da] bg-white/85 px-8 py-7 shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)] md:grid-cols-[140px_1fr_auto]">
            <div
              className="hidden h-[104px] w-[124px] rounded-[24px] bg-cover bg-center md:block"
              style={{ backgroundImage: `url('${HERO_STUDIO_IMG}')` }}
              aria-hidden="true"
            />
            <div>
              <span className="mb-2 inline-block text-[0.72rem] font-bold uppercase tracking-[0.08em] text-[#1a2420]">
                Comece agora
              </span>
              <h2 className="font-editorial text-[1.8rem] font-bold text-[#1a2420] sm:text-[2.1rem]">
                Comece pelo seu espaço na Psicolaria.
              </h2>
            </div>
            <Link
              href="/cadastro"
              className="psi-btn-primary inline-flex min-h-[48px] items-center justify-center px-8 text-sm"
            >
              Criar conta
            </Link>
          </div>
        </div>
      </section>

      {/* FOOTER — minimalista como o protótipo + aviso ético CVV 188 */}
      <footer className="pb-14 pt-6">
        <div className="mx-auto w-[min(1440px,calc(100%-32px))] border-t border-[#e4e0da] pt-9">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <BrandLogo />
            <div className="flex flex-wrap gap-8 text-[0.88rem] font-bold text-[#2a3238]">
              <a href="#como-funciona">Sobre</a>
              <Link href="/cadastro">Privacidade &amp; LGPD</Link>
              <Link href="/login">Entrar</Link>
              <span className="text-[#6b7b75]">Emergências: CVV 188</span>
            </div>
          </div>
          <p className="mt-5 text-xs text-[#6b7b75]">
            {EMERGENCY_RESOURCES.bannerText} {EMERGENCY_RESOURCES.cvvLabel} — disque{' '}
            <strong>{EMERGENCY_RESOURCES.cvvPhone}</strong>.
          </p>
        </div>
      </footer>

      {/* MODAL NATIVO <dialog> DE AGENDAMENTO & MENSAGEM */}
      <NativeModal
        open={Boolean(selectedPsi)}
        onClose={() => {
          setConfirmingBooking(false);
          setSelectedPsi(null);
        }}
        title={selectedPsi ? selectedPsi.name : ''}
      >
        {selectedPsi && (
          <div className="space-y-5">
            <div className="rounded-[10px] border border-[#eeebe6] bg-[#f5f3ef] p-4 text-xs text-[#6b7b75]">
              <p className="font-bold text-[#1a2420]">
                CRP {selectedPsi.crpNumber} • {selectedPsi.education}
              </p>
              <p className="mt-1 leading-relaxed">{selectedPsi.bio}</p>
              <p className="mt-2 text-[11px]">
                Resposta no chat: <strong>{selectedPsi.responseHoursText}</strong>
              </p>
              {selectedPsi.introVideoUrl && (
                <div className="mt-3">
                  <IntroVideoPlayer
                    url={selectedPsi.introVideoUrl}
                    title={`Vídeo de apresentação — ${selectedPsi.name}`}
                    compact
                  />
                </div>
              )}
            </div>

            {actionFeedback && (
              <div
                role="alert"
                className={`rounded-[10px] border px-4 py-3 text-sm ${
                  actionFeedback.type === 'ok'
                    ? 'border-[#3a7d5a]/25 bg-[#e6f4ec] text-[#1e332a]'
                    : 'border-[#c0392b]/25 bg-[#fdecea] text-[#7a3434]'
                }`}
              >
                {actionFeedback.text}
              </div>
            )}

            {confirmingBooking && selectedSlot ? (
              <BookingConfirmationStep
                psychologistName={selectedPsi.name}
                crpNumber={selectedPsi.crpNumber}
                startsAtIso={selectedSlot}
                sessionType={sessionType}
                modality={bookingModality}
                clinicAddress={selectedPsi.clinicAddress}
                cityState={
                  selectedPsi.city
                    ? `${selectedPsi.city}${selectedPsi.state ? `/${selectedPsi.state}` : ''}`
                    : null
                }
                durationMinutes={selectedPsi.sessionDurationMinutes}
                recurringWeeks={recurringWeeks}
                priceCents={
                  sessionType === 'WELCOME_15MIN'
                    ? selectedPsi.welcomeSessionPriceCents
                    : selectedPsi.sessionPriceCents
                }
                cancellationPolicyHours={selectedPsi.cancellationPolicyHours ?? 24}
                bookingNotes={bookingNotes}
                submitting={submitting}
                onBack={() => setConfirmingBooking(false)}
                onConfirm={handleConfirmBookSession}
              />
            ) : (
              <form onSubmit={handleReviewBookSession} className="space-y-4">
                {selectedPsi.modalities.length > 1 && (
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'ONLINE' as const, label: 'Online (Google Meet)' },
                        { id: 'IN_PERSON' as const, label: 'Presencial (Consultório)' },
                      ]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setBookingModality(m.id)}
                        className={`rounded-[10px] border py-2 text-xs font-bold transition ${
                          bookingModality === m.id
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
                  <div>
                    <label htmlFor="book-type" className="mb-1.5 block text-xs font-semibold text-[#1a2420]">
                      Tipo de encontro
                    </label>
                    <select
                      id="book-type"
                      value={sessionType}
                      onChange={(e) => setSessionType(e.target.value as 'REGULAR' | 'WELCOME_15MIN')}
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    >
                      <option value="REGULAR">
                        Sessão ({selectedPsi.sessionDurationMinutes} min —{' '}
                        {formatCurrency(selectedPsi.sessionPriceCents)})
                      </option>
                      {selectedPsi.offersWelcomeSession && (
                        <option value="WELCOME_15MIN">
                          Acolhimento 15 min (
                          {selectedPsi.welcomeSessionPriceCents === 0
                            ? 'Gratuito'
                            : formatCurrency(selectedPsi.welcomeSessionPriceCents)}
                          )
                        </option>
                      )}
                    </select>
                  </div>

                  {sessionType === 'REGULAR' && (
                    <div>
                      <label htmlFor="book-rec" className="mb-1.5 block text-xs font-semibold text-[#1a2420]">
                        Recorrência semanal
                      </label>
                      <select
                        id="book-rec"
                        value={recurringWeeks}
                        onChange={(e) => setRecurringWeeks(Number(e.target.value))}
                        className="psi-input min-h-[42px] w-full px-3 text-sm"
                      >
                        <option value={1}>Apenas 1 sessão</option>
                        <option value={4}>Horário fixo — 4 semanas</option>
                      </select>
                    </div>
                  )}
                </div>

                <BookingCalendar
                  psychologistId={selectedPsi.id}
                  activeWeekdays={Array.from(
                    new Set(selectedPsi.availabilitySlots.map((s) => s.dayOfWeek)),
                  )}
                  sessionType={sessionType}
                  selectedSlotIso={selectedSlot}
                  onSelectSlot={setSelectedSlot}
                />

                <div>
                  <label htmlFor="book-note" className="mb-1.5 block text-xs font-semibold text-[#1a2420]">
                    Observação opcional (criptografada)
                  </label>
                  <input
                    id="book-note"
                    type="text"
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="Algo breve que queira compartilhar antes da sessão..."
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting || (Boolean(user) && !selectedSlot)}
                  className="psi-btn-primary w-full py-3 text-sm disabled:opacity-60"
                >
                  {user
                    ? selectedSlot
                      ? 'Revisar e confirmar agendamento →'
                      : 'Selecione um horário disponível'
                    : 'Entrar para confirmar agendamento'}
                </button>
              </form>
            )}

            <div className="border-t border-[#eeebe6] pt-4">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1a2420]">
                <MessageSquare className="h-4 w-4 text-[#2d4a3e]" />
                Prefere tirar uma dúvida antes de agendar?
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={leadMessage}
                  onChange={(e) => setLeadMessage(e.target.value)}
                  placeholder="Escreva uma mensagem inicial..."
                  className="psi-input min-h-[40px] flex-1 px-3.5 text-sm"
                />
                <button
                  type="button"
                  disabled={submitting || !leadMessage.trim()}
                  onClick={handleSendLeadMessage}
                  className="psi-btn-secondary px-4 text-xs disabled:opacity-50"
                >
                  Enviar
                </button>
              </div>
            </div>
          </div>
        )}
      </NativeModal>

      {/* BARRA FLUTUANTE DE COMPARAÇÃO (ATÉ 3 PSICÓLOGOS) */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-4 left-1/2 z-40 flex w-[min(640px,calc(100%-24px))] -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#2d4a3e] bg-[#1a2420] px-4 py-3 text-white shadow-xl">
          <div className="flex items-center gap-2 text-xs">
            <GitCompareArrows className="h-4 w-4 text-[#e8eeea]" />
            <span>
              <strong>{compareIds.length}/3</strong> profissional(is) selecionado(s) para comparar
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="rounded-[8px] px-2.5 py-1.5 text-xs text-white/75 hover:text-white"
            >
              Limpar
            </button>
            <button
              type="button"
              disabled={compareIds.length < 2}
              onClick={() => setCompareOpen(true)}
              className="rounded-[8px] bg-[#e8eeea] px-4 py-1.5 text-xs font-bold text-[#1e332a] transition hover:bg-white disabled:opacity-45"
            >
              Comparar lado a lado
            </button>
          </div>
        </div>
      )}

      <PsychologistCompareModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        psychologists={psychologists.filter((p) => compareIds.includes(p.id))}
        onBook={(psi) => {
          const full = psychologists.find((p) => p.id === psi.id) || null;
          if (!full) return;
          setSelectedPsi(full);
          setActionFeedback(null);
          setConfirmingBooking(false);
          setSessionType('REGULAR');
          setBookingModality(
            full.modalities.includes('ONLINE') ? 'ONLINE' : full.modalities[0] || 'ONLINE',
          );
        }}
      />
    </div>
  );
}
