import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Download, Eye, FileUp, Mail, MessageCircle, Paperclip, Printer, Search } from 'lucide-react';
import {
  isChamadoOptionalClassification,
  OrderStatus,
  PurchaseOrder,
  QuoteAttachment,
  Store,
  Supplier,
} from '../types';
import {
  exportOrdersToCsv,
  formatChamadoInput,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  normalizeChamado,
} from '../utils/formatters';
import {
  buildConsolidatedPdfDoc,
  buildConsolidatedWhatsAppText,
  buildOrderPdfDoc,
  buildOrderWhatsAppText,
  createConsolidatedPdfBlobUrl,
  createOrderPdfBlobUrl,
  downloadConsolidatedPdf,
  downloadOrderPdf,
  getOrderPdfFilename,
} from '../utils/pdfGenerator';
import {
  downloadQuoteAttachment,
  QUOTE_FILE_ACCEPT,
  readQuoteFile,
} from '../utils/quoteAttachment';
import { EmergencyFormModal } from './EmergencyFormModal';
import { GmailSendModal, GmailSentPayload } from './GmailSendModal';
import { OrderReportDocument } from './OrderReportDocument';
import { PdfPreviewModal } from './PdfPreviewModal';
import { SyncedBottomScrollbar } from './SyncedBottomScrollbar';
import { WhatsAppShareModal } from './WhatsAppShareModal';

const STATUS_OPTIONS: OrderStatus[] = [
  'Aguardando',
  'Aberto',
  'Preventiva',
  'Requisição Compras',
  'Aprovado',
  'Em Execução',
  'Concluído',
  'Cancelado',
];

function getStatusRowClass(status: OrderStatus): string {
  switch (status) {
    case 'Aberto':
    case 'Preventiva':
      return 'bg-yellow-400/40';
    case 'Em Execução':
      return 'bg-blue-500/30';
    case 'Concluído':
      return 'bg-green-500/35';
    case 'Aguardando':
    case 'Requisição Compras':
    case 'Cancelado':
    case 'Aprovado':
      return 'bg-transparent';
  }
}

interface ReportsViewProps {
  orders: PurchaseOrder[];
  stores: Store[];
  suppliers: Supplier[];
  onUpdateOrdemCompra: (orderId: string, ordemCompra: string) => void;
  onUpdateChamado: (orderId: string, chamado: string) => void;
  onUpdateOrcamento: (orderId: string, attachment?: QuoteAttachment) => void;
  onChangeStatus: (
    orderId: string,
    status: OrderStatus,
    options?: { bypassChamadoCheck?: boolean }
  ) => void;
  onRecordSentEmail?: (
    payload: GmailSentPayload,
    tipoEnvio: 'pedido' | 'emergencial'
  ) => void;
  onNotifyError: (message: string) => void;
  onNotifySuccess?: (message: string) => void;
}

