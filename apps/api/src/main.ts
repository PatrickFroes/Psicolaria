import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  // Confia no proxy reverso HTTPS (Render / Railway / Cloudflare) para req.ip e cookies seguros
  const httpInstance = app.getHttpAdapter().getInstance();
  if (typeof httpInstance?.set === 'function') {
    httpInstance.set('trust proxy', 1);
  }

  app.setGlobalPrefix('api/v1');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  const allowedOrigins = Array.from(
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

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      // Permite clientes mobile/server sem header Origin ou origens explicitamente liberadas
      const normalized = origin?.replace(/\/+$/, '');
      if (!normalized || allowedOrigins.includes(normalized)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origem bloqueada pela política CORS da Psicolaria.'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  const port = Number(process.env.PORT || process.env.API_PORT || 3333);
  await app.listen(port, '0.0.0.0');
  Logger.log(
    `Psicolaria API rodando com segurança em http://0.0.0.0:${port}/api/v1 (local: http://localhost:${port}/api/v1)`,
    'Bootstrap',
  );
}

bootstrap();
