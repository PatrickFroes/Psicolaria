'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  FileCheck2,
  FileSignature,
  Palette,
  Repeat,
  Save,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AftercareBlock } from '@psicolaria/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { AftercareBlocksEditor, sanitizeAftercareBlocks } from './AftercareBlocksEditor';
import { StudioProfileDefaults } from './ContractsReceiptsStudio';
import { StudioTemplateItem } from './PsychologistAftercareStudio';

export type ClinicTemplatesSection = 'library' | 'intake' | 'contract' | 'receipt';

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

export function PsychologistTemplatesHub({
  psychologistName,
  profile,
  templates,
  initialSection,
  onReload,
  onNotify,
}: {
  psychologistName: string;
  profile: StudioProfileDefaults | null;
  templates: StudioTemplateItem[];
  initialSection?: ClinicTemplatesSection;
  onReload: () => Promise<void>;
  onNotify: (n: { type: 'ok' | 'err'; text: string }) => void;
}) {
  const [section, setSection] = useState<ClinicTemplatesSection>(initialSection || 'library');

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  // 1. Biblioteca de Aftercare
  const [libSearch, setLibSearch] = useState('');
  const [libKind, setLibKind] = useState<'ALL' | 'TASK' | 'RECOMMENDATION'>('ALL');

  // 2. Questionário de Acolhimento Inicial
  const [intakeEnabled, setIntakeEnabled] = useState(false);
  const [intakeTitle, setIntakeTitle] = useState('Questionário de Acolhimento Inicial');
  const [intakeIntroText, setIntakeIntroText] = useState('');
  const [intakeBlocks, setIntakeBlocks] = useState<AftercareBlock[]>([]);
  const [savingIntake, setSavingIntake] = useState(false);

  // 3. Modelo de Contrato
  const [tplTitle, setTplTitle] = useState('');
  const [tplTerms, setTplTerms] = useState(DEFAULT_CONTRACT_TEMPLATE);
  const [savingContractTpl, setSavingContractTpl] = useState(false);

  // 4. Modelo de Recibo PDF
  const [rcTaxRegime, setRcTaxRegime] = useState<'PF_RECEITA_SAUDE' | 'PJ_NFSE'>('PF_RECEITA_SAUDE');
  const [rcLegalName, setRcLegalName] = useState('');
  const [rcAddress, setRcAddress] = useState('');
  const [rcDoc, setRcDoc] = useState('');
  const [rcDefaultDesc, setRcDefaultDesc] = useState(
    'Sessão de Psicoterapia Individual ({{DURACAO}}, {{MODALIDADE}}) realizada em {{DATA}}',
  );
  const [rcFooterNotes, setRcFooterNotes] = useState(
    'Recibo válido para reembolso de plano de saúde e organização fiscal (Receita Saúde / IR).',
  );
  const [rcAccentColor, setRcAccentColor] = useState('#2D4A3E');
  const [savingReceiptTpl, setSavingReceiptTpl] = useState(false);

  useEffect(() => {
    apiFetch<{
      intakeEnabled: boolean;
      intakeTitle: string;
      intakeIntroText: string;
      intakeBlocks: AftercareBlock[];
    }>('/clinical/intake-template/me')
      .then((tpl) => {
        setIntakeEnabled(tpl.intakeEnabled);
        setIntakeTitle(tpl.intakeTitle || 'Questionário de Acolhimento Inicial');
        setIntakeIntroText(tpl.intakeIntroText || '');
        setIntakeBlocks(tpl.intakeBlocks || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!profile) return;
    setTplTitle(profile.defaultContractTitle || `Contrato Terapêutico — ${psychologistName}`);
    setTplTerms(profile.defaultContractTerms || DEFAULT_CONTRACT_TEMPLATE);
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
  }, [profile, psychologistName]);

  const filteredTemplates = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (libKind !== 'ALL' && t.kind !== libKind) return false;
      if (q) {
        const hay = `${t.title} ${t.description || ''} ${t.customCategoryLabel || ''} ${t.customTypeLabel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [templates, libSearch, libKind]);

  async function handleDeleteTemplate(id: string) {
    try {
      await apiFetch(`/aftercare/templates/${id}`, { method: 'DELETE' });
      onNotify({ type: 'ok', text: 'Modelo removido da sua biblioteca.' });
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao remover modelo.',
      });
    }
  }

  async function handleSaveIntake(e: React.FormEvent) {
    e.preventDefault();
    setSavingIntake(true);
    try {
      const sanitized = sanitizeAftercareBlocks(intakeBlocks);
      await apiFetch('/clinical/intake-template/me', {
        method: 'PUT',
        body: JSON.stringify({
          intakeEnabled,
          intakeTitle: intakeTitle.trim() || 'Questionário de Acolhimento Inicial',
          intakeIntroText: intakeIntroText.trim() || undefined,
          intakeBlocks: sanitized,
        }),
      });
      onNotify({
        type: 'ok',
        text: intakeEnabled
          ? 'Questionário de Acolhimento Inicial salvo e ativado para seus pacientes!'
          : 'Configuração de Acolhimento Inicial salva (desativado).',
      });
    } catch (err) {
      onNotify({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Erro ao salvar questionário.',
      });
    } finally {
      setSavingIntake(false);
    }
  }

  async function handleSaveContractTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingContractTpl(true);
    try {
      await apiFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          defaultContractTitle: tplTitle.trim(),
          defaultContractTerms: tplTerms.trim(),
        }),
      });
      onNotify({ type: 'ok', text: 'Modelo padrão de contrato salvo!' });
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar modelo de contrato.',
      });
    } finally {
      setSavingContractTpl(false);
    }
  }

  async function handleSaveReceiptTemplate(e: React.FormEvent) {
    e.preventDefault();
    setSavingReceiptTpl(true);
    try {
      await apiFetch('/profiles/psychologist/me', {
        method: 'PATCH',
        body: JSON.stringify({
          taxRegime: rcTaxRegime,
          clinicLegalName: rcLegalName.trim() || undefined,
          clinicAddress: rcAddress.trim(),
          cnpjOrCpf: rcDoc.trim() || undefined,
          defaultReceiptDescription: rcDefaultDesc.trim() || undefined,
          receiptFooterNotes: rcFooterNotes.trim() || undefined,
          receiptAccentColor: rcAccentColor,
        }),
      });
      onNotify({ type: 'ok', text: 'Modelo de recibo PDF atualizado!' });
      await onReload();
    } catch (err) {
      onNotify({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Erro ao salvar modelo de recibo.',
      });
    } finally {
      setSavingReceiptTpl(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-1.5 rounded-[12px] border border-[#e4e0da] bg-white p-2">
        {(
          [
            { id: 'library', label: `Biblioteca de Aftercare (${templates.length})`, icon: Sparkles },
            { id: 'intake', label: 'Acolhimento Inicial', icon: FileCheck2 },
            { id: 'contract', label: 'Modelo de Contrato', icon: FileSignature },
            { id: 'receipt', label: 'Modelo de Recibo PDF', icon: Palette },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#2d4a3e] text-white'
                  : 'text-[#6b7b75] hover:bg-[#f5f3ef] hover:text-[#1a2420]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. BIBLIOTECA PESSOAL DE AFTERCARE */}
      {section === 'library' && (
        <section className="psi-card space-y-4 p-6">
          <div className="border-b border-[#eeebe6] pb-3">
            <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
              Minha Biblioteca de Aftercare
            </h2>
            <p className="text-xs text-[#6b7b75]">
              Modelos autorais de atividades e recomendações que você salvou para reutilizar e
              adaptar rapidamente dentro da pasta de qualquer paciente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#9aaba5]" />
              <input
                type="text"
                value={libSearch}
                onChange={(e) => setLibSearch(e.target.value)}
                placeholder="Buscar nos seus modelos..."
                className="psi-input min-h-[38px] w-full pr-3 pl-9 text-xs"
              />
            </div>

            <div className="inline-flex rounded-[8px] border border-[#e4e0da] bg-[#faf8f5] p-0.5 text-xs">
              {(
                [
                  { id: 'ALL', label: 'Todos' },
                  { id: 'TASK', label: 'Atividades' },
                  { id: 'RECOMMENDATION', label: 'Recomendações' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLibKind(f.id)}
                  className={`rounded-[6px] px-3 py-1 font-bold transition ${
                    libKind === f.id
                      ? 'bg-[#2d4a3e] text-white'
                      : 'text-[#6b7b75] hover:text-[#1a2420]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <div className="rounded-[10px] border border-dashed border-[#d8d4ce] bg-[#faf8f5] p-8 text-center text-xs text-[#6b7b75]">
              {templates.length === 0
                ? 'Você ainda não salvou modelos próprios. Ao criar uma atividade ou recomendação para um paciente, marque “Salvar na Biblioteca da Clínica” para vê-la aqui.'
                : 'Nenhum modelo encontrado para esse filtro.'}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredTemplates.map((tpl) => {
                const blocksCount = Array.isArray(tpl.customBlocks) ? tpl.customBlocks.length : 0;
                return (
                  <div
                    key={tpl.id}
                    className="flex flex-col justify-between gap-3 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-[4px] bg-white px-2 py-0.5 text-[10px] font-bold text-[#2d4a3e]">
                            {tpl.kind === 'TASK' ? (
                              <Sparkles className="h-3 w-3" />
                            ) : (
                              <BookOpen className="h-3 w-3" />
                            )}
                            {tpl.kind === 'TASK'
                              ? tpl.customCategoryLabel || 'Atividade'
                              : tpl.customTypeLabel || tpl.recommendationType || 'Recomendação'}
                          </span>
                          {tpl.allowMultipleEntries && (
                            <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#e8f1f5] px-2 py-0.5 text-[10px] font-bold text-[#24556b]">
                              <Repeat className="h-3 w-3" />
                              Contínuo
                            </span>
                          )}
                          {blocksCount > 0 && (
                            <span className="text-[10px] text-[#6b7b75]">
                              {blocksCount} bloco(s)
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteTemplate(tpl.id)}
                          title="Excluir modelo"
                          className="rounded-[6px] p-1 text-[#9aaba5] hover:bg-[#fdecea] hover:text-[#7a3434]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <h3 className="mt-1.5 text-sm font-bold text-[#1a2420]">{tpl.title}</h3>
                      {tpl.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-[#6b7b75]">
                          {tpl.description}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 2. QUESTIONÁRIO DE ACOLHIMENTO INICIAL */}
      {section === 'intake' && (
        <form onSubmit={handleSaveIntake} className="psi-card space-y-5 p-6">
          <div className="border-b border-[#eeebe6] pb-3">
            <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
              Questionário de Acolhimento Inicial
            </h2>
            <p className="text-xs text-[#6b7b75]">
              Quando ativado, novos pacientes vinculados recebem este questionário de chegada para
              responder antes da primeira sessão. As respostas individuais aparecem dentro da pasta de
              cada paciente.
            </p>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-[#e4e0da] bg-[#faf8f5] p-3.5 text-xs font-bold text-[#1a2420]">
            <input
              type="checkbox"
              checked={intakeEnabled}
              onChange={(e) => setIntakeEnabled(e.target.checked)}
              className="h-4 w-4 accent-[#2d4a3e]"
            />
            <span>Ativar Questionário de Acolhimento Inicial para novos pacientes</span>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Título exibido ao paciente
              </label>
              <input
                type="text"
                value={intakeTitle}
                onChange={(e) => setIntakeTitle(e.target.value)}
                className="psi-input min-h-[40px] w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Mensagem de boas-vindas (opcional)
              </label>
              <input
                type="text"
                value={intakeIntroText}
                onChange={(e) => setIntakeIntroText(e.target.value)}
                placeholder="Ex: Responda apenas o que se sentir confortável em compartilhar."
                className="psi-input min-h-[40px] w-full px-3 text-sm"
              />
            </div>
          </div>

          <AftercareBlocksEditor
            blocks={intakeBlocks}
            onChange={setIntakeBlocks}
            heading="Perguntas do seu questionário de chegada"
            subtitle="Monte livremente com textos, escalas e escolhas."
            previewLabel="o novo paciente"
          />

          <button
            type="submit"
            disabled={savingIntake}
            className="psi-btn-primary inline-flex min-h-[44px] items-center gap-2 px-6 text-xs disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {savingIntake ? 'Salvando...' : 'Salvar Questionário de Acolhimento'}
          </button>
        </form>
      )}

      {/* 3. MODELO PADRÃO DE CONTRATO */}
      {section === 'contract' && (
        <form onSubmit={handleSaveContractTemplate} className="psi-card space-y-4 p-6">
          <div className="border-b border-[#eeebe6] pb-3">
            <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
              Modelo Padrão de Contrato Terapêutico
            </h2>
            <p className="text-xs text-[#6b7b75]">
              Usado como base ao enviar um contrato dentro da pasta de cada paciente. As variáveis
              são preenchidas automaticamente com os dados e combinados individuais de cada pessoa.
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              '{{PACIENTE}}',
              '{{PSICOLOGO}}',
              '{{CRP}}',
              '{{VALOR}}',
              '{{DURACAO}}',
              '{{CANCELAMENTO_HORAS}}',
            ].map((v) => (
              <span
                key={v}
                className="rounded-[6px] bg-[#f5f3ef] px-2 py-0.5 font-mono font-semibold text-[#2d4a3e]"
              >
                {v}
              </span>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">Título padrão</label>
            <input
              type="text"
              required
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              className="psi-input min-h-[42px] w-full px-3.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">
              Cláusulas padrão
            </label>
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
            disabled={savingContractTpl}
            className="psi-btn-primary inline-flex min-h-[44px] items-center gap-2 px-6 text-xs disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {savingContractTpl ? 'Salvando...' : 'Salvar Modelo de Contrato'}
          </button>
        </form>
      )}

      {/* 4. MODELO PADRÃO DE RECIBO PDF */}
      {section === 'receipt' && (
        <form onSubmit={handleSaveReceiptTemplate} className="psi-card space-y-4 p-6">
          <div className="border-b border-[#eeebe6] pb-3">
            <h2 className="font-editorial text-xl font-bold text-[#1a2420]">
              Identidade e Padrões do Recibo PDF
            </h2>
            <p className="text-xs text-[#6b7b75]">
              Configure cor, dados fiscais, endereço e texto padrão aplicados aos recibos emitidos
              para seus pacientes.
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
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">CPF ou CNPJ</label>
              <input
                type="text"
                value={rcDoc}
                onChange={(e) => setRcDoc(e.target.value)}
                placeholder="Somente números"
                className="psi-input min-h-[40px] w-full px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#1a2420]">
                Nome / Razão Social no cabeçalho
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
                Endereço do consultório / cidade
              </label>
              <input
                type="text"
                value={rcAddress}
                onChange={(e) => setRcAddress(e.target.value)}
                placeholder="Ex: Rua Exemplo, 120 — Curitiba/PR"
                className="psi-input min-h-[40px] w-full px-3.5 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#1a2420]">
              Descrição padrão do atendimento (suporta {'{{DURACAO}}'}, {'{{DATA}}'},{' '}
              {'{{MODALIDADE}}'})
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
              Observações padrão no rodapé do PDF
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
            disabled={savingReceiptTpl}
            className="psi-btn-primary inline-flex min-h-[44px] items-center gap-2 px-6 text-xs disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {savingReceiptTpl ? 'Salvando...' : 'Salvar Modelo de Recibo PDF'}
          </button>
        </form>
      )}
    </div>
  );
}