export function ReportsView({
  orders,
  stores,
  suppliers,
  onUpdateOrdemCompra,
  onUpdateChamado,
  onUpdateOrcamento,
  onChangeStatus,
  onRecordSentEmail,
  onNotifyError,
  onNotifySuccess,
}: ReportsViewProps) {
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    orders[0]?.id || ''
  );
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'individual' | 'consolidado'>('individual');
  const consolidatedTableRef = useRef<HTMLDivElement>(null);
  const [pdfPreview, setPdfPreview] = useState<{
    url: string;
    filename: string;
    title: string;
    kind: 'individual' | 'consolidado';
  } | null>(null);
  const [whatsAppKind, setWhatsAppKind] = useState<'individual' | 'consolidado' | null>(null);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [quotePreviewOpen, setQuotePreviewOpen] = useState(false);
  const quoteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (pdfPreview?.url) {
        URL.revokeObjectURL(pdfPreview.url);
      }
    };
  }, [pdfPreview]);

  const sortedOrders = useMemo(
    () =>
      [...orders].sort((a, b) =>
        b.dataInsercao.localeCompare(a.dataInsercao)
      ),
    [orders]
  );

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedOrders;
    return sortedOrders.filter(
      (o) =>
        (o.ordemCompra || '').toLowerCase().includes(q) ||
        o.loja.toLowerCase().includes(q) ||
        o.local.toLowerCase().includes(q) ||
        o.chamado.toLowerCase().includes(q) ||
        o.fornecedor.toLowerCase().includes(q)
    );
  }, [sortedOrders, search]);

  const activeOrder = useMemo(
    () =>
      orders.find((o) => o.id === selectedOrderId) ||
      filteredList[0] ||
      sortedOrders[0] ||
      null,
    [orders, selectedOrderId, filteredList, sortedOrders]
  );

  const activeStore = useMemo(() => {
    if (!activeOrder) return undefined;
    return (
      stores.find((s) => s.id === activeOrder.storeId) ||
      stores.find((s) => s.codigo === activeOrder.loja)
    );
  }, [activeOrder, stores]);

  const activeSupplier = useMemo(() => {
    if (!activeOrder) return undefined;
    return (
      suppliers.find((s) => s.id === activeOrder.supplierId) ||
      suppliers.find((s) => s.cnpj === activeOrder.cnpjFornecedor)
    );
  }, [activeOrder, suppliers]);

  const consolidatedBySupplier = useMemo(() => {
    const map = new Map<
      string,
      { fornecedor: string; cnpj: string; qtd: number; total: number }
    >();
    orders
      .filter((o) => o.status !== 'Cancelado')
      .forEach((o) => {
        const key = o.cnpjFornecedor;
        const curr = map.get(key) || {
          fornecedor: o.fornecedor,
          cnpj: o.cnpjFornecedor,
          qtd: 0,
          total: 0,
        };
        curr.qtd += 1;
        curr.total += o.valor;
        map.set(key, curr);
      });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [orders]);

  const totalGeral = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'Cancelado')
        .reduce((acc, o) => acc + o.valor, 0),
    [orders]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Relatórios Finais dos Pedidos
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Visualize e imprima o relatório final completo de cada pedido com data de inserção, dados da loja e do fornecedor.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('individual')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'individual'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Relatório por Pedido
            </button>
            <button
              type="button"
              onClick={() => setMode('consolidado')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'consolidado'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resumo Consolidado
            </button>
          </div>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
          <p className="text-sm font-medium text-slate-900">
            Nenhum pedido disponível para gerar relatório
          </p>
          <p className="text-sm text-slate-500 mt-1">
            Cadastre um pedido interno para emitir seu relatório final.
          </p>
        </div>
      ) : mode === 'individual' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Selector Sidebar */}
          <div className="no-print lg:col-span-4 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-3 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filtrar pedido, loja ou chamado..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-200">
              {filteredList.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Nenhum pedido encontrado.
                </div>
              ) : (
                filteredList.map((o) => {
                  const isSelected = activeOrder?.id === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedOrderId(o.id)}
                      className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-blue-50'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isSelected ? 'text-blue-800' : 'text-slate-900'
                          }`}
                        >
                          {o.chamado || 'Sem chamado'} · Loja {o.loja}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {formatCurrencyBRL(o.valor)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 truncate mt-1">
                        {o.fornecedor}
                      </p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                        <span>{formatDateBR(o.dataInsercao)}</span>
                        <span>{o.ordemCompra || 'Sem protocolo'}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active A4 Report Preview */}
          <div className="lg:col-span-8 space-y-3">
            {activeOrder && (
              <>
                <div className="no-print bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-600">
                      Visualizando{' '}
                      <strong className="text-slate-900">
                        {activeOrder.chamado ? `Chamado ${activeOrder.chamado}` : activeOrder.ordemCompra || `Loja ${activeOrder.loja}`}
                      </strong>{' '}
                      · Inserido em{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateTimeBR(activeOrder.dataInsercao)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = createOrderPdfBlobUrl(
                            activeOrder,
                            activeStore,
                            activeSupplier
                          );
                          setPdfPreview({
                            url: next.url,
                            filename: next.filename,
                            title: activeOrder.chamado
                              ? `Chamado ${activeOrder.chamado}`
                              : activeOrder.ordemCompra || `Loja ${activeOrder.loja}`,
                            kind: 'individual',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Visualizar PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadOrderPdf(activeOrder, activeStore, activeSupplier)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Imprimir
                      </button>
                      <button
                        type="button"
                        onClick={() => setWhatsAppKind('individual')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Enviar WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={() => setGmailOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Enviar Gmail
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmergencyOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Formulário Emergencial
                      </button>
                      <input
                        ref={quoteInputRef}
                        type="file"
                        accept={QUOTE_FILE_ACCEPT}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          try {
                            const { attachment } = await readQuoteFile(file);
                            onUpdateOrcamento(activeOrder.id, attachment);
                          } catch (err) {
                            onNotifyError(
                              err instanceof Error
                                ? err.message
                                : 'Não foi possível importar o orçamento.'
                            );
                          }
                        }}
                        className="hidden"
                      />
                      {activeOrder.orcamentoAnexo ? (
                        <button
                          type="button"
                          onClick={() => setQuotePreviewOpen(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          Ver Orçamento
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => quoteInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <FileUp className="h-3.5 w-3.5" />
                          Importar Orçamento
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
                    <div className="sm:col-span-4 flex flex-col sm:flex-row sm:items-center gap-2">
                      <label
                        htmlFor="report-view-ch"
                        className="text-xs font-medium text-slate-700 whitespace-nowrap"
                      >
                        Chamado:
                      </label>
                      <input
                        id="report-view-ch"
                        type="text"
                        inputMode="numeric"
                        maxLength={11}
                        value={activeOrder.chamado ?? ''}
                        onChange={(e) =>
                          onUpdateChamado(
                            activeOrder.id,
                            formatChamadoInput(e.target.value)
                          )
                        }
                        onBlur={() => {
                          if (activeOrder.chamado?.trim()) {
                            onUpdateChamado(
                              activeOrder.id,
                              normalizeChamado(activeOrder.chamado)
                            );
                          }
                        }}
                        placeholder="ch-00000000"
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>

                    <div className="sm:col-span-5 flex flex-col sm:flex-row sm:items-center gap-2">
                      <label
                        htmlFor="report-view-oc"
                        className="text-xs font-medium text-slate-700 whitespace-nowrap"
                      >
                        Ordem de Compra:
                      </label>
                      <input
                        id="report-view-oc"
                        type="text"
                        value={activeOrder.ordemCompra ?? ''}
                        onChange={(e) =>
                          onUpdateOrdemCompra(activeOrder.id, e.target.value)
                        }
                        placeholder="Nº do protocolo..."
                        className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                      />
                    </div>

                    <div className="sm:col-span-3 flex flex-col sm:flex-row sm:items-center gap-2">
                      <label
                        htmlFor="report-view-status"
                        className="text-xs font-medium text-slate-700 whitespace-nowrap"
                      >
                        Situação:
                      </label>
                      <select
                        id="report-view-status"
                        value={activeOrder.status}
                        onChange={(e) =>
                          onChangeStatus(
                            activeOrder.id,
                            e.target.value as OrderStatus
                          )
                        }
                        className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
                      >
                        {STATUS_OPTIONS.map((st) => {
                          const needsChamado =
                            st === 'Aberto' &&
                            activeOrder.status !== 'Aberto' &&
                            !isChamadoOptionalClassification(activeOrder.classificacao) &&
                            !activeOrder.chamado?.trim();
                          return (
                            <option key={st} value={st} disabled={needsChamado}>
                              {needsChamado ? `${st} (requer chamado)` : st}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="print-only-container">
                  <OrderReportDocument
                    order={activeOrder}
                    store={activeStore}
                    supplier={activeSupplier}
                    onUpdateOrdemCompra={onUpdateOrdemCompra}
                    onUpdateChamado={onUpdateChamado}
                    onChangeStatus={onChangeStatus}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Consolidated Report */
        <div className="space-y-6">
          <div className="no-print flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => exportOrdersToCsv(sortedOrders, 'relatorio-consolidado-pedidos.csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Exportar CSV Completo
            </button>
            <button
              type="button"
              onClick={() => {
                const next = createConsolidatedPdfBlobUrl(
                  sortedOrders,
                  consolidatedBySupplier,
                  totalGeral
                );
                setPdfPreview({
                  url: next.url,
                  filename: next.filename,
                  title: 'Relatório Consolidado de Pedidos',
                  kind: 'consolidado',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Visualizar PDF
            </button>
            <button
              type="button"
              onClick={() =>
                downloadConsolidatedPdf(
                  sortedOrders,
                  consolidatedBySupplier,
                  totalGeral
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir Consolidado
            </button>
            <button
              type="button"
              onClick={() => setWhatsAppKind('consolidado')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Enviar WhatsApp
            </button>
          </div>

          <div className="print-only-container bg-white border border-slate-200 rounded-lg p-6 space-y-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Relatório Consolidado de Pedidos Internos
                </h3>
                <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                  Emitido em {formatDateTimeBR(new Date().toISOString())}
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs text-slate-500 block">Total Ativo</span>
                <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                  {formatCurrencyBRL(totalGeral)}
                </span>
              </div>
            </div>

            {/* Resumo por Fornecedor */}
            <div>
              <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-3">
                Totais por Fornecedor
              </h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2.5 px-3">Fornecedor</th>
                      <th className="py-2.5 px-3">CNPJ Fornecedor</th>
                      <th className="py-2.5 px-3 text-right">Qtd. Pedidos</th>
                      <th className="py-2.5 px-3 text-right">Valor Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {consolidatedBySupplier.map((row) => (
                      <tr key={row.cnpj}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {row.fornecedor}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 tabular-nums">
                          {row.cnpj}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.qtd}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrencyBRL(row.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Listagem Completa */}
            <div>
              <h4 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-3">
                Relação Geral de Pedidos (com Data de Inserção)
              </h4>
              <div
                ref={consolidatedTableRef}
                className="overflow-x-auto hide-x-scrollbar border border-slate-200 rounded-lg"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-2.5">DATA INSERÇÃO</th>
                      <th className="py-2 px-2.5">CHAMADO</th>
                      <th className="py-2 px-2.5">LOJA</th>
                      <th className="py-2 px-2.5">LOCAL</th>
                      <th className="py-2 px-2.5">ORDEM DE COMPRA</th>
                      <th className="py-2 px-2.5">FORNECEDOR</th>
                      <th className="py-2 px-2.5">CNPJ FORNECEDOR</th>
                      <th className="py-2 px-2.5 text-right">VALOR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {sortedOrders.map((o) => (
                      <tr key={o.id} className={getStatusRowClass(o.status)}>
                        <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap">
                          {formatDateTimeBR(o.dataInsercao)}
                        </td>
                        <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={11}
                            aria-label={`Chamado da loja ${o.loja}`}
                            value={o.chamado ?? ''}
                            onChange={(e) =>
                              onUpdateChamado(
                                o.id,
                                formatChamadoInput(e.target.value)
                              )
                            }
                            onBlur={() => {
                              if (o.chamado?.trim()) {
                                onUpdateChamado(
                                  o.id,
                                  normalizeChamado(o.chamado)
                                );
                              }
                            }}
                            placeholder="ch-00000000"
                            className="w-32 px-2 py-0.5 text-xs font-mono tabular-nums bg-white/80 border border-slate-300 rounded focus:outline-none focus:border-blue-600 print:border-transparent print:bg-transparent print:p-0"
                          />
                        </td>
                        <td className="py-2 px-2.5 font-mono font-semibold tabular-nums">
                          {o.loja}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">{o.local}</td>
                        <td className="py-2 px-2.5 font-mono whitespace-nowrap">
                          <input
                            type="text"
                            aria-label={`Ordem de compra da loja ${o.loja}`}
                            value={o.ordemCompra ?? ''}
                            onChange={(e) =>
                              onUpdateOrdemCompra(o.id, e.target.value)
                            }
                            placeholder="Protocolo..."
                            className="w-32 px-2 py-0.5 text-xs font-mono tabular-nums bg-white/80 border border-slate-300 rounded focus:outline-none focus:border-blue-600 print:border-transparent print:bg-transparent print:p-0"
                          />
                        </td>
                        <td className="py-2 px-2.5">{o.fornecedor}</td>
                        <td className="py-2 px-2.5 font-mono tabular-nums whitespace-nowrap">
                          {o.cnpjFornecedor}
                        </td>
                        <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatCurrencyBRL(o.valor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <SyncedBottomScrollbar
            targetRef={consolidatedTableRef}
            refreshKey={`${mode}-${sortedOrders.length}`}
          />
        </div>
      )}

      <PdfPreviewModal
        open={Boolean(pdfPreview)}
        title={pdfPreview?.title || 'Relatório'}
        pdfUrl={pdfPreview?.url || null}
        filename={pdfPreview?.filename || 'relatorio.pdf'}
        onClose={() => setPdfPreview(null)}
        onDownload={() => {
          if (pdfPreview?.kind === 'consolidado') {
            downloadConsolidatedPdf(
              sortedOrders,
              consolidatedBySupplier,
              totalGeral
            );
          } else if (activeOrder) {
            downloadOrderPdf(activeOrder, activeStore, activeSupplier);
          }
        }}
        onOpenWhatsApp={() => {
          const kind = pdfPreview?.kind || 'individual';
          setPdfPreview(null);
          setWhatsAppKind(kind);
        }}
      />

      {whatsAppKind === 'individual' && activeOrder && (
        <WhatsAppShareModal
          open
          title={
            activeOrder.chamado
              ? `Chamado ${activeOrder.chamado} — Loja ${activeOrder.loja}`
              : `Pedido Loja ${activeOrder.loja}`
          }
          defaultPhone={activeSupplier?.telefone || ''}
          defaultMessage={buildOrderWhatsAppText(
            activeOrder,
            activeStore,
            activeSupplier
          )}
          pdfFilename={getOrderPdfFilename(activeOrder)}
          onGeneratePdfBlob={() =>
            buildOrderPdfDoc(activeOrder, activeStore, activeSupplier).output(
              'blob'
            )
          }
          onDownloadPdf={() =>
            downloadOrderPdf(activeOrder, activeStore, activeSupplier)
          }
          onClose={() => setWhatsAppKind(null)}
        />
      )}

      {whatsAppKind === 'consolidado' && (
        <WhatsAppShareModal
          open
          title="Relatório Consolidado de Pedidos Internos"
          defaultMessage={buildConsolidatedWhatsAppText(
            sortedOrders.length,
            totalGeral,
            consolidatedBySupplier
          )}
          pdfFilename="relatorio-consolidado-pedidos.pdf"
          onGeneratePdfBlob={() =>
            buildConsolidatedPdfDoc(
              sortedOrders,
              consolidatedBySupplier,
              totalGeral
            ).output('blob')
          }
          onDownloadPdf={() =>
            downloadConsolidatedPdf(
              sortedOrders,
              consolidatedBySupplier,
              totalGeral
            )
          }
          onClose={() => setWhatsAppKind(null)}
        />
      )}
      {activeOrder?.orcamentoAnexo && (
        <PdfPreviewModal
          open={quotePreviewOpen}
          title={activeOrder.orcamentoAnexo.nome}
          headerPrefix="Visualização de Orçamento"
          pdfUrl={activeOrder.orcamentoAnexo.dataUrl}
          filename={activeOrder.orcamentoAnexo.nome}
          mimeType={activeOrder.orcamentoAnexo.tipo}
          onClose={() => setQuotePreviewOpen(false)}
          onDownload={() => downloadQuoteAttachment(activeOrder.orcamentoAnexo!)}
        />
      )}

      <GmailSendModal
        order={gmailOpen ? activeOrder : null}
        onClose={() => setGmailOpen(false)}
        onAttachQuote={(orderId, attachment) =>
          onUpdateOrcamento(orderId, attachment)
        }
        onEmailSent={(payload) => {
          onRecordSentEmail?.(payload, 'pedido');
          onChangeStatus(payload.order.id, 'Aberto', {
            bypassChamadoCheck: true,
          });
          onNotifySuccess?.(
            `E-mail da Loja ${payload.order.loja} enviado por ${payload.senderEmail} e situação alterada para "Aberto".`
          );
        }}
      />

      <EmergencyFormModal
        order={emergencyOpen ? activeOrder : null}
        supplier={activeSupplier}
        onClose={() => setEmergencyOpen(false)}
        onAttachQuote={(orderId, attachment) =>
          onUpdateOrcamento(orderId, attachment)
        }
        onSent={(payload) => {
          onRecordSentEmail?.(payload, 'emergencial');
          onChangeStatus(payload.order.id, 'Aberto', {
            bypassChamadoCheck: true,
          });
          onNotifySuccess?.(
            `Formulário emergencial da Loja ${payload.order.loja} enviado por ${payload.senderEmail} e situação alterada para "Aberto".`
          );
        }}
      />
    </div>
  );
}
