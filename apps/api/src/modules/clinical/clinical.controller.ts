import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  acceptTherapeuticContractSchema,
  GenerateReceiptInput,
  generateReceiptSchema,
  SubmitIntakeFormInput,
  submitIntakeFormSchema,
  UpsertClinicalNoteInput,
  upsertClinicalNoteSchema,
  UpsertIntakeTemplateInput,
  upsertIntakeTemplateSchema,
  UpsertTherapeuticContractInput,
  upsertTherapeuticContractSchema,
} from '@psicolaria/shared';
import { Request, Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { ClinicalService } from './clinical.service';

@Controller('clinical')
export class ClinicalController {
  constructor(private readonly clinicalService: ClinicalService) {}

  @Roles(UserRole.PSYCHOLOGIST)
  @Post('contracts')
  createContract(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertTherapeuticContractSchema))
    body: UpsertTherapeuticContractInput,
    @Req() req: Request,
  ) {
    return this.clinicalService.createContract(user, body, req.ip);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('contracts')
  listContracts(
    @CurrentUser() user: AuthenticatedUser,
    @Query('patientId') patientId?: string,
  ) {
    return this.clinicalService.listContracts(user, patientId);
  }

  @Roles(UserRole.PATIENT)
  @Post('contracts/:id/accept')
  acceptContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(acceptTherapeuticContractSchema)) _body: { accepted: true },
    @Req() req: Request,
  ) {
    return this.clinicalService.acceptContract(user, id, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('intake-template/me')
  getMyIntakeTemplate(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicalService.getMyIntakeTemplate(user);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Put('intake-template/me')
  upsertMyIntakeTemplate(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertIntakeTemplateSchema)) body: UpsertIntakeTemplateInput,
    @Req() req: Request,
  ) {
    return this.clinicalService.upsertMyIntakeTemplate(user, body, req.ip);
  }

  @Roles(UserRole.PATIENT)
  @Get('intake/pending')
  listPatientIntakes(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicalService.listIntakeFormsForPatient(user);
  }

  @Roles(UserRole.PATIENT)
  @Post('intake')
  submitIntake(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(submitIntakeFormSchema)) body: SubmitIntakeFormInput,
    @Req() req: Request,
  ) {
    return this.clinicalService.submitIntakeForm(user, body, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('intake/:patientId')
  getIntakeForPsychologist(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId') patientId: string,
    @Req() req: Request,
  ) {
    return this.clinicalService.getIntakeFormForPsychologist(user, patientId, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Put('notes')
  upsertClinicalNote(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertClinicalNoteSchema)) body: UpsertClinicalNoteInput,
    @Req() req: Request,
  ) {
    return this.clinicalService.upsertClinicalNote(user, body, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('notes/session/:sessionId')
  getClinicalNoteBySession(
    @CurrentUser() user: AuthenticatedUser,
    @Param('sessionId') sessionId: string,
    @Req() req: Request,
  ) {
    return this.clinicalService.getClinicalNoteBySession(user, sessionId, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('notes/patient/:patientId')
  listClinicalNotesByPatient(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId') patientId: string,
    @Req() req: Request,
  ) {
    return this.clinicalService.listClinicalNotesByPatient(user, patientId, req.ip);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Post('receipts')
  generateReceipt(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(generateReceiptSchema)) body: GenerateReceiptInput,
    @Req() req: Request,
  ) {
    return this.clinicalService.generateFiscalReceipt(user, body, req.ip);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('receipts')
  listReceipts(@CurrentUser() user: AuthenticatedUser) {
    return this.clinicalService.listReceipts(user);
  }

  @Roles(UserRole.PATIENT, UserRole.PSYCHOLOGIST)
  @Get('receipts/:id/pdf')
  async downloadReceiptPdf(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const buffer = await this.clinicalService.generateReceiptPdfBuffer(user, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="recibo-psicolaria-${id.slice(0, 8)}.pdf"`);
    res.send(buffer);
  }
}
