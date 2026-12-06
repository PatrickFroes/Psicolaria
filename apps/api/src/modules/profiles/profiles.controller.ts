import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import {
  redeemInviteSchema,
  SearchPsychologistsQuery,
  searchPsychologistsQuerySchema,
  SetDirectoryListingInput,
  setDirectoryListingSchema,
  UpdateCareRelationshipSettingsInput,
  updateCareRelationshipSettingsSchema,
  UpdatePatientProfileInput,
  updatePatientProfileSchema,
  UpdatePsychologistProfileInput,
  updatePsychologistProfileSchema,
  VerifyCrpInput,
  verifyCrpSchema,
} from '@psicolaria/shared';
import { Request, Response } from 'express';
import { AuthenticatedUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { resolveSafeMediaPath } from './media-upload.util';
import { ProfilesService } from './profiles.service';

@Controller('profiles')
export class ProfilesController {
  constructor(private readonly profilesService: ProfilesService) {}

  @Public()
  @Get('catalog')
  getCatalog() {
    return this.profilesService.getCatalog();
  }

  @Public()
  @Get('psychologists')
  searchPsychologists(
    @Query(new ZodValidationPipe(searchPsychologistsQuerySchema))
    query: SearchPsychologistsQuery,
  ) {
    return this.profilesService.searchPsychologists(query);
  }

  @Public()
  @Get('psychologists/:idOrSlug')
  getPublicPsychologist(@Param('idOrSlug') idOrSlug: string) {
    return this.profilesService.getPublicPsychologist(idOrSlug);
  }

  @Public()
  @Get('media/:kind/:filename')
  async servePublicMedia(
    @Param('kind') kind: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const dbAsset = await this.profilesService.getStoredMediaAsset(kind, filename);
    if (dbAsset) {
      res.setHeader('Content-Type', dbAsset.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(Buffer.from(dbAsset.data));
      return;
    }

    const { fullPath, mimeType } = resolveSafeMediaPath(kind, filename);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(fullPath);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('psychologist/me/avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  uploadAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    if (!file?.buffer) throw new BadRequestException('Envie um arquivo de imagem (JPG, PNG ou WebP, máx. 2 MB).');
    const baseUrl = (
      process.env.RENDER_EXTERNAL_URL ||
      process.env.PUBLIC_API_URL ||
      `${req.protocol}://${req.get('host')}`
    ).replace(/\/+$/, '');
    return this.profilesService.uploadPsychologistAvatar(
      user.sub,
      user.psychologistProfileId,
      file.buffer,
      baseUrl,
      req.ip,
    );
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('psychologist/me/intro-video')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 40 * 1024 * 1024 },
    }),
  )
  uploadIntroVideo(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    if (!file?.buffer) throw new BadRequestException('Envie um arquivo de vídeo (MP4 ou WebM).');
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    return this.profilesService.uploadPsychologistIntroVideo(
      user.sub,
      user.psychologistProfileId,
      file.buffer,
      baseUrl,
      req.ip,
    );
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('psychologist/me')
  getMyPsychologistProfile(@CurrentUser() user: AuthenticatedUser) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.getMyPsychologistProfile(user.psychologistProfileId);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Patch('psychologist/me')
  updateMyPsychologistProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updatePsychologistProfileSchema))
    body: UpdatePsychologistProfileInput,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.updateMyPsychologistProfile(
      user.sub,
      user.psychologistProfileId,
      body,
      req.ip,
    );
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Get('psychologist/patients')
  getMyPatients(@CurrentUser() user: AuthenticatedUser) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.getMyPatients(user.psychologistProfileId);
  }

  @Roles(UserRole.PSYCHOLOGIST)
  @Patch('psychologist/patients/:patientId/care-settings')
  updatePatientCareSettings(
    @CurrentUser() user: AuthenticatedUser,
    @Param('patientId') patientId: string,
    @Body(new ZodValidationPipe(updateCareRelationshipSettingsSchema))
    body: UpdateCareRelationshipSettingsInput,
    @Req() req: Request,
  ) {
    if (!user.psychologistProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.updatePatientCareSettings(
      user.sub,
      user.psychologistProfileId,
      patientId,
      body,
      req.ip,
    );
  }

  @Roles(UserRole.PATIENT)
  @Get('patient/me')
  getMyPatientProfile(@CurrentUser() user: AuthenticatedUser) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.getMyPatientProfile(user.patientProfileId);
  }

  @Roles(UserRole.PATIENT)
  @Patch('patient/me')
  updateMyPatientProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updatePatientProfileSchema)) body: UpdatePatientProfileInput,
    @Req() req: Request,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.updateMyPatientProfile(
      user.sub,
      user.patientProfileId,
      body,
      req.ip,
    );
  }

  @Roles(UserRole.PATIENT)
  @Get('patient/psychologists')
  getMyPsychologists(@CurrentUser() user: AuthenticatedUser) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.getMyPsychologists(user.patientProfileId);
  }

  @Roles(UserRole.PATIENT)
  @Get('patient/favorites')
  listFavorites(@CurrentUser() user: AuthenticatedUser) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.listPatientFavorites(user.patientProfileId);
  }

  @Roles(UserRole.PATIENT)
  @Post('patient/favorites/:psychologistId')
  addFavorite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('psychologistId') psychologistId: string,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.addPatientFavorite(user.patientProfileId, psychologistId);
  }

  @Roles(UserRole.PATIENT)
  @Delete('patient/favorites/:psychologistId')
  removeFavorite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('psychologistId') psychologistId: string,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.removePatientFavorite(user.patientProfileId, psychologistId);
  }

  @Roles(UserRole.PATIENT)
  @Post('patient/redeem-invite')
  redeemInvite(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(redeemInviteSchema)) body: { inviteCode: string },
    @Req() req: Request,
  ) {
    if (!user.patientProfileId) throw new ForbiddenException('Perfil ausente.');
    return this.profilesService.redeemPsychologistInvite(
      user.sub,
      user.patientProfileId,
      body.inviteCode,
      req.ip,
    );
  }

  @Roles(UserRole.ADMIN)
  @Get('admin/crp-queue')
  getCrpQueue() {
    return this.profilesService.getCrpVerificationQueue();
  }

  @Roles(UserRole.ADMIN)
  @Patch('admin/crp/:psychologistId')
  reviewCrp(
    @CurrentUser() user: AuthenticatedUser,
    @Param('psychologistId') psychologistId: string,
    @Body(new ZodValidationPipe(verifyCrpSchema)) body: VerifyCrpInput,
    @Req() req: Request,
  ) {
    return this.profilesService.reviewCrp(user.sub, psychologistId, body, req.ip);
  }

  @Roles(UserRole.ADMIN)
  @Patch('admin/psychologists/:psychologistId/directory')
  setDirectoryListing(
    @CurrentUser() user: AuthenticatedUser,
    @Param('psychologistId') psychologistId: string,
    @Body(new ZodValidationPipe(setDirectoryListingSchema)) body: SetDirectoryListingInput,
    @Req() req: Request,
  ) {
    return this.profilesService.setDirectoryListing(
      user.sub,
      psychologistId,
      body.isDirectoryListed,
      req.ip,
    );
  }

  @Roles(UserRole.ADMIN)
  @Get('admin/audit-logs')
  getAuditLogs(@Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : 50;
    const safeLimit = Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 50;
    return this.profilesService.getRecentAuditLogs(safeLimit);
  }
}
