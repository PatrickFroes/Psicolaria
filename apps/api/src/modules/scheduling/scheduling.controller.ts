import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { SessionType, UserRole } from '@prisma/client';
import {
  CreatePsychologistSessionInput,
  createPsychologistSessionSchema,
  CreateScheduleBlockInput,
  createScheduleBlockSchema,
  CreateSessionInput,
  createSessionSchema,
  JoinWaitlistInput,
  joinWaitlistSchema,
  SetAvailabilityInput,
  setAvailabilitySchema,
  UpdateSessionStatusInput,
  updateSessionStatusSchema,
} from '@psicolaria/shared';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { SchedulingService } from './scheduling.service';

@Controller('scheduling')
export class SchedulingController {
  constructor(private readonly schedulingService: SchedulingService) {}

  @Roles(UserRole.PSYCHOLOGIST)
  @Put('availability')
  setAvailability(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(setAvailabilitySchema)) body: SetAvailabilityInput,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.schedulingService.setAvailability(
      user.sub,
      user.psychologistProfileId,
      body,
      req.ip,
    );
  }

  @Public()
  @Get('psychologists/:psychologistId/available-slots')
  getAvailableSlots(
    @Param('psychologistId') psychologistId: string,
    @Query('date') date: string,
    @Query('sessionType') sessionType?: SessionType,
    @Query('durationMinutes') durationMinutes?: string,
  ) {
    const parsedDuration =
      durationMinutes && /^\d+$/.test(durationMinutes) ? Number(durationMinutes) : undefined;
    return this.schedulingService.getAvailableSlots(
      psychologistId,
      date,
      sessionType === SessionType.WELCOME_15MIN ? SessionType.WELCOME_15MIN : SessionType.REGULAR,
      parsedDuration,
    );
  }

  @Roles(UserRole.PATIENT)
  @Post('sessions')
  createSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSessionSchema)) body: CreateSessionInput,
    @Req() req: Request,
  ) {
    return this.schedulingService.createSession(user, body, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Post('psychologist/sessions')
  createPsychologistSession(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPsychologistSessionSchema)) body: CreatePsychologistSessionInput,
    @Req() req: Request,
  ) {
    return this.schedulingService.createSessionByPsychologist(user, body, req.ip);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('sessions')
  listMySessions(@CurrentUser() user: AuthenticatedUser) {
    return this.schedulingService.listMySessions(user);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Patch('sessions/:id/status')
  updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSessionStatusSchema)) body: UpdateSessionStatusInput,
    @Req() req: Request,
  ) {
    return this.schedulingService.updateSessionStatus(user, id, body, req.ip);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('sessions/:id/ics')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="sessao-psicolaria.ics"')
  downloadIcs(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.schedulingService.downloadSessionIcs(user, id);
  }

  @Roles(UserRole.PATIENT)
  @Post('waitlist')
  joinWaitlist(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(joinWaitlistSchema)) body: JoinWaitlistInput,
  ) {
    return this.schedulingService.joinWaitlist(user, body);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('waitlist')
  getWaitlist(@CurrentUser() user: AuthenticatedUser) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.schedulingService.getPsychologistWaitlist(user.psychologistProfileId);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('blocks')
  listMyBlocks(@CurrentUser() user: AuthenticatedUser) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.schedulingService.listScheduleBlocks(user.psychologistProfileId);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Post('blocks')
  createBlock(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createScheduleBlockSchema)) body: CreateScheduleBlockInput,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.schedulingService.createScheduleBlock(
      user.sub,
      user.psychologistProfileId,
      body,
      req.ip,
    );
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Delete('blocks/:id')
  deleteBlock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.schedulingService.deleteScheduleBlock(
      user.sub,
      user.psychologistProfileId,
      id,
      req.ip,
    );
  }
}
