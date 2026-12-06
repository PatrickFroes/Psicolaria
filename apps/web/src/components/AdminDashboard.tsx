'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileSearch, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { AuthUserMe } from '@/lib/auth-context';
import { AppShell } from './AppShell';

interface CrpQueueItem {
  id: string;
  crpNumber: string | null;
  crpStatus: string;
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
  const [tab, setTab] = useState<'crp' | 'audit'>('crp');
  const [queue, setQueue] = useState<CrpQueueItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);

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

  const pendingCount = queue.filter((q) => q.crpStatus === 'PENDING').length;

  return (
    <AppShell
      user={user}
      breadcrumb="Psicolaria • Governança & Conformidade"
      title={tab === 'crp' ? 'Verificação de CRP (CFP / e-Psi)' : 'Trilha de Auditoria (LGPD)'}
      subtitle="Controle de acesso administrativo e rastreabilidade de operações sensíveis sem exposição de PII."
      activeNavId={tab}
      onSelectNav={(id) => setTab(id as 'crp' | 'audit')}
      navItems={[
        { id: 'crp', label: 'Fila de CRP', icon: ShieldCheck, badge: pendingCount },
        { id: 'audit', label: 'Auditoria LGPD', icon: FileSearch },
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

                <div className="flex items-center gap-2">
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
