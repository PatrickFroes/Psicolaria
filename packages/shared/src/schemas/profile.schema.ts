import { z } from 'zod';
import { CALENDAR_PRIVACY_MODES, SESSION_MODALITIES, TAX_REGIMES } from '../enums';

export const customFaqItemSchema = z
  .object({
    question: z.string().trim().min(3, 'Escreva a pergunta.').max(160),
    answer: z.string().trim().min(3, 'Escreva a resposta.').max(800),
  })
  .strict();

export type CustomFaqItem = z.infer<typeof customFaqItemSchema>;

export const updatePsychologistProfileSchema = z
  .object({
    crpNumber: z
      .string()
      .trim()
      .regex(/^\d{2}\/\d{4,6}$/, 'Informe o CRP no formato XX/XXXXX.')
      .optional(),
    headline: z.string().trim().max(140).or(z.literal('')).optional(),
    bio: z.string().trim().max(2000).or(z.literal('')).optional(),
    education: z.string().trim().max(500).optional(),
    specialties: z.array(z.string().trim().min(2).max(80)).max(15).optional(),
    approaches: z.array(z.string().trim().min(2).max(50)).max(8).optional(),
    targetAudiences: z.array(z.string().trim().min(2).max(60)).max(10).optional(),
    languages: z.array(z.string().trim().min(2).max(40)).min(1).max(6).optional(),
    pronouns: z.string().trim().max(40).or(z.literal('')).optional(),
    firstSessionGuide: z.string().trim().max(1500).or(z.literal('')).optional(),
    customFaqs: z.array(customFaqItemSchema).max(8).optional(),
    modalities: z.array(z.enum(SESSION_MODALITIES)).min(1).max(2).optional(),
    sessionPriceCents: z.number().int().min(0).max(500000).optional(),
    sessionDurationMinutes: z.number().int().min(30).max(120).optional(),
    offersWelcomeSession: z.boolean().optional(),
    welcomeSessionPriceCents: z.number().int().min(0).max(50000).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(2).optional(),
    introVideoUrl: z.string().url().max(400).or(z.literal('')).optional(),
    avatarUrl: z.string().url().max(400).or(z.literal('')).optional(),
    defaultMeetingUrl: z
      .string()
      .trim()
      .url('Informe um link válido de sala (ex: https://meet.google.com/...).')
      .max(400)
      .refine((v) => v.startsWith('https://'), 'O link da sala online deve começar com https://')
      .or(z.literal(''))
      .optional(),
    responseHoursText: z.string().trim().max(120).optional(),
    cancellationPolicyHours: z.number().int().min(1).max(72).optional(),
    taxRegime: z.enum(TAX_REGIMES).optional(),
    cnpjOrCpf: z.string().trim().max(20).optional(),
    clinicLegalName: z.string().trim().max(150).optional(),
    clinicAddress: z.string().trim().max(240).or(z.literal('')).optional(),
    defaultContractTitle: z.string().trim().max(160).optional(),
    defaultContractTerms: z.string().trim().max(8000).optional(),
    defaultReceiptDescription: z.string().trim().max(300).optional(),
    receiptFooterNotes: z.string().trim().max(1000).optional(),
    receiptAccentColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Informe uma cor hexadecimal válida (#RRGGBB).')
      .optional(),
    calendarPrivacyMode: z.enum(CALENDAR_PRIVACY_MODES).optional(),
  })
  .strict();

export const updateCareRelationshipSettingsSchema = z
  .object({
    customSessionPriceCents: z.number().int().min(0).max(500000).nullable().optional(),
    customSessionDurationMinutes: z.number().int().min(30).max(120).nullable().optional(),
    customCancellationNoticeHours: z.number().int().min(1).max(72).nullable().optional(),
    billingNotes: z.string().trim().max(240).nullable().optional(),
  })
  .strict();

export const updatePatientProfileSchema = z
  .object({
    preferredApproaches: z.array(z.string().trim().max(50)).max(8).optional(),
    mainGoals: z.array(z.string().trim().max(80)).max(10).optional(),
    shareMoodWithPsychologist: z.boolean().optional(),
    calendarPrivacyMode: z.enum(CALENDAR_PRIVACY_MODES).optional(),
    emergencyContactName: z.string().trim().max(100).optional(),
    emergencyContactPhone: z.string().trim().max(30).optional(),
    cpfForReceipts: z
      .string()
      .trim()
      .regex(/^\d{11}$/, 'Informe o CPF com exatamente 11 dígitos numéricos.')
      .optional(),
  })
  .strict();

export const SEARCH_SORT_OPTIONS = [
  'RELEVANCE',
  'PRICE_ASC',
  'PRICE_DESC',
  'WELCOME_FIRST',
] as const;
export type SearchSortOption = (typeof SEARCH_SORT_OPTIONS)[number];

export const SEARCH_PERIOD_OPTIONS = ['MORNING', 'AFTERNOON', 'EVENING'] as const;
export type SearchPeriodOption = (typeof SEARCH_PERIOD_OPTIONS)[number];

export const searchPsychologistsQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    specialty: z.string().trim().max(80).optional(),
    approach: z.string().trim().max(50).optional(),
    audience: z.string().trim().max(60).optional(),
    language: z.string().trim().max(40).optional(),
    city: z.string().trim().max(80).optional(),
    state: z.string().trim().max(2).optional(),
    modality: z.enum(SESSION_MODALITIES).optional(),
    dayOfWeek: z.coerce.number().int().min(0).max(6).optional(),
    period: z.enum(SEARCH_PERIOD_OPTIONS).optional(),
    maxPriceCents: z.coerce.number().int().min(0).max(500000).optional(),
    offersWelcomeSession: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    sort: z.enum(SEARCH_SORT_OPTIONS).default('RELEVANCE'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(30).default(12),
  })
  .strict();

export const verifyCrpSchema = z
  .object({
    status: z.enum(['VERIFIED', 'REJECTED']),
    notes: z.string().trim().max(500).optional(),
  })
  .strict();

export const setDirectoryListingSchema = z
  .object({
    isDirectoryListed: z.boolean(),
  })
  .strict();

export const redeemInviteSchema = z
  .object({
    inviteCode: z.string().trim().min(4).max(64),
  })
  .strict();

export type UpdatePsychologistProfileInput = z.infer<typeof updatePsychologistProfileSchema>;
export type UpdateCareRelationshipSettingsInput = z.infer<
  typeof updateCareRelationshipSettingsSchema
>;
export type UpdatePatientProfileInput = z.infer<typeof updatePatientProfileSchema>;
export type SearchPsychologistsQuery = z.infer<typeof searchPsychologistsQuerySchema>;
export type VerifyCrpInput = z.infer<typeof verifyCrpSchema>;
export type SetDirectoryListingInput = z.infer<typeof setDirectoryListingSchema>;
