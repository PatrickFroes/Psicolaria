'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { BookOpen, Calendar, Eye, EyeOff, Lock, Mail, MessageSquare, ShieldCheck, User } from 'lucide-react';
import { BrandLogo } from '@/components/Navbar';
import { NativeModal } from '@/components/NativeModal';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

const STUDIO_THUMB =
  'https://images.unsplash.com/photo-1524758631624-e2822e304c36?auto=format&fit=crop&w=760&q=80';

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

export default function CadastroPage() {
  const router = useRouter();
  const { user, loading: authLoading, applyAccessToken } = useAuth();

  const [role, setRole] = useState<'PATIENT' | 'PSYCHOLOGIST'>('PATIENT');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [crpNumber, setCrpNumber] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [termsModalOpen, setTermsModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const todayIso = new Date().toISOString().slice(0, 10);
  const hasMinLen = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace('/dashboard');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    apiFetch<{ configured: boolean }>('/auth/google/status', {}, false)
      .then((res) => setGoogleConfigured(Boolean(res.configured)))
      .catch(() => setGoogleConfigured(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload: Record<string, unknown> = {
        name,
        email,
        birthDate,
        password,
        role,
        acceptedTerms,
      };
      if (role === 'PSYCHOLOGIST' && crpNumber.trim()) {
        payload.crpNumber = crpNumber.trim();
      }
      if (role === 'PATIENT' && inviteCode.trim()) {
        payload.inviteCode = inviteCode.trim();
      }

      const res = await apiFetch<{ accessToken: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      await applyAccessToken(res.accessToken);
      router.push('/dashboard');
    } catch (err) {
      if (err instanceof ApiError) {
        const extra = err.details?.map((d) => d.message).join(' ');
        setError(extra ? `${err.message} ${extra}` : err.message);
      } else {
        setError('Erro ao criar conta.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignup() {
    setError(null);
    try {
      const params = new URLSearchParams({ client: 'WEB', role });
      if (inviteCode.trim()) params.set('inviteCode', inviteCode.trim());
      const res = await apiFetch<{ url: string }>(`/auth/google/url?${params.toString()}`);
      window.location.href = res.url;
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Configure GOOGLE_CLIENT_ID no .env para usar o cadastro com Google.',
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
      <header className="mx-auto flex w-[min(1440px,calc(100%-32px))] items-center justify-between py-8">
        <BrandLogo />
        <p className="text-sm font-medium text-[#6b7b75]">
          Já tem conta?{' '}
          <Link href="/login" className="font-bold text-[#1e332a] hover:underline">
            Entrar
          </Link>
        </p>
      </header>

      <main className="mx-auto grid w-[min(1160px,calc(100%-32px))] flex-1 items-center gap-12 py-4 pb-12 lg:grid-cols-[0.92fr_minmax(420px,530px)] lg:gap-20">
        {/* Coluna Esquerda Editorial (idêntica ao cadastro.html do protótipo) */}
        <div className="max-w-[490px]">
          <h1 className="font-editorial text-[2.55rem] font-bold leading-[1.18] text-[#1a2420] sm:text-[3rem]">
            Comece pelo seu espaço na Psicolaria.
          </h1>
          <p className="mt-5 text-[1rem] leading-[1.68] text-[#6b7b75]">
            Crie sua conta para ter acesso ao seu espaço personalizado, conectar com psicólogos
            verificados no CRP e acompanhar sua jornada no Aftercare.
          </p>

          <ul className="mt-7 space-y-3.5 text-[0.94rem] font-medium text-[#1a2420]">
            <li className="flex items-center gap-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#2d4a3e]/15 bg-[#e8eeea] text-[#1e332a]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span>Seu espaço pessoal e seguro (LGPD &amp; AES-256)</span>
            </li>
            <li className="flex items-center gap-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#2d4a3e]/15 bg-[#e8eeea] text-[#1e332a]">
                <MessageSquare className="h-4 w-4" />
              </span>
              <span>Conexão com psicólogos especializados e chat protegido</span>
            </li>
            <li className="flex items-center gap-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#2d4a3e]/15 bg-[#e8eeea] text-[#1e332a]">
                <BookOpen className="h-4 w-4" />
              </span>
              <span>Aftercare, Google Agenda &amp; Meet integrados</span>
            </li>
          </ul>

          <div
            className="mt-8 hidden h-[150px] w-[320px] rounded-[24px] border border-[#e4e0da] bg-cover bg-center lg:block"
            style={{
              backgroundImage: `linear-gradient(90deg, rgba(255,255,255,0.28), rgba(255,255,255,0.08)), url('${STUDIO_THUMB}')`,
            }}
            aria-hidden="true"
          />
        </div>

        {/* Coluna Direita: Card de Cadastro */}
        <div className="rounded-[12px] border border-[#e4e0da] bg-white/85 p-8 shadow-[0_1px_4px_rgba(26,36,32,0.06),0_4px_16px_rgba(26,36,32,0.06)] sm:px-10 sm:py-9">
          <h2 className="font-editorial text-[1.58rem] font-bold text-[#1a2420]">Criar conta</h2>
          <p className="mt-1 mb-5 text-sm text-[#6b7b75]">É rápido e seguro.</p>

          {/* Seletor de perfil */}
          <div className="mb-4 grid grid-cols-2 gap-2 rounded-[10px] bg-[#f5f3ef] p-1">
            <button
              type="button"
              onClick={() => setRole('PATIENT')}
              className={`rounded-[8px] py-2 text-xs font-bold transition ${
                role === 'PATIENT'
                  ? 'bg-[#2d4a3e] text-white'
                  : 'text-[#6b7b75] hover:text-[#1a2420]'
              }`}
            >
              Sou Paciente
            </button>
            <button
              type="button"
              onClick={() => setRole('PSYCHOLOGIST')}
              className={`rounded-[8px] py-2 text-xs font-bold transition ${
                role === 'PSYCHOLOGIST'
                  ? 'bg-[#2d4a3e] text-white'
                  : 'text-[#6b7b75] hover:text-[#1a2420]'
              }`}
            >
              Sou Psicólogo(a)
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="relative">
              <label htmlFor="reg-name" className="sr-only">
                Seu nome completo
              </label>
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7b75]" />
              <input
                id="reg-name"
                name="name"
                type="text"
                autoComplete="name"
                enterKeyHint="next"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome completo"
                className="psi-input min-h-[44px] w-full pl-11 pr-4 text-sm"
              />
            </div>

            <div className="relative">
              <label htmlFor="reg-email" className="sr-only">
                Seu e-mail
              </label>
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7b75]" />
              <input
                id="reg-email"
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
              <label htmlFor="reg-bday" className="mb-1 block text-[11px] font-semibold text-[#6b7b75]">
                Data de nascimento
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7b75]" />
                <input
                  id="reg-bday"
                  name="birthDate"
                  type="date"
                  autoComplete="bday"
                  max={todayIso}
                  required
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="psi-input min-h-[44px] w-full pl-11 pr-4 text-sm"
                />
              </div>
            </div>

            <div>
              <div className="relative">
                <label htmlFor="reg-password" className="sr-only">
                  Crie uma senha forte
                </label>
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7b75]" />
                <input
                  id="reg-password"
                  name="new-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  enterKeyHint="done"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Crie uma senha segura"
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
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                <span className={hasMinLen ? 'font-semibold text-[#2d6a4f]' : 'text-[#6b7b75]'}>
                  {hasMinLen ? '✓' : '•'} 8+ caracteres
                </span>
                <span className={hasUpper ? 'font-semibold text-[#2d6a4f]' : 'text-[#6b7b75]'}>
                  {hasUpper ? '✓' : '•'} 1 maiúscula
                </span>
                <span className={hasLower ? 'font-semibold text-[#2d6a4f]' : 'text-[#6b7b75]'}>
                  {hasLower ? '✓' : '•'} 1 minúscula
                </span>
                <span className={hasNumber ? 'font-semibold text-[#2d6a4f]' : 'text-[#6b7b75]'}>
                  {hasNumber ? '✓' : '•'} 1 número
                </span>
              </div>
            </div>

            {role === 'PSYCHOLOGIST' ? (
              <input
                id="reg-crp"
                name="crpNumber"
                type="text"
                placeholder="CRP opcional agora (ex: 08/12345)"
                value={crpNumber}
                onChange={(e) => setCrpNumber(e.target.value)}
                className="psi-input min-h-[42px] w-full px-4 text-sm"
              />
            ) : (
              <input
                id="reg-invite"
                name="inviteCode"
                type="text"
                placeholder="Código do seu psicólogo (opcional — ex: PSI-DRAANA)"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="psi-input min-h-[42px] w-full px-4 text-sm uppercase"
              />
            )}

            <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-xs leading-relaxed text-[#1a2420]">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                required
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#2d4a3e]"
              />
              <span>
                Li e concordo com os{' '}
                <button
                  type="button"
                  onClick={() => setTermsModalOpen(true)}
                  className="font-bold text-[#1e332a] underline underline-offset-2 hover:text-[#2d4a3e]"
                >
                  Termos de uso
                </button>{' '}
                e a{' '}
                <button
                  type="button"
                  onClick={() => setTermsModalOpen(true)}
                  className="font-bold text-[#1e332a] underline underline-offset-2 hover:text-[#2d4a3e]"
                >
                  Política de privacidade (LGPD)
                </button>
                .
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="psi-btn-primary min-h-[44px] w-full text-sm disabled:opacity-60"
            >
              {loading ? 'Criando conta...' : 'Criar conta'}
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
                onClick={handleGoogleSignup}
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
              <strong className="block font-bold">Não foi possível concluir</strong>
              {error}
            </div>
          )}
        </div>
      </main>

      <NativeModal
        open={termsModalOpen}
        onClose={() => setTermsModalOpen(false)}
        title="Termos de Uso e Privacidade (LGPD — Beta Fechado)"
      >
        <div className="space-y-3 text-xs leading-relaxed text-[#5f6b66]">
          <p>
            <strong className="text-[#1a2420]">1. Sobre a plataforma (Versão Beta Fechado):</strong>{' '}
            A Psicolaria conecta psicólogos com registro ativo no CRP e seus pacientes para
            organização de agenda, Aftercare entre sessões, mensagens e documentos.
          </p>
          <p>
            <strong className="text-[#1a2420]">2. Não substitui atendimento de emergência:</strong>{' '}
            Esta plataforma não realiza atendimentos de urgência ou emergência. Em caso de crise
            imediata, ligue gratuitamente para o <strong className="text-[#1a2420]">CVV (188)</strong>{' '}
            ou SAMU (<strong className="text-[#1a2420]">192</strong>).
          </p>
          <p>
            <strong className="text-[#1a2420]">3. Privacidade e Dados Sensíveis (LGPD Art. 11):</strong>{' '}
            Suas mensagens, reflexões de Aftercare, diário emocional, acolhimento inicial, CPF para
            recibos e dados de contato de emergência são criptografados em repouso (AES-256-GCM) e
            estritamente restritos ao vínculo terapêutico entre você e seu psicólogo.
          </p>
          <p>
            <strong className="text-[#1a2420]">4. Seus direitos:</strong> Você pode controlar o
            compartilhamento do diário emocional, revogar acesso ao Google Agenda, encerrar sessões
            ativas ou solicitar exclusão/anonimização da sua conta a qualquer momento em{' '}
            <strong className="text-[#1a2420]">Minha Conta</strong>.
          </p>
          <div className="pt-2 text-right">
            <button
              type="button"
              onClick={() => setTermsModalOpen(false)}
              className="psi-btn-primary px-5 py-2 text-xs"
            >
              Entendi
            </button>
          </div>
        </div>
      </NativeModal>
    </div>
  );
}
