import { BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export type MediaKind = 'avatars' | 'videos';

export interface ValidatedMediaFile {
  ext: 'jpg' | 'png' | 'webp' | 'mp4' | 'webm';
  mimeType: string;
}

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads', 'public');

/**
 * Valida o tipo REAL do arquivo pelos magic bytes (nunca confia apenas em extensão ou Content-Type).
 * Bloqueia SVG e arquivos executáveis/disfarçados (prevenção contra Stored XSS e upload malicioso).
 */
export function detectImageMagicBytes(buffer: Buffer): ValidatedMediaFile {
  if (buffer.length < 12) {
    throw new BadRequestException('Arquivo de imagem inválido ou corrompido.');
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mimeType: 'image/webp' };
  }

  throw new BadRequestException('Formato de imagem não suportado. Envie JPG, PNG ou WebP.');
}

export function detectVideoMagicBytes(buffer: Buffer): ValidatedMediaFile {
  if (buffer.length < 12) {
    throw new BadRequestException('Arquivo de vídeo inválido ou corrompido.');
  }
  // MP4 / MOV ISO Base Media File Format: "ftyp" nos bytes 4..7
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { ext: 'mp4', mimeType: 'video/mp4' };
  }
  // WebM / EBML: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return { ext: 'webm', mimeType: 'video/webm' };
  }

  throw new BadRequestException('Formato de vídeo não suportado. Envie MP4 ou WebM.');
}

export async function saveValidatedMediaFile(
  kind: MediaKind,
  buffer: Buffer,
  validated: ValidatedMediaFile,
): Promise<{ filename: string; publicPath: string }> {
  const targetDir = path.join(UPLOADS_ROOT, kind);
  await fs.promises.mkdir(targetDir, { recursive: true });

  const filename = `${crypto.randomUUID()}.${validated.ext}`;
  const fullPath = path.join(targetDir, filename);
  await fs.promises.writeFile(fullPath, buffer);

  return {
    filename,
    publicPath: `/api/v1/profiles/media/${kind}/${filename}`,
  };
}

export function resolveSafeMediaPath(kind: string, filename: string): {
  fullPath: string;
  mimeType: string;
} {
  if (kind !== 'avatars' && kind !== 'videos') {
    throw new BadRequestException('Categoria de mídia inválida.');
  }
  const match = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|webm)$/i.exec(
    filename,
  );
  if (!match) {
    throw new BadRequestException('Nome de arquivo inválido.');
  }

  const ext = match[1].toLowerCase();
  const mimeMap: Record<string, string> = {
    jpg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    mp4: 'video/mp4',
    webm: 'video/webm',
  };

  const fullPath = path.resolve(UPLOADS_ROOT, kind, filename);
  if (!fullPath.startsWith(UPLOADS_ROOT) || !fs.existsSync(fullPath)) {
    throw new BadRequestException('Arquivo de mídia não encontrado.');
  }

  return { fullPath, mimeType: mimeMap[ext] };
}
