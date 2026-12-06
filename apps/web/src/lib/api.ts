export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3333/api/v1';

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_URL || API_BASE_URL.replace(/\/api\/v1\/?$/, '');

let accessTokenMemory: string | null = null;

export function setAccessToken(token: string | null) {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

export class ApiError extends Error {
  status: number;
  details?: Array<{ path: string; message: string }>;

  constructor(message: string, status: number, details?: Array<{ path: string; message: string }>) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function tryRefreshAccessToken(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.accessToken) {
      accessTokenMemory = data.accessToken;
      return data.accessToken;
    }
    return null;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessTokenMemory) {
    headers.set('Authorization', `Bearer ${accessTokenMemory}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'Conexão temporariamente instável ou servidor iniciando — aguarde alguns segundos e tente novamente.',
      0,
    );
  }

  if (res.status === 401 && retryOn401 && !path.startsWith('/auth/login') && !path.startsWith('/auth/refresh')) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, options, false);
    }
  }

  if (!res.ok) {
    let message = 'Erro ao comunicar com o servidor.';
    let details: Array<{ path: string; message: string }> | undefined;
    try {
      const errBody = await res.json();
      if (typeof errBody.message === 'string') message = errBody.message;
      else if (Array.isArray(errBody.message)) message = errBody.message.join(', ');
      if (Array.isArray(errBody.errors)) details = errBody.errors;
    } catch {
      // ignora erro de parse
    }
    throw new ApiError(message, res.status, details);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export async function downloadAuthenticatedBlob(
  path: string,
  filename: string,
  retryOn401 = true,
): Promise<void> {
  const headers = new Headers();
  if (accessTokenMemory) {
    headers.set('Authorization', `Bearer ${accessTokenMemory}`);
  }
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers,
    credentials: 'include',
  });
  if (res.status === 401 && retryOn401) {
    const refreshed = await tryRefreshAccessToken();
    if (refreshed) {
      return downloadAuthenticatedBlob(path, filename, false);
    }
  }
  if (!res.ok) throw new ApiError('Não foi possível baixar o arquivo.', res.status);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
