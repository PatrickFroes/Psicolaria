import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * Criptografia em nível de aplicação (AES-256-GCM) para dados sensíveis (LGPD Art. 5º, II):
 * - Tokens OAuth do Google
 * - Notas privadas clínicas (CFP)
 * - Respostas de anamnese, fichas de Aftercare e conteúdo de mensagens do chat
 * - CPF utilizado em recibos/contratos
 *
 * Formato do ciphertext: `<keyVersion>:<ivHex>:<authTagHex>:<ciphertextHex>`
 */
@Injectable()
export class EncryptionService {
  private readonly key: Buffer;
  private readonly keyVersion: string;

  constructor(private readonly configService: ConfigService) {
    const hexKey = this.configService.get<string>('DATA_ENCRYPTION_KEY') ?? '';
    if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) {
      throw new Error(
        'DATA_ENCRYPTION_KEY deve ser configurada com exatamente 64 caracteres hexadecimais (32 bytes).',
      );
    }
    this.key = Buffer.from(hexKey, 'hex');
    this.keyVersion = this.configService.get<string>('DATA_ENCRYPTION_KEY_VERSION') || 'v1';
  }

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${this.keyVersion}:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decrypt(payload: string): string {
    const parts = payload.split(':');
    if (parts.length !== 4) {
      throw new InternalServerErrorException('Formato de dado criptografado inválido.');
    }
    const [, ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  encryptNullable(value: string | null | undefined): string | null {
    if (value === null || value === undefined || value === '') return null;
    return this.encrypt(value);
  }

  decryptNullable(value: string | null | undefined): string | null {
    if (!value) return null;
    return this.decrypt(value);
  }

  hashSha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  hashIp(ip: string | undefined): string | null {
    if (!ip) return null;
    return this.hashSha256(`ip:${this.keyVersion}:${ip}`).slice(0, 32);
  }

  generateSecureToken(bytes = 48): string {
    return crypto.randomBytes(bytes).toString('base64url');
  }

  createPkceChallenge(verifier: string): string {
    return crypto.createHash('sha256').update(verifier).digest('base64url');
  }
}
