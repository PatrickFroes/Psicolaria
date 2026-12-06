import { z } from 'zod';
import {
  PAYMENT_TRACKING_STATUSES,
  SESSION_MODALITIES,
  SESSION_STATUSES,
  SESSION_TYPES,
} from '../enums';

export const availabilitySlotSchema = z
  .object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use o formato HH:MM.'),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use o formato HH:MM.'),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine((slot) => slot.startTime < slot.endTime, {
    message: 'O horário inicial deve ser anterior ao horário final.',
  });

export const setAvailabilitySchema = z
  .object({
    slots: z.array(availabilitySlotSchema).max(50),
  })
  .strict();

export const createSessionSchema = z
  .object({
    psychologistId: z.string().uuid('ID do psicólogo inválido.'),
    startsAt: z.string().datetime('Informe data/hora ISO válida.'),
    modality: z.enum(SESSION_MODALITIES).default('ONLINE'),
    sessionType: z.enum(SESSION_TYPES).default('REGULAR'),
    recurringWeeks: z.number().int().min(1).max(12).default(1),
    patientNotesForBooking: z.string().trim().max(400).optional(),
  })
  .strict();

export const createPsychologistSessionSchema = z
  .object({
    patientId: z.string().uuid('ID do paciente inválido.'),
    startsAt: z.string().datetime('Informe data/hora ISO válida.'),
    modality: z.enum(SESSION_MODALITIES).default('ONLINE'),
    sessionType: z.enum(SESSION_TYPES).default('REGULAR'),
    recurringWeeks: z.number().int().min(1).max(12).default(1),
    googleMeetUrl: z
      .string()
      .trim()
      .url('Informe um link de videochamada válido.')
      .max(400)
      .refine((v) => v.startsWith('https://'), 'O link da sala deve começar com https://')
      .or(z.literal(''))
      .optional(),
  })
  .strict();

export const updateSessionStatusSchema = z
  .object({
    status: z.enum(SESSION_STATUSES),
    cancellationReason: z.string().trim().max(300).optional(),
    paymentTrackingStatus: z.enum(PAYMENT_TRACKING_STATUSES).optional(),
    googleMeetUrl: z
      .string()
      .trim()
      .url('Informe um link de videochamada válido.')
      .max(400)
      .refine((v) => v.startsWith('https://'), 'O link da sala deve começar com https://')
      .or(z.literal(''))
      .optional(),
  })
  .strict();

export const joinWaitlistSchema = z
  .object({
    psychologistId: z.string().uuid(),
    preferredDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    preferredPeriod: z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'ANY']).default('ANY'),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const createScheduleBlockSchema = z
  .object({
    startsAt: z.string().datetime('Informe data/hora inicial ISO válida.'),
    endsAt: z.string().datetime('Informe data/hora final ISO válida.'),
    reason: z.string().trim().max(120, 'Motivo muito longo (máx. 120 caracteres).').optional(),
  })
  .strict()
  .refine((block) => new Date(block.startsAt) < new Date(block.endsAt), {
    message: 'O horário inicial do bloqueio deve ser anterior ao horário final.',
  });

export type SetAvailabilityInput = z.infer<typeof setAvailabilitySchema>;
export type CreateSessionInput = z.infer<typeof createSessionSchema>;
export type CreatePsychologistSessionInput = z.infer<typeof createPsychologistSessionSchema>;
export type UpdateSessionStatusInput = z.infer<typeof updateSessionStatusSchema>;
export type JoinWaitlistInput = z.infer<typeof joinWaitlistSchema>;
export type CreateScheduleBlockInput = z.infer<typeof createScheduleBlockSchema>;
