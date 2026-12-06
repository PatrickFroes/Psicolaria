import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';

/**
 * Descobre automaticamente o IP LAN do computador quando rodando no celular físico via Expo Go!
 * Prioridade:
 * 1) EXPO_PUBLIC_API_URL (para EAS Build / produção ou override manual)
 * 2) IP extraído de Constants.expoConfig.hostUri (ex: 192.168.0.17:8081 -> http://192.168.0.17:3333)
 * 3) Fallback emulador Android: http://10.0.2.2:3333
 */
function resolveApiOrigin(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/api\/v1\/?$/, '');
  }

  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost;

  if (hostUri && typeof hostUri === 'string') {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:3333`;
    }
  }

  return 'http://10.0.2.2:3333';
}

export const MOBILE_API_ORIGIN = resolveApiOrigin();
export const MOBILE_API_URL = `${MOBILE_API_ORIGIN}/api/v1`;
export const MOBILE_WS_URL = MOBILE_API_ORIGIN;
export const MOBILE_WEB_ORIGIN =
  process.env.EXPO_PUBLIC_WEB_URL?.trim().replace(/\/+$/, '') ||
  (MOBILE_API_ORIGIN.includes(':3333')
    ? MOBILE_API_ORIGIN.replace(':3333', ':3000')
    : 'https://psicolaria.vercel.app');

/**
 * Reescreve URLs locais (localhost / 127.0.0.1) de avatares ou vídeos para o IP acessível pelo Android.
 */
export function resolveMediaUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(url)) {
    return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, MOBILE_API_ORIGIN);
  }
  return url;
}

const REFRESH_KEY = 'psicolaria_secure_rt';
const BIOMETRIC_PREF_KEY = 'psicolaria_biometric_lock';
const LOCAL_FAVS_KEY = 'psicolaria_local_favorites';

let memoryAccessToken: string | null = null;

export function setMobileAccessToken(token: string | null) {
  memoryAccessToken = token;
}

export function getMobileAccessToken(): string | null {
  return memoryAccessToken;
}

export async function saveSecureRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_KEY, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getSecureRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

export async function clearSecureTokens(): Promise<void> {
  memoryAccessToken = null;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export async function setBiometricLockEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_PREF_KEY, enabled ? '1' : '0');
}

export async function isBiometricLockEnabled(): Promise<boolean> {
  return (await SecureStore.getItemAsync(BIOMETRIC_PREF_KEY)) === '1';
}

export async function getLocalFavorites(): Promise<string[]> {
  try {
    const raw = await SecureStore.getItemAsync(LOCAL_FAVS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveLocalFavorites(ids: string[]): Promise<void> {
  try {
    await SecureStore.setItemAsync(LOCAL_FAVS_KEY, JSON.stringify(ids));
  } catch {
    // ignora
  }
}

async function tryRefreshMobile(): Promise<boolean> {
  const rt = await getSecureRefreshToken();
  if (!rt) return false;
  try {
    const res = await fetch(`${MOBILE_API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: rt }),
    });
    if (!res.ok) {
      await clearSecureTokens();
      return false;
    }
    const data = await res.json();
    if (data.accessToken && data.refreshToken) {
      memoryAccessToken = data.accessToken;
      await saveSecureRefreshToken(data.refreshToken);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function mobileFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryAccessToken) {
    headers.Authorization = `Bearer ${memoryAccessToken}`;
  }

  const res = await fetch(`${MOBILE_API_URL}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && retry && !path.startsWith('/auth/login')) {
    const ok = await tryRefreshMobile();
    if (ok) return mobileFetch<T>(path, options, false);
  }

  if (!res.ok) {
    let msg = 'Erro de comunicação com a API.';
    try {
      const err = await res.json();
      if (typeof err.message === 'string') msg = err.message;
    } catch {
      // ignora
    }
    throw new Error(msg);
  }

  const text = await res.text();
  if (!text) return null as unknown as T;
  return JSON.parse(text) as T;
}

export async function mobileUploadMultipart<T>(
  path: string,
  formData: FormData,
  retry = true,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (memoryAccessToken) {
    headers.Authorization = `Bearer ${memoryAccessToken}`;
  }

  const res = await fetch(`${MOBILE_API_URL}${path}`, {
    method: 'POST',
    headers,
    body: formData,
  });

  if (res.status === 401 && retry) {
    const ok = await tryRefreshMobile();
    if (ok) return mobileUploadMultipart<T>(path, formData, false);
  }

  if (!res.ok) {
    let msg = 'Erro ao enviar arquivo.';
    try {
      const err = await res.json();
      if (typeof err.message === 'string') msg = err.message;
    } catch {
      // ignora
    }
    throw new Error(msg);
  }

  const text = await res.text();
  if (!text) return null as unknown as T;
  return JSON.parse(text) as T;
}

export async function downloadAndShareAuthenticatedFile(
  path: string,
  filename: string,
  mimeType: string,
): Promise<void> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const target = new File(Paths.cache, safeName);
  const headers: Record<string, string> = {};
  if (memoryAccessToken) {
    headers.Authorization = `Bearer ${memoryAccessToken}`;
  }

  let downloaded: File;
  try {
    downloaded = await File.downloadFileAsync(`${MOBILE_API_URL}${path}`, target, {
      headers,
      idempotent: true,
    });
  } catch {
    const ok = await tryRefreshMobile();
    if (!ok) throw new Error('Não foi possível baixar o arquivo.');
    const retryHeaders: Record<string, string> = memoryAccessToken
      ? { Authorization: `Bearer ${memoryAccessToken}` }
      : {};
    downloaded = await File.downloadFileAsync(`${MOBILE_API_URL}${path}`, target, {
      headers: retryHeaders,
      idempotent: true,
    });
  }

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Compartilhamento de arquivos indisponível neste aparelho.');
  }
  await Sharing.shareAsync(downloaded.uri, {
    mimeType,
    dialogTitle: filename,
  });
}

export async function shareTextFile(
  content: string,
  filename: string,
  mimeType: string,
): Promise<void> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const file = new File(Paths.cache, safeName);
  file.create({ overwrite: true });
  file.write(content);
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Compartilhamento indisponível neste aparelho.');
  }
  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: filename,
  });
}
