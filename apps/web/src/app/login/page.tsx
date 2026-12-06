'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { BrandLogo } from '@/components/Navbar';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

function GoogleGIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45c-.28 1.48-1.12 2.74-2.38 3.58v2.98h3.85c2.25-2.07 3.57-5.12 3.57-8.59z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.85-2.98c-1.07.72-2.44 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.27v3.08C3.24 21.29 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.29A7.18 7.18 0 0 1 4.87 12c0-.79.14-1.56.38-2.29V6.63H1.27A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.27 5.37l3.98-3.08z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.24 2.71 1.27 6.63l3.98 3.08c.95-2.85 3.61-4.96 6.75-4.96z"
      />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loading: authLoading, applyAccessToken } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const showDemoQuickAccess = process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === 'true';

  useEffect(() => {
    if (!authLoading && user) {
      router.replace('/dashboard');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const oauthErr = new URLSearchParams(window.location.search).get('oauthError');
      if (oauthErr) {
        setError(
          oauthErr === 'cancelled' || oauthErr === 'access_denied'
            ? 'O login com Google foi cancelado. Você pode tentar novamente ou entrar com e-mail e senha.'
            : 'Não foi possível concluir o login com Google. Tente novamente ou use seu e-mail e senha.',
        );
        window.history.replaceState(null, '', '/login');
      }
    }
    apiFetch<{ configured: boolean }>('/auth/google/status', {}, false)
      .then((res) => setGoogleConfigured(Boolean(res.configured)))
      .catch(() => setGoogleConfigured(false));
  }, []);

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ accessToken: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      await applyAccessToken(res.accessToken);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'E-mail ou senha inválidos.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitCredentials(email, password);
  }

  async function handleGoogleLogin() {
    setError(null);
    try {
      const res = await apiFetch<{ url: string }>('/auth/google/url?client=WEB');
      window.location.href = res.url;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Configure GOOGLE_CLIENT_ID no .env para ativar o login com Google.',
      );
    }
  }

  return (
    <div
      className="flex min-h-screen flex-col"
      style={{
        background:
          'radial-gradient(circle at 22% 56%, rgba(229, 234, 230, 0.7), transparent 34%), radial-gradient(circle at 88% 18%, rgba(255, 255, 255, 0.9), transparent 34%), radial-gradient(circle at 50% 10%, #ffffff 0, #f5f3ef 54%, #f7fafb 100%)',
      }}
    >
      {/* Topbar minimalista fiel ao protótipo */}
      <header className="mx-auto flex w-[min(1440px,calc(100%-32px))] items-center justify-between py-8">
        <BrandLogo />
        <p className="text-sm font-medium text-[#6b7b75]">
          Ainda não tem conta?{' '}
          <Link href="/cadastro" className="font-bold text-[#1e332a] hover:underline">
            Criar conta
          </Link>
        </p>
      </header>

      {/* Split Editorial Layout */}
      <main className="mx-auto grid w-[min(1140px,calc(100%-32px))] flex-1 items-center gap-12 py-6 lg:grid-cols-[0.95fr_minmax(400px,500px)] lg:gap-24">
        <div className="max-w-[460px]">
          <h1 className="font-editorial text-[2.6rem] font-bold leading-[1.16] text-[#1a2420] sm:text-[3.1rem]">
            Entre no seu espaço Psicolaria.
          </h1>
          <p className="mt-5 text-[1rem] leading-[1.7] text-[#6b7b75]">
            Acesso seguro e confidencial para pacientes e psicólogos. Entre com seu e-mail e senha
            para acompanhar suas sessões, mensagens e Aftercare.
          </p>
        </div>

        <div className="rounded-[12px] border border-[#e4e0da] bg-white/85 p-8 shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)] sm:p-10">
          <h2 className="font-editorial text-[1.6rem] font-bold text-[#1a2420]">Entrar</h2>
          <p className="mt-1 mb-6 text-sm text-[#6b7b75]">Continue sua jornada.</p>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="relative">
              <label htmlFor="login-email" className="sr-only">
                Seu e-mail
              </label>
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7b75]" />
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Seu e-mail"
                className="psi-input min-h-[44px] w-full pl-11 pr-4 text-sm"
              />
            </div>

            <div className="relative">
              <label htmlFor="login-password" className="sr-only">
                Sua senha
              </label>
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7b75]" />
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Sua senha"
                className="psi-input min-h-[44px] w-full pl-11 pr-11 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6b7b75] hover:text-[#1a2420]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="psi-btn-primary mt-1 min-h-[44px] w-full text-sm disabled:opacity-60"
            >
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

          {googleConfigured && (
            <>
              <div className="my-5 flex items-center gap-4 text-xs text-[#6b7b75]">
                <span className="h-px flex-1 bg-[#e4e0da]" />
                <span>ou</span>
                <span className="h-px flex-1 bg-[#e4e0da]" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex min-h-[44px] w-full items-center justify-center gap-3 rounded-[10px] border border-[#e4e0da] bg-white/90 text-sm font-bold text-[#1a2420] transition hover:bg-[#f5f3ef]"
              >
                <GoogleGIcon />
                <span>Continuar com Google</span>
              </button>
            </>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-[10px] border border-[#c0392b]/20 bg-[#fdecea] px-4 py-3 text-xs leading-relaxed text-[#7a3434]"
            >
              <strong className="block font-bold">Não foi possível entrar</strong>
              {error}
            </div>
          )}

          {showDemoQuickAccess && (
            <div className="mt-5 rounded-[10px] border border-[#e4e0da] bg-[#eef3f2]/75 px-4 py-3.5 text-xs text-[#6b7b75]">
              <strong className="mb-2 block text-[0.82rem] font-bold text-[#1a2420]">
                Acesso rápido para demonstração (ambiente local)
              </strong>
              <div className="grid gap-1.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => submitCredentials('mariana@paciente.com', 'Paciente@123')}
                  className="rounded-[8px] border border-[#e4e0da] bg-white px-3 py-2 text-left text-xs text-[#1a2420] transition hover:border-[#2d4a3e] disabled:opacity-60"
                >
                  <strong>Paciente 1:</strong> Mariana Oliveira
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => submitCredentials('bruno@paciente.com', 'Paciente@123')}
                  className="rounded-[8px] border border-[#e4e0da] bg-white px-3 py-2 text-left text-xs text-[#1a2420] transition hover:border-[#2d4a3e] disabled:opacity-60"
                >
                  <strong>Paciente 2:</strong> Bruno Almeida
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => submitCredentials('ana.mendes@psicolaria.com.br', 'Psicologo@123')}
                  className="rounded-[8px] border border-[#e4e0da] bg-white px-3 py-2 text-left text-xs text-[#1a2420] transition hover:border-[#2d4a3e] disabled:opacity-60"
                >
                  <strong>Psicóloga:</strong> Dra. Ana Clara Mendes
                </button>
              </div>
            </div>
          )}

          <p className="mt-5 text-xs text-[#6b7b75]">
            Ainda não tem conta?{' '}
            <Link href="/cadastro" className="font-bold text-[#1e332a] underline underline-offset-4">
              Criar conta.
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
