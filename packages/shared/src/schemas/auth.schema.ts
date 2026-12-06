import { z } from 'zod';

const strongPasswordSchema = z
  .string()
  .min(8, 'A senha deve ter pelo menos 8 caracteres.')
  .max(128, 'A senha deve ter no máximo 128 caracteres.')
  .regex(/[A-Z]/, 'A senha deve conter ao menos uma letra maiúscula.')
  .regex(/[a-z]/, 'A senha deve conter ao menos uma letra minúscula.')
  .regex(/[0-9]/, 'A senha deve conter ao menos um número.');

const birthDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de nascimento no formato AAAA-MM-DD.')
  .refine((val) => {
    const parsed = new Date(`${val}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) return false;
    const [year, month, day] = val.split('-').map(Number);
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      return false;
    }
    const now = new Date();
    const minDate = new Date('1900-01-01T00:00:00.000Z');
    const age = now.getUTCFullYear() - year - (now.getUTCMonth() + 1 < month || (now.getUTCMonth() + 1 === month && now.getUTCDate() < day) ? 1 : 0);
    return parsed >= minDate && parsed <= now && age >= 13;
  }, 'Data de nascimento inválida (idade mínima de 13 anos).');

export const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe seu nome completo.').max(120),
    email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(180),
    birthDate: birthDateSchema,
    password: strongPasswordSchema,
    role: z.enum(['PATIENT', 'PSYCHOLOGIST']),
    crpNumber: z
      .string()
      .trim()
      .regex(/^\d{2}\/\d{4,6}$/, 'Informe o CRP no formato XX/XXXXX (ex: 08/12345).')
      .optional(),
    acceptedTerms: z.literal(true, {
      errorMap: () => ({ message: 'É necessário aceitar os Termos de Uso e a Política de Privacidade (LGPD).' }),
    }),
    inviteCode: z.string().trim().min(4).max(64).optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
    password: z.string().min(1, 'Informe sua senha.').max(128),
  })
  .strict();

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string().min(16).max(512).optional(),
  })
  .strict();

export const completeGoogleOnboardingSchema = z
  .object({
    birthDate: birthDateSchema,
    role: z.enum(['PATIENT', 'PSYCHOLOGIST']),
    crpNumber: z
      .string()
      .trim()
      .regex(/^\d{2}\/\d{4,6}$/, 'Informe o CRP no formato XX/XXXXX.')
      .optional(),
    acceptedTerms: z.literal(true, {
      errorMap: () => ({ message: 'Aceite os Termos de Uso e Política de Privacidade.' }),
    }),
    inviteCode: z.string().trim().min(4).max(64).optional(),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe sua senha atual.').max(128).optional(),
    newPassword: strongPasswordSchema,
  })
  .strict();

export const adminResetPasswordSchema = z
  .object({
    email: z.string().trim().toLowerCase().email('Informe um e-mail válido.').max(180),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type CompleteGoogleOnboardingInput = z.infer<typeof completeGoogleOnboardingSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;
