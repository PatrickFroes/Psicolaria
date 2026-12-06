'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  KeyRound,
  LogOut,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlink,
} from 'lucide-react';
import { APPROACHES, SPECIALTIES } from '@psicolaria/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { AuthUserMe, useAuth } from '@/lib/auth-context';
import { NativeModal } from './NativeModal';

interface PatientProfileDetail {
  preferredApproaches: string[];
  mainGoals: string[];
  shareMoodWithPsychologist: boolean;
  calendarPrivacyMode: 'DISCREET' | 'STANDARD';
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  cpfForReceipts: string | null;
}

export function MyAccountPanel({
  user,
  onRefreshUser,
  onNotify,
}: {
  user: AuthUserMe;
  onRefreshUser: () => Promise<unknown>;
  onNotify: (n: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const { logout } = useAuth();
  const router = useRouter();

  // Privacidade Google Calendar
  const [calPrivacy, setCalPrivacy] = useState<'DISCREET' | 'STANDARD'>(
    user.googleIntegration?.privacyMode ||
      user.patientProfile?.calendarPrivacyMode ||
      'DISCREET',
  );

  // Campos do Paciente (criptografados na API)
  const [cpfForReceipts, setCpfForReceipts] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [shareMood, setShareMood] = useState(true);
  const [preferredApproaches, setPreferredApproaches] = useState<string[]>([]);
  const [mainGoals, setMainGoals] = useState<string[]>([]);
  const [savingPatient, setSavingPatient] = useState(false);

  // Alterar senha
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Modal de confirmação de exclusão LGPD
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (user.role !== 'PATIENT') return;
    apiFetch<PatientProfileDetail>('/profiles/patient/me')
      .then((prof) => {
        setCpfForReceipts(prof.cpfForReceipts || '');
        setEmergencyName(prof.emergencyContactName || '');
        setEmergencyPhone(prof.emergencyContactPhone || '');
        setShareMood(prof.shareMoodWithPsychologist);
        setPreferredApproaches(prof.preferredApproaches || []);
        setMainGoals(prof.mainGoals || []);
        setCalPrivacy(prof.calendarPrivacyMode);
      })
      .catch(() => {});
  }, [user.role]);

  async function handleSavePatientPrefs(e: React.FormEvent) {
    e.preventDefault();
    setSavingPatient(true);
    try {
      const cleanCpf = cpfForReceipts.replace(/\D/g, '');
      await apiFetch('/profiles/patient/me', {
        method: 'PATCH',
        body: JSON.stringify({
          ...(cleanCpf ? { cpfForReceipts: cleanCpf } : {}),
          emergencyContactName: emergencyName.trim() || undefined,
          emergencyContactPhone: emergencyPhone.trim() || undefined,
          shareMoodWithPsychologist: shareMood,
          calendarPrivacyMode: calPrivacy,
          preferredApproaches,
          mainGoals,
        }),
      });
      await onRefreshUser();
      onNotify({ type: 'ok', text: 'Preferências pessoais e privacidade LGPD salvas com sucesso!' });
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Verifique se o CPF possui 11 dígitos.',
      });
    } finally {
      setSavingPatient(false);
    }
  }

  async function handleConnectCalendar() {
    try {
      const res = await apiFetch<{ url: string }>('/integrations/google-calendar/connect-url?client=WEB');
      window.location.href = res.url;
    } catch (err) {
      onNotify({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'A sincronização automática com o Google Agenda ainda não foi ativada neste ambiente.',
      });
    }
  }

  async function handleDisconnectCalendar() {
    try {
      await apiFetch('/integrations/google-calendar/disconnect', { method: 'DELETE' });
      await onRefreshUser();
      onNotify({ type: 'ok', text: 'Google Agenda desconectado e tokens revogados com segurança!' });
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Não foi possível desconectar o Google Agenda.',
      });
    }
  }

  async function handleChangeCalendarPrivacy(mode: 'DISCREET' | 'STANDARD') {
    setCalPrivacy(mode);
    if (user.googleIntegration?.calendarSyncEnabled) {
      await apiFetch('/integrations/google-calendar/privacy', {
        method: 'PATCH',
        body: JSON.stringify({ privacyMode: mode }),
      });
      await onRefreshUser();
      onNotify({
        type: 'ok',
        text:
          mode === 'DISCREET'
            ? 'Privacidade da agenda alterada para Modo Discreto ("Compromisso Privado").'
            : 'Privacidade da agenda alterada para Modo Padrão.',
      });
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      onNotify({ type: 'err', text: 'A confirmação da nova senha não confere.' });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          ...(currentPassword ? { currentPassword } : {}),
          newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify({ type: 'ok', text: res.message || 'Senha alterada com sucesso!' });
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Não foi possível alterar a senha.',
      });
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogoutAllDevices() {
    try {
      await apiFetch('/auth/logout-all', { method: 'POST', body: JSON.stringify({}) });
    } catch {
      // garante encerramento local mesmo se o token já tiver expirado
    }
    await logout();
    router.push('/login');
  }

  async function handleDeleteLgpd() {
    if (confirmWord.trim().toUpperCase() !== 'EXCLUIR') return;
    setDeleting(true);
    try {
      await apiFetch('/auth/account', { method: 'DELETE' });
      await logout();
      router.push('/');
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao solicitar anonimização.',
      });
      setDeleting(false);
    }
  }

  function toggleChip(list: string[], value: string, setter: (v: string[]) => void) {
    if (list.includes(value)) setter(list.filter((i) => i !== value));
    else setter([...list, value]);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Coluna Esquerda: Dados da Conta + Preferências Paciente */}
      <div className="space-y-6 lg:col-span-7">
        <section className="psi-card p-6">
          <h2 className="font-editorial text-xl font-bold text-[#1a2420]">Dados da Conta</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            <div className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3.5">
              <dt className="text-[11px] font-bold uppercase text-[#6b7b75]">Nome</dt>
              <dd className="mt-0.5 font-semibold text-[#1a2420]">{user.name}</dd>
            </div>
            <div className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3.5">
              <dt className="text-[11px] font-bold uppercase text-[#6b7b75]">E-mail</dt>
              <dd className="mt-0.5 font-semibold text-[#1a2420]">{user.email}</dd>
            </div>
            <div className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3.5">
              <dt className="text-[11px] font-bold uppercase text-[#6b7b75]">Data de nascimento</dt>
              <dd className="mt-0.5 font-semibold text-[#1a2420]">
                {user.birthDate
                  ? new Date(`${user.birthDate}T12:00:00`).toLocaleDateString('pt-BR')
                  : 'Não informada'}
              </dd>
            </div>
            <div className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3.5">
              <dt className="text-[11px] font-bold uppercase text-[#6b7b75]">Tipo de conta</dt>
              <dd className="mt-0.5 font-semibold text-[#2d4a3e]">
                {user.role === 'PSYCHOLOGIST'
                  ? 'Psicólogo(a)'
                  : user.role === 'ADMIN'
                    ? 'Administrador'
                    : 'Paciente'}
              </dd>
            </div>
          </dl>
        </section>

        {user.role === 'PATIENT' && (
          <form onSubmit={handleSavePatientPrefs} className="psi-card space-y-4 p-6">
            <div className="border-b border-[#eeebe6] pb-3">
              <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                Dados Pessoais, Recibos &amp; Privacidade
              </h2>
              <p className="text-xs text-[#6b7b75]">
                CPF e telefone de emergência são criptografados com AES-256-GCM no banco de dados.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  CPF para recibos / reembolso (11 dígitos)
                </label>
                <input
                  type="text"
                  maxLength={14}
                  value={cpfForReceipts}
                  onChange={(e) => setCpfForReceipts(e.target.value)}
                  placeholder="Somente números"
                  className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Contato de emergência (nome)
                </label>
                <input
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  placeholder="Ex: Irmã / Familiar"
                  className="psi-input min-h-[42px] w-full px-3.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Telefone do contato de emergência (criptografado)
              </label>
              <input
                type="tel"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="(41) 99999-9999"
                className="psi-input min-h-[42px] w-full px-3.5 text-sm"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs font-semibold text-[#1a2420]">
              <input
                type="checkbox"
                checked={shareMood}
                onChange={(e) => setShareMood(e.target.checked)}
                className="h-4 w-4 accent-[#2d4a3e]"
              />
              <span>
                Permitir que meu psicólogo veja os registros do meu Diário de Humor (LGPD opt-in)
              </span>
            </label>

            <div>
              <span className="mb-2 block text-xs font-bold text-[#1a2420]">
                Abordagens de interesse
              </span>
              <div className="flex flex-wrap gap-1.5">
                {APPROACHES.map((a) => (
                  <button
                    key={a.code}
                    type="button"
                    onClick={() => toggleChip(preferredApproaches, a.code, setPreferredApproaches)}
                    className={`rounded-[6px] border px-2.5 py-1 text-xs font-semibold ${
                      preferredApproaches.includes(a.code)
                        ? 'border-[#2d4a3e] bg-[#e8eeea] text-[#1e332a]'
                        : 'border-[#e4e0da] bg-white text-[#6b7b75]'
                    }`}
                  >
                    {a.code}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-bold text-[#1a2420]">Meus objetivos</span>
              <div className="flex flex-wrap gap-1.5">
                {SPECIALTIES.slice(0, 8).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleChip(mainGoals, s, setMainGoals)}
                    className={`rounded-full border px-2.5 py-1 text-xs ${
                      mainGoals.includes(s)
                        ? 'border-[#2d4a3e] bg-[#2d4a3e] text-white'
                        : 'border-[#e4e0da] bg-white text-[#6b7b75]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPatient}
              className="psi-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingPatient ? 'Salvando...' : 'Salvar preferências'}</span>
            </button>
          </form>
        )}
      </div>

      {/* Coluna Direita: Google Agenda + Segurança & Direitos LGPD */}
      <div className="space-y-6 lg:col-span-5">
        <section className="psi-card space-y-4 p-6">
          <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
            <Calendar className="h-5 w-5 text-[#2d4a3e]" />
            Google Agenda &amp; Meet
          </h2>

          {user.googleIntegration?.calendarSyncEnabled ? (
            <div className="space-y-3">
              <div className="rounded-[10px] border border-[#3a7d5a]/25 bg-[#e6f4ec] p-3.5 text-xs text-[#1e332a]">
                <p className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="h-4 w-4 text-[#3a7d5a]" />
                  Conectado como {user.googleIntegration.googleEmail}
                </p>
                <p className="mt-1">
                  Tokens OAuth protegidos por criptografia AES-256-GCM.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Título exibido nos eventos da sua agenda
                </label>
                <select
                  value={calPrivacy}
                  onChange={(e) =>
                    handleChangeCalendarPrivacy(e.target.value as 'DISCREET' | 'STANDARD')
                  }
                  className="psi-input min-h-[40px] w-full px-3 text-xs"
                >
                  <option value="DISCREET">Modo Discreto (&ldquo;Compromisso Privado&rdquo;)</option>
                  <option value="STANDARD">Modo Padrão (&ldquo;Sessão Psicolaria&rdquo;)</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleDisconnectCalendar}
                className="inline-flex items-center gap-1.5 rounded-[10px] border border-[#c0392b]/25 px-4 py-2 text-xs font-semibold text-[#c0392b] hover:bg-[#fdecea]"
              >
                <Unlink className="h-3.5 w-3.5" />
                Desconectar e revogar acesso Google
              </button>
            </div>
          ) : user.googleOAuthConfigured ? (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-[#6b7b75]">
                Conecte sua conta Google para adicionar automaticamente suas sessões e gerar links
                únicos do Google Meet.
              </p>
              <button
                type="button"
                onClick={handleConnectCalendar}
                className="psi-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs"
              >
                <Calendar className="h-3.5 w-3.5" />
                Conectar Google Agenda
              </button>
            </div>
          ) : (
            <div className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs leading-relaxed text-[#6b7b75]">
              <p className="font-semibold text-[#1a2420]">
                Integração automática opcional em preparação
              </p>
              <p className="mt-1">
                Você já pode adicionar qualquer sessão à sua agenda baixando o convite{' '}
                <strong>.ICS</strong> diretamente em Minhas Sessões.
              </p>
            </div>
          )}
        </section>

        <section className="psi-card space-y-4 p-6">
          <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
            <ShieldCheck className="h-5 w-5 text-[#2d4a3e]" />
            Segurança da Conta &amp; LGPD
          </h2>

          <form
            onSubmit={handleChangePassword}
            className="space-y-3 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-xs"
          >
            <p className="flex items-center gap-1.5 font-bold text-[#1a2420]">
              <KeyRound className="h-3.5 w-3.5 text-[#2d4a3e]" />
              Alterar minha senha
            </p>
            <div className="space-y-2">
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Senha atual (deixe em branco se entrou só com Google)"
                className="psi-input min-h-[38px] w-full px-3 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nova senha (mín. 8 chars, Aa + número)"
                className="psi-input min-h-[38px] w-full px-3 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Confirmar nova senha"
                className="psi-input min-h-[38px] w-full px-3 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={savingPassword}
              className="psi-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingPassword ? 'Atualizando...' : 'Atualizar senha'}
            </button>
          </form>

          <div className="rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-xs text-[#6b7b75]">
            <p className="flex items-center gap-1.5 font-bold text-[#1a2420]">
              <KeyRound className="h-3.5 w-3.5 text-[#2d4a3e]" />
              Sessões ativas e dispositivos
            </p>
            <p className="mt-1">
              Encerre imediatamente todas as sessões abertas no navegador e no aplicativo Android.
            </p>
            <button
              type="button"
              onClick={handleLogoutAllDevices}
              className="psi-btn-secondary mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair de todos os dispositivos
            </button>
          </div>

          <div className="rounded-[10px] border border-[#c0392b]/20 bg-[#fdecea]/55 p-4 text-xs text-[#7a3434]">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="h-4 w-4" />
              Direito de exclusão / anonimização (LGPD)
            </p>
            <p className="mt-1 leading-relaxed">
              Você pode encerrar e anonimizar sua conta a qualquer momento. Tokens externos são
              revogados imediatamente.
            </p>
            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-[10px] border border-[#c0392b]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#c0392b] hover:bg-[#fdecea]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Anonimizar / excluir minha conta
            </button>
          </div>
        </section>
      </div>

      {/* Modal nativo de confirmação LGPD */}
      <NativeModal
        open={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        title="Confirmar anonimização de conta (LGPD)"
      >
        <div className="space-y-4 text-sm text-[#6b7b75]">
          <p>
            Esta ação desconectará todos os seus dispositivos, revogará sua integração com o Google
            Agenda e anonimizará seus dados de acesso.
          </p>
          <div>
            <label className="mb-1.5 block text-xs font-bold text-[#1a2420]">
              Digite <strong>EXCLUIR</strong> para confirmar:
            </label>
            <input
              type="text"
              value={confirmWord}
              onChange={(e) => setConfirmWord(e.target.value)}
              placeholder="EXCLUIR"
              className="psi-input min-h-[42px] w-full px-3.5 text-sm uppercase"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteModalOpen(false)}
              className="psi-btn-secondary px-4 py-2 text-xs"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deleting || confirmWord.trim().toUpperCase() !== 'EXCLUIR'}
              onClick={handleDeleteLgpd}
              className="rounded-[10px] bg-[#c0392b] px-4 py-2 text-xs font-bold text-white disabled:opacity-45"
            >
              {deleting ? 'Processando...' : 'Confirmar exclusão LGPD'}
            </button>
          </div>
        </div>
      </NativeModal>
    </div>
  );
}
