'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  ShieldCheck,
  UserCog,
  XCircle,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { AuthUserMe, useAuth } from '@/lib/auth-context';
import { AppShell } from './AppShell';
import { MyAccountPanel } from './MyAccountPanel';

interface CrpQueueItem {
  id: string;
  crpNumber: string | null;
  crpStatus: string;
  isDirectoryListed: boolean;
  city: string | null;
  state: string | null;
  user: { name: string; email: string; createdAt: string };
}

interface AuditLogItem {
  id: string;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  createdAt: string;
}

const CRP_STATUS_LABELS: Record<string, string> = {
  NOT_SUBMITTED: 'Não enviado',
  PENDING: 'Em análise',
  VERIFIED: 'Verificado',
  REJECTED: 'Rejeitado',
};

const ACTOR_ROLE_LABELS: Record<string, string> = {
  PATIENT: 'Paciente',
  PSYCHOLOGIST: 'Psicólogo',
  ADMIN: 'Admin',
};

export function AdminDashboard({ user }: { user: AuthUserMe }) {
  const { refreshMe } = useAuth();
  const [tab, setTab] = useState<'crp' | 'support' | 'audit' | 'account'>('crp');
  const [queue, setQueue] = useState<CrpQueueItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetResult, setResetResult] = useState<{
    name: string;
    email: string;
    temporaryPassword: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    const [q, l] = await Promise.all([
      apiFetch<CrpQueueItem[]>('/profiles/admin/crp-queue'),
      apiFetch<AuditLogItem[]>('/profiles/admin/audit-logs?limit=30'),
    ]);
    setQueue(q);
    setLogs(l);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function review(psychologistId: string, status: 'VERIFIED' | 'REJECTED') {
    try {
      await apiFetch(`/profiles/admin/crp/${psychologistId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          notes: status === 'VERIFIED' ? 'CRP conferido no cadastro e-Psi/CFP.' : 'Documento inconsistente.',
        }),
      });
      setMessage(
        `CRP atualizado para ${CRP_STATUS_LABELS[status] || status} e registrado na Trilha de Auditoria!`,
      );
      loadData();
    } catch {
      setMessage('Não foi possível atualizar o status do CRP. Tente novamente.');
    }
  }

  async function toggleDirectory(psychologistId: string, nextListed: boolean) {
    try {
      await apiFetch(`/profiles/admin/psychologists/${psychologistId}/directory`, {
        method: 'PATCH',
        body: JSON.stringify({ isDirectoryListed: nextListed }),
      });
      setMessage(
        nextListed
          ? 'Psicólogo exibido novamente na vitrine pública.'
          : 'Psicólogo ocultado da vitrine pública (acesso mantido apenas via login direto).',
      );
      loadData();
    } catch {
      setMessage('Não foi possível alterar a visibilidade na vitrine.');
    }
  }

  async function handleAdminResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetEmail.trim()) return;
    setResetBusy(true);
    setResetResult(null);
    setMessage(null);
    try {
      const res = await apiFetch<{
        name: string;
        email: string;
        temporaryPassword: string;
        message: string;
      }>('/auth/admin/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail.trim() }),
      });
      setResetResult({
        name: res.name,
        email: res.email,
        temporaryPassword: res.temporaryPassword,
      });
      setResetEmail('');
      setMessage(res.message);
      loadData();
    } catch (err) {
      setMessage(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível gerar uma senha temporária para este e-mail.',
      );
    } finally {
      setResetBusy(false);
    }
  }

  const pendingCount = queue.filter((q) => q.crpStatus === 'PENDING').length;

  return (
    <AppShell
      user={user}
      breadcrumb="Psicolaria • Governança & Beta Fechado"
      title={
        tab === 'crp'
          ? 'Verificação de CRP & Vitrine Pública'
          : tab === 'support'
            ? 'Suporte do Beta — Redefinir Senha'
            : tab === 'account'
              ? 'Minha Conta (Admin)'
              : 'Trilha de Auditoria (LGPD)'
      }
      subtitle="Aprovação de CRP, controle de visibilidade na vitrine, suporte de senha e rastreabilidade sem PII."
      activeNavId={tab}
      onSelectNav={(id) => setTab(id as 'crp' | 'support' | 'audit' | 'account')}
      navItems={[
        { id: 'crp', label: 'Fila de CRP', icon: ShieldCheck, badge: pendingCount },
        { id: 'support', label: 'Reset de Senha', icon: KeyRound },
        { id: 'audit', label: 'Auditoria LGPD', icon: FileSearch },
        { id: 'account', label: 'Minha Conta', icon: UserCog },
      ]}
    >
      {message && (
        <div className="mb-5 rounded-[10px] border border-[#3a7d5a]/25 bg-[#e6f4ec] px-4 py-3 text-sm text-[#1e332a]">
          {message}
        </div>
      )}

      {tab === 'crp' && (
        <section className="psi-card p-6">
          <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
            Profissionais cadastrados
          </h2>
          <div className="mt-4 divide-y divide-[#eeebe6]">
            {queue.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div>
                  <p className="text-sm font-bold text-[#1a2420]">{item.user.name}</p>
                  <p className="text-xs text-[#6b7b75]">
                    {item.user.email} • CRP: <strong className="text-[#1a2420]">{item.crpNumber || 'Não informado'}</strong> •{' '}
                    {item.city || 'Brasil'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      item.crpStatus === 'VERIFIED'
                        ? 'bg-[#e6f4ec] text-[#3a7d5a]'
                        : item.crpStatus === 'PENDING'
                          ? 'bg-[#fef3e2] text-[#c47c2b]'
                          : 'bg-[#f5f3ef] text-[#6b7b75]'
                    }`}
                  >
                    {CRP_STATUS_LABELS[item.crpStatus] || item.crpStatus}
                  </span>

                  <button
                    type="button"
                    onClick={() => toggleDirectory(item.id, !item.isDirectoryListed)}
                    className={`inline-flex items-center gap-1 rounded-[10px] border px-2.5 py-1.5 text-xs font-semibold ${
                      item.isDirectoryListed
                        ? 'border-[#e4e0da] bg-white text-[#6b7b75] hover:border-[#2d4a3e] hover:text-[#1a2420]'
                        : 'border-[#c47c2b]/35 bg-[#fef3e2] text-[#9a5f17]'
                    }`}
                    title={
                      item.isDirectoryListed
                        ? 'Ocultar este perfil da busca pública'
                        : 'Exibir este perfil na busca pública'
                    }
                  >
                    {item.isDirectoryListed ? (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        Na vitrine
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Oculto
                      </>
                    )}
                  </button>

                  {item.crpStatus !== 'VERIFIED' && item.crpNumber && (
                    <button
                      type="button"
                      onClick={() => review(item.id, 'VERIFIED')}
                      className="psi-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Aprovar CRP
                    </button>
                  )}
                  {item.crpStatus === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => review(item.id, 'REJECTED')}
                      className="inline-flex items-center gap-1 rounded-[10px] border border-[#c0392b]/30 px-3 py-1.5 text-xs font-semibold text-[#c0392b] hover:bg-[#fdecea]"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Rejeitar
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'support' && (
        <section className="psi-card max-w-xl space-y-4 p-6">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
              Gerar senha temporária (Suporte Beta)
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#6b7b75]">
              Se algum colega ou paciente esquecer a senha durante o beta fechado, gere uma senha
              temporária segura aqui e envie em privado. Todas as sessões antigas da conta são
              revogadas imediatamente.
            </p>
          </div>
          <form onSubmit={handleAdminResetPassword} className="space-y-3">
            <div>
              <label htmlFor="reset-email" className="mb-1 block text-xs font-bold text-[#1a2420]">
                E-mail da conta
              </label>
              <input
                id="reset-email"
                type="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="colega@email.com"
                className="psi-input min-h-[42px] w-full px-3.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={resetBusy}
              className="psi-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {resetBusy ? 'Gerando...' : 'Gerar senha temporária'}
            </button>
          </form>

          {resetResult && (
            <div className="rounded-[12px] border border-[#2d4a3e]/25 bg-[#e8eeea]/70 p-4 text-xs">
              <p className="font-bold text-[#1a2420]">
                Senha temporária para {resetResult.name} ({resetResult.email}):
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-[8px] border border-[#d8d4ce] bg-white px-3 py-2">
                <code className="text-sm font-extrabold text-[#1e332a]">
                  {resetResult.temporaryPassword}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(resetResult.temporaryPassword);
                    setMessage('Senha temporária copiada! Envie em privado e oriente a troca em Minha Conta.');
                  }}
                  className="psi-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs"
                >
                  <Copy className="h-3 w-3" />
                  Copiar
                </button>
              </div>
              <p className="mt-2 text-[11px] text-[#5f6b66]">
                Esta senha é exibida apenas uma vez. Oriente a pessoa a trocar em Minha Conta após entrar.
              </p>
            </div>
          )}
        </section>
      )}

      {tab === 'account' && (
        <MyAccountPanel
          user={user}
          onRefreshUser={refreshMe}
          onNotify={(n) => setMessage(n.text)}
        />
      )}

      {tab === 'audit' && (
        <section className="psi-card p-6">
          <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
            Registros recentes (imutáveis, sem PII)
          </h2>
          <div className="mt-4 space-y-2.5 md:hidden">
            {logs.map((l) => (
              <div
                key={l.id}
                className="rounded-[10px] border border-[#eeebe6] bg-[#faf8f5] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[11px] font-bold text-[#2d4a3e]">
                    {l.action}
                  </span>
                  <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#1a2420]">
                    {l.actorRole ? ACTOR_ROLE_LABELS[l.actorRole] || l.actorRole : 'Visitante'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#6b7b75]">
                  {l.resourceType} • {new Date(l.createdAt).toLocaleString('pt-BR')}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e4e0da] text-[#6b7b75]">
                  <th className="py-2.5 pr-4">Data/Hora</th>
                  <th className="py-2.5 pr-4">Perfil</th>
                  <th className="py-2.5 pr-4">Ação</th>
                  <th className="py-2.5">Recurso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eeebe6]">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-4 text-[#6b7b75]">
                      {new Date(l.createdAt).toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold text-[#1a2420]">
                      {l.actorRole ? ACTOR_ROLE_LABELS[l.actorRole] || l.actorRole : 'Visitante'}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px] font-semibold text-[#2d4a3e]">
                      {l.action}
                    </td>
                    <td className="py-2.5 text-[#6b7b75]">{l.resourceType}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </AppShell>
  );
}
