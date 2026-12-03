import { z } from 'zod';

export const startConversationSchema = z
  .object({
    psychologistId: z.string().uuid(),
    initialMessage: z.string().trim().min(1, 'Digite uma mensagem.').max(2000),
  })
  .strict();

export const sendMessageSchema = z
  .object({
    content: z.string().trim().min(1, 'A mensagem não pode estar vazia.').max(2000),
  })
  .strict();

export type StartConversationInput = z.infer<typeof startConversationSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
