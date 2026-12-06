'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Search,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';

export interface FinanceSession {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: string;
  priceCents: number;
  paymentTrackingStatus: string;
  patient: { id: string; name: string };
  receipt: { id: string; receiptNumber: string } | null;
}

export interface FinancePatient {
  patientId: string;
  name: string;
  aftercareStats: { completionRate: number };
}

const FINANCE_SESSION_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  CONFIRMED: 'Confirmada',
  COMPLETED: 'Concluída',
  CANCELLED_BY_PATIENT: 'Cancelada (paciente)',
  CANCELLED_BY_PSYCHOLOGIST: 'Cancelada (psicólogo)',
  NO_SHOW: 'Falta',
};

const FINANCE_PAYMENT_LABELS: Record<string, string> = {
  PAID_EXTERNALLY: 'Pago',
  PENDING: 'Pendente',
  NOT_APPLICABLE: 'Isento / Gratuito',
};

function formatBRL(cents: number) {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function PsychologistFinancePanel({
  sessions,
  patients,
  onReload,
  onOpenPatient,
  onOpenCustomReceipt,
  onNotify,
}: {
  sessions: FinanceSession[];
  patients: FinancePatient[];
  onReload: () => Promise<void>;
  onOpenPatient?: (patientId: string) => void;
  onOpenCustomReceipt: (session: FinanceSession) => void;
  onNotify: (n: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'PAID' | 'NO_RECEIPT'>('ALL');
  const [patientSearch, setPatientSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const normalizedSearch = patientSearch.trim().toLowerCase();

  const scopedSessions = useMemo(
    () =>
      !normalizedSearch
        ? sessions
        : sessions.filter((s) => s.patient.name.toLowerCase().includes(normalizedSearch)),
    [sessions, normalizedSearch],
  );

  const scopedPatients = useMemo(
    () =>
      !normalizedSearch
        ? patients
        : patients.filter((p) => p.name.toLowerCase().includes(normalizedSearch)),
    [patients, normalizedSearch],
  );

  const metrics = useMemo(() => {
    const active = scopedSessions.filter((s) => !s.status.startsWith('CANCELLED'));
    const paidCents = active
      .filter((s) => s.paymentTrackingStatus === 'PAID_EXTERNALLY')
      .reduce((acc, s) => acc + s.priceCents, 0);
    const pendingCents = active
      .filter((s) => s.paymentTrackingStatus === 'PENDING')
      .reduce((acc, s) => acc + s.priceCents, 0);
    const totalProjectedCents = paidCents + pendingCents;
    const completedCount = scopedSessions.filter((s) => s.status === 'COMPLETED').length;
    const noShowCount = scopedSessions.filter((s) => s.status === 'NO_SHOW').length;
    const attendanceDenom = completedCount + noShowCount;
    const attendanceRate =
      attendanceDenom > 0 ? Math.round((completedCount / attendanceDenom) * 100) : 100;

    const avgAftercare =
      scopedPatients.length > 0
        ? Math.round(
            scopedPatients.reduce((acc, p) => acc + p.aftercareStats.completionRate, 0) /
              scopedPatients.length,
          )
        : 0;

    const receiptsCount = scopedSessions.filter((s) => Boolean(s.receipt)).length;

    return {
      paidCents,
      pendingCents,
      totalProjectedCents,
      completedCount,
      attendanceRate,
      avgAftercare,
      receiptsCount,
    };
  }, [scopedSessions, scopedPatients]);

  const filteredSessions = useMemo(() => {
    return scopedSessions.filter((s) => {
      if (filter === 'PENDING') return s.paymentTrackingStatus === 'PENDING' && !s.status.startsWith('CANCELLED');
      if (filter === 'PAID') return s.paymentTrackingStatus === 'PAID_EXTERNALLY';
      if (filter === 'NO_RECEIPT') return !s.receipt && !s.status.startsWith('CANCELLED');
      return true;
    });
  }, [scopedSessions, filter]);

  async function togglePaymentStatus(session: FinanceSession, nextPayment: 'PAID_EXTERNALLY' | 'PENDING') {
    setUpdatingId(session.id);
    try {
      await apiFetch(`/scheduling/sessions/${session.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: session.status,
          paymentTrackingStatus: nextPayment,
        }),
      });
      onNotify({
        type: 'ok',
        text:
          nextPayment === 'PAID_EXTERNALLY'
            ? `Sessão de ${session.patient.name} marcada como paga!`
            : `Sessão de ${session.patient.name} retornada para pendente.`,
      });
      await onReload();
    } catch {
      onNotify({
        type: 'err',
        text: 'Não foi possível atualizar o status de pagamento. Tente novamente.',
      });
    } finally {
      setUpdatingId(null);
    }
  }

  function exportReceitaSaudeCsv() {
    const headers = [
      'Data_Sessao',
      'Paciente',
      'Status_Sessao',
      'Status_Pagamento',
      'Valor_BRL',
      'Numero_Recibo',
    ];
    const rows = sessions
      .filter((s) => !s.status.startsWith('CANCELLED'))
      .map((s) => [
        new Date(s.startsAt).toLocaleDateString('pt-BR'),
        `"${s.patient.name.replace(/"/g, '""')}"`,
        FINANCE_SESSION_LABELS[s.status] || s.status,
        FINANCE_PAYMENT_LABELS[s.paymentTrackingStatus] || s.paymentTrackingStatus,
        (s.priceCents / 100).toFixed(2).replace('.', ','),
        s.receipt?.receiptNumber || 'NAO_EMITIDO',
      ]);

    const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `psicolaria-financeiro-receita-saude-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify({ type: 'ok', text: 'Planilha CSV (padrão Receita Saúde / Excel) exportada!' });
  }

  const paidPct =
    metrics.totalProjectedCents > 0
      ? Math.round((metrics.paidCents / metrics.totalProjectedCents) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* KPIs Financeiros */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="psi-card p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#6b7b75]">
            <span>Recebido (Pago)</span>
            <CheckCircle2 className="h-4 w-4 text-[#3a7d5a]" />
          </div>
          <p className="font-editorial mt-2 text-2xl font-bold text-[#2d4a3e]">
            {formatBRL(metrics.paidCents)}
          </p>
          <p className="mt-1 text-[11px] text-[#6b7b75]">
            {metrics.receiptsCount} recibo(s) fiscal(is) emitido(s)
          </p>
        </div>

        <div className="psi-card p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#6b7b75]">
            <span>A Receber</span>
            <Clock className="h-4 w-4 text-[#c47c2b]" />
          </div>
          <p className="font-editorial mt-2 text-2xl font-bold text-[#c47c2b]">
            {formatBRL(metrics.pendingCents)}
          </p>
          <p className="mt-1 text-[11px] text-[#6b7b75]">Sessões agendadas ou aguardando baixa</p>
        </div>

        <div className="psi-card p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#6b7b75]">
            <span>Previsão Total</span>
            <Wallet className="h-4 w-4 text-[#2d4a3e]" />
          </div>
          <p className="font-editorial mt-2 text-2xl font-bold text-[#1a2420]">
            {formatBRL(metrics.totalProjectedCents)}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ede9e3]">
            <div className="h-full rounded-full bg-[#2d4a3e]" style={{ width: `${paidPct}%` }} />
          </div>
          <p className="mt-1 text-[10px] text-[#6b7b75]">{paidPct}% já realizado</p>
        </div>

        <div className="psi-card p-5">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#6b7b75]">
            <span>Comparecimento</span>
            <TrendingUp className="h-4 w-4 text-[#2d4a3e]" />
          </div>
          <p className="font-editorial mt-2 text-2xl font-bold text-[#1a2420]">
            {metrics.attendanceRate}%
          </p>
          <p className="mt-1 text-[11px] text-[#6b7b75]">
            Adesão média Aftercare: <strong>{metrics.avgAftercare}%</strong>
          </p>
        </div>
      </div>

      {/* Tabela de Lançamentos & Exportação Receita Saúde */}
      <section className="psi-card p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
              Controle Financeiro de Sessões
            </h2>
            <p className="text-xs text-[#6b7b75]">
              Dê baixa manual em pagamentos recebidos externamente (Pix/transferência) e exporte seu
              espelho mensal para Receita Saúde ou contabilidade.
            </p>
          </div>
          <button
            type="button"
            onClick={exportReceitaSaudeCsv}
            className="psi-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV (Receita Saúde / Excel)
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'ALL' as const, label: 'Todos' },
              { id: 'PENDING' as const, label: 'A Receber' },
              { id: 'PAID' as const, label: 'Pagos' },
              { id: 'NO_RECEIPT' as const, label: 'Sem Recibo' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-[8px] px-3.5 py-1.5 text-xs font-bold transition ${
                  filter === f.id
                    ? 'bg-[#2d4a3e] text-white'
                    : 'border border-[#e4e0da] bg-[#faf8f5] text-[#6b7b75]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {patients.length > 1 && (
            <div className="relative w-full min-w-0 sm:w-auto sm:min-w-[220px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#9aaba5]" />
              <input
                type="text"
                aria-label="Filtrar financeiro por nome do paciente"
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                placeholder="Filtrar por paciente..."
                className="psi-input min-h-[36px] w-full pr-3 pl-8 text-xs"
              />
            </div>
          )}
        </div>

        {/* Cards mobile (< md) */}
        <div className="space-y-3 md:hidden">
          {filteredSessions.map((s) => {
            const isPaid = s.paymentTrackingStatus === 'PAID_EXTERNALLY';
            return (
              <div
                key={s.id}
                className="rounded-[12px] border border-[#e4e0da] bg-[#faf8f5] p-4 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#1a2420]">{s.patient.name}</p>
                    <p className="text-[11px] text-[#6b7b75]">
                      {new Date(s.startsAt).toLocaleDateString('pt-BR')} •{' '}
                      <strong className="text-[#2d4a3e]">{formatBRL(s.priceCents)}</strong>
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      isPaid ? 'bg-[#e6f4ec] text-[#3a7d5a]' : 'bg-[#fef3e2] text-[#c47c2b]'
                    }`}
                  >
                    {FINANCE_PAYMENT_LABELS[s.paymentTrackingStatus] || s.paymentTrackingStatus}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={updatingId === s.id}
                    onClick={() =>
                      togglePaymentStatus(s, isPaid ? 'PENDING' : 'PAID_EXTERNALLY')
                    }
                    className="psi-btn-secondary flex-1 py-2 text-xs"
                  >
                    {isPaid ? 'Marcar Pendente' : 'Dar Baixa (Pago)'}
                  </button>
                  {!s.receipt && !s.status.startsWith('CANCELLED') && (
                    <button
                      type="button"
                      onClick={() => onOpenCustomReceipt(s)}
                      className="psi-btn-primary inline-flex items-center gap-1 px-3.5 py-2 text-xs"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Recibo
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#e4e0da] text-[#6b7b75]">
                <th className="py-2.5 pr-4">Data</th>
                <th className="py-2.5 pr-4">Paciente</th>
                <th className="py-2.5 pr-4">Valor</th>
                <th className="py-2.5 pr-4">Pagamento</th>
                <th className="py-2.5 pr-4">Recibo</th>
                <th className="py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeebe6]">
              {filteredSessions.map((s) => {
                const isPaid = s.paymentTrackingStatus === 'PAID_EXTERNALLY';
                return (
                  <tr key={s.id}>
                    <td className="py-3 pr-4 text-[#6b7b75]">
                      {new Date(s.startsAt).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="py-3 pr-4 font-bold text-[#1a2420]">
                      {onOpenPatient ? (
                        <button
                          type="button"
                          onClick={() => onOpenPatient(s.patient.id)}
                          className="text-left hover:text-[#2d4a3e] hover:underline"
                        >
                          {s.patient.name}
                        </button>
                      ) : (
                        s.patient.name
                      )}
                    </td>
                    <td className="py-3 pr-4 font-bold text-[#2d4a3e]">
                      {formatBRL(s.priceCents)}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          isPaid
                            ? 'bg-[#e6f4ec] text-[#3a7d5a]'
                            : 'bg-[#fef3e2] text-[#c47c2b]'
                        }`}
                      >
                        {FINANCE_PAYMENT_LABELS[s.paymentTrackingStatus] || s.paymentTrackingStatus}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-[#6b7b75]">
                      {s.receipt ? s.receipt.receiptNumber : '—'}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          disabled={updatingId === s.id}
                          onClick={() =>
                            togglePaymentStatus(s, isPaid ? 'PENDING' : 'PAID_EXTERNALLY')
                          }
                          className="psi-btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          {isPaid ? 'Marcar Pendente' : 'Dar Baixa (Pago)'}
                        </button>
                        {!s.receipt && !s.status.startsWith('CANCELLED') && (
                          <button
                            type="button"
                            onClick={() => onOpenCustomReceipt(s)}
                            className="psi-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px]"
                          >
                            <FileText className="h-3 w-3" />
                            Recibo
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
