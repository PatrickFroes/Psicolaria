'use client';

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSignature,
  FileText,
  Palette,
  Receipt,
  Save,
  Send,
} from 'lucide-react';
import { ApiError, apiFetch, downloadAuthenticatedBlob } from '@/lib/api';

export interface StudioPatient {
  patientId: string;
  name: string;
  email: string;
  contractAccepted: boolean;
  effectiveSessionPriceCents?: number;
  effectiveSessionDurationMinutes?: number;
  effectiveCancellationNoticeHours?: number;
}

export interface StudioSession {
  id: string;
  startsAt: string;
  durationMinutes: number;
  modality?: 'ONLINE' | 'IN_PERSON';
  status: string;
  priceCents: number;
  patient: { id: string; name: string };
  receipt: { id: string; receiptNumber: string } | null;
}

export interface StudioContract {
  id: string;
  patientId: string;
  title: string;
  termsBody: string;
  version: number;
  sessionFeeCents: number;
  cancellationNoticeHours: number;
  acceptedAt: string | null;
  createdAt: string;
  patient: { id: string; user: { name: string } };
}

export interface StudioReceipt {
  id: string;
  sessionId: string;
  patientId?: string;
  receiptNumber: string;
  taxRegime: string;
  payerName: string;
  payerCpfMasked: string | null;
  serviceDescription: string;
  amountCents: number;
  issuedAt: string;
  externalStatus: string;
}

export interface StudioProfileDefaults {
  crpNumber: string | null;
  sessionPriceCents: number;
  sessionDurationMinutes: number;
  cancellationPolicyHours: number;
  taxRegime: 'PF_RECEITA_SAUDE' | 'PJ_NFSE';
  clinicLegalName: string | null;
  clinicAddress: string | null;
  cnpjOrCpf: string | null;
  defaultContractTitle: string | null;
  defaultContractTerms: string | null;
  defaultReceiptDescription: string | null;
  receiptFooterNotes: string | null;
  receiptAccentColor: string;
}

const DEFAULT_CONTRACT_TEMPLATE = `1. DO ATENDIMENTO E SIGILO
As sessões de psicoterapia com {{PSICOLOGO}} (CRP {{CRP}}) têm duração de {{DURACAO}} e seguem rigorosamente o sigilo profissional previsto no Código de Ética Profissional do Psicólogo (CFP).

2. HONORÁRIOS E FREQUÊNCIA
O valor combinado por sessão para {{PACIENTE}} é de {{VALOR}}, com pagamento acordado diretamente com o profissional.

3. REMARCAÇÕES E CANCELAMENTOS
Caso não possa comparecer, o aviso deve ser feito com antecedência mínima de {{CANCELAMENTO_HORAS}} horas para remarcação sem cobrança.

4. AFTERCARE E COMUNICAÇÃO
O espaço de Aftercare e o chat da Psicolaria destinam-se à continuidade terapêutica dentro do horário comercial e não substituem atendimento de emergência (CVV 188).`;

const ACCENT_PRESETS = [
  { hex: '#2D4A3E', name: 'Verde Floresta' },
  { hex: '#1F4E5F', name: 'Azul Petróleo' },
  { hex: '#2B2E34', name: 'Grafite Clássico' },
  { hex: '#8C4F38', name: 'Terracota' },
];

