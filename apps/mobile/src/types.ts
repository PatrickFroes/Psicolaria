export type AftercareBlockType =
  | 'OPEN_TEXT'
  | 'SHORT_TEXT'
  | 'SCALE'
  | 'SINGLE_CHOICE'
  | 'MULTI_CHOICE'
  | 'CHECKLIST'
  | 'BREATHING_TIMER'
  | 'MEDIA_LINK';

export interface AftercareBlock {
  id: string;
  type: AftercareBlockType;
  label: string;
  helperText?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
  options?: string[];
  inhaleSeconds?: number;
  holdSeconds?: number;
  exhaleSeconds?: number;
  cycles?: number;
  url?: string;
}

export interface UserMe {
  id: string;
  name: string;
  email: string;
  birthDate?: string | null;
  role: 'PATIENT' | 'PSYCHOLOGIST' | 'ADMIN';
  googleIntegration: {
    calendarSyncEnabled: boolean;
    privacyMode: 'DISCREET' | 'STANDARD';
    googleEmail?: string | null;
  } | null;
  psychologistProfile: {
    id: string;
    slug?: string;
    crpNumber: string | null;
    crpStatus?: string;
    inviteCode: string;
    avatarUrl?: string | null;
  } | null;
}

export interface FullPsychologistProfile {
  id: string;
  slug: string;
  crpNumber: string | null;
  crpStatus: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  pronouns?: string | null;
  headline: string | null;
  bio: string | null;
  education: string | null;
  specialties: string[];
  approaches: string[];
  targetAudiences?: string[];
  languages?: string[];
  modalities: ('ONLINE' | 'IN_PERSON')[];
  sessionPriceCents: number;
  sessionDurationMinutes: number;
  offersWelcomeSession: boolean;
  welcomeSessionPriceCents: number;
  cancellationPolicyHours: number;
  responseHoursText?: string | null;
  city: string | null;
  state: string | null;
  clinicAddress: string | null;
  avatarUrl: string | null;
  introVideoUrl: string | null;
  defaultMeetingUrl?: string | null;
  firstSessionGuide?: string | null;
  customFaqs?: Array<{ question: string; answer: string }> | null;
  taxRegime: 'PF_RECEITA_SAUDE' | 'PJ_NFSE';
  clinicLegalName: string | null;
  cnpjOrCpf: string | null;
  defaultContractTitle: string | null;
  defaultContractTerms: string | null;
  defaultReceiptDescription: string | null;
  receiptFooterNotes: string | null;
  receiptAccentColor: string;
  calendarPrivacyMode: 'DISCREET' | 'STANDARD';
  availabilitySlots: Array<{
    id?: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isActive: boolean;
  }>;
}

export interface WaitlistEntryItem {
  id: string;
  patientId?: string;
  patientName: string;
  preferredDays: number[];
  preferredPeriod: string;
  note: string | null;
  createdAt: string;
}

export interface PsychologistSummary {
  id: string;
  slug: string;
  name: string;
  crpNumber: string | null;
  pronouns?: string | null;
  headline: string | null;
  bio?: string | null;
  education?: string | null;
  approaches: string[];
  specialties: string[];
  targetAudiences?: string[];
  languages?: string[];
  modalities: ('ONLINE' | 'IN_PERSON')[];
  sessionPriceCents: number;
  sessionDurationMinutes: number;
  offersWelcomeSession: boolean;
  welcomeSessionPriceCents: number;
  cancellationPolicyHours?: number;
  city?: string | null;
  state?: string | null;
  clinicAddress?: string | null;
  avatarUrl?: string | null;
  introVideoUrl?: string | null;
  firstSessionGuide?: string | null;
  customFaqs?: Array<{ question: string; answer: string }> | null;
  responseHoursText?: string;
  availabilitySlots: Array<{ id?: string; dayOfWeek: number; startTime?: string; endTime?: string }>;
}

