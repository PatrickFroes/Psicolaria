import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import {
  SendMessageInput,
  sendMessageSchema,
  StartConversationInput,
  startConversationSchema,
} from '@psicolaria/shared';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { MessagingService } from './messaging.service';
import { MessagingGateway } from './messaging.gateway';

@Controller('messaging')
export class MessagingController {
  constructor(
    private readonly messagingService: MessagingService,
    private readonly gateway: MessagingGateway,
  ) {}

  @Roles(UserRole.PATIENT)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('conversations')
  async startConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(startConversationSchema)) body: StartConversationInput,
  ) {
    const result = await this.messagingService.startConversation(user, body);
    this.gateway.emitNewMessage(result.conversationId, result.message);
    return result;
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('conversations')
  listConversations(@CurrentUser() user: AuthenticatedUser) {
    return this.messagingService.listConversations(user);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('conversations/:id/messages')
  getMessages(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.messagingService.getMessages(user, id);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Post('conversations/:id/messages')
  async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: SendMessageInput,
  ) {
    const msg = await this.messagingService.sendMessage(user, id, body);
    this.gateway.emitNewMessage(id, msg);
    return msg;
  }
}
