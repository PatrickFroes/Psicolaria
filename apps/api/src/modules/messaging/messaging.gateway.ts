import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { sendMessageSchema } from '@psicolaria/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { MessagingService } from './messaging.service';

@WebSocketGateway({
  namespace: '/ws/chat',
  cors: {
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => {
      const allowed = Array.from(
        new Set(
          [
            ...(
              process.env.CORS_ORIGINS ||
              'http://localhost:3000,http://127.0.0.1:3000,http://localhost:8081'
            ).split(','),
            process.env.WEB_URL || '',
          ]
            .map((o) => o.trim().replace(/\/+$/, ''))
            .filter(Boolean),
        ),
      );
      const normalized = origin?.replace(/\/+$/, '');
      if (!normalized || allowed.includes(normalized)) {
        cb(null, true);
        return;
      }
      cb(new Error('Origem WebSocket bloqueada.'));
    },
    credentials: true,
  },
})
export class MessagingGateway implements OnGatewayConnection {
  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly messagingService: MessagingService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token =
        (client.handshake.auth?.token as string | undefined) ||
        (client.handshake.headers.authorization?.replace('Bearer ', '') as string | undefined);

      if (!token) {
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync<AuthenticatedUser>(token, {
        secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      });

      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          role: true,
          isActive: true,
          deletedAt: true,
          psychologistProfile: { select: { id: true } },
          patientProfile: { select: { id: true } },
        },
      });

      if (!user || !user.isActive || user.deletedAt) {
        client.disconnect(true);
        return;
      }

      client.data.user = {
        sub: user.id,
        email: user.email,
        role: user.role,
        psychologistProfileId: user.psychologistProfile?.id ?? null,
        patientProfileId: user.patientProfile?.id ?? null,
      } satisfies AuthenticatedUser;
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('join_conversation')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string },
  ) {
    const user = client.data.user as AuthenticatedUser | undefined;
    if (!user || !data?.conversationId) return { ok: false };

    try {
      await this.messagingService.assertConversationAccess(user, data.conversationId);
      await client.join(`conv:${data.conversationId}`);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Acesso negado.' };
    }
  }

  @SubscribeMessage('send_message')
  async handleSend(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { conversationId: string; content: string },
  ) {
    const user = client.data.user as AuthenticatedUser | undefined;
    if (!user || !data?.conversationId) return { ok: false };

    const parsed = sendMessageSchema.safeParse({ content: data.content });
    if (!parsed.success) return { ok: false, error: 'Mensagem inválida.' };

    try {
      const msg = await this.messagingService.sendMessage(user, data.conversationId, parsed.data);
      this.server.to(`conv:${data.conversationId}`).emit('new_message', msg);
      return { ok: true, message: msg };
    } catch {
      return { ok: false, error: 'Falha ao enviar mensagem.' };
    }
  }

  emitNewMessage(conversationId: string, payload: unknown): void {
    this.server?.to(`conv:${conversationId}`).emit('new_message', payload);
  }
}
