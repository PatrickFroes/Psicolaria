'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { ArrowRight, ListChecks, Lock, User } from 'lucide-react';
import { BrandLogo } from '@/components/Navbar';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function GoogleAuthCallbackPage() {
  const router = useRouter();
  const { applyAccessToken, refreshMe } = useAuth();
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [role, setRole] = useState<'PATIENT' | 'PSYCHOLOGIST'>('PATIENT');
  const [birthDate, setBirthDate] = useState('');
  const [crpNumber, setCrpNumber] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const token = params.get('accessToken');
    const onboardingComplete = params.get('onboardingComplete') === 'true';
    const roleHint = params.get('roleHint');
    const inviteHint = params.get('inviteCode');

    if (roleHint === 'PSYCHOLOGIST' || roleHint === 'PATIENT') {
      setRole(roleHint);
    }
    if (inviteHint) {
      setInviteCode(inviteHint);
    }

    window.history.replaceState(null, '', '/auth/callback');

    if (!token) {
      router.replace('/login');
      return;
    }

    applyAccessToken(token).then(() => {
      if (onboardingComplete) {
        router.replace('/dashboard');
      } else {
        setNeedsOnboarding(true);
      }
    });
  }, [applyAccessToken, router]);

  async function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch('/auth/google/complete-onboarding', {
        method: 'POST',
        body: JSON.stringify({
          role,
          birthDate,
          ...(role === 'PSYCHOLOGIST' && crpNumber.trim() ? { crpNumber: crpNumber.trim() } : {}),
          ...(role === 'PATIENT' && inviteCode.trim()
            ? { inviteCode: inviteCode.trim().toUpperCase() }
            : {}),
          acceptedTerms,
        }),
      });
      await refreshMe();
      router.replace('/dashboard');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Erro ao concluir cadastro.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] px-6 py-7 text-[#10201C]">
      <header className="mx-auto max-w-[960px]">
        <BrandLogo />
      </header>

      <main className="mx-auto mt-10 max-w-[920px] text-center">
        {!needsOnboarding ? (
          <div className="psi-card mx-auto max-w-md p-10">
            <p className="text-sm font-medium text-[#6b7b75]">
              Autenticando com segurança na Psicolaria...
            </p>
          </div>
        ) : (
          <div>
            <h1 className="font-editorial text-4xl font-normal tracking-tight text-[#10201C] sm:text-5xl">
              Como você quer usar a Psicolaria?
            </h1>
            <p className="mt-3 text-sm text-[#5F6B66]">
              Esta etapa faz parte do seu onboarding. Depois dela, a jornada se adapta ao seu perfil.
            </p>

            {/* Cards de escolha no estilo exato de escolher-tipo.html */}
            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setRole('PATIENT')}
                className={`flex flex-col items-center rounded-[24px] border p-8 text-center transition ${
                  role === 'PATIENT'
                    ? 'border-[#2d4a3e] bg-white shadow-[0_18px_44px_rgba(31,81,58,0.08)]'
                    : 'border-[#E3E0DA] bg-white/75 hover:border-[#2d4a3e]/40'
                }`}
              >
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#eef1ed] text-[#1F513A]">
                  <User className="h-6 w-6" />
                </span>
                <strong className="font-editorial text-2xl font-normal text-[#10201C]">
                  Sou paciente
                </strong>
                <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-[#5F6B66]">
                  Quero encontrar psicólogos verificados, agendar sessões e acompanhar meu Aftercare.
                </p>
                <span className="mt-5 flex h-11 w-11 items-center justify-center rounded-full border border-[#10201C]/15 text-[#1F513A]">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRole('PSYCHOLOGIST')}
                className={`flex flex-col items-center rounded-[24px] border p-8 text-center transition ${
                  role === 'PSYCHOLOGIST'
                    ? 'border-[#2d4a3e] bg-white shadow-[0_18px_44px_rgba(31,81,58,0.08)]'
                    : 'border-[#E3E0DA] bg-white/75 hover:border-[#2d4a3e]/40'
                }`}
              >
                <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#eef1ed] text-[#1F513A]">
                  <ListChecks className="h-6 w-6" />
                </span>
                <strong className="font-editorial text-2xl font-normal text-[#10201C]">
                  Sou psicólogo
                </strong>
                <p className="mt-2 max-w-[260px] text-xs leading-relaxed text-[#5F6B66]">
                  Quero criar meu perfil profissional, gerenciar sessões e enviar planos de Aftercare.
                </p>
                <span className="mt-5 flex h-11 w-11 items-center justify-center rounded-full border border-[#10201C]/15 text-[#1F513A]">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            </div>

            <form
              onSubmit={handleComplete}
              className="mx-auto mt-6 max-w-xl rounded-[18px] border border-[#E3E0DA] bg-white/80 p-6 text-left space-y-4"
            >
              {error && (
                <div role="alert" className="rounded-[10px] bg-[#fdecea] p-3 text-xs text-[#7a3434]">
                  {error}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ob-bday" className="mb-1 block text-xs font-semibold text-[#10201C]">
                    Data de nascimento
                  </label>
                  <input
                    id="ob-bday"
                    type="date"
                    required
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="psi-input min-h-[42px] w-full px-3 text-sm"
                  />
                </div>
                {role === 'PSYCHOLOGIST' ? (
                  <div>
                    <label htmlFor="ob-crp" className="mb-1 block text-xs font-semibold text-[#10201C]">
                      CRP (ex: 08/12345)
                    </label>
                    <input
                      id="ob-crp"
                      type="text"
                      value={crpNumber}
                      onChange={(e) => setCrpNumber(e.target.value)}
                      placeholder="08/12345"
                      className="psi-input min-h-[42px] w-full px-3 text-sm"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="ob-invite" className="mb-1 block text-xs font-semibold text-[#10201C]">
                      Código do psicólogo (opcional)
                    </label>
                    <input
                      id="ob-invite"
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value)}
                      placeholder="Ex: PSI-XXXX"
                      className="psi-input min-h-[42px] w-full px-3 text-sm uppercase"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#5F6B66]">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  required
                  className="mt-0.5 h-4 w-4 accent-[#2d4a3e]"
                />
                <span>Li e aceito os Termos de Uso e a Política de Privacidade (LGPD).</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="psi-btn-primary min-h-[46px] w-full text-sm"
              >
                {saving ? 'Salvando...' : 'Concluir acesso ao meu espaço'}
              </button>
            </form>

            {/* Trust box igual ao escolher-tipo.html */}
            <div className="mt-6 flex items-center gap-4 rounded-[16px] border border-[#E3E0DA] bg-[#F3F1EC]/80 px-5 py-4 text-left">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/75 text-[#142320]">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <strong className="block text-sm font-bold text-[#10201C]">
                  Tudo aqui é confidencial e seguro.
                </strong>
                <p className="text-xs text-[#5F6B66]">
                  Suas informações são protegidas com criptografia AES-256-GCM e usadas apenas para
                  sua jornada terapêutica.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
