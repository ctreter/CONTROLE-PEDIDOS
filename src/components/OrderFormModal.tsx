import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileUp,
  Loader2,
  Paperclip,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CLASSIFICACOES_PADRAO,
  PurchaseOrder,
  QuoteAttachment,
  Store,
  Supplier,
} from '../types';
import {
  formatChamadoInput,
  formatCnpj,
  formatCurrencyBRL,
  formatStoreLocal,
  isValidCnpjFormat,
  normalizeChamado,
  parseCurrencyInput,
  toLocalDateTimeInputValue,
} from '../utils/formatters';
import {
  downloadQuoteAttachment,
  ExtractedQuoteData,
  formatFileSize,
  parseQuoteWithAI,
  QUOTE_FILE_ACCEPT,
  readQuoteFile,
} from '../utils/quoteAttachment';
import { PdfPreviewModal } from './PdfPreviewModal';
import { SearchableSelect, SelectOption } from './SearchableSelect';

export interface InitialQuoteDraft {
  attachment: QuoteAttachment;
  extracted?: ExtractedQuoteData;
  extractedValor?: number;
  parseError?: string;
}

interface OrderFormModalProps {
  open: boolean;
  editingOrder: PurchaseOrder | null;
  initialQuoteDraft?: InitialQuoteDraft | null;
  stores: Store[];
  suppliers: Supplier[];
  onClose: () => void;
  onSave: (
    orderData: Omit<PurchaseOrder, 'id'>,
    existingId?: string
  ) => void;
  onRequestNewSupplier: (onCreated: (created: Supplier) => void) => void;
  onAutoRegisterSupplier: (input: {
    nome: string;
    cnpj: string;
    telefone?: string;
    email?: string;
    dadosPagamento?: string;
  }) => Supplier;
}

