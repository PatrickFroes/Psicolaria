import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  AddTaskFeedbackInput,
  addTaskFeedbackSchema,
  CreateAftercareTaskEntryInput,
  createAftercareTaskEntrySchema,
  CreateAftercareTaskInput,
  createAftercareTaskSchema,
  CreateMoodEntryInput,
  createMoodEntrySchema,
  CreatePreSessionCheckInInput,
  createPreSessionCheckInSchema,
  CreateRecommendationInput,
  createRecommendationSchema,
  InteractRecommendationInput,
  interactRecommendationSchema,
  UpdateAftercareTaskProgressInput,
  updateAftercareTaskProgressSchema,
  UpsertCrisisPlanInput,
  upsertCrisisPlanSchema,
} from '@psicolaria/shared';
import { Request } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AftercareService } from './aftercare.service';

@Controller('aftercare')
export class AftercareController {
  constructor(private readonly aftercareService: AftercareService) {}

  @Roles(UserRole.PSYCHOLOGIST)
  @Post('tasks')
  createTask(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAftercareTaskSchema)) body: CreateAftercareTaskInput,
    @Req() req: Request,
  ) {
    return this.aftercareService.createTask(user, body, req.ip);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('tasks')
  listTasks(
    @CurrentUser() user: AuthenticatedUser,
    @Query('patientId') patientId?: string,
  ) {
    return this.aftercareService.listTasks(user, patientId);
  }

  @Roles(UserRole.PATIENT)
  @Patch('tasks/:id/progress')
  updateTaskProgress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAftercareTaskProgressSchema))
    body: UpdateAftercareTaskProgressInput,
    @Req() req: Request,
  ) {
    return this.aftercareService.updateTaskProgress(user, id, body, req.ip);
  }

  @Roles(UserRole.PATIENT)
  @Post('tasks/:id/entries')
  addTaskEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createAftercareTaskEntrySchema))
    body: CreateAftercareTaskEntryInput,
    @Req() req: Request,
  ) {
    return this.aftercareService.addTaskEntry(user, id, body, req.ip);
  }

  @Roles(UserRole.PATIENT)
  @Delete('tasks/:id/entries/:entryId')
  deleteTaskEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('entryId') entryId: string,
    @Req() req: Request,
  ) {
    return this.aftercareService.deleteTaskEntry(user, id, entryId, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('pre-session-brief/:patientId')
  getPreSessionBrief(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId') patientId: string,
  ) {
    return this.aftercareService.getPreSessionBrief(user, patientId);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Patch('tasks/:id/feedback')
  addTaskFeedback(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(addTaskFeedbackSchema)) body: AddTaskFeedbackInput,
    @Req() req: Request,
  ) {
    return this.aftercareService.addTaskFeedback(user, id, body, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Delete('tasks/:id')
  deleteTask(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.aftercareService.deleteTask(user, id, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Post('recommendations')
  createRecommendation(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createRecommendationSchema)) body: CreateRecommendationInput,
  ) {
    return this.aftercareService.createRecommendation(user, body);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('recommendations')
  listRecommendations(
    @CurrentUser() user: AuthenticatedUser,
    @Query('patientId') patientId?: string,
  ) {
    return this.aftercareService.listRecommendations(user, patientId);
  }

  @Roles(UserRole.PATIENT)
  @Patch('recommendations/:id/interact')
  interactRecommendation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(interactRecommendationSchema))
    body: InteractRecommendationInput,
    @Req() req: Request,
  ) {
    return this.aftercareService.interactRecommendation(user, id, body, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('templates')
  listTemplates(@CurrentUser() user: AuthenticatedUser) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.aftercareService.listTemplates(user.psychologistProfileId);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Delete('templates/:id')
  deleteTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.aftercareService.deleteTemplate(user.psychologistProfileId, id);
  }

  @Roles(UserRole.PATIENT)
  @Post('mood')
  createMoodEntry(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createMoodEntrySchema)) body: CreateMoodEntryInput,
  ) {
    return this.aftercareService.createMoodEntry(user, body);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('mood')
  listMoodEntries(
    @CurrentUser() user: AuthenticatedUser,
    @Query('patientId') patientId?: string,
  ) {
    return this.aftercareService.listMoodEntries(user, patientId);
  }

  @Roles(UserRole.PATIENT)
  @Post('pre-session-checkin')
  createPreSessionCheckIn(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPreSessionCheckInSchema)) body: CreatePreSessionCheckInInput,
  ) {
    return this.aftercareService.createPreSessionCheckIn(user, body);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Put('crisis-plan')
  upsertCrisisPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertCrisisPlanSchema)) body: UpsertCrisisPlanInput,
  ) {
    return this.aftercareService.upsertCrisisPlan(user, body);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('crisis-plan')
  getCrisisPlan(
    @CurrentUser() user: AuthenticatedUser,
    @Query('patientId') patientId?: string,
  ) {
    return this.aftercareService.getMyCrisisPlans(user, patientId);
  }
}
