import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/**
 * Filtro global de exceções: garante que detalhes internos, stack traces,
 * erros SQL/Prisma ou PII nunca sejam expostos ao cliente nem gravados em log.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const payload =
        typeof body === 'string'
          ? { statusCode: status, message: body }
          : { statusCode: status, ...(body as Record<string, unknown>) };

      response.status(status).json({
        ...payload,
        timestamp: new Date().toISOString(),
        path: request.url.split('?')[0],
      });
      return;
    }

    this.logger.error(
      `Unhandled error on ${request.method} ${request.url.split('?')[0]}: ${
        exception instanceof Error ? exception.name : 'UnknownError'
      }`,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Erro interno ao processar a solicitação.',
      timestamp: new Date().toISOString(),
      path: request.url.split('?')[0],
    });
  }
}