export interface LinkedPsychologistItem {
  relationshipId: string;
  origin: string;
  billingNotes: string | null;
  psychologist: PsychologistSummary;
}

export interface SessionItem {
  id: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  modality: 'ONLINE' | 'IN_PERSON';
  sessionType: string;
  status: string;
  priceCents: number;
  paymentTrackingStatus: string;
  googleMeetUrl: string | null;
  psychologist: { id: string; name: string; crpNumber: string | null };
  patient: { id: string; name: string };
  preSessionCheckIn: {
    moodScore: number;
    topTopics: string;
    highlightOfWeek: string | null;
  } | null;
  receipt: { id: string; receiptNumber: string } | null;
}

export interface TaskEntryItem {
  id: string;
  entryDate: string;
  responses: Record<string, unknown>;
  reflection: string | null;
  difficultyRating: number | null;
}

export interface AftercareTaskItem {
  id: string;
  title: string;
  description: string;
  category: string;
  customCategoryLabel?: string | null;
  pathwayName: string | null;
  frequencyLabel?: string | null;
  resourceUrl?: string | null;
  checklistItems?: string[];
  customBlocks?: AftercareBlock[];
  allowMultipleEntries?: boolean;
  entries?: TaskEntryItem[];
  checklistCompleted?: number[];
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'SKIPPED';
  dueDate: string | null;
  patientReflection: string | null;
  worksheetResponses: Record<string, unknown> | null;
  difficultyRating?: number | null;
  psychologistFeedback?: string | null;
  psychologistName?: string;
  patientName?: string;
}

export interface RecommendationItem {
  id: string;
  title: string;
  type: string;
  customTypeLabel?: string | null;
  description: string | null;
  url: string | null;
  status: 'SAVED' | 'IN_PROGRESS' | 'COMPLETED';
  isFavorite: boolean;
  patientNote: string | null;
  psychologist?: { user: { name: string } };
}

export interface MoodEntryItem {
  id: string;
  moodScore: number;
  anxietyScore: number | null;
  energyScore: number | null;
  note: string | null;
  tags?: string[];
  sharedWithPsychologist?: boolean;
  createdAt: string;
}

export interface PendingIntakeItem {
  psychologistId: string;
  psychologistName: string;
  intakeTitle: string;
  intakeIntroText: string;
  blocks: AftercareBlock[];
  submitted: boolean;
  submittedAt: string | null;
  customResponses: Record<string, unknown> | null;
  mainReason: string | null;
}

export interface PatientIntakeResponse {
  id: string;
  mainReason: string | null;
  blocksSnapshot: AftercareBlock[];
  customResponses: Record<string, unknown> | null;
  submittedAt: string;
}

export interface ContractItem {
  id: string;
  patientId?: string;
  title: string;
  termsBody: string;
  sessionFeeCents: number;
  cancellationNoticeHours: number;
  acceptedAt: string | null;
  createdAt?: string;
  psychologist?: { user: { name: string } };
}

export interface ReceiptItem {
  id: string;
  patientId?: string;
  sessionId?: string;
  receiptNumber: string;
  issuerName: string;
  payerName: string;
  amountCents: number;
  serviceDescription?: string;
  issuedAt: string;
}

export interface ScheduleBlockItem {
  id: string;
  startsAt: string;
  endsAt: string;
  reason: string | null;
}

export type PatientSubTab =
  | 'brief'
  | 'aftercare'
  | 'recs'
  | 'intake'
  | 'crisis'
  | 'care'
  | 'docs';

export interface CrisisPlanData {
  plans: Array<{
    id: string;
    psychologistName?: string;
    warningSigns: string | null;
    copingStrategies: string;
    trustedContacts: string | null;
  }>;
}