function centsToReais(cents: number) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function reaisToCents(raw: string) {
  const parsed = Number.parseFloat(raw.replace(/[^\d.,]/g, '').replace(',', '.'));
  if (Number.isNaN(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

export function ContractsReceiptsStudio({
  psychologistName,
  profile,
  patients,
  sessions,
  receipts,
  onReload,
  onNotify,
  preselectedSessionForReceipt,
  onClearPreselectedSession,
}: {
  psychologistName: string;
  profile: StudioProfileDefaults | null;
  patients: StudioPatient[];
  sessions: StudioSession[];
  receipts: StudioReceipt[];
  onReload: () => Promise<void>;
  onNotify: (n: { type: 'ok' | 'err'; text: string }) => void;
  preselectedSessionForReceipt: StudioSession | null;
  onClearPreselectedSession: () => void;
}) {
  const [subTab, setSubTab] = useState<'contracts' | 'receipts'>(
    preselectedSessionForReceipt ? 'receipts' : 'contracts',
  );
  const [contracts, setContracts] = useState<StudioContract[]>([]);
  const [historyPatientFilter, setHistoryPatientFilter] = useState<string>('ALL');

  // Modelo padrão de contrato
  const [tplTitle, setTplTitle] = useState('');
  const [tplTerms, setTplTerms] = useState(DEFAULT_CONTRACT_TEMPLATE);
  const [savingTpl, setSavingTpl] = useState(false);

  // Envio customizado de contrato para um paciente
  const [contractPatientId, setContractPatientId] = useState('');
  const [customContractTitle, setCustomContractTitle] = useState('');
  const [customContractFeeReais, setCustomContractFeeReais] = useState('180,00');
  const [customCancelHours, setCustomCancelHours] = useState(24);
  const [customContractBody, setCustomContractBody] = useState('');
  const [sendingContract, setSendingContract] = useState(false);

  // Modelo padrão de recibo PDF
  const [rcTaxRegime, setRcTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>('PF_RECEITA_SAUDE');
  const [rcLegalName, setRcLegalName] = useState('');
  const [rcAddress, setRcAddress] = useState('');
  const [rcDoc, setRcDoc] = useState('');
  const [rcDefaultDesc, setRcDefaultDesc] = useState(
    'Sessão de Psicoterapia Individual ({{DURACAO}}, {{MODALIDADE}}) realizada em {{DATA}} — Código TUSS 50000470',
  );
  const [rcFooterNotes, setRcFooterNotes] = useState(
    'Recibo válido para reembolso de convênio médico e declaração do Imposto de Renda.',
  );
  const [rcAccentColor, setRcAccentColor] = useState('#2D4A3E');
  const [savingRcDefaults, setSavingRcDefaults] = useState(false);

  // Emissão customizada de recibo por sessão
  const [issueSessionId, setIssueSessionId] = useState('');
  const [issuePayerName, setIssuePayerName] = useState('');
  const [issuePayerCpf, setIssuePayerCpf] = useState('');
  const [issueAmountReais, setIssueAmountReais] = useState('180,00');
  const [issueTaxRegime, setIssueTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>(
    'PF_RECEITA_SAUDE',
  );
  const [issueDesc, setIssueDesc] = useState('');
  const [issueFooter, setIssueFooter] = useState('');
  const [issuingReceipt, setIssuingReceipt] = useState(false);

  const loadContracts = async () => {
    try {
      const list = await apiFetch<StudioContract[]>('/clinical/contracts');
      setContracts(list);
    } catch {
      // ignora
    }
  };

  useEffect(() => {
    loadContracts();
  }, []);

  useEffect(() => {
    if (!profile) return;
    setTplTitle(profile.defaultContractTitle || `Contrato Terapêutico — ${psychologistName}`);
    setTplTerms(profile.defaultContractTerms || DEFAULT_CONTRACT_TEMPLATE);
    setCustomContractFeeReais(centsToReais(profile.sessionPriceCents));
    setCustomCancelHours(profile.cancellationPolicyHours);

    setRcTaxRegime(profile.taxRegime);
    setRcLegalName(profile.clinicLegalName || psychologistName);
    setRcAddress(profile.clinicAddress || '');
    setRcDoc(profile.cnpjOrCpf || '');
    setRcDefaultDesc(
      profile.defaultReceiptDescription ||
        'Sessão de Psicoterapia Individual ({{DURACAO}}, {{MODALIDADE}}) realizada em {{DATA}}',
    );
    setRcFooterNotes(
      profile.receiptFooterNotes ||
        'Recibo válido para reembolso de plano de saúde e organização fiscal (Receita Saúde / IR).',
    );
    setRcAccentColor(profile.receiptAccentColor || '#2D4A3E');
    setIssueTaxRegime(profile.taxRegime);
  }, [profile, psychologistName]);

  useEffect(() => {
    if (!contractPatientId && patients.length > 0) {
      setContractPatientId(patients[0].patientId);
    }
  }, [patients, contractPatientId]);

  function resolveContractVariables(
    raw: string,
    patientName: string,
    feeReais: string,
    durationMin: number,
    cancelHours: number,
  ): string {
    return raw
      .replace(/\{\{PACIENTE\}\}/g, patientName)
      .replace(/\{\{PSICOLOGO\}\}/g, psychologistName)
      .replace(/\{\{CRP\}\}/g, profile?.crpNumber || 'Em validação')
      .replace(/\{\{VALOR\}\}/g, `R$ ${feeReais}`)
      .replace(/\{\{DURACAO\}\}/g, `${durationMin} minutos`)
      .replace(/\{\{CANCELAMENTO_HORAS\}\}/g, String(cancelHours));
  }

  // Atualiza rascunho de contrato com os valores individuais do paciente ao trocar paciente ou carregar modelo
  function applyTemplateToCustomContract(targetPatientId = contractPatientId) {
    const patient = patients.find((p) => p.patientId === targetPatientId);
    const feeCents = patient?.effectiveSessionPriceCents ?? profile?.sessionPriceCents ?? 18000;
    const feeStr = centsToReais(feeCents);
    const durMin =
      patient?.effectiveSessionDurationMinutes ?? profile?.sessionDurationMinutes ?? 50;
    const cancelH =
      patient?.effectiveCancellationNoticeHours ?? profile?.cancellationPolicyHours ?? 24;

    setCustomContractFeeReais(feeStr);
    setCustomCancelHours(cancelH);
    setCustomContractTitle(tplTitle || `Contrato Terapêutico — ${psychologistName}`);
    setCustomContractBody(
      resolveContractVariables(tplTerms, patient?.name || 'Paciente', feeStr, durMin, cancelH),
    );
  }

  useEffect(() => {
    if (contractPatientId && !customContractBody && tplTerms) {
      applyTemplateToCustomContract(contractPatientId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractPatientId, tplTerms]);

  // Preenche formulário de emissão customizada quando uma sessão é selecionada (limpando CPF do paciente anterior!)
  const sessionsWithoutReceipt = sessions.filter((s) => !s.receipt);

  function hydrateReceiptFormForSession(session: StudioSession) {
    setIssueSessionId(session.id);
    setIssuePayerName(session.patient.name);
    setIssuePayerCpf('');
    setIssueAmountReais(centsToReais(session.priceCents));
    const dt = new Date(session.startsAt).toLocaleDateString('pt-BR');
    const modPt = session.modality === 'IN_PERSON' ? 'Presencial' : 'Online';
    setIssueDesc(
      rcDefaultDesc
        .replace(/\{\{DURACAO\}\}/g, `${session.durationMinutes} min`)
        .replace(/\{\{DATA\}\}/g, dt)
        .replace(/\{\{MODALIDADE\}\}/g, modPt),
    );
    setIssueFooter(rcFooterNotes);
  }

  useEffect(() => {
    if (preselectedSessionForReceipt) {
      setSubTab('receipts');
      hydrateReceiptFormForSession(preselectedSessionForReceipt);
      onClearPreselectedSession();
    } else if (!issueSessionId && sessionsWithoutReceipt.length > 0) {
      hydrateReceiptFormForSession(sessionsWithoutReceipt[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedSessionForReceipt, sessions.length]);

  async function handleSaveContractTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingTpl(true);
    try {
      await apiFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          defaultContractTitle: tplTitle.trim(),
          defaultContractTerms: tplTerms.trim(),
        }),
      });
      onNotify({ type: 'ok', text: 'Modelo padrão de contrato salvo no seu perfil!' });
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar modelo.',
      });
    } finally {
      setSavingTpl(false);
    }
  }

  async function handleSendCustomContract(e: React.FormEvent) {
    e.preventDefault();
    if (!contractPatientId) return;
    setSendingContract(true);
    try {
      await apiFetch('/clinical/contracts', {
        method: 'POST',
        body: JSON.stringify({
          patientId: contractPatientId,
          title: customContractTitle.trim() || tplTitle.trim(),
          termsBody: customContractBody.trim(),
          sessionFeeCents: reaisToCents(customContractFeeReais),
          cancellationNoticeHours: Number(customCancelHours),
        }),
      });
      onNotify({
        type: 'ok',
        text: 'Contrato personalizado enviado! O paciente já pode revisar e aceitar em 1 clique.',
      });
      await loadContracts();
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao enviar contrato.',
      });
    } finally {
      setSendingContract(false);
    }
  }

  async function handleSaveReceiptTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingRcDefaults(true);
    try {
      await apiFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          taxRegime: rcTaxRegime,
          clinicLegalName: rcLegalName.trim() || undefined,
          clinicAddress: rcAddress.trim(),
          cnpjOrCpf: rcDoc.trim() || undefined,
          defaultReceiptDescription: rcDefaultDesc.trim(),
          receiptFooterNotes: rcFooterNotes.trim(),
          receiptAccentColor: rcAccentColor,
        }),
      });
      onNotify({
        type: 'ok',
        text: 'Modelo de recibo PDF (cor, endereço, descrição e rodapé) salvo com sucesso!',
      });
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar modelo de recibo.',
      });
    } finally {
      setSavingRcDefaults(false);
    }
  }

  async function handleIssueCustomReceipt(e: React.FormEvent) {
    e.preventDefault();
    if (!issueSessionId) return;
    setIssuingReceipt(true);
    try {
      const cleanCpf = issuePayerCpf.replace(/\D/g, '');
      const created = await apiFetch<{ receiptNumber: string }>('/clinical/receipts', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: issueSessionId,
          payerName: issuePayerName.trim() || undefined,
          payerCpf: cleanCpf || undefined,
          taxRegime: issueTaxRegime,
          serviceDescription: issueDesc.trim() || undefined,
          amountCents: reaisToCents(issueAmountReais),
          footerNotes: issueFooter.trim() || undefined,
        }),
      });
      onNotify({
        type: 'ok',
        text: `Recibo customizado ${created.receiptNumber} emitido! Já disponível em PDF para você e seu paciente.`,
      });
      setIssuePayerCpf('');
      setIssueSessionId('');
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Verifique os dados do recibo (CPF deve ter 11 dígitos).',
      });
    } finally {
      setIssuingReceipt(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Seletor de Sub-aba */}
      <div className="inline-flex rounded-[10px] border border-[#e4e0da] bg-white p-1">
        <button
          type="button"
          onClick={() => setSubTab('contracts')}
          className={`inline-flex items-center gap-2 rounded-[8px] px-4 py-2 text-xs font-bold transition ${
            subTab === 'contracts'
              ? 'bg-[#2d4a3e] text-white'
              : 'text-[#6b7b75] hover:text-[#1a2420]'
          }`}
        >
          <FileSignature className="h-3.5 w-3.5" />
          Contratos Terapêuticos ({contracts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('receipts')}
          className={`inline-flex items-center gap-2 rounded-[8px] px-4 py-2 text-xs font-bold transition ${
            subTab === 'receipts'
              ? 'bg-[#2d4a3e] text-white'
              : 'text-[#6b7b75] hover:text-[#1a2420]'
          }`}
        >
          <Receipt className="h-3.5 w-3.5" />
          Recibos PDF &amp; Modelo Fiscal ({receipts.length})
        </button>
      </div>

      {/* ================================================================= */}
      {/* SUB-ABA 1: CONTRATOS TERAPÊUTICOS CUSTOMIZÁVEIS                    */}
      {/* ================================================================= */}
      {subTab === 'contracts' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Coluna Esquerda: Editor do Modelo Padrão */}
          <form onSubmit={handleSaveContractTemplate} className="psi-card space-y-4 p-6 lg:col-span-6">
            <div className="border-b border-[#eeebe6] pb-3">
              <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                Meu Modelo Padrão de Contrato
              </h2>
              <p className="text-xs text-[#6b7b75]">
                Personalize suas cláusulas padrão. Use variáveis dinâmicas que são preenchidas
                automaticamente para cada paciente.
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#1a2420]">
                Título padrão do documento
              </label>
              <input
                type="text"
                required
                value={tplTitle}
                onChange={(e) => setTplTitle(e.target.value)}
                className="psi-input min-h-[42px] w-full px-3.5 text-sm"
              />
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#1a2420]">
                  Texto das cláusulas padrão
                </label>
                <div className="flex flex-wrap gap-1">
                  {['{{PACIENTE}}', '{{VALOR}}', '{{DURACAO}}', '{{CANCELAMENTO_HORAS}}'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setTplTerms((prev) => `${prev} ${v}`)}
                      className="rounded-[6px] bg-[#e8eeea] px-2 py-0.5 font-mono text-[10px] font-bold text-[#2d4a3e] hover:bg-[#d7e5dd]"
                    >
                      +{v}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={10}
                required
                value={tplTerms}
                onChange={(e) => setTplTerms(e.target.value)}
                className="psi-input w-full p-3.5 text-xs leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={savingTpl}
              className="psi-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-xs text-[#2d4a3e]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingTpl ? 'Salvando...' : 'Salvar como meu modelo padrão'}</span>
            </button>
          </form>

          {/* Coluna Direita: Enviar Contrato Personalizado para um Paciente */}
          <form onSubmit={handleSendCustomContract} className="psi-card space-y-4 p-6 lg:col-span-6">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#eeebe6] pb-3">
              <div>
                <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
                  Enviar Contrato Personalizado
                </h2>
                <p className="text-xs text-[#6b7b75]">
                  Ajuste valor, prazo de cancelamento ou cláusulas específicas para um paciente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => applyTemplateToCustomContract()}
                className="rounded-[8px] border border-[#e4e0da] bg-[#faf8f5] px-3 py-1.5 text-[11px] font-bold text-[#2d4a3e] hover:border-[#2d4a3e]"
              >
                Preencher do modelo
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">Paciente</label>
                <select
                  value={contractPatientId}
                  onChange={(e) => {
                    setContractPatientId(e.target.value);
                    applyTemplateToCustomContract(e.target.value);
                  }}
                  className="psi-input min-h-[42px] w-full px-3 text-sm"
                >
                  {patients.map((p) => (
                    <option key={p.patientId} value={p.patientId}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Honorários (R$)
                </label>
                <input
                  type="text"
                  value={customContractFeeReais}
                  onChange={(e) => setCustomContractFeeReais(e.target.value)}
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  Aviso cancel. (h)
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={customCancelHours}
                  onChange={(e) => setCustomCancelHours(Number(e.target.value))}
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">Título</label>
                <input
                  type="text"
                  value={customContractTitle}
                  onChange={(e) => setCustomContractTitle(e.target.value)}
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Texto final que o paciente vai assinar
              </label>
              <textarea
                rows={8}
                required
                minLength={30}
                value={customContractBody}
                onChange={(e) => setCustomContractBody(e.target.value)}
                className="psi-input w-full p-3.5 text-xs leading-relaxed"
              />
            </div>

            <button
              type="submit"
              disabled={sendingContract || !contractPatientId}
              className="psi-btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-xs disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sendingContract ? 'Enviando...' : 'Enviar contrato para aceite do paciente'}</span>
            </button>
          </form>

          {/* Histórico de Contratos Enviados (filtrável por paciente) */}
          <section className="psi-card p-6 lg:col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                Contratos Enviados &amp; Status de Aceite
              </h3>
              {patients.length > 1 && (
                <select
                  aria-label="Filtrar contratos por paciente"
                  value={historyPatientFilter}
                  onChange={(e) => setHistoryPatientFilter(e.target.value)}
                  className="psi-input min-h-[36px] px-3 text-xs"
                >
                  <option value="ALL">Todos os pacientes ({contracts.length})</option>
                  {patients.map((p) => (
                    <option key={p.patientId} value={p.patientId}>
                      Somente {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {(() => {
              const visibleContracts =
                historyPatientFilter === 'ALL'
                  ? contracts
                  : contracts.filter((c) => c.patientId === historyPatientFilter);
              if (visibleContracts.length === 0) {
                return (
                  <p className="mt-2 text-xs text-[#6b7b75]">
                    Nenhum contrato enviado neste filtro.
                  </p>
                );
              }
              return (
                <div className="mt-4 divide-y divide-[#eeebe6]">
                  {visibleContracts.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                      <div>
                        <p className="text-sm font-bold text-[#1a2420]">
                          {c.patient.user.name} — {c.title}{' '}
                          <span className="rounded-[4px] bg-[#f5f3ef] px-1.5 py-0.5 text-[10px] font-semibold text-[#6b7b75]">
                            v{c.version}
                          </span>
                        </p>
                        <p className="text-xs text-[#6b7b75]">
                          Valor: R$ {centsToReais(c.sessionFeeCents)} • Cancelamento:{' '}
                          {c.cancellationNoticeHours}h • Enviado em{' '}
                          {new Date(c.createdAt).toLocaleDateString('pt-BR')}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                          c.acceptedAt
                            ? 'bg-[#e6f4ec] text-[#3a7d5a]'
                            : 'bg-[#fef3e2] text-[#c47c2b]'
                        }`}
                      >
                        {c.acceptedAt ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Aceito em {new Date(c.acceptedAt).toLocaleDateString('pt-BR')}
                          </>
                        ) : (
                          <>
                            <Clock className="h-3.5 w-3.5" />
                            Aguardando aceite
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 2: RECIBOS PDF CUSTOMIZÁVEIS & EMISSÃO POR SESSÃO          */}
      {/* ================================================================= */}
      {subTab === 'receipts' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Coluna Esquerda: Personalização do Modelo de Recibo PDF */}
          <form onSubmit={handleSaveReceiptTemplate} className="psi-card space-y-4 p-6 lg:col-span-6">
            <div className="border-b border-[#eeebe6] pb-3">
              <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                <Palette className="h-5 w-5 text-[#2d4a3e]" />
                Personalizar Modelo de Recibo PDF
              </h2>
              <p className="text-xs text-[#6b7b75]">
                Configure a identidade visual, endereço profissional, texto do serviço e rodapé dos
                seus recibos e declarações de comparecimento.
              </p>
            </div>

            <div>
              <span className="mb-2 block text-xs font-bold text-[#1a2420]">
                Cor de destaque do cabeçalho do PDF
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setRcAccentColor(preset.hex)}
                    className={`inline-flex items-center gap-2 rounded-[8px] border px-3 py-1.5 text-xs font-semibold ${
                      rcAccentColor.toUpperCase() === preset.hex
                        ? 'border-[#1a2420] bg-[#f5f3ef]'
                        : 'border-[#e4e0da] bg-white'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundColor: preset.hex }}
                    />
                    {preset.name}
                  </button>
                ))}
                <input
                  type="color"
                  value={rcAccentColor}
                  onChange={(e) => setRcAccentColor(e.target.value)}
                  aria-label="Escolher cor personalizada"
                  className="h-8 w-10 cursor-pointer rounded-[6px] border border-[#d8d4ce]"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">Regime fiscal</label>
                <select
                  value={rcTaxRegime}
                  onChange={(e) =>
                    setRcTaxRegime(e.target.value as 'PF_RECEITA_SAUDE' | 'PJ_NFSE')
                  }
                  className="psi-input min-h-[40px] w-full px-3 text-xs"
                >
                  <option value="PF_RECEITA_SAUDE">Pessoa Física (Receita Saúde)</option>
                  <option value="PJ_NFSE">Pessoa Jurídica (NFS-e)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                  CPF ou CNPJ (AES-256)
                </label>
                <input
                  type="text"
                  value={rcDoc}
                  onChange={(e) => setRcDoc(e.target.value)}
                  placeholder="Somente números"
                  className="psi-input min-h-[40px] w-full px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Nome / Razão Social exibido no cabeçalho
              </label>
              <input
                type="text"
                value={rcLegalName}
                onChange={(e) => setRcLegalName(e.target.value)}
                className="psi-input min-h-[40px] w-full px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Endereço do consultório / cidade (exigido por convênios para reembolso)
              </label>
              <input
                type="text"
                value={rcAddress}
                onChange={(e) => setRcAddress(e.target.value)}
                placeholder="Ex: Rua Exemplo, 120, Sala 405 — Curitiba/PR"
                className="psi-input min-h-[40px] w-full px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Descrição padrão do atendimento (suporta {'{{DURACAO}}'}, {'{{DATA}}'}, {'{{MODALIDADE}}'})
              </label>
              <textarea
                rows={2}
                value={rcDefaultDesc}
                onChange={(e) => setRcDefaultDesc(e.target.value)}
                className="psi-input w-full p-3 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Observações padrão no rodapé do PDF (ex: Código TUSS, Pix, reembolso)
              </label>
              <textarea
                rows={2}
                value={rcFooterNotes}
                onChange={(e) => setRcFooterNotes(e.target.value)}
                className="psi-input w-full p-3 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={savingRcDefaults}
              className="psi-btn-secondary inline-flex items-center gap-2 px-5 py-2.5 text-xs text-[#2d4a3e]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingRcDefaults ? 'Salvando...' : 'Salvar modelo de recibo PDF'}</span>
            </button>
          </form>

          {/* Coluna Direita: Emitir Recibo Customizado para uma Sessão */}
          <form onSubmit={handleIssueCustomReceipt} className="psi-card space-y-4 p-6 lg:col-span-6">
            <div className="border-b border-[#eeebe6] pb-3">
              <h2 className="font-editorial flex items-center gap-2 text-xl font-bold text-[#1a2420]">
                <FileText className="h-5 w-5 text-[#2d4a3e]" />
                Emitir Recibo Customizado
              </h2>
              <p className="text-xs text-[#6b7b75]">
                Personalize pagador (ex: responsável financeiro), CPF, valor com desconto ou
                descrição antes de gerar o PDF.
              </p>
            </div>

            {sessionsWithoutReceipt.length === 0 ? (
              <div className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-6 text-center text-xs text-[#6b7b75]">
                Todas as suas sessões atuais já possuem recibo emitido! Quando houver uma nova
                sessão, ela aparecerá aqui.
              </div>
            ) : (
              <>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Sessão para faturar
                  </label>
                  <select
                    value={issueSessionId}
                    onChange={(e) => {
                      const found = sessionsWithoutReceipt.find((s) => s.id === e.target.value);
                      if (found) hydrateReceiptFormForSession(found);
                    }}
                    className="psi-input min-h-[42px] w-full px-3 text-sm"
                  >
                    {sessionsWithoutReceipt.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.patient.name} — {new Date(s.startsAt).toLocaleString('pt-BR')} (R${' '}
                        {centsToReais(s.priceCents)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Nome do Pagador / Responsável
                    </label>
                    <input
                      type="text"
                      required
                      value={issuePayerName}
                      onChange={(e) => setIssuePayerName(e.target.value)}
                      className="psi-input min-h-[40px] w-full px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      CPF do Pagador (opcional, 11 dígitos)
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={issuePayerCpf}
                      onChange={(e) => setIssuePayerCpf(e.target.value)}
                      placeholder="Somente números"
                      className="psi-input min-h-[40px] w-full px-3 text-sm"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                      Valor no recibo (R$)
                    </label>
                    <input
                      type="text"
                      required
                      value={issueAmountReais}
                      onChange={(e) => setIssueAmountReais(e.target.value)}
                      className="psi-input min-h-[40px] w-full px-3 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#1a2420]">Regime</label>
                    <select
                      value={issueTaxRegime}
                      onChange={(e) =>
                        setIssueTaxRegime(e.target.value as 'PF_RECEITA_SAUDE' | 'PJ_NFSE')
                      }
                      className="psi-input min-h-[40px] w-full px-3 text-xs"
                    >
                      <option value="PF_RECEITA_SAUDE">PF (Receita Saúde)</option>
                      <option value="PJ_NFSE">PJ (NFS-e)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Descrição do serviço no PDF
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={issueDesc}
                    onChange={(e) => setIssueDesc(e.target.value)}
                    className="psi-input w-full p-3 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                    Observações extras neste recibo
                  </label>
                  <textarea
                    rows={2}
                    value={issueFooter}
                    onChange={(e) => setIssueFooter(e.target.value)}
                    className="psi-input w-full p-3 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  disabled={issuingReceipt || !issueSessionId}
                  className="psi-btn-primary w-full py-3 text-xs disabled:opacity-60"
                >
                  {issuingReceipt ? 'Gerando recibo...' : 'Emitir Recibo Customizado (PDF)'}
                </button>
              </>
            )}
          </form>

          {/* Lista de Recibos Emitidos (filtrável por paciente) */}
          <section className="psi-card space-y-3 p-6 lg:col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-editorial text-lg font-bold text-[#1a2420]">
                Recibos Emitidos &amp; Espelho Fiscal
              </h3>
              {patients.length > 1 && (
                <select
                  aria-label="Filtrar recibos por paciente"
                  value={historyPatientFilter}
                  onChange={(e) => setHistoryPatientFilter(e.target.value)}
                  className="psi-input min-h-[36px] px-3 text-xs"
                >
                  <option value="ALL">Todos os pacientes ({receipts.length})</option>
                  {patients.map((p) => (
                    <option key={p.patientId} value={p.patientId}>
                      Somente {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {(() => {
              const visibleReceipts =
                historyPatientFilter === 'ALL'
                  ? receipts
                  : receipts.filter((r) => {
                      if (r.patientId) return r.patientId === historyPatientFilter;
                      const matchedSession = sessions.find((s) => s.id === r.sessionId);
                      return matchedSession?.patient.id === historyPatientFilter;
                    });
              if (visibleReceipts.length === 0) {
                return (
                  <p className="text-xs text-[#6b7b75]">Nenhum recibo emitido neste filtro.</p>
                );
              }
              return visibleReceipts.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#eeebe6] bg-white p-4"
                >
                  <div>
                    <p className="text-sm font-bold text-[#1a2420]">
                      {r.receiptNumber} — {r.payerName}{' '}
                      {r.payerCpfMasked && (
                        <span className="font-normal text-xs text-[#6b7b75]">
                          (CPF {r.payerCpfMasked})
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#6b7b75]">
                      {(r.amountCents / 100).toLocaleString('pt-BR', {
                        style: 'currency',
                        currency: 'BRL',
                      })}{' '}
                      • {r.taxRegime} • {r.externalStatus}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#9aaba5]">{r.serviceDescription}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthenticatedBlob(`/clinical/receipts/${r.id}/pdf`, `${r.receiptNumber}.pdf`)
                    }
                    className="psi-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar PDF
                  </button>
                </div>
              ));
            })()}
          </section>
        </div>
      )}
    </div>
  );
}
