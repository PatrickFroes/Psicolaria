'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Lock,
  MessageSquare,
  Plus,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCog,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  APPROACHES,
  LANGUAGE_SUGGESTIONS,
  SPECIALTIES,
  TARGET_AUDIENCE_SUGGESTIONS,
} from '@psicolaria/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { AuthUserMe } from '@/lib/auth-context';
import { AppShell } from './AppShell';
import { toLocalDateKey } from './BookingCalendar';
import { ChatPanel } from './ChatPanel';
import { StudioReceipt } from './ContractsReceiptsStudio';
import { IntroVideoPlayer } from './IntroVideoPlayer';
import { MyAccountPanel } from './MyAccountPanel';
import { StudioTemplateItem } from './PsychologistAftercareStudio';
import { PsychologistFinancePanel } from './PsychologistFinancePanel';
import {
  HubPatientCard,
  PatientWorkspaceTab,
  PsychologistPatientsHub,
} from './PsychologistPatientsHub';
import {
  ClinicTemplatesSection,
  PsychologistTemplatesHub,
} from './PsychologistTemplatesHub';
import { SessionsCalendar } from './SessionsCalendar';

type PatientCard = HubPatientCard;

interface SessionItem {
  id: string;
  startsAt: string;
  durationMinutes: number;
  modality?: 'ONLINE' | 'IN_PERSON';
  status: string;
  priceCents: number;
  paymentTrackingStatus: string;
  googleMeetUrl: string | null;
  patient: { id: string; name: string };
  preSessionCheckIn: { moodScore: number; topTopics: string; highlightOfWeek: string | null } | null;
  receipt: { id: string; receiptNumber: string } | null;
  hasPrivateClinicalNote?: boolean;
}

interface WaitlistEntryItem {
  id: string;
  patientId: string;
  patientName: string;
  preferredDays: number[];
  preferredPeriod: string;
  note: string | null;
  createdAt: string;
}

interface ScheduleBlockItem {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

const WAITLIST_PERIOD_LABELS: Record<string, string> = {
  MORNING: 'Manhã',
  AFTERNOON: 'Tarde',
  EVENING: 'Noite',
  ANY: 'Qualquer período',
};

interface AvailabilitySlotItem {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

interface FullPsychologistProfile {
  id: string;
  slug: string;
  crpNumber: string | null;
  crpStatus: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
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
  introVideoUrl: string | null;
  avatarUrl: string | null;
  responseHoursText: string;
  cancellationPolicyHours: number;
  inviteCode: string;
  taxRegime: 'PF_RECEITA_SAUDE' | 'PJ_NFSE';
  cnpjOrCpf: string | null;
  clinicLegalName: string | null;
  clinicAddress: string | null;
  defaultContractTitle: string | null;
  defaultContractTerms: string | null;
  defaultReceiptDescription: string | null;
  receiptFooterNotes: string | null;
  receiptAccentColor: string;
  calendarPrivacyMode: 'DISCREET' | 'STANDARD';
  availabilitySlots: AvailabilitySlotItem[];
}

const WEEKDAY_LABELS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

function centsToInputReais(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function inputReaisToCents(raw: string): number {
  const normalized = raw.replace(/[^\d.,]/g, '').replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

export function PsychologistDashboard({
  user,
  onRefreshUser,
}: {
  user: AuthUserMe;
  onRefreshUser: () => Promise<unknown>;
}) {
  const [tab, setTab] = useState<
    'sessions' | 'patients' | 'templates' | 'finance' | 'profile' | 'availability' | 'chat' | 'account'
  >('sessions');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const requestedTab = new URLSearchParams(window.location.search).get('tab');
    if (requestedTab === 'aftercare') {
      setTab('patients');
      return;
    }
    if (requestedTab === 'receipts') {
      setTab('templates');
      return;
    }
    const allowed = [
      'sessions',
      'patients',
      'templates',
      'finance',
      'profile',
      'availability',
      'chat',
      'account',
    ] as const;
    if (requestedTab && (allowed as readonly string[]).includes(requestedTab)) {
      setTab(requestedTab as (typeof allowed)[number]);
    }
  }, []);
  const [patients, setPatients] = useState<PatientCard[]>([]);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntryItem[]>([]);
  const [scheduleBlocks, setScheduleBlocks] = useState<ScheduleBlockItem[]>([]);
  const [sessionsView, setSessionsView] = useState<'calendar' | 'list'>('calendar');
  const [selectedCalDate, setSelectedCalDate] = useState<string>(() => toLocalDateKey(new Date()));
  const [dayFreeSlots, setDayFreeSlots] = useState<
    Array<{ startsAt: string; endsAt: string; label: string }>
  >([]);
  const [blockStartTime, setBlockStartTime] = useState('12:00');
  const [blockEndTime, setBlockEndTime] = useState('14:00');
  const [blockFullDay, setBlockFullDay] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);
  const [templates, setTemplates] = useState<StudioTemplateItem[]>([]);
  const [receipts, setReceipts] = useState<StudioReceipt[]>([]);
  const [patientFocus, setPatientFocus] = useState<{
    patientId: string;
    subTab?: PatientWorkspaceTab;
    receiptSessionId?: string;
  } | null>(null);
  const [templatesSection, setTemplatesSection] = useState<ClinicTemplatesSection>('library');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Perfil & Configurações
  const [profileData, setProfileData] = useState<FullPsychologistProfile | null>(null);
  const [crpNumber, setCrpNumber] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [education, setEducation] = useState('');
  const [city, setCity] = useState('');
  const [stateUf, setStateUf] = useState('');
  const [clinicAddress, setClinicAddress] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [introVideoUrl, setIntroVideoUrl] = useState('');
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>([]);
  const [selectedApproaches, setSelectedApproaches] = useState<string[]>([]);
  const [selectedAudiences, setSelectedAudiences] = useState<string[]>([]);
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(['Português']);
  const [customApproachDraft, setCustomApproachDraft] = useState('');
  const [customSpecialtyDraft, setCustomSpecialtyDraft] = useState('');
  const [customAudienceDraft, setCustomAudienceDraft] = useState('');
  const [customLanguageDraft, setCustomLanguageDraft] = useState('');
  const [firstSessionGuide, setFirstSessionGuide] = useState('');
  const [customFaqs, setCustomFaqs] = useState<Array<{ question: string; answer: string }>>([]);
  const [selectedModalities, setSelectedModalities] = useState<('ONLINE' | 'IN_PERSON')[]>(['ONLINE']);
  const [sessionPriceReais, setSessionPriceReais] = useState('180,00');
  const [sessionDurationMinutes, setSessionDurationMinutes] = useState(50);
  const [offersWelcomeSession, setOffersWelcomeSession] = useState(true);
  const [welcomePriceReais, setWelcomePriceReais] = useState('0,00');
  const [responseHoursText, setResponseHoursText] = useState('Seg a Sex, das 9h às 19h');
  const [cancellationPolicyHours, setCancellationPolicyHours] = useState(24);
  const [taxRegime, setTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>('PF_RECEITA_SAUDE');
  const [clinicLegalName, setClinicLegalName] = useState('');
  const [cnpjOrCpf, setCnpjOrCpf] = useState('');
  const [calendarPrivacyMode, setCalendarPrivacyMode] = useState<'DISCREET' | 'STANDARD'>('STANDARD');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Grade Semanal de Disponibilidade (0..6) com múltiplas faixas por dia
  const [weeklyGrid, setWeeklyGrid] = useState<
    Array<{
      dayOfWeek: number;
      enabled: boolean;
      ranges: Array<{ startTime: string; endTime: string }>;
    }>
  >(
    [0, 1, 2, 3, 4, 5, 6].map((d) => ({
      dayOfWeek: d,
      enabled: d >= 1 && d <= 5,
      ranges: [{ startTime: '09:00', endTime: '19:00' }],
    })),
  );
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [availabilityStatus, setAvailabilityStatus] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [availabilityVersion, setAvailabilityVersion] = useState(0);

  const hydrateProfileForm = useCallback((prof: FullPsychologistProfile) => {
    setProfileData(prof);
    setCrpNumber(prof.crpNumber || '');
    setPronouns(prof.pronouns || '');
    setHeadline(prof.headline || '');
    setBio(prof.bio || '');
    setEducation(prof.education || '');
    setCity(prof.city || '');
    setStateUf(prof.state || '');
    setClinicAddress(prof.clinicAddress || '');
    setAvatarUrl(prof.avatarUrl || '');
    setIntroVideoUrl(prof.introVideoUrl || '');
    setSelectedSpecialties(prof.specialties || []);
    setSelectedApproaches(prof.approaches || []);
    setSelectedAudiences(prof.targetAudiences || []);
    setSelectedLanguages(prof.languages && prof.languages.length > 0 ? prof.languages : ['Português']);
    setFirstSessionGuide(prof.firstSessionGuide || '');
    setCustomFaqs(Array.isArray(prof.customFaqs) ? prof.customFaqs : []);
    setSelectedModalities(prof.modalities.length ? prof.modalities : ['ONLINE']);
    setSessionPriceReais(centsToInputReais(prof.sessionPriceCents));
    setSessionDurationMinutes(prof.sessionDurationMinutes);
    setOffersWelcomeSession(prof.offersWelcomeSession);
    setWelcomePriceReais(centsToInputReais(prof.welcomeSessionPriceCents));
    setResponseHoursText(prof.responseHoursText || 'Seg a Sex, das 9h às 19h');
    setCancellationPolicyHours(prof.cancellationPolicyHours);
    setTaxRegime(prof.taxRegime);
    setClinicLegalName(prof.clinicLegalName || '');
    setCnpjOrCpf(prof.cnpjOrCpf || '');
    setCalendarPrivacyMode(prof.calendarPrivacyMode);

    // Mapeia TODAS as faixas salvas por dia da semana
    const slotsByDay = new Map<number, AvailabilitySlotItem[]>();
    for (const s of prof.availabilitySlots || []) {
      if (!s.isActive) continue;
      const list = slotsByDay.get(s.dayOfWeek) || [];
      list.push(s);
      slotsByDay.set(s.dayOfWeek, list);
    }
    setWeeklyGrid(
      [0, 1, 2, 3, 4, 5, 6].map((day) => {
        const existing = slotsByDay.get(day) || [];
        return {
          dayOfWeek: day,
          enabled: existing.length > 0,
          ranges:
            existing.length > 0
              ? existing.map((s) => ({
                  startTime: s.startTime.slice(0, 5),
                  endTime: s.endTime.slice(0, 5),
                }))
              : [{ startTime: '09:00', endTime: '18:00' }],
        };
      }),
    );
  }, []);

  const loadAll = useCallback(async () => {
    const [p, s, t, r, prof, wl, blocks] = await Promise.all([
      apiFetch<PatientCard[]>('/profiles/psychologist/patients'),
      apiFetch<SessionItem[]>('/scheduling/sessions'),
      apiFetch<StudioTemplateItem[]>('/aftercare/templates'),
      apiFetch<StudioReceipt[]>('/clinical/receipts'),
      apiFetch<FullPsychologistProfile>('/profiles/psychologist/me'),
      apiFetch<WaitlistEntryItem[]>('/scheduling/waitlist').catch(() => []),
      apiFetch<ScheduleBlockItem[]>('/scheduling/blocks').catch(() => []),
    ]);
    setPatients(p);
    setSessions(s);
    setTemplates(t);
    setReceipts(r);
    setWaitlist(wl);
    setScheduleBlocks(blocks);
    hydrateProfileForm(prof);
  }, [hydrateProfileForm]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const psiId = profileData?.id || user.psychologistProfile?.id;
    if (!psiId || !selectedCalDate) return;
    apiFetch<{ slots: Array<{ startsAt: string; endsAt: string; label: string }> }>(
      `/scheduling/psychologists/${psiId}/available-slots?date=${selectedCalDate}&sessionType=REGULAR`,
    )
      .then((res) => setDayFreeSlots(res.slots))
      .catch(() => setDayFreeSlots([]));
  }, [
    profileData?.id,
    profileData?.availabilitySlots?.length,
    user.psychologistProfile?.id,
    selectedCalDate,
    sessions.length,
    scheduleBlocks.length,
    availabilityVersion,
  ]);

