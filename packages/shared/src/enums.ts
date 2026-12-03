export const USER_ROLES = ['PATIENT', 'PSYCHOLOGIST', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CRP_STATUSES = ['NOT_SUBMITTED', 'PENDING', 'VERIFIED', 'REJECTED'] as const;
export type CrpStatus = (typeof CRP_STATUSES)[number];

export const SESSION_MODALITIES = ['ONLINE', 'IN_PERSON'] as const;
export type SessionModality = (typeof SESSION_MODALITIES)[number];

export const SESSION_TYPES = ['REGULAR', 'WELCOME_15MIN'] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export const SESSION_STATUSES = [
  'SCHEDULED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED_BY_PATIENT',
  'CANCELLED_BY_PSYCHOLOGIST',
  'NO_SHOW',
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const PAYMENT_TRACKING_STATUSES = [
  'NOT_APPLICABLE',
  'PENDING',
  'PAID_EXTERNALLY',
  'WAIVED',
] as const;
export type PaymentTrackingStatus = (typeof PAYMENT_TRACKING_STATUSES)[number];

export const RELATIONSHIP_ORIGINS = ['MARKETPLACE', 'DIRECT_INVITE'] as const;
export type RelationshipOrigin = (typeof RELATIONSHIP_ORIGINS)[number];

export const CONVERSATION_CATEGORIES = ['LEAD', 'ACTIVE_PATIENT'] as const;
export type ConversationCategory = (typeof CONVERSATION_CATEGORIES)[number];

export const AFTERCARE_TASK_STATUSES = ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED'] as const;
export type AftercareTaskStatus = (typeof AFTERCARE_TASK_STATUSES)[number];

export const AFTERCARE_TASK_CATEGORIES = [
  'COGNITIVE_EXERCISE',
  'BREATHING_MINDFULNESS',
  'BEHAVIORAL_HABIT',
  'REFLECTION',
  'READING_MEDIA',
  'WORKSHEET',
  'CHECKLIST',
  'EXPOSURE_EXPERIMENT',
  'SOMATIC_BODY',
] as const;
export type AftercareTaskCategory = (typeof AFTERCARE_TASK_CATEGORIES)[number];

export const RECOMMENDATION_TYPES = [
  'BOOK',
  'ARTICLE',
  'VIDEO',
  'PODCAST',
  'AUDIO_EXERCISE',
  'TOOL',
  'MOVIE_SERIES',
  'PLAYLIST_MUSIC',
] as const;
export type RecommendationType = (typeof RECOMMENDATION_TYPES)[number];

export const RECOMMENDATION_STATUSES = ['SAVED', 'IN_PROGRESS', 'COMPLETED'] as const;
export type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number];

export const WORKSHEET_TYPES = [
  'CBT_THOUGHT_RECORD',
  'TRIGGER_MAP',
  'WHEEL_OF_LIFE',
  'WEEKLY_REFLECTION',
  'GRATITUDE_WINS',
  'BEHAVIORAL_EXPERIMENT',
  'SLEEP_HYGIENE_LOG',
  'VALUES_COMPASS',
] as const;
export type WorksheetType = (typeof WORKSHEET_TYPES)[number];

export const CALENDAR_PRIVACY_MODES = ['DISCREET', 'STANDARD'] as const;
export type CalendarPrivacyMode = (typeof CALENDAR_PRIVACY_MODES)[number];

export const TAX_REGIMES = ['PF_RECEITA_SAUDE', 'PJ_NFSE'] as const;
export type TaxRegime = (typeof TAX_REGIMES)[number];
