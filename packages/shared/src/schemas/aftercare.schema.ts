import { z } from 'zod';
import {
  AFTERCARE_TASK_CATEGORIES,
  AFTERCARE_TASK_STATUSES,
  RECOMMENDATION_STATUSES,
  RECOMMENDATION_TYPES,
  WORKSHEET_TYPES,
} from '../enums';

export const AFTERCARE_BLOCK_TYPES = [
  'OPEN_TEXT',
  'SHORT_TEXT',
  'SCALE',
  'SINGLE_CHOICE',
  'MULTI_CHOICE',
  'CHECKLIST',
  'BREATHING_TIMER',
  'MEDIA_LINK',
] as const;
export type AftercareBlockType = (typeof AFTERCARE_BLOCK_TYPES)[number];

export const aftercareBlockSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    type: z.enum(AFTERCARE_BLOCK_TYPES),
    label: z.string().trim().min(1, 'Defina o título/pergunta do bloco.').max(220),
    helperText: z.string().trim().max(400).optional(),
    placeholder: z.string().trim().max(200).optional(),
    // SCALE config
    min: z.number().int().min(0).max(10).optional(),
    max: z.number().int().min(2).max(100).optional(),
    minLabel: z.string().trim().max(60).optional(),
    maxLabel: z.string().trim().max(60).optional(),
    // SINGLE_CHOICE / MULTI_CHOICE / CHECKLIST config
    options: z.array(z.string().trim().min(1).max(160)).max(20).optional(),
    // BREATHING_TIMER config
    inhaleSeconds: z.number().int().min(1).max(15).optional(),
    holdSeconds: z.number().int().min(0).max(15).optional(),
    exhaleSeconds: z.number().int().min(1).max(20).optional(),
    cycles: z.number().int().min(1).max(20).optional(),
    // MEDIA_LINK config
    url: z.string().trim().url('Informe uma URL válida.').max(500).optional(),
  })
  .strict();

export type AftercareBlock = z.infer<typeof aftercareBlockSchema>;

export const createAftercareTaskSchema = z
  .object({
    patientId: z.string().uuid(),
    sessionId: z.string().uuid().optional(),
    title: z.string().trim().min(2, 'Informe um título para a atividade.').max(160),
    description: z.string().trim().min(2, 'Escreva uma orientação para o paciente.').max(2500),
    category: z.enum(AFTERCARE_TASK_CATEGORIES).default('REFLECTION'),
    customCategoryLabel: z.string().trim().max(60).optional(),
    worksheetType: z.enum(WORKSHEET_TYPES).optional(),
    dueDate: z.string().datetime().optional(),
    releaseAt: z.string().datetime().optional(),
    pathwayName: z.string().trim().max(120).optional(),
    frequencyLabel: z.string().trim().max(120).optional(),
    resourceUrl: z.string().trim().url('Informe uma URL válida.').max(500).optional(),
    checklistItems: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
    customBlocks: z.array(aftercareBlockSchema).max(25).optional(),
    allowMultipleEntries: z.boolean().optional(),
    saveAsTemplate: z.boolean().optional(),
  })
  .strict();

export const blockResponseValueSchema = z.union([
  z.string().max(3000),
  z.number(),
  z.array(z.string().max(200)).max(25),
  z.array(z.number().int().min(0).max(30)).max(25),
]);

export const createAftercareTaskEntrySchema = z
  .object({
    entryDate: z.string().datetime().optional(),
    responses: z.record(z.string().max(80), blockResponseValueSchema).default({}),
    reflection: z.string().trim().max(3000).optional(),
    difficultyRating: z.number().int().min(1).max(5).optional(),
  })
  .strict();

export const updateAftercareTaskProgressSchema = z
  .object({
    status: z.enum(AFTERCARE_TASK_STATUSES),
    patientReflection: z.string().trim().max(3000).optional(),
    worksheetResponses: z.record(z.string().max(80), blockResponseValueSchema).optional(),
    checklistCompleted: z.array(z.number().int().min(0).max(25)).max(25).optional(),
    difficultyRating: z.number().int().min(1).max(5).optional(),
  })
  .strict();

export const addTaskFeedbackSchema = z
  .object({
    feedback: z.string().trim().min(2, 'Escreva um retorno com pelo menos 2 caracteres.').max(2000),
  })
  .strict();

export const createRecommendationSchema = z
  .object({
    patientId: z.string().uuid(),
    title: z.string().trim().min(2).max(160),
    type: z.enum(RECOMMENDATION_TYPES).default('TOOL'),
    customTypeLabel: z.string().trim().max(60).optional(),
    description: z.string().trim().max(1500).optional(),
    url: z.string().trim().url('Informe uma URL válida.').max(500).optional(),
    saveAsTemplate: z.boolean().optional(),
  })
  .strict();

export const interactRecommendationSchema = z
  .object({
    status: z.enum(RECOMMENDATION_STATUSES).optional(),
    isFavorite: z.boolean().optional(),
    patientNote: z.string().trim().max(2000).optional(),
  })
  .strict();

export const createMoodEntrySchema = z
  .object({
    moodScore: z.number().int().min(1).max(5),
    anxietyScore: z.number().int().min(1).max(5).optional(),
    energyScore: z.number().int().min(1).max(5).optional(),
    note: z.string().trim().max(1500).optional(),
    tags: z.array(z.string().trim().max(40)).max(8).optional(),
    sharedWithPsychologist: z.boolean().default(true),
  })
  .strict();

export const createPreSessionCheckInSchema = z
  .object({
    sessionId: z.string().uuid(),
    moodScore: z.number().int().min(1).max(5),
    topTopics: z.string().trim().min(2).max(1500),
    highlightOfWeek: z.string().trim().max(1000).optional(),
  })
  .strict();

export const upsertCrisisPlanSchema = z
  .object({
    patientId: z.string().uuid(),
    warningSigns: z.string().trim().max(1000).optional(),
    copingStrategies: z.string().trim().min(5).max(2000),
    trustedContacts: z.string().trim().max(1000).optional(),
  })
  .strict();

export type CreateAftercareTaskInput = z.infer<typeof createAftercareTaskSchema>;
export type CreateAftercareTaskEntryInput = z.infer<typeof createAftercareTaskEntrySchema>;
export type UpdateAftercareTaskProgressInput = z.infer<typeof updateAftercareTaskProgressSchema>;
export type AddTaskFeedbackInput = z.infer<typeof addTaskFeedbackSchema>;
export type CreateRecommendationInput = z.infer<typeof createRecommendationSchema>;
export type InteractRecommendationInput = z.infer<typeof interactRecommendationSchema>;
export type CreateMoodEntryInput = z.infer<typeof createMoodEntrySchema>;
export type CreatePreSessionCheckInInput = z.infer<typeof createPreSessionCheckInSchema>;
export type UpsertCrisisPlanInput = z.infer<typeof upsertCrisisPlanSchema>;