export interface ConversationItem {
  id: string;
  category: 'LEAD' | 'ACTIVE_PATIENT';
  lastMessageAt: string;
  unreadCount: number;
  psychologist: {
    id: string;
    userId: string;
    name: string;
    responseHoursText: string;
  };
  patient: {
    id: string;
    userId: string;
    name: string;
  };
  lastMessage: {
    id: string;
    senderUserId: string;
    content: string;
    createdAt: string;
  } | null;
}

export interface ChatMessageItem {
  id: string;
  conversationId: string;
  senderUserId: string;
  content: string;
  createdAt: string;
}

export interface PsychologistPatientCard {
  patientId: string;
  name: string;
  email: string;
  origin: 'MARKETPLACE' | 'DIRECT_INVITE';
  aftercareStats: {
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    pendingFeedbackCount?: number;
  };
  nextSession?: {
    id: string;
    startsAt: string;
    modality: 'ONLINE' | 'IN_PERSON';
    status: string;
  } | null;
  pendingPaymentCount?: number;
  contractStatus?: 'ACCEPTED' | 'PENDING' | 'NONE';
  contractAccepted: boolean;
  customSessionPriceCents?: number | null;
  customSessionDurationMinutes?: number | null;
  customCancellationNoticeHours?: number | null;
  billingNotes?: string | null;
  effectiveSessionPriceCents?: number;
  effectiveSessionDurationMinutes?: number;
  effectiveCancellationNoticeHours?: number;
}

export interface PreSessionBrief {
  patientName: string;
  nextSession: {
    id: string;
    startsAt: string;
    modality: 'ONLINE' | 'IN_PERSON';
    googleMeetUrl: string | null;
    preSessionCheckIn: {
      moodScore: number;
      topTopics: string;
      highlightOfWeek: string | null;
    } | null;
  } | null;
  moodSummary: {
    count: number;
    avgMood: number | null;
    avgAnxiety: number | null;
    avgEnergy: number | null;
    topTags: Array<{ tag: string; count: number }>;
    recentNotes: Array<{ createdAt: string; moodScore: number; note: string | null }>;
  };
  aftercareSummary: {
    totalTasks: number;
    completedTasks: number;
    completionRate: number;
    totalContinuousEntries: number;
    recentTasks: AftercareTaskItem[];
  };
  recentRecommendations: Array<{
    id: string;
    title: string;
    typeLabel: string;
    status: string;
    isFavorite: boolean;
    patientNote: string | null;
  }>;
  intakeSummary: {
    submittedAt: string;
    blocksSnapshot: AftercareBlock[];
    customResponses: Record<string, unknown> | null;
    mainReason: string | null;
  } | null;
}

export interface TemplateItem {
  id: string;
  kind: 'TASK' | 'RECOMMENDATION';
  title: string;
  description: string | null;
  customCategoryLabel?: string | null;
  recommendationType?: string | null;
  customTypeLabel?: string | null;
  url?: string | null;
  frequencyLabel?: string | null;
  customBlocks?: AftercareBlock[] | null;
  allowMultipleEntries?: boolean;
}

export const MOOD_TAGS = [
  'trabalho',
  'sono',
  'família',
  'relacionamento',
  'estudos',
  'exercício',
  'descanso',
  'foco',
  'rotina',
  'saúde',
];

export const APPROACH_OPTIONS = [
  'TCC',
  'ACT',
  'PSICANALISE',
  'GESTALT',
  'SISTEMICA',
  'HUMANISTA',
];

export const SPECIALTY_OPTIONS = [
  'Ansiedade e Estresse',
  'Depressão e Humor',
  'Burnout e Carreira',
  'TDAH e Neurodivergência',
  'Relacionamentos e Casal',
  'Autoestima e Autoconhecimento',
  'Sono e Hábitos Saudáveis',
];

export const AUDIENCE_OPTIONS = [
  'Adultos',
  'Jovens e Universitários',
  'Adolescentes',
  'Casais',
  'Famílias',
  'Público LGBTQIA+',
];

export const LANGUAGE_OPTIONS = ['Português', 'Inglês', 'Espanhol', 'Libras'];
