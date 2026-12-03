import { z } from 'zod';
import { TAX_REGIMES } from '../enums';
import { aftercareBlockSchema, blockResponseValueSchema } from './aftercare.schema';

export const upsertTherapeuticContractSchema = z
  .object({
    patientId: z.string().uuid(),
    title: z.string().trim().min(3).max(160).default('Contrato Terapêutico Psicolaria'),
    termsBody: z.string().trim().min(30).max(8000),
    sessionFeeCents: z.number().int().min(0).max(500000).optional(),
    cancellationNoticeHours: z.number().int().min(1).max(72).optional(),
  })
  .strict();

export const acceptTherapeuticContractSchema = z
  .object({
    accepted: z.literal(true),
  })
  .strict();

export const upsertIntakeTemplateSchema = z
  .object({
    intakeEnabled: z.boolean(),
    intakeTitle: z.string().trim().max(160).optional(),
    intakeIntroText: z.string().trim().max(1500).optional(),
    intakeBlocks: z.array(aftercareBlockSchema).max(25).default([]),
  })
  .strict();

export const submitIntakeFormSchema = z
  .object({
    psychologistId: z.string().uuid(),
    mainReason: z.string().trim().min(2).max(2000).optional(),
    previousTherapy: z.string().trim().max(1000).optional(),
    currentMedications: z.string().trim().max(1000).optional(),
    sleepAndRoutine: z.string().trim().max(1000).optional(),
    expectations: z.string().trim().max(1500).optional(),
    customResponses: z.record(z.string().max(80), blockResponseValueSchema).optional(),
  })
  .strict()
  .refine(
    (v) =>
      Boolean(v.mainReason?.trim()) ||
      Boolean(v.customResponses && Object.keys(v.customResponses).length > 0),
    { message: 'Preencha ao menos uma resposta no questionário de acolhimento.' },
  );

export const upsertClinicalNoteSchema = z
  .object({
    sessionId: z.string().uuid(),
    subjective: z.string().trim().min(2).max(5000),
    interventions: z.string().trim().max(5000).optional(),
    nextSteps: z.string().trim().max(3000).optional(),
  })
  .strict();

export const generateReceiptSchema = z
  .object({
    sessionId: z.string().uuid(),
    payerName: z.string().trim().min(2).max(120).optional(),
    payerCpf: z
      .string()
      .trim()
      .regex(/^\d{11}$/, 'Informe o CPF do pagador com 11 dígitos.')
      .or(z.literal(''))
      .optional(),
    taxRegime: z.enum(TAX_REGIMES).optional(),
    serviceDescription: z.string().trim().min(3).max(400).optional(),
    amountCents: z.number().int().min(0).max(500000).optional(),
    footerNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export type UpsertTherapeuticContractInput = z.infer<typeof upsertTherapeuticContractSchema>;
export type UpsertIntakeTemplateInput = z.infer<typeof upsertIntakeTemplateSchema>;
export type SubmitIntakeFormInput = z.infer<typeof submitIntakeFormSchema>;
export type UpsertClinicalNoteInput = z.infer<typeof upsertClinicalNoteSchema>;
export type GenerateReceiptInput = z.infer<typeof generateReceiptSchema>;