  function toggleArrayValue<T extends string>(
    list: T[],
    value: T,
    setter: (v: T[]) => void,
    minItems = 1,
  ) {
    if (list.includes(value)) {
      if (list.length <= minItems) return;
      setter(list.filter((i) => i !== value));
    } else {
      setter([...list, value]);
    }
  }

  function addCustomTag(
    raw: string,
    list: string[],
    setter: (v: string[]) => void,
    clear: () => void,
    maxItems: number,
  ) {
    const clean = raw.trim();
    if (clean.length < 2) return;
    if (list.length >= maxItems) return;
    if (list.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      clear();
      return;
    }
    setter([...list, clean]);
    clear();
  }

  async function handleAvatarFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ avatarUrl: string }>('/profiles/psychologist/me/avatar', {
        method: 'POST',
        body: formData,
      });
      setAvatarUrl(res.avatarUrl);
      await onRefreshUser();
      setNotice({ type: 'ok', text: 'Foto de perfil enviada e validada com sucesso!' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Envie uma imagem JPG, PNG ou WebP (máx. 5 MB).',
      });
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  }

  async function handleVideoFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingVideo(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiFetch<{ introVideoUrl: string }>('/profiles/psychologist/me/intro-video', {
        method: 'POST',
        body: formData,
      });
      setIntroVideoUrl(res.introVideoUrl);
      setNotice({ type: 'ok', text: 'Vídeo de apresentação enviado e salvo no seu perfil!' });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Envie um vídeo MP4 ou WebM (máx. 40 MB).',
      });
    } finally {
      setUploadingVideo(false);
      e.target.value = '';
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      const sanitizedFaqs = customFaqs
        .map((faq) => ({
          question: faq.question.trim(),
          answer: faq.answer.trim(),
        }))
        .filter((faq) => faq.question.length >= 3 && faq.answer.length >= 3);

      const payload: Record<string, unknown> = {
        pronouns: pronouns.trim(),
        headline: headline.trim() || undefined,
        bio: bio.trim() || undefined,
        education: education.trim() || undefined,
        city: city.trim() || undefined,
        state: stateUf.trim().toUpperCase() || undefined,
        clinicAddress: clinicAddress.trim(),
        avatarUrl: avatarUrl.trim(),
        introVideoUrl: introVideoUrl.trim(),
        specialties: selectedSpecialties,
        approaches: selectedApproaches,
        targetAudiences: selectedAudiences,
        languages: selectedLanguages.length > 0 ? selectedLanguages : ['Português'],
        firstSessionGuide: firstSessionGuide.trim(),
        customFaqs: sanitizedFaqs,
        modalities: selectedModalities,
        sessionPriceCents: inputReaisToCents(sessionPriceReais),
        sessionDurationMinutes: Number(sessionDurationMinutes),
        offersWelcomeSession,
        welcomeSessionPriceCents: inputReaisToCents(welcomePriceReais),
        responseHoursText: responseHoursText.trim(),
        cancellationPolicyHours: Number(cancellationPolicyHours),
        taxRegime,
        clinicLegalName: clinicLegalName.trim() || undefined,
        cnpjOrCpf: cnpjOrCpf.trim() || undefined,
        calendarPrivacyMode,
      };
      if (crpNumber.trim()) {
        payload.crpNumber = crpNumber.trim();
      }

      const updated = await apiFetch<FullPsychologistProfile>('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await onRefreshUser();
      setNotice({
        type: 'ok',
        text:
          updated.crpStatus === 'PENDING' && profileData?.crpStatus === 'VERIFIED'
            ? 'Perfil atualizado! Como o CRP foi alterado, ele voltou para verificação do Admin.'
            : 'Perfil, valores e configurações salvos com sucesso! Já está refletido na busca pública.',
      });
      await loadAll();
    } catch (err) {
      if (err instanceof ApiError) {
        const extra = err.details?.map((d) => d.message).join(' ');
        setNotice({ type: 'err', text: extra ? `${err.message} ${extra}` : err.message });
      } else {
        setNotice({ type: 'err', text: 'Não foi possível salvar as alterações.' });
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveAvailability(e: React.FormEvent) {
    e.preventDefault();
    setSavingAvailability(true);
    setNotice(null);
    setAvailabilityStatus(null);
    try {
      const activeSlots: Array<{
        dayOfWeek: number;
        startTime: string;
        endTime: string;
        isActive: boolean;
      }> = [];

      for (const day of weeklyGrid) {
        if (!day.enabled) continue;
        for (const range of day.ranges) {
          const start = range.startTime.trim().slice(0, 5);
          const end = range.endTime.trim().slice(0, 5);
          if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
            throw new Error(`Preencha os horários de ${WEEKDAY_LABELS[day.dayOfWeek]} no formato HH:MM.`);
          }
          if (start >= end) {
            throw new Error(
              `Em ${WEEKDAY_LABELS[day.dayOfWeek]}, o horário inicial (${start}) deve ser anterior ao final (${end}).`,
            );
          }
          activeSlots.push({
            dayOfWeek: day.dayOfWeek,
            startTime: start,
            endTime: end,
            isActive: true,
          });
        }
      }

      await apiFetch('/scheduling/availability', {
        method: 'PUT',
        body: JSON.stringify({ slots: activeSlots }),
      });

      const activeDaysCount = weeklyGrid.filter((d) => d.enabled).length;
      const msg = `Grade semanal salva com sucesso (${activeDaysCount} dias ativos, ${activeSlots.length} faixa${activeSlots.length === 1 ? '' : 's'}). Pacientes já veem os novos horários!`;
      setAvailabilityStatus({ type: 'ok', text: msg });
      setNotice({ type: 'ok', text: msg });
      setAvailabilityVersion((v) => v + 1);
      await loadAll();
    } catch (err) {
      const text =
        err instanceof ApiError
          ? err.details?.map((d) => d.message).join(' ') || err.message
          : err instanceof Error
            ? err.message
            : 'Verifique se o horário inicial é menor que o final.';
      setAvailabilityStatus({ type: 'err', text });
      setNotice({ type: 'err', text });
    } finally {
      setSavingAvailability(false);
    }
  }

  async function handleConnectGoogleCalendar() {
    try {
      const res = await apiFetch<{ url: string }>('/integrations/google-calendar/connect-url?client=WEB');
      window.location.href = res.url;
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Configure GOOGLE_CLIENT_ID no .env para ativar o Google Agenda + Meet.',
      });
    }
  }

  async function handleCopyInviteCode() {
    const code = user.psychologistProfile?.inviteCode;
    if (!code) return;
    await navigator.clipboard.writeText(code);
    setNotice({
      type: 'ok',
      text: `Código "${code}" copiado! Compartilhe com seus pacientes particulares (taxa zero).`,
    });
  }

  const publicSlug = profileData?.slug || user.psychologistProfile?.slug || '';

  async function handleCopyPublicLink() {
    if (!publicSlug || typeof window === 'undefined') return;
    const url = `${window.location.origin}/p/${publicSlug}`;
    await navigator.clipboard.writeText(url);
    setNotice({
      type: 'ok',
      text: `Link da sua página pública copiado (${url})! Perfeito para Instagram e WhatsApp.`,
    });
  }

  async function handleQuickBlockSlot(slot: { startsAt: string; endsAt: string; label: string }) {
    setSavingBlock(true);
    setNotice(null);
    try {
      await apiFetch('/scheduling/blocks', {
        method: 'POST',
        body: JSON.stringify({
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          reason: `Horário ocupado (${slot.label})`,
        }),
      });
      setNotice({
        type: 'ok',
        text: `Horário ${slot.label} ocupado! Pacientes não poderão mais agendar neste horário.`,
      });
      setAvailabilityVersion((v) => v + 1);
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Não foi possível ocupar este horário.',
      });
    } finally {
      setSavingBlock(false);
    }
  }

  async function handleCreateManualBlock(e: React.FormEvent) {
    e.preventDefault();
    setSavingBlock(true);
    setNotice(null);
    try {
      const start = blockFullDay ? '00:00' : blockStartTime.slice(0, 5);
      const end = blockFullDay ? '23:59' : blockEndTime.slice(0, 5);
      if (!blockFullDay && start >= end) {
        throw new Error('O horário inicial do bloqueio deve ser anterior ao horário final.');
      }

      const startsAt = new Date(`${selectedCalDate}T${start}:00-03:00`).toISOString();
      const endsAt = new Date(`${selectedCalDate}T${end}:00-03:00`).toISOString();

      await apiFetch('/scheduling/blocks', {
        method: 'POST',
        body: JSON.stringify({
          startsAt,
          endsAt,
          reason:
            blockReason.trim() || (blockFullDay ? 'Dia inteiro ocupado' : 'Compromisso pessoal'),
        }),
      });
      setBlockReason('');
      setBlockFullDay(false);
      setNotice({
        type: 'ok',
        text: 'Período bloqueado na sua agenda! Pacientes já não veem esses horários como livres.',
      });
      setAvailabilityVersion((v) => v + 1);
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Não foi possível bloquear este período.',
      });
    } finally {
      setSavingBlock(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    setSavingBlock(true);
    setNotice(null);
    try {
      await apiFetch(`/scheduling/blocks/${blockId}`, { method: 'DELETE' });
      setNotice({ type: 'ok', text: 'Bloqueio removido — horário liberado novamente para pacientes.' });
      setAvailabilityVersion((v) => v + 1);
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Não foi possível liberar o horário.',
      });
    } finally {
      setSavingBlock(false);
    }
  }

  async function handleCompleteSession(sessionId: string) {
    await apiFetch(`/scheduling/sessions/${sessionId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: 'COMPLETED',
        paymentTrackingStatus: 'PAID_EXTERNALLY',
      }),
    });
    setNotice({ type: 'ok', text: 'Sessão marcada como concluída e paga.' });
    loadAll();
  }

  const headerCopy: Record<typeof tab, { title: string; subtitle: string }> = {
    sessions: {
      title: 'Agenda & Sessões',
      subtitle: 'Gerencie seus atendimentos, bloqueios, links Google Meet e acesso rápido aos pacientes.',
    },
    patients: {
      title: 'Meus Pacientes',
      subtitle: 'Carteira completa de atendimento: abra a pasta de cada paciente para Aftercare, resumo, combinados, contratos e recibos.',
    },
    templates: {
      title: 'Modelos da Clínica',
      subtitle: 'Biblioteca pessoal de Aftercare, questionário de acolhimento, contrato padrão e identidade do recibo PDF.',
    },
    finance: {
      title: 'Painel Financeiro & Receita Saúde',
      subtitle: 'Acompanhe recebimentos, pendências, taxa de comparecimento e exporte CSV para o Receita Saúde.',
    },
    profile: {
      title: 'Meu Perfil, Valores & Configurações',
      subtitle: 'Customize sua página pública, defina honorários, políticas e dados fiscais.',
    },
    availability: {
      title: 'Horários de Atendimento & Lista de Espera',
      subtitle: 'Defina sua grade semanal recorrente (sincronizada com Google FreeBusy) e acompanhe interessados.',
    },
    chat: {
      title: 'Inbox (Pacientes Ativos & Leads)',
      subtitle: 'Atendimento assíncrono protegido por criptografia AES-256-GCM.',
    },
    account: {
      title: 'Minha Conta & Privacidade (LGPD)',
      subtitle: 'Gerencie integrações do Google Agenda, sessões ativas e controle total dos seus dados.',
    },
  };

  const previewPriceFormatted = (inputReaisToCents(sessionPriceReais) / 100).toLocaleString(
    'pt-BR',
    { style: 'currency', currency: 'BRL' },
  );
  const previewWelcomeCents = inputReaisToCents(welcomePriceReais);

  return (
    <AppShell
      user={user}
      breadcrumb={`Psicolaria • Espaço Clínico • CRP ${profileData?.crpNumber || user.psychologistProfile?.crpNumber || 'Pendente'}`}
      title={headerCopy[tab].title}
      subtitle={headerCopy[tab].subtitle}
      activeNavId={tab}
      onSelectNav={(id) => setTab(id as typeof tab)}
      navItems={[
        { id: 'sessions', label: 'Agenda & Sessões', icon: Calendar, badge: sessions.length },
        { id: 'patients', label: 'Pacientes', icon: Users, badge: patients.length },
        { id: 'templates', label: 'Modelos da Clínica', icon: Layers },
        { id: 'finance', label: 'Financeiro', icon: Wallet },
        { id: 'chat', label: 'Inbox & Leads', icon: MessageSquare },
        {
          id: 'availability',
          label: 'Meus Horários',
          icon: Clock,
          badge: waitlist.length > 0 ? waitlist.length : undefined,
        },
        { id: 'profile', label: 'Perfil & Valores', icon: SlidersHorizontal },
        { id: 'account', label: 'Minha Conta', icon: UserCog },
      ]}
      topAction={
        <>
          {publicSlug && (
            <Link
              href={`/p/${publicSlug}`}
              target="_blank"
              className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]"
              title="Abrir sua página pública compartilhável"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Página Pública</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleCopyInviteCode}
            className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            title="Código Traga seus Pacientes (Taxa Zero)"
          >
            <Copy className="h-3.5 w-3.5 text-[#2d4a3e]" />
            <span>Convite: {user.psychologistProfile?.inviteCode}</span>
          </button>
          {user.googleIntegration?.calendarSyncEnabled ? (
            <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#e4e0da] bg-[#e6f4ec] px-3.5 py-2 text-xs font-semibold text-[#1e332a]">
              <CheckCircle2 className="h-4 w-4 text-[#3a7d5a]" />
              Google Agenda &amp; FreeBusy
            </span>
          ) : (
            <button
              type="button"
              onClick={handleConnectGoogleCalendar}
              className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <Calendar className="h-3.5 w-3.5" />
              Conectar Google Agenda
            </button>
          )}
        </>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div
            role="alert"
            className={`flex items-center justify-between rounded-[10px] border px-4 py-3 text-sm ${
              notice.type === 'ok'
                ? 'border-[#3a7d5a]/25 bg-[#e6f4ec] text-[#1e332a]'
                : 'border-[#c0392b]/25 bg-[#fdecea] text-[#7a3434]'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="text-xs font-bold underline">
              Fechar
            </button>
          </div>
        )}

        {/* TAB 1: SESSÕES EM CALENDÁRIO VISUAL + BLOQUEIO DE HORÁRIOS */}
        {tab === 'sessions' && (() => {
          const daySessions = sessions.filter(
            (s) => toLocalDateKey(new Date(s.startsAt)) === selectedCalDate,
          );
          const dayBlocks = scheduleBlocks.filter((b) => {
            const bStart = toLocalDateKey(new Date(b.startsAt));
            const bEnd = toLocalDateKey(new Date(b.endsAt));
            return selectedCalDate >= bStart && selectedCalDate <= bEnd;
          });
          const activeWeekdays = weeklyGrid.filter((d) => d.enabled).map((d) => d.dayOfWeek);

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-[10px] border border-[#e4e0da] bg-white p-1">
                  <button
                    type="button"
                    onClick={() => setSessionsView('calendar')}
                    className={`rounded-[8px] px-4 py-1.5 text-xs font-bold transition ${
                      sessionsView === 'calendar'
                        ? 'bg-[#2d4a3e] text-white'
                        : 'text-[#6b7b75] hover:text-[#1a2420]'
                    }`}
                  >
                    Visão Calendário
                  </button>
                  <button
                    type="button"
                    onClick={() => setSessionsView('list')}
                    className={`rounded-[8px] px-4 py-1.5 text-xs font-bold transition ${
                      sessionsView === 'list'
                        ? 'bg-[#2d4a3e] text-white'
                        : 'text-[#6b7b75] hover:text-[#1a2420]'
                    }`}
                  >
                    Todas em Lista ({sessions.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('availability')}
                  className="psi-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs text-[#2d4a3e]"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Configurar grade semanal
                </button>
              </div>

              {sessionsView === 'calendar' ? (
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7">
                    <SessionsCalendar
                      sessions={sessions.map((s) => ({
                        id: s.id,
                        startsAt: s.startsAt,
                        durationMinutes: s.durationMinutes,
                        status: s.status,
                        counterpartName: s.patient.name,
                      }))}
                      selectedDateKey={selectedCalDate}
                      onSelectDateKey={setSelectedCalDate}
                      activeWeekdays={activeWeekdays}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    <div className="psi-card p-5">
                      <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                        Agenda em{' '}
                        {new Date(`${selectedCalDate}T12:00:00`).toLocaleDateString('pt-BR', {
                          weekday: 'long',
                          day: '2-digit',
                          month: 'long',
                        })}
                      </h3>

                      {daySessions.length === 0 ? (
                        <p className="mt-3 rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-4 text-center text-xs text-[#6b7b75]">
                          Nenhuma sessão marcada neste dia.
                        </p>
                      ) : (
                        <div className="mt-3 space-y-3">
                          {daySessions.map((s) => (
                            <div
                              key={s.id}
                              className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
                            >
                              <p className="font-editorial text-base font-bold text-[#1a2420]">
                                {s.patient.name}
                              </p>
                              <p className="mt-0.5 text-xs text-[#6b7b75]">
                                {new Date(s.startsAt).toLocaleTimeString('pt-BR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}{' '}
                                • {s.durationMinutes} min • <strong>{s.status}</strong>
                              </p>
                              {s.preSessionCheckIn && (
                                <div className="mt-2 rounded-[8px] bg-[#e8eeea] p-2 text-xs text-[#1e332a]">
                                  <strong>Check-in ({s.preSessionCheckIn.moodScore}/5):</strong>{' '}
                                  {s.preSessionCheckIn.topTopics}
                                </div>
                              )}
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {s.googleMeetUrl && (
                                  <a
                                    href={s.googleMeetUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="psi-btn-primary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <Video className="h-3 w-3" />
                                    Meet
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPatientFocus({ patientId: s.patient.id, subTab: 'brief' });
                                    setTab('patients');
                                  }}
                                  className="psi-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] text-[#2d4a3e]"
                                  title="Abrir pasta e Resumo Pré-Sessão deste paciente"
                                >
                                  <ClipboardCheck className="h-3 w-3" />
                                  Abrir paciente
                                </button>
                                {!s.receipt && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPatientFocus({
                                        patientId: s.patient.id,
                                        subTab: 'docs',
                                        receiptSessionId: s.id,
                                      });
                                      setTab('patients');
                                    }}
                                    className="psi-btn-secondary px-2.5 py-1.5 text-[11px]"
                                  >
                                    Recibo
                                  </button>
                                )}
                                {s.status !== 'COMPLETED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleCompleteSession(s.id)}
                                    className="rounded-[8px] bg-[#f0ede8] px-2.5 py-1.5 text-[11px] font-semibold text-[#1a2420]"
                                  >
                                    Concluir
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Bloqueios manuais deste dia */}
                      {dayBlocks.length > 0 && (
                        <div className="mt-4 space-y-2 border-t border-[#eeebe6] pt-4">
                          <p className="flex items-center gap-1.5 text-xs font-bold text-[#c47c2b]">
                            <Lock className="h-3.5 w-3.5" />
                            Horários ocupados por você neste dia ({dayBlocks.length})
                          </p>
                          {dayBlocks.map((b) => (
                            <div
                              key={b.id}
                              className="flex items-center justify-between gap-2 rounded-[10px] border border-[#c47c2b]/25 bg-[#fef3e2]/65 px-3 py-2.5 text-xs"
                            >
                              <div>
                                <p className="font-bold text-[#1a2420]">
                                  {new Date(b.startsAt).toLocaleTimeString('pt-BR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}{' '}
                                  –{' '}
                                  {new Date(b.endsAt).toLocaleTimeString('pt-BR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </p>
                                <p className="text-[11px] text-[#6b7b75]">
                                  {b.reason || 'Compromisso pessoal'}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={savingBlock}
                                onClick={() => handleDeleteBlock(b.id)}
                                className="rounded-[8px] border border-[#e4e0da] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7a3434] transition hover:bg-[#fdecea] disabled:opacity-50"
                              >
                                Liberar
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Horários ainda disponíveis para pacientes neste dia (1 clique para ocupar) */}
                      <div className="mt-5 border-t border-[#eeebe6] pt-4">
                        <p className="mb-1 text-xs font-bold text-[#2d4a3e]">
                          Horários livres para pacientes neste dia
                        </p>
                        <p className="mb-2.5 text-[11px] text-[#6b7b75]">
                          Clique em qualquer horário livre abaixo para ocupá-lo imediatamente:
                        </p>
                        {dayFreeSlots.length === 0 ? (
                          <p className="text-xs text-[#9aaba5]">
                            Sem janelas livres restantes (data passada, dia de folga ou agenda cheia).
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {dayFreeSlots.map((slot) => (
                              <button
                                key={slot.startsAt}
                                type="button"
                                disabled={savingBlock}
                                onClick={() => handleQuickBlockSlot(slot)}
                                title={`Clique para ocupar o horário ${slot.label}`}
                                className="group inline-flex items-center gap-1 rounded-[6px] border border-[#e4e0da] bg-[#e8eeea]/70 px-2.5 py-1 text-[11px] font-semibold text-[#1e332a] transition hover:border-[#c47c2b] hover:bg-[#fef3e2] hover:text-[#7a4b12] disabled:opacity-50"
                              >
                                <Lock className="h-2.5 w-2.5 opacity-50 group-hover:opacity-100" />
                                <span>{slot.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Bloquear faixa personalizada ou dia inteiro */}
                      <form
                        onSubmit={handleCreateManualBlock}
                        className="mt-5 space-y-3 border-t border-[#eeebe6] pt-4"
                      >
                        <p className="flex items-center gap-1.5 text-xs font-bold text-[#1a2420]">
                          <Lock className="h-3.5 w-3.5 text-[#2d4a3e]" />
                          Ocupar período ou dia inteiro
                        </p>

                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1a2420]">
                          <input
                            type="checkbox"
                            checked={blockFullDay}
                            onChange={(e) => setBlockFullDay(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#2d4a3e]"
                          />
                          <span>Ocupar o dia inteiro ({selectedCalDate.split('-').reverse().join('/')})</span>
                        </label>

                        {!blockFullDay && (
                          <div className="flex items-center gap-2 text-xs text-[#6b7b75]">
                            <span>Das</span>
                            <input
                              type="time"
                              required
                              value={blockStartTime}
                              onChange={(e) => setBlockStartTime(e.target.value)}
                              className="psi-input px-2.5 py-1 text-xs"
                            />
                            <span>às</span>
                            <input
                              type="time"
                              required
                              value={blockEndTime}
                              onChange={(e) => setBlockEndTime(e.target.value)}
                              className="psi-input px-2.5 py-1 text-xs"
                            />
                          </div>
                        )}

                        <input
                          type="text"
                          value={blockReason}
                          onChange={(e) => setBlockReason(e.target.value)}
                          placeholder="Motivo interno opcional (ex: Compromisso pessoal, Supervisão)"
                          maxLength={120}
                          className="psi-input min-h-[38px] w-full px-3 text-xs"
                        />

                        <button
                          type="submit"
                          disabled={savingBlock}
                          className="psi-btn-secondary w-full py-2 text-xs text-[#2d4a3e] disabled:opacity-50"
                        >
                          {savingBlock ? 'Atualizando agenda...' : 'Ocupar horário na agenda'}
                        </button>
                      </form>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {sessions.map((s) => (
                    <div
                      key={s.id}
                      className="psi-card flex flex-wrap items-center justify-between gap-4 p-5"
                    >
                      <div className="max-w-xl">
                        <p className="font-editorial text-lg font-bold text-[#1a2420]">
                          {s.patient.name}
                        </p>
                        <p className="mt-1 text-xs text-[#6b7b75]">
                          {new Date(s.startsAt).toLocaleString('pt-BR')} • {s.durationMinutes} min •{' '}
                          <strong className="text-[#1a2420]">{s.status}</strong> • Financeiro:{' '}
                          {s.paymentTrackingStatus}
                        </p>
                        {s.preSessionCheckIn && (
                          <div className="mt-2.5 rounded-[8px] bg-[#e8eeea] p-2.5 text-xs text-[#1e332a]">
                            <strong>
                              Check-in Pré-Sessão (Humor {s.preSessionCheckIn.moodScore}/5):
                            </strong>{' '}
                            {s.preSessionCheckIn.topTopics}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {s.googleMeetUrl && (
                          <a
                            href={s.googleMeetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="psi-btn-primary inline-flex items-center gap-1 px-3 py-2 text-xs"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Google Meet
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPatientFocus({ patientId: s.patient.id, subTab: 'brief' });
                            setTab('patients');
                          }}
                          className="psi-btn-secondary inline-flex items-center gap-1 px-3 py-2 text-xs text-[#2d4a3e]"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Abrir paciente
                        </button>
                        {!s.receipt && (
                          <button
                            type="button"
                            onClick={() => {
                              setPatientFocus({
                                patientId: s.patient.id,
                                subTab: 'docs',
                                receiptSessionId: s.id,
                              });
                              setTab('patients');
                            }}
                            className="psi-btn-secondary inline-flex items-center gap-1 px-3 py-2 text-xs"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            Emitir Recibo
                          </button>
                        )}
                        {s.status !== 'COMPLETED' && (
                          <button
                            type="button"
                            onClick={() => handleCompleteSession(s.id)}
                            className="rounded-[10px] bg-[#f0ede8] px-3 py-2 text-xs font-semibold text-[#1a2420] hover:bg-[#e4e0da]"
                          >
                            Concluir &amp; Pago
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* TAB 2: CARTEIRA DE PACIENTES -> PASTA UNIFICADA POR PACIENTE */}
        {tab === 'patients' && (
          <PsychologistPatientsHub
            psychologistName={user.name}
            profile={profileData}
            patients={patients}
            sessions={sessions}
            receipts={receipts}
            templates={templates}
            initialPatientId={patientFocus?.patientId}
            initialSubTab={patientFocus?.subTab}
            initialReceiptSessionId={patientFocus?.receiptSessionId}
            onClearInitialFocus={() => setPatientFocus(null)}
            onOpenClinicTemplates={(sec) => {
              if (sec) setTemplatesSection(sec);
              setTab('templates');
            }}
            onCompleteSession={handleCompleteSession}
            onReloadParent={loadAll}
            onNotify={setNotice}
          />
        )}

        {/* TAB 2B: MODELOS DA CLÍNICA (BIBLIOTECA, ACOLHIMENTO, CONTRATO E RECIBO PADRÃO) */}
        {tab === 'templates' && (
          <PsychologistTemplatesHub
            psychologistName={user.name}
            profile={profileData}
            templates={templates}
            initialSection={templatesSection}
            onReload={loadAll}
            onNotify={setNotice}
          />
        )}

        {/* TAB 2C: PAINEL FINANCEIRO & RECEITA SAÚDE */}
        {tab === 'finance' && (
          <PsychologistFinancePanel
            sessions={sessions}
            patients={patients}
            onReload={loadAll}
            onOpenPatient={(patientId) => {
              setPatientFocus({ patientId, subTab: 'care' });
              setTab('patients');
            }}
            onOpenCustomReceipt={(s) => {
              setPatientFocus({
                patientId: s.patient.id,
                subTab: 'docs',
                receiptSessionId: s.id,
              });
              setTab('patients');
            }}
            onNotify={setNotice}
          />
        )}

        {/* TAB 3: MEU PERFIL, VALORES & CONFIGURAÇÕES */}
        {tab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              {/* Bloco 1: Valores, Duração & Políticas */}
              <section className="psi-card space-y-4 p-6">
                <div className="border-b border-[#eeebe6] pb-3">
                  <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                    Valores das Sessões &amp; Políticas de Atendimento
                  </h2>
                  <p className="text-xs text-[#6b7b75]">
                    Defina o valor exibido na busca pública, a duração e as regras de acolhimento.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="cfg-price" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Valor da sessão (R$)
                    </label>
                    <input
                      id="cfg-price"
                      type="text"
                      required
                      value={sessionPriceReais}
                      onChange={(e) => setSessionPriceReais(e.target.value)}
                      placeholder="180,00"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm font-semibold"
                    />
                  </div>

                  <div>
                    <label htmlFor="cfg-dur" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Duração (minutos)
                    </label>
                    <select
                      id="cfg-dur"
                      value={sessionDurationMinutes}
                      onChange={(e) => setSessionDurationMinutes(Number(e.target.value))}
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    >
                      {[30, 40, 45, 50, 60, 75, 90].map((m) => (
                        <option key={m} value={m}>
                          {m} minutos
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="cfg-cancel" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Política cancelamento (h)
                    </label>
                    <input
                      id="cfg-cancel"
                      type="number"
                      min={1}
                      max={72}
                      value={cancellationPolicyHours}
                      onChange={(e) => setCancellationPolicyHours(Number(e.target.value))}
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid items-center gap-4 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-[#1a2420]">
                    <input
                      type="checkbox"
                      checked={offersWelcomeSession}
                      onChange={(e) => setOffersWelcomeSession(e.target.checked)}
                      className="h-4 w-4 accent-[#2d4a3e]"
                    />
                    <span>Oferecer Sessão de Acolhimento (15 min)</span>
                  </label>

                  {offersWelcomeSession && (
                    <div>
                      <label htmlFor="cfg-welcome-price" className="mb-1 block text-[11px] font-semibold text-[#6b7b75]">
                        Valor do acolhimento (R$ — deixe 0,00 para gratuito)
                      </label>
                      <input
                        id="cfg-welcome-price"
                        type="text"
                        value={welcomePriceReais}
                        onChange={(e) => setWelcomePriceReais(e.target.value)}
                        className="psi-input min-h-[38px] w-full px-3 text-sm"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="cfg-resp-hours" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                    Horário de resposta no chat (exibido aos pacientes)
                  </label>
                  <input
                    id="cfg-resp-hours"
                    type="text"
                    value={responseHoursText}
                    onChange={(e) => setResponseHoursText(e.target.value)}
                    placeholder="Ex: Seg a Sex, das 9h às 19h"
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                </div>
              </section>

              {/* Bloco 2: Customização do Perfil Profissional */}
              <section className="psi-card space-y-4 p-6">
                <div className="border-b border-[#eeebe6] pb-3">
                  <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                    Customização do Perfil Público
                  </h2>
                  <p className="text-xs text-[#6b7b75]">
                    Informações exibidas na vitrine da Psicolaria para atrair pacientes compatíveis.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-crp" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Número do CRP ({profileData?.crpStatus})
                    </label>
                    <input
                      id="cfg-crp"
                      type="text"
                      value={crpNumber}
                      onChange={(e) => setCrpNumber(e.target.value)}
                      placeholder="08/24190"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                    <p className="mt-1 text-[11px] text-[#6b7b75]">
                      Alterar o número do CRP reenvia o cadastro para validação administrativa.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="cfg-avatar" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Foto de perfil (Upload ou Link)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="psi-btn-secondary inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 px-3.5 text-xs text-[#2d4a3e]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploadingAvatar ? 'Enviando...' : 'Subir foto'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadingAvatar}
                          onChange={handleAvatarFileUpload}
                          className="sr-only"
                        />
                      </label>
                      <input
                        id="cfg-avatar"
                        type="url"
                        value={avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        placeholder="ou cole o link https://..."
                        className="psi-input min-h-[42px] flex-1 px-3 text-sm"
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-[#6b7b75]">
                      Esta foto aparece na capa do seu anúncio na vitrine, na sua página pública e no painel (JPG/PNG/WebP até 5 MB ou link).
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="cfg-headline" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Título / Chamada profissional
                    </label>
                    <input
                      id="cfg-headline"
                      type="text"
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      placeholder="Ex: Psicóloga Clínica | Especialista em Ansiedade, Burnout e TCC"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="cfg-pronouns" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Pronomes (opcional)
                    </label>
                    <input
                      id="cfg-pronouns"
                      type="text"
                      maxLength={40}
                      value={pronouns}
                      onChange={(e) => setPronouns(e.target.value)}
                      placeholder="Ex: ela/dela, ele/dele"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cfg-education" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                    Formação acadêmica e certificações
                  </label>
                  <input
                    id="cfg-education"
                    type="text"
                    value={education}
                    onChange={(e) => setEducation(e.target.value)}
                    placeholder="Ex: Psicologia (PUCPR) • Especialização em TCC (USP)"
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="cfg-bio" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                    Sobre você e sua forma de atendimento (Bio)
                  </label>
                  <textarea
                    id="cfg-bio"
                    rows={4}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Conte aos pacientes como é o seu acolhimento e trabalho entre sessões..."
                    className="psi-input w-full p-3.5 text-sm leading-relaxed"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-city" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Cidade
                    </label>
                    <input
                      id="cfg-city"
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Curitiba"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-uf" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      UF
                    </label>
                    <input
                      id="cfg-uf"
                      type="text"
                      maxLength={2}
                      value={stateUf}
                      onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                      placeholder="PR"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="cfg-address" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                    Endereço do consultório (exibido no perfil público e na confirmação presencial)
                  </label>
                  <input
                    id="cfg-address"
                    type="text"
                    maxLength={240}
                    value={clinicAddress}
                    onChange={(e) => setClinicAddress(e.target.value)}
                    placeholder="Ex: Rua Vicente Machado, 467 — Batel, Curitiba/PR"
                    className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                  />
                  {selectedModalities.includes('IN_PERSON') && !clinicAddress.trim() && (
                    <p className="mt-1 text-[11px] font-medium text-[#c47c2b]">
                      Você ativou o atendimento presencial: preencha o endereço para orientar o paciente antes do agendamento.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="cfg-video" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                    Vídeo curto de apresentação (Upload MP4/WebM ou Link)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="psi-btn-secondary inline-flex min-h-[42px] cursor-pointer items-center gap-1.5 px-3.5 text-xs text-[#2d4a3e]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{uploadingVideo ? 'Enviando vídeo...' : 'Subir vídeo'}</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm"
                        disabled={uploadingVideo}
                        onChange={handleVideoFileUpload}
                        className="sr-only"
                      />
                    </label>
                    <input
                      id="cfg-video"
                      type="url"
                      value={introVideoUrl}
                      onChange={(e) => setIntroVideoUrl(e.target.value)}
                      placeholder="ou cole link do YouTube, Vimeo ou MP4..."
                      className="psi-input min-h-[42px] flex-1 px-3.5 text-sm"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#6b7b75]">
                    Um vídeo de 30–45s aumenta a confiança no primeiro contato (upload MP4/WebM até 40 MB ou link do YouTube/Vimeo com player embutido).
                  </p>
                  {introVideoUrl && (
                    <div className="mt-3 space-y-2">
                      <IntroVideoPlayer
                        url={introVideoUrl}
                        title={`Prévia do vídeo — ${user.name}`}
                        compact
                      />
                      <button
                        type="button"
                        onClick={() => setIntroVideoUrl('')}
                        className="text-[11px] font-semibold text-[#7a3434] hover:underline"
                      >
                        Remover vídeo de apresentação
                      </button>
                    </div>
                  )}
                </div>

                {/* Modalidades */}
                <div>
                  <span className="mb-2 block text-xs font-bold text-[#1a2420]">
                    Modalidades de atendimento
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'ONLINE' as const, label: 'Online (Google Meet)' },
                        { id: 'IN_PERSON' as const, label: 'Presencial' },
                      ]
                    ).map((m) => {
                      const active = selectedModalities.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            toggleArrayValue(selectedModalities, m.id, setSelectedModalities)
                          }
                          className={`rounded-[10px] border px-3.5 py-2 text-xs font-semibold transition ${
                            active
                              ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                              : 'border-[#d8d4ce] bg-white text-[#1a2420]'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Abordagens (sugestões + livres) */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-bold text-[#1a2420]">
                    Abordagens clínicas (selecione ou crie as suas — máx. 8)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {APPROACHES.map((ap) => {
                      const active = selectedApproaches.includes(ap.code);
                      return (
                        <button
                          key={ap.code}
                          type="button"
                          onClick={() =>
                            toggleArrayValue(selectedApproaches, ap.code, setSelectedApproaches)
                          }
                          className={`rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition ${
                            active
                              ? 'border-[#2d4a3e] bg-[#e8eeea] text-[#1e332a]'
                              : 'border-[#e4e0da] bg-[#faf8f5] text-[#6b7b75] hover:border-[#2d4a3e]/40'
                          }`}
                        >
                          {ap.code} — {ap.name.split(' (')[0]}
                        </button>
                      );
                    })}
                    {selectedApproaches
                      .filter((item) => !APPROACHES.some((a) => a.code === item))
                      .map((custom) => (
                        <span
                          key={custom}
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[#2d4a3e] bg-[#2d4a3e] px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {custom}
                          <button
                            type="button"
                            onClick={() =>
                              toggleArrayValue(selectedApproaches, custom, setSelectedApproaches)
                            }
                            aria-label={`Remover abordagem ${custom}`}
                            className="ml-0.5 rounded hover:bg-white/20"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customApproachDraft}
                      onChange={(e) => setCustomApproachDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomTag(
                            customApproachDraft,
                            selectedApproaches,
                            setSelectedApproaches,
                            () => setCustomApproachDraft(''),
                            8,
                          );
                        }
                      }}
                      placeholder="Adicionar abordagem livre (ex: Psicologia Junguiana, EMDR, Fenomenologia...)"
                      maxLength={50}
                      className="psi-input min-h-[38px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        addCustomTag(
                          customApproachDraft,
                          selectedApproaches,
                          setSelectedApproaches,
                          () => setCustomApproachDraft(''),
                          8,
                        )
                      }
                      className="psi-btn-secondary inline-flex items-center gap-1 px-3 text-xs text-[#2d4a3e]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </div>
                </div>

                {/* Especialidades (sugestões + livres) */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-bold text-[#1a2420]">
                    Especialidades &amp; temas trabalhados (selecione ou crie — máx. 15)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {SPECIALTIES.map((sp) => {
                      const active = selectedSpecialties.includes(sp);
                      return (
                        <button
                          key={sp}
                          type="button"
                          onClick={() =>
                            toggleArrayValue(selectedSpecialties, sp, setSelectedSpecialties)
                          }
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                              : 'border-[#e4e0da] bg-white text-[#6b7b75] hover:border-[#2d4a3e]/40'
                          }`}
                        >
                          {sp}
                        </button>
                      );
                    })}
                    {selectedSpecialties
                      .filter((item) => !(SPECIALTIES as readonly string[]).includes(item))
                      .map((custom) => (
                        <span
                          key={custom}
                          className="inline-flex items-center gap-1 rounded-full border border-[#2d4a3e] bg-[#2d4a3e] px-3 py-1.5 text-xs font-medium text-white"
                        >
                          {custom}
                          <button
                            type="button"
                            onClick={() =>
                              toggleArrayValue(selectedSpecialties, custom, setSelectedSpecialties)
                            }
                            aria-label={`Remover especialidade ${custom}`}
                            className="ml-0.5 rounded-full hover:bg-white/20"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customSpecialtyDraft}
                      onChange={(e) => setCustomSpecialtyDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomTag(
                            customSpecialtyDraft,
                            selectedSpecialties,
                            setSelectedSpecialties,
                            () => setCustomSpecialtyDraft(''),
                            15,
                          );
                        }
                      }}
                      placeholder="Adicionar especialidade ou tema livre (ex: Perinatalidade, Saúde LGBTQIA+, Altas Habilidades...)"
                      maxLength={80}
                      className="psi-input min-h-[38px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        addCustomTag(
                          customSpecialtyDraft,
                          selectedSpecialties,
                          setSelectedSpecialties,
                          () => setCustomSpecialtyDraft(''),
                          15,
                        )
                      }
                      className="psi-btn-secondary inline-flex items-center gap-1 px-3 text-xs text-[#2d4a3e]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </div>
                </div>

                {/* Públicos atendidos */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-bold text-[#1a2420]">
                    Públicos atendidos (máx. 10)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {TARGET_AUDIENCE_SUGGESTIONS.map((aud) => {
                      const active = selectedAudiences.includes(aud);
                      return (
                        <button
                          key={aud}
                          type="button"
                          onClick={() =>
                            toggleArrayValue(selectedAudiences, aud, setSelectedAudiences, 0)
                          }
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-[#2d4a3e] bg-[#e8eeea] font-semibold text-[#1e332a]'
                              : 'border-[#e4e0da] bg-white text-[#6b7b75] hover:border-[#2d4a3e]/40'
                          }`}
                        >
                          {aud}
                        </button>
                      );
                    })}
                    {selectedAudiences
                      .filter(
                        (item) => !(TARGET_AUDIENCE_SUGGESTIONS as readonly string[]).includes(item),
                      )
                      .map((custom) => (
                        <span
                          key={custom}
                          className="inline-flex items-center gap-1 rounded-full border border-[#2d4a3e] bg-[#e8eeea] px-3 py-1.5 text-xs font-semibold text-[#1e332a]"
                        >
                          {custom}
                          <button
                            type="button"
                            onClick={() =>
                              toggleArrayValue(selectedAudiences, custom, setSelectedAudiences, 0)
                            }
                            aria-label={`Remover público ${custom}`}
                            className="ml-0.5 rounded-full hover:bg-[#2d4a3e]/10"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customAudienceDraft}
                      onChange={(e) => setCustomAudienceDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomTag(
                            customAudienceDraft,
                            selectedAudiences,
                            setSelectedAudiences,
                            () => setCustomAudienceDraft(''),
                            10,
                          );
                        }
                      }}
                      placeholder="Outro público (ex: Brasileiros no exterior, Neurodivergentes...)"
                      maxLength={60}
                      className="psi-input min-h-[38px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        addCustomTag(
                          customAudienceDraft,
                          selectedAudiences,
                          setSelectedAudiences,
                          () => setCustomAudienceDraft(''),
                          10,
                        )
                      }
                      className="psi-btn-secondary inline-flex items-center gap-1 px-3 text-xs text-[#2d4a3e]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </div>
                </div>

                {/* Idiomas */}
                <div className="space-y-2.5">
                  <span className="block text-xs font-bold text-[#1a2420]">
                    Idiomas de atendimento (máx. 6)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {LANGUAGE_SUGGESTIONS.map((lang) => {
                      const active = selectedLanguages.includes(lang);
                      return (
                        <button
                          key={lang}
                          type="button"
                          onClick={() =>
                            toggleArrayValue(selectedLanguages, lang, setSelectedLanguages, 1)
                          }
                          className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-[#2d4a3e] bg-[#e8eeea] font-semibold text-[#1e332a]'
                              : 'border-[#e4e0da] bg-white text-[#6b7b75] hover:border-[#2d4a3e]/40'
                          }`}
                        >
                          {lang}
                        </button>
                      );
                    })}
                    {selectedLanguages
                      .filter((item) => !(LANGUAGE_SUGGESTIONS as readonly string[]).includes(item))
                      .map((custom) => (
                        <span
                          key={custom}
                          className="inline-flex items-center gap-1 rounded-full border border-[#2d4a3e] bg-[#e8eeea] px-3 py-1.5 text-xs font-semibold text-[#1e332a]"
                        >
                          {custom}
                          <button
                            type="button"
                            onClick={() =>
                              toggleArrayValue(selectedLanguages, custom, setSelectedLanguages, 1)
                            }
                            aria-label={`Remover idioma ${custom}`}
                            className="ml-0.5 rounded-full hover:bg-[#2d4a3e]/10"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customLanguageDraft}
                      onChange={(e) => setCustomLanguageDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomTag(
                            customLanguageDraft,
                            selectedLanguages,
                            setSelectedLanguages,
                            () => setCustomLanguageDraft(''),
                            6,
                          );
                        }
                      }}
                      placeholder="Outro idioma (ex: Alemão, Japonês...)"
                      maxLength={40}
                      className="psi-input min-h-[38px] flex-1 px-3 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        addCustomTag(
                          customLanguageDraft,
                          selectedLanguages,
                          setSelectedLanguages,
                          () => setCustomLanguageDraft(''),
                          6,
                        )
                      }
                      className="psi-btn-secondary inline-flex items-center gap-1 px-3 text-xs text-[#2d4a3e]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </button>
                  </div>
                </div>

                {/* Como funciona minha primeira sessão */}
                <div className="border-t border-[#eeebe6] pt-4">
                  <label htmlFor="cfg-first-session" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                    Como funciona minha primeira sessão (exibido na sua página pública)
                  </label>
                  <textarea
                    id="cfg-first-session"
                    rows={3}
                    maxLength={1500}
                    value={firstSessionGuide}
                    onChange={(e) => setFirstSessionGuide(e.target.value)}
                    placeholder="Explique com tranquilidade o que o paciente pode esperar no primeiro encontro: escuta inicial, alinhamento de expectativas, frequência..."
                    className="psi-input w-full p-3.5 text-sm leading-relaxed"
                  />
                </div>

                {/* Perguntas Frequentes Autorais */}
                <div className="space-y-3 border-t border-[#eeebe6] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-bold text-[#1a2420]">
                        Perguntas Frequentes da sua página pública (opcional — máx. 8)
                      </span>
                      <p className="text-[11px] text-[#6b7b75]">
                        Antecipe dúvidas sobre reembolso de convênio, remarcações, sigilo ou formato de atendimento.
                      </p>
                    </div>
                    {customFaqs.length < 8 && (
                      <button
                        type="button"
                        onClick={() => setCustomFaqs((prev) => [...prev, { question: '', answer: '' }])}
                        className="psi-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs text-[#2d4a3e]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar pergunta
                      </button>
                    )}
                  </div>

                  {customFaqs.length > 0 && (
                    <div className="space-y-3">
                      {customFaqs.map((faq, idx) => (
                        <div
                          key={idx}
                          className="space-y-2 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[#2d4a3e]">
                              Pergunta #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomFaqs((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7a3434] hover:underline"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remover
                            </button>
                          </div>
                          <input
                            type="text"
                            maxLength={160}
                            value={faq.question}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomFaqs((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, question: val } : item)),
                              );
                            }}
                            placeholder="Ex: Emito recibo para reembolso de plano de saúde?"
                            className="psi-input min-h-[38px] w-full bg-white px-3 text-xs font-semibold"
                          />
                          <textarea
                            rows={2}
                            maxLength={800}
                            value={faq.answer}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCustomFaqs((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, answer: val } : item)),
                              );
                            }}
                            placeholder="Escreva sua resposta clara e acolhedora..."
                            className="psi-input w-full bg-white p-2.5 text-xs leading-relaxed"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Bloco 3: Configurações Fiscais & Google Agenda */}
              <section className="psi-card space-y-4 p-6">
                <div className="border-b border-[#eeebe6] pb-3">
                  <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                    <ShieldCheck className="h-5 w-5 text-[#2d4a3e]" />
                    Modelo Fiscal (Recibos / NF) &amp; Privacidade da Agenda
                  </h2>
                  <p className="text-xs text-[#6b7b75]">
                    Dados fiscais são criptografados com AES-256-GCM e jamais exibidos na busca pública.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-tax" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Regime de emissão
                    </label>
                    <select
                      id="cfg-tax"
                      value={taxRegime}
                      onChange={(e) =>
                        setTaxRegime(e.target.value as 'PF_RECEITA_SAUDE' | 'PJ_NFSE')
                      }
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    >
                      <option value="PF_RECEITA_SAUDE">Pessoa Física (Espelho Receita Saúde)</option>
                      <option value="PJ_NFSE">Pessoa Jurídica (Pronto para NFS-e)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="cfg-cal-priv" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Privacidade no Google Agenda
                    </label>
                    <select
                      id="cfg-cal-priv"
                      value={calendarPrivacyMode}
                      onChange={(e) =>
                        setCalendarPrivacyMode(e.target.value as 'DISCREET' | 'STANDARD')
                      }
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    >
                      <option value="STANDARD">Padrão (Sessão Psicolaria — Nome do paciente)</option>
                      <option value="DISCREET">Discreto (Atendimento Psicolaria)</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cfg-legal" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      Nome / Razão Social no recibo
                    </label>
                    <input
                      id="cfg-legal"
                      type="text"
                      value={clinicLegalName}
                      onChange={(e) => setClinicLegalName(e.target.value)}
                      placeholder={user.name}
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                  </div>

                  <div>
                    <label htmlFor="cfg-doc" className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                      CPF ou CNPJ (criptografado)
                    </label>
                    <input
                      id="cfg-doc"
                      type="text"
                      value={cnpjOrCpf}
                      onChange={(e) => setCnpjOrCpf(e.target.value)}
                      placeholder="Somente números"
                      className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="psi-btn-primary inline-flex min-h-[46px] items-center justify-center gap-2 px-6 text-sm disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingProfile ? 'Salvando alterações...' : 'Salvar configurações do perfil'}</span>
                </button>
              </section>
            </div>

            {/* Coluna Direita: Pré-visualização ao vivo do cartão público */}
            <aside className="lg:col-span-4">
              <div className="sticky top-6 space-y-4">
                <p className="text-xs font-bold uppercase tracking-wider text-[#6b7b75]">
                  Pré-visualização na busca pública
                </p>
                <div className="overflow-hidden rounded-[12px] border border-[#e4e0da] bg-white shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)]">
                  <div
                    className="relative flex h-[170px] items-center justify-center bg-[#e8eeea] bg-cover"
                    style={
                      avatarUrl
                        ? {
                            backgroundImage: `url('${avatarUrl}')`,
                            backgroundPosition: 'center 25%',
                          }
                        : { background: 'linear-gradient(135deg, #2d4a3e, #7a9e8e)' }
                    }
                  >
                    {!avatarUrl && (
                      <span className="font-editorial text-4xl font-bold text-white/90">
                        {user.name
                          .replace(/^(Dra?\.\s*)/i, '')
                          .split(' ')
                          .slice(0, 2)
                          .map((p) => p[0])
                          .join('')}
                      </span>
                    )}
                    <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/92 px-2.5 py-1 text-[11px] font-bold text-[#2d4a3e]">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#3a7d5a]" />
                      CRP {crpNumber || 'Não informado'}
                    </span>
                  </div>

                  <div className="p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                          {user.name}
                        </h3>
                        {pronouns.trim() && (
                          <p className="text-[11px] font-medium text-[#6b7b75]">{pronouns.trim()}</p>
                        )}
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[#6b7b75]">
                        <span className="h-2 w-2 rounded-full bg-[#3a7d5a]" />
                        {selectedModalities.length === 2
                          ? 'Online e Presencial'
                          : selectedModalities.includes('ONLINE')
                            ? 'Online'
                            : 'Presencial'}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-[#6b7b75]">
                      {headline || 'Adicione seu título profissional...'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {selectedApproaches.slice(0, 3).map((ap) => (
                        <span
                          key={ap}
                          className="rounded-[4px] bg-[#e8eeea] px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]"
                        >
                          {ap}
                        </span>
                      ))}
                      {selectedSpecialties.slice(0, 2).map((sp) => (
                        <span
                          key={sp}
                          className="rounded-[4px] bg-[#edf2f1] px-2 py-0.5 text-[10px] text-[#6b7b75]"
                        >
                          {sp}
                        </span>
                      ))}
                    </div>
                    {(selectedAudiences.length > 0 || selectedLanguages.length > 1) && (
                      <p className="mt-2 text-[10px] text-[#6b7b75]">
                        {selectedAudiences.length > 0 && (
                          <span>Atende: {selectedAudiences.slice(0, 3).join(', ')}</span>
                        )}
                        {selectedAudiences.length > 0 && selectedLanguages.length > 1 && ' • '}
                        {selectedLanguages.length > 1 && (
                          <span>Idiomas: {selectedLanguages.join(', ')}</span>
                        )}
                      </p>
                    )}

                    {offersWelcomeSession && (
                      <p className="mt-3 inline-block rounded-full bg-[#fef3e2] px-2.5 py-0.5 text-[10px] font-bold text-[#c47c2b]">
                        Acolhimento 15 min{' '}
                        {previewWelcomeCents === 0
                          ? 'gratuito'
                          : (previewWelcomeCents / 100).toLocaleString('pt-BR', {
                              style: 'currency',
                              currency: 'BRL',
                            })}
                      </p>
                    )}

                    <div className="mt-4 flex items-center justify-between border-t border-[#eeebe6] pt-3">
                      <div>
                        <span className="text-base font-bold text-[#2d4a3e]">
                          {previewPriceFormatted}
                        </span>
                        <span className="ml-1 text-[11px] text-[#6b7b75]">
                          / {sessionDurationMinutes} min
                        </span>
                      </div>
                      <span className="rounded-[8px] bg-[#2d4a3e] px-3 py-1.5 text-[11px] font-semibold text-white">
                        Ver agenda
                      </span>
                    </div>

                    {introVideoUrl && (
                      <div className="mt-4 border-t border-[#eeebe6] pt-3">
                        <p className="mb-1.5 text-[11px] font-bold text-[#2d4a3e]">
                          Vídeo de apresentação
                        </p>
                        <IntroVideoPlayer
                          url={introVideoUrl}
                          title={`Vídeo de apresentação — ${user.name}`}
                          compact
                        />
                      </div>
                    )}
                  </div>
                </div>

                {publicSlug && (
                  <div className="psi-card space-y-2.5 p-4">
                    <p className="text-xs font-bold text-[#1a2420]">
                      Sua página pública compartilhável
                    </p>
                    <p className="truncate rounded-[8px] bg-[#faf8f5] px-2.5 py-1.5 font-mono text-[11px] text-[#6b7b75]">
                      /p/{publicSlug}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleCopyPublicLink}
                        className="psi-btn-secondary inline-flex flex-1 items-center justify-center gap-1.5 py-2 text-xs text-[#2d4a3e]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copiar link
                      </button>
                      <Link
                        href={`/p/${publicSlug}`}
                        target="_blank"
                        className="psi-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 py-2 text-xs"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Abrir página
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </form>
        )}

        {/* TAB 4: GRADE SEMANAL DE HORÁRIOS & LISTA DE ESPERA */}
        {tab === 'availability' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <form onSubmit={handleSaveAvailability} className="psi-card space-y-4 p-6 lg:col-span-7">
              <div className="border-b border-[#eeebe6] pb-3">
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Grade Semanal Recorrente
                </h2>
                <p className="text-xs text-[#6b7b75]">
                  Ative os dias em que você atende e escolha o intervalo. Compromissos pessoais no seu
                  Google Agenda conectado são bloqueados automaticamente via FreeBusy.
                </p>
              </div>

              <div className="divide-y divide-[#eeebe6]">
                {weeklyGrid.map((row, idx) => (
                  <div
                    key={row.dayOfWeek}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <label className="flex min-w-0 cursor-pointer items-center gap-3 pt-1.5 text-sm font-semibold text-[#1a2420] sm:min-w-[160px]">
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setWeeklyGrid((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    enabled: checked,
                                    ranges:
                                      item.ranges.length > 0
                                        ? item.ranges
                                        : [{ startTime: '09:00', endTime: '18:00' }],
                                  }
                                : item,
                            ),
                          );
                        }}
                        className="h-4 w-4 accent-[#2d4a3e]"
                      />
                      <span>{WEEKDAY_LABELS[row.dayOfWeek]}</span>
                    </label>

                    {row.enabled ? (
                      <div className="flex flex-1 flex-col items-start gap-2 sm:items-end">
                        {row.ranges.map((range, rIdx) => (
                          <div key={rIdx} className="flex flex-wrap items-center gap-2 text-xs text-[#6b7b75]">
                            <span>Das</span>
                            <input
                              type="time"
                              required
                              value={range.startTime}
                              onChange={(e) => {
                                const val = e.target.value;
                                setWeeklyGrid((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          ranges: item.ranges.map((r, j) =>
                                            j === rIdx ? { ...r, startTime: val } : r,
                                          ),
                                        }
                                      : item,
                                  ),
                                );
                              }}
                              className="psi-input px-3 py-1.5 text-sm"
                            />
                            <span>às</span>
                            <input
                              type="time"
                              required
                              value={range.endTime}
                              onChange={(e) => {
                                const val = e.target.value;
                                setWeeklyGrid((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          ranges: item.ranges.map((r, j) =>
                                            j === rIdx ? { ...r, endTime: val } : r,
                                          ),
                                        }
                                      : item,
                                  ),
                                );
                              }}
                              className="psi-input px-3 py-1.5 text-sm"
                            />
                            {row.ranges.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setWeeklyGrid((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            ranges: item.ranges.filter((_, j) => j !== rIdx),
                                          }
                                        : item,
                                    ),
                                  )
                                }
                                title="Remover faixa"
                                className="rounded-[8px] border border-[#e4e0da] p-1.5 text-[#7a3434] transition hover:bg-[#fdecea]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}

                        {row.ranges.length < 4 && (
                          <button
                            type="button"
                            onClick={() =>
                              setWeeklyGrid((prev) =>
                                prev.map((item, i) => {
                                  if (i !== idx) return item;
                                  const last = item.ranges[item.ranges.length - 1];
                                  const nextStart =
                                    last && last.endTime < '18:00' ? last.endTime : '14:00';
                                  const nextEnd = nextStart < '19:00' ? '19:00' : '21:00';
                                  return {
                                    ...item,
                                    ranges: [
                                      ...item.ranges,
                                      { startTime: nextStart, endTime: nextEnd },
                                    ],
                                  };
                                }),
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 text-[11px] font-semibold text-[#2d4a3e] transition hover:bg-[#e8eeea]"
                          >
                            <Plus className="h-3 w-3" />
                            Adicionar faixa de horário
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="pt-1.5 text-xs italic text-[#9aaba5]">Indisponível</span>
                    )}
                  </div>
                ))}
              </div>

              {availabilityStatus && (
                <div
                  role="alert"
                  className={`rounded-[10px] border px-4 py-3 text-xs font-medium ${
                    availabilityStatus.type === 'ok'
                      ? 'border-[#3a7d5a]/25 bg-[#e6f4ec] text-[#1e332a]'
                      : 'border-[#c0392b]/25 bg-[#fdecea] text-[#7a3434]'
                  }`}
                >
                  {availabilityStatus.text}
                </div>
              )}

              <button
                type="submit"
                disabled={savingAvailability}
                className="psi-btn-primary inline-flex min-h-[46px] items-center gap-2 px-6 text-sm disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                <span>{savingAvailability ? 'Salvando horários...' : 'Salvar grade de horários'}</span>
              </button>
            </form>

            {/* Lista de Espera recebida pela Página Pública */}
            <section className="psi-card space-y-4 p-6 lg:col-span-5">
              <div className="border-b border-[#eeebe6] pb-3">
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Lista de Espera ({waitlist.length})
                </h2>
                <p className="text-xs text-[#6b7b75]">
                  Pacientes interessados em novos horários que se inscreveram pela sua página pública.
                </p>
              </div>

              {waitlist.length === 0 ? (
                <div className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-5 text-center text-xs text-[#6b7b75]">
                  Nenhum pedido na lista de espera no momento.
                </div>
              ) : (
                <div className="space-y-3">
                  {waitlist.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#1a2420]">{entry.patientName}</p>
                        <span className="rounded-full bg-[#e8eeea] px-2.5 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                          {WAITLIST_PERIOD_LABELS[entry.preferredPeriod] || entry.preferredPeriod}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#6b7b75]">
                        Dias preferidos:{' '}
                        {entry.preferredDays.length > 0
                          ? entry.preferredDays.map((d) => WEEKDAY_LABELS[d]?.split('-')[0]).join(', ')
                          : 'Flexível'}
                      </p>
                      {entry.note && (
                        <p className="mt-2 rounded-[8px] bg-white p-2.5 text-xs text-[#1a2420]">
                          “{entry.note}”
                        </p>
                      )}
                      <p className="mt-2 text-[10px] text-[#9aaba5]">
                        Inscrito em {new Date(entry.createdAt).toLocaleDateString('pt-BR')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 5: CHAT */}
        {tab === 'chat' && <ChatPanel currentUserId={user.id} role="PSYCHOLOGIST" />}

        {/* TAB 6: MINHA CONTA & PRIVACIDADE LGPD */}
        {tab === 'account' && (
          <MyAccountPanel user={user} onRefreshUser={onRefreshUser} onNotify={setNotice} />
        )}
      </div>
    </AppShell>
  );
}