export function OrderFormModal({
  open,
  editingOrder,
  initialQuoteDraft,
  stores,
  suppliers,
  onClose,
  onSave,
  onRequestNewSupplier,
  onAutoRegisterSupplier,
}: OrderFormModalProps) {
  const [dataInsercao, setDataInsercao] = useState('');
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [localOverride, setLocalOverride] = useState('');
  const [chamado, setChamado] = useState('');
  const [classificacao, setClassificacao] = useState<string>('PEDIDO DE COMPRAS');
  const [descricao, setDescricao] = useState('');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [valorInput, setValorInput] = useState('');
  const [orcamentoAnexo, setOrcamentoAnexo] = useState<QuoteAttachment | undefined>(
    undefined
  );
  const [isParsingQuote, setIsParsingQuote] = useState(false);
  const [quoteHint, setQuoteHint] = useState('');
  const [quoteWarning, setQuoteWarning] = useState('');
  const [previewQuoteOpen, setPreviewQuoteOpen] = useState(false);
  const quoteInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');

  const storeOptions: SelectOption[] = useMemo(
    () =>
      stores.map((s) => ({
        value: s.id,
        label: `Loja ${s.codigo} — ${s.cidade} / ${s.uf}`,
        sublabel: s.cnpj,
        searchText: `${s.codigo} ${s.cidade} ${s.uf} ${s.cnpj} ${s.endereco}`,
      })),
    [stores]
  );

  const activeSuppliers = useMemo(
    () => suppliers.filter((s) => s.ativo || s.id === editingOrder?.supplierId),
    [suppliers, editingOrder]
  );

  const supplierOptions: SelectOption[] = useMemo(
    () =>
      activeSuppliers.map((sup) => ({
        value: sup.id,
        label: sup.nome,
        sublabel: sup.cnpj,
        searchText: `${sup.nome} ${sup.cnpj}`,
      })),
    [activeSuppliers]
  );

  const selectedStore = useMemo(
    () => stores.find((s) => s.id === selectedStoreId) || null,
    [stores, selectedStoreId]
  );

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId) || null,
    [suppliers, selectedSupplierId]
  );

  const applyExtractedQuote = useCallback(
    (
      attachment: QuoteAttachment,
      extracted?: ExtractedQuoteData,
      fallbackValor?: number,
      parseError?: string
    ) => {
      setOrcamentoAnexo(attachment);
      setQuoteWarning('');

      if (!extracted) {
        if (fallbackValor && fallbackValor > 0) {
          setValorInput(
            fallbackValor.toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })
          );
          setQuoteHint(
            `Orçamento "${attachment.nome}" anexado e valor (${formatCurrencyBRL(
              fallbackValor
            )}) preenchido.`
          );
        } else {
          setQuoteHint(`Orçamento "${attachment.nome}" anexado ao pedido.`);
        }
        if (parseError) {
          setQuoteWarning(parseError);
        }
        return;
      }

      const notes: string[] = [];

      // 1. Store matching (codigo or CNPJ)
      const extractedStoreCode = (extracted.lojaCodigo || '').replace(/\D/g, '');
      const extractedStoreCnpj = (extracted.lojaCnpj || '').replace(/\D/g, '');
      const matchedStore =
        stores.find((s) => extractedStoreCode && s.codigo === extractedStoreCode) ||
        stores.find(
          (s) =>
            extractedStoreCnpj.length === 14 &&
            s.cnpj.replace(/\D/g, '') === extractedStoreCnpj
        );
      if (matchedStore) {
        setSelectedStoreId(matchedStore.id);
        setLocalOverride(formatStoreLocal(matchedStore));
        notes.push(`Loja ${matchedStore.codigo}`);
      }

      // 2. Chamado
      if (extracted.chamado) {
        const normChamado = normalizeChamado(extracted.chamado);
        if (normChamado) {
          setChamado(normChamado);
          notes.push(`Chamado ${normChamado}`);
        }
      }

      // 3. Classificação
      if (extracted.classificacao) {
        const upperClass = extracted.classificacao.toUpperCase();
        if (upperClass.includes('PREVENT')) {
          setClassificacao('PREVENTIVA');
        } else if (upperClass.includes('EMERG')) {
          setClassificacao('EMERGENCIAL');
        } else if (upperClass.includes('REQUISI')) {
          setClassificacao('REQUISIÇÃO COMPRAS');
        } else if (upperClass.includes('PEDIDO') || upperClass.includes('SPOT')) {
          setClassificacao('PEDIDO DE COMPRAS');
        }
      }

      // 4. Descrição
      if (extracted.descricao) {
        setDescricao(extracted.descricao);
        notes.push('Descrição');
      }

      // 5. Valor
      const valorFinal =
        extracted.valorTotal > 0 ? extracted.valorTotal : fallbackValor || 0;
      if (valorFinal > 0) {
        setValorInput(
          valorFinal.toLocaleString('pt-BR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        );
        notes.push(`Valor ${formatCurrencyBRL(valorFinal)}`);
      }

      // 6. Supplier matching or auto-registration
      const cnpjDigits = (extracted.fornecedorCnpj || '').replace(/\D/g, '');
      const supNameClean = extracted.fornecedorNome.trim();

      let matchedSupplier =
        (cnpjDigits.length === 14
          ? suppliers.find((s) => s.cnpj.replace(/\D/g, '') === cnpjDigits)
          : undefined) ||
        (supNameClean
          ? suppliers.find(
              (s) => s.nome.trim().toLowerCase() === supNameClean.toLowerCase()
            )
          : undefined);

      if (matchedSupplier) {
        setSelectedSupplierId(matchedSupplier.id);
        notes.push(`Fornecedor ${matchedSupplier.nome}`);
      } else if (supNameClean && cnpjDigits.length === 14 && isValidCnpjFormat(cnpjDigits)) {
        const formattedCnpj = formatCnpj(cnpjDigits);
        const created = onAutoRegisterSupplier({
          nome: supNameClean,
          cnpj: formattedCnpj,
          telefone: extracted.fornecedorTelefone,
          email: extracted.fornecedorEmail,
          dadosPagamento: extracted.fornecedorDadosPagamento,
        });
        setSelectedSupplierId(created.id);
        notes.push(`Novo fornecedor cadastrado: ${created.nome} (${created.cnpj})`);
      } else if (supNameClean) {
        setQuoteWarning(
          `Fornecedor "${supNameClean}" identificado no orçamento, mas sem CNPJ completo de 14 dígitos para cadastro automático.`
        );
      }

      setQuoteHint(
        notes.length > 0
          ? `Leitura concluída: ${notes.join(' · ')}. Revise os campos antes de salvar.`
          : `Orçamento "${attachment.nome}" anexado. Revise os campos do formulário.`
      );
    },
    [onAutoRegisterSupplier, stores, suppliers]
  );

  useEffect(() => {
    if (!open) return;

    setQuoteHint('');
    setQuoteWarning('');
    setPreviewQuoteOpen(false);
    setIsParsingQuote(false);
    setError('');

    if (editingOrder) {
      setDataInsercao(toLocalDateTimeInputValue(editingOrder.dataInsercao));

      const matchedStore =
        stores.find((s) => s.id === editingOrder.storeId) ||
        stores.find((s) => s.codigo === editingOrder.loja);
      setSelectedStoreId(matchedStore ? matchedStore.id : '');
      setLocalOverride(editingOrder.local);

      setChamado(editingOrder.chamado);

      const normalizedLegacy =
        editingOrder.classificacao.trim().toUpperCase() === 'REQUISIÇÃO COMPRA'
          ? 'REQUISIÇÃO COMPRAS'
          : editingOrder.classificacao;
      const isAllowed = (CLASSIFICACOES_PADRAO as readonly string[]).includes(
        normalizedLegacy
      );
      setClassificacao(
        isAllowed ? normalizedLegacy : 'PEDIDO DE COMPRAS'
      );

      setDescricao(editingOrder.descricao);

      const matchedSupplier =
        suppliers.find((s) => s.id === editingOrder.supplierId) ||
        suppliers.find((s) => s.cnpj === editingOrder.cnpjFornecedor);
      setSelectedSupplierId(matchedSupplier ? matchedSupplier.id : '');

      setValorInput(
        editingOrder.valor.toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      );
      setOrcamentoAnexo(editingOrder.orcamentoAnexo);
    } else {
      setDataInsercao(toLocalDateTimeInputValue());
      setSelectedStoreId('');
      setLocalOverride('');
      setChamado('');
      setClassificacao('PEDIDO DE COMPRAS');
      setDescricao('');
      setSelectedSupplierId('');
      setValorInput('');
      setOrcamentoAnexo(undefined);

      if (initialQuoteDraft) {
        applyExtractedQuote(
          initialQuoteDraft.attachment,
          initialQuoteDraft.extracted,
          initialQuoteDraft.extractedValor,
          initialQuoteDraft.parseError
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingOrder, initialQuoteDraft]);

  if (!open) return null;

  const handleStoreChange = (storeId: string) => {
    setSelectedStoreId(storeId);
    const st = stores.find((s) => s.id === storeId);
    if (st) {
      setLocalOverride(formatStoreLocal(st));
    } else {
      setLocalOverride('');
    }
  };

  const handleSupplierChange = (supId: string) => {
    setSelectedSupplierId(supId);
  };

  const handleValorBlur = () => {
    if (!valorInput.trim()) return;
    const numeric = parseCurrencyInput(valorInput);
    setValorInput(
      numeric.toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  };

  const handleQuoteFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setQuoteHint('');
    setQuoteWarning('');
    setIsParsingQuote(true);
    try {
      const { attachment, extractedValor } = await readQuoteFile(file);
      setOrcamentoAnexo(attachment);
      try {
        const extracted = await parseQuoteWithAI(attachment);
        applyExtractedQuote(attachment, extracted, extractedValor);
      } catch (aiErr) {
        const msg =
          aiErr instanceof Error
            ? aiErr.message
            : 'Leitura automática indisponível para este arquivo.';
        applyExtractedQuote(attachment, undefined, extractedValor, msg);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível importar o arquivo.'
      );
    } finally {
      setIsParsingQuote(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!selectedStore) {
      setError('Selecione uma loja da base cadastrada.');
      return;
    }
    const formattedChamado = chamado.trim() ? normalizeChamado(chamado) : '';
    if (!descricao.trim()) {
      setError('Descreva a solicitação do pedido.');
      return;
    }
    if (!selectedSupplier) {
      setError('Selecione um fornecedor cadastrado para preencher o CNPJ automaticamente.');
      return;
    }
    const numericValor = parseCurrencyInput(valorInput);
    if (numericValor <= 0) {
      setError('Informe um valor válido maior que zero.');
      return;
    }

    const parsedDate = dataInsercao ? new Date(dataInsercao) : new Date();
    const isoDate = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    onSave(
      {
        ordemCompra: editingOrder?.ordemCompra || '',
        dataInsercao: isoDate,
        storeId: selectedStore.id,
        loja: selectedStore.codigo,
        local: localOverride.trim() || formatStoreLocal(selectedStore),
        lojaCnpj: selectedStore.cnpj,
        lojaEndereco: selectedStore.endereco,
        chamado: formattedChamado,
        classificacao,
        descricao: descricao.trim(),
        supplierId: selectedSupplier.id,
        fornecedor: selectedSupplier.nome,
        cnpjFornecedor: selectedSupplier.cnpj,
        valor: numericValor,
        status: editingOrder?.status ?? 'Aguardando',
        solicitante: editingOrder?.solicitante || '',
        condicaoPagamento: editingOrder?.condicaoPagamento || '',
        observacoes: editingOrder?.observacoes || '',
        orcamentoAnexo,
      },
      editingOrder?.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-900/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-modal-title"
        className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2 id="order-modal-title" className="font-display text-lg font-semibold text-slate-900">
              {editingOrder
                ? `Editar Pedido — Loja ${editingOrder.loja}${editingOrder.chamado ? ` (${editingOrder.chamado})` : ''}`
                : 'Inserir Novo Pedido Interno'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Importe o orçamento para leitura automática dos dados, cadastro automático de novo fornecedor e preenchimento do pedido.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="px-4 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          {/* Passo 1: Importar Orçamento com Leitura Automática */}
          <div className="space-y-2 p-4 bg-blue-50/50 border border-blue-200 rounded-xl">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Sparkles className="h-4 w-4 text-blue-700" />
                IMPORTAR ORÇAMENTO (Leitura Automática)
              </label>
              <span className="text-[11px] text-slate-500">
                PDF, imagem, TXT ou CSV até 8 MB
              </span>
              <input
                ref={quoteInputRef}
                type="file"
                accept={QUOTE_FILE_ACCEPT}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  void handleQuoteFileSelected(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>

            {isParsingQuote ? (
              <div className="flex items-center gap-3 px-4 py-3 bg-white border border-blue-200 rounded-lg text-sm text-blue-800">
                <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                <span>Lendo orçamento, identificando fornecedor/CNPJ e extraindo dados do pedido...</span>
              </div>
            ) : orcamentoAnexo ? (
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-white border border-blue-200 rounded-lg">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Paperclip className="h-4 w-4 text-blue-700 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {orcamentoAnexo.nome}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {formatFileSize(orcamentoAnexo.tamanho)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewQuoteOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Visualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadQuoteAttachment(orcamentoAnexo)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar
                  </button>
                  <button
                    type="button"
                    onClick={() => quoteInputRef.current?.click()}
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    Trocar / Reimportar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOrcamentoAnexo(undefined);
                      setQuoteHint('');
                      setQuoteWarning('');
                    }}
                    className="p-1 text-slate-400 hover:text-red-700 rounded-md cursor-pointer"
                    title="Remover orçamento"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  void handleQuoteFileSelected(file);
                }}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border border-dashed border-blue-300 rounded-lg bg-white hover:bg-blue-50/30"
              >
                <span className="text-xs text-slate-600">
                  Arraste o orçamento aqui ou importe para preencher loja, fornecedor (cadastrando se novo), descrição e valor automaticamente.
                </span>
                <button
                  type="button"
                  onClick={() => quoteInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer shrink-0"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Importar e Ler Orçamento
                </button>
              </div>
            )}

            {quoteHint && (
              <p className="flex items-start gap-1.5 text-xs text-emerald-800 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>{quoteHint}</span>
              </p>
            )}

            {quoteWarning && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                {quoteWarning}
              </p>
            )}
          </div>

          {/* Linha 1: Data da Inserção */}
          <div className="max-w-xs">
            <label htmlFor="ord-data" className="block text-sm font-medium text-slate-700 mb-1.5">
              Data e Hora da Inserção <span className="text-red-600">*</span>
            </label>
            <input
              id="ord-data"
              type="datetime-local"
              value={dataInsercao}
              onChange={(e) => setDataInsercao(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          {/* Linha 2: Loja (base PDF) + Local */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div className="sm:col-span-2">
              <SearchableSelect
                id="ord-loja"
                label="LOJA (Selecione pelo código ou cidade)"
                placeholder="Buscar loja por número, cidade ou CNPJ..."
                options={storeOptions}
                value={selectedStoreId}
                onChange={handleStoreChange}
                required
              />
            </div>

            <div>
              <label htmlFor="ord-local" className="block text-sm font-medium text-slate-700 mb-1.5">
                LOCAL
              </label>
              <input
                id="ord-local"
                type="text"
                value={localOverride}
                onChange={(e) => setLocalOverride(e.target.value)}
                placeholder="Preenchido pela loja"
                className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
          </div>

          {selectedStore && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span>
                <strong className="text-slate-800">Endereço para o relatório:</strong>{' '}
                {selectedStore.endereco}
              </span>
              <span className="font-mono text-slate-700 tabular-nums shrink-0">
                CNPJ: {selectedStore.cnpj}
              </span>
            </div>
          )}

          {/* Linha 3: Chamado, Classificação, Valor */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="ord-chamado" className="block text-sm font-medium text-slate-700 mb-1.5">
                CHAMADO <span className="text-xs font-normal text-slate-400">(opcional)</span>
              </label>
              <input
                id="ord-chamado"
                type="text"
                inputMode="numeric"
                maxLength={11}
                value={chamado}
                onChange={(e) => setChamado(formatChamadoInput(e.target.value))}
                onBlur={() => {
                  if (chamado.trim()) setChamado(normalizeChamado(chamado));
                }}
                placeholder="ch-00000000"
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="ord-class" className="block text-sm font-medium text-slate-700 mb-1.5">
                CLASSIFICAÇÃO <span className="text-red-600">*</span>
              </label>
              <select
                id="ord-class"
                value={classificacao}
                onChange={(e) => setClassificacao(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
              >
                {CLASSIFICACOES_PADRAO.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ord-valor" className="block text-sm font-medium text-slate-700 mb-1.5">
                VALOR (R$) <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                  R$
                </span>
                <input
                  id="ord-valor"
                  type="text"
                  inputMode="decimal"
                  value={valorInput}
                  onChange={(e) => setValorInput(e.target.value)}
                  onBlur={handleValorBlur}
                  placeholder="0,00"
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-mono tabular-nums text-right border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  required
                />
              </div>
              {valorInput && (
                <p className="text-xs text-slate-500 mt-1 text-right font-mono tabular-nums">
                  {formatCurrencyBRL(parseCurrencyInput(valorInput))}
                </p>
              )}
            </div>
          </div>

          {/* Linha 4: Fornecedor (do cadastro) + CNPJ Fornecedor automático */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div className="sm:col-span-2">
              <SearchableSelect
                id="ord-forn"
                label="FORNECEDOR (Cadastro de Fornecedores)"
                placeholder="Selecione o fornecedor cadastrado..."
                options={supplierOptions}
                value={selectedSupplierId}
                onChange={handleSupplierChange}
                required
                emptyMessage="Nenhum fornecedor ativo encontrado."
                actionButton={{
                  label: '+ Novo Fornecedor',
                  onClick: () =>
                    onRequestNewSupplier((created) => {
                      setSelectedSupplierId(created.id);
                    }),
                }}
              />
            </div>

            <div>
              <label htmlFor="ord-cnpj-forn" className="block text-sm font-medium text-slate-700 mb-1.5">
                CNPJ FORNECEDOR
              </label>
              <input
                id="ord-cnpj-forn"
                type="text"
                readOnly
                value={selectedSupplier?.cnpj || ''}
                placeholder="Auto-preenchido"
                className="w-full px-3 py-2.5 text-sm font-mono tabular-nums bg-slate-100 text-slate-700 border border-slate-200 rounded-lg cursor-not-allowed"
              />
            </div>
          </div>

          {/* Linha 5: Descrição da Solicitação */}
          <div className="pt-2 border-t border-slate-100">
            <label htmlFor="ord-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
              DESCRIÇÃO DA SOLICITAÇÃO <span className="text-red-600">*</span>
            </label>
            <textarea
              id="ord-desc"
              rows={3}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Detalhe os materiais, serviços, quantidades ou escopo técnico da solicitação..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              required
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isParsingQuote}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {editingOrder ? 'Salvar Alterações' : 'Registrar Pedido'}
            </button>
          </div>
        </form>
      </div>

      {orcamentoAnexo && (
        <PdfPreviewModal
          open={previewQuoteOpen}
          title={orcamentoAnexo.nome}
          headerPrefix="Visualização de Orçamento"
          pdfUrl={orcamentoAnexo.dataUrl}
          filename={orcamentoAnexo.nome}
          mimeType={orcamentoAnexo.tipo}
          onClose={() => setPreviewQuoteOpen(false)}
          onDownload={() => downloadQuoteAttachment(orcamentoAnexo)}
        />
      )}
    </div>
  );
}
