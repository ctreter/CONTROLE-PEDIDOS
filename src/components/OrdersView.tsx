import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Download,
  Edit2,
  FileText,
  FileUp,
  Loader2,
  Mail,
  Paperclip,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  isChamadoOptionalClassification,
  OrderStatus,
  PurchaseOrder,
  QuoteAttachment,
  SentEmailRecord,
} from '../types';
import {
  exportOrdersToCsv,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
} from '../utils/formatters';
import {
  downloadQuoteAttachment,
  QUOTE_FILE_ACCEPT,
  readQuoteFile,
} from '../utils/quoteAttachment';
import { PdfPreviewModal } from './PdfPreviewModal';
import { SyncedBottomScrollbar } from './SyncedBottomScrollbar';

interface OrdersViewProps {
  orders: PurchaseOrder[];
  sentEmails: SentEmailRecord[];
  userEmail: string;
  onNewOrder: () => void;
  onStartFromQuote: (file: File) => void;
  isParsingNewQuote?: boolean;
  onEditOrder: (order: PurchaseOrder) => void;
  onDuplicateOrder: (order: PurchaseOrder) => void;
  onDeleteOrder: (id: string) => void;
  onViewReport: (order: PurchaseOrder) => void;
  onSendGmail: (order: PurchaseOrder) => void;
  onOpenSentEmails: () => void;
  onChangeStatus: (id: string, status: OrderStatus) => void;
  onUpdateOrdemCompra: (id: string, ordemCompra: string) => void;
  onUpdateOrcamento: (id: string, attachment?: QuoteAttachment) => void;
  onNotifyError: (message: string) => void;
}

const STATUS_FILTERS: Array<'Todos' | OrderStatus> = [
  'Todos',
  'Aguardando',
  'Aberto',
  'Preventiva',
  'Requisição Compras',
  'Aprovado',
  'Em Execução',
  'Concluído',
  'Cancelado',
];

function getStatusTextClass(status: OrderStatus): string {
  switch (status) {
    case 'Aprovado':
      return 'text-emerald-800';
    case 'Concluído':
      return 'text-green-900';
    case 'Aberto':
    case 'Preventiva':
      return 'text-amber-900';
    case 'Requisição Compras':
      return 'text-indigo-800';
    case 'Em Execução':
      return 'text-blue-900';
    case 'Aguardando':
    case 'Cancelado':
      return 'text-slate-700';
  }
}

function getStatusRowClass(status: OrderStatus): string {
  switch (status) {
    case 'Aberto':
    case 'Preventiva':
      return 'bg-yellow-400/40 hover:bg-yellow-400/50';
    case 'Em Execução':
      return 'bg-blue-500/30 hover:bg-blue-500/40';
    case 'Concluído':
      return 'bg-green-500/35 hover:bg-green-500/45';
    case 'Aguardando':
    case 'Requisição Compras':
    case 'Cancelado':
    case 'Aprovado':
      return 'bg-transparent hover:bg-slate-50/80';
  }
}

export function OrdersView({
  orders,
  sentEmails,
  userEmail,
  onNewOrder,
  onStartFromQuote,
  isParsingNewQuote = false,
  onEditOrder,
  onDuplicateOrder,
  onDeleteOrder,
  onViewReport,
  onSendGmail,
  onOpenSentEmails,
  onChangeStatus,
  onUpdateOrdemCompra,
  onUpdateOrcamento,
  onNotifyError,
}: OrdersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | OrderStatus>('Todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const tableWrapperRef = useRef<HTMLDivElement>(null);
  const quoteInputRef = useRef<HTMLInputElement>(null);
  const startQuoteInputRef = useRef<HTMLInputElement>(null);
  const targetQuoteOrderIdRef = useRef<string | null>(null);
  const [previewQuote, setPreviewQuote] = useState<{
    orderLabel: string;
    attachment: QuoteAttachment;
  } | null>(null);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (statusFilter !== 'Todos' && o.status !== statusFilter) return false;
        const orderDate = o.dataInsercao.slice(0, 10);
        if (dateFrom && orderDate < dateFrom) return false;
        if (dateTo && orderDate > dateTo) return false;
        if (!q) return true;
        return (
          (o.ordemCompra || '').toLowerCase().includes(q) ||
          o.loja.toLowerCase().includes(q) ||
          o.local.toLowerCase().includes(q) ||
          o.chamado.toLowerCase().includes(q) ||
          o.classificacao.toLowerCase().includes(q) ||
          o.descricao.toLowerCase().includes(q) ||
          o.fornecedor.toLowerCase().includes(q) ||
          o.cnpjFornecedor.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.dataInsercao.localeCompare(a.dataInsercao));
  }, [orders, search, statusFilter, dateFrom, dateTo]);

  const metrics = useMemo(() => {
    const validOrders = filteredOrders.filter((o) => o.status !== 'Cancelado');
    const totalValor = validOrders.reduce((acc, o) => acc + o.valor, 0);
    const uniqueStores = new Set(validOrders.map((o) => o.loja)).size;
    const uniqueSuppliers = new Set(validOrders.map((o) => o.cnpjFornecedor)).size;
    return {
      count: filteredOrders.length,
      totalValor,
      uniqueStores,
      uniqueSuppliers,
    };
  }, [filteredOrders]);

  const sentByOrderId = useMemo(() => {
    const map = new Map<string, SentEmailRecord[]>();
    for (const item of sentEmails) {
      const list = map.get(item.orderId) || [];
      list.push(item);
      map.set(item.orderId, list);
    }
    return map;
  }, [sentEmails]);

  const handleClearFilters = () => {
    setSearch('');
    setStatusFilter('Todos');
    setDateFrom('');
    setDateTo('');
  };

  const hasActiveFilters = Boolean(
    search || statusFilter !== 'Todos' || dateFrom || dateTo
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Primary Spreadsheet Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Planilha de Pedidos Internos
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Controle centralizado com preenchimento automático de loja e CNPJ do fornecedor e data de cada inserção.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => exportOrdersToCsv(filteredOrders)}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            Exportar Planilha (CSV)
          </button>
          <button
            type="button"
            onClick={() => startQuoteInputRef.current?.click()}
            disabled={isParsingNewQuote}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-300 hover:bg-blue-100 rounded-lg disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isParsingNewQuote ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {isParsingNewQuote ? 'Lendo Orçamento...' : 'Iniciar com Orçamento'}
          </button>
          <button
            type="button"
            onClick={onNewOrder}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Inserir Pedido
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Pedidos listados</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.count}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Valor total (ativos)</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {formatCurrencyBRL(metrics.totalValor)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Lojas atendidas</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.uniqueStores}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-slate-500">Fornecedores acionados</p>
          <p className="mt-1 font-display text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.uniqueSuppliers}
          </p>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-lg">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por ordem de compra, loja, local, chamado, descrição, fornecedor ou CNPJ..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <span>De:</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <span>Até:</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
              />
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {/* Status Segmented Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Spreadsheet Grid Matching Model Columns + Insertion Date */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              {orders.length === 0
                ? 'Controle de pedidos zerado para esta conta'
                : 'Nenhum pedido corresponde aos filtros aplicados'}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {orders.length === 0
                ? `Inicie o controle de pedidos da conta ${userEmail} importando um orçamento ou inserindo um novo pedido.`
                : 'Tente limpar os filtros de busca ou data para visualizar os registros.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {orders.length === 0 && (
                <button
                  type="button"
                  onClick={() => startQuoteInputRef.current?.click()}
                  disabled={isParsingNewQuote}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-700 bg-blue-50 border border-blue-300 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" />
                  Iniciar com Orçamento
                </button>
              )}
              <button
                type="button"
                onClick={orders.length === 0 ? onNewOrder : handleClearFilters}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                {orders.length === 0 ? 'Inserir Primeiro Pedido' : 'Limpar Filtros'}
              </button>
            </div>
          </div>
        ) : (
          <div ref={tableWrapperRef} className="overflow-x-auto hide-x-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
                  <th className="py-3 px-3 whitespace-nowrap">DATA</th>
                  <th className="py-3 px-3 whitespace-nowrap">CHAMADO</th>
                  <th className="py-3 px-3 whitespace-nowrap">LOJA</th>
                  <th className="py-3 px-3 whitespace-nowrap">LOCAL</th>
                  <th className="py-3 px-3 whitespace-nowrap">ORDEM DE COMPRA</th>
                  <th className="py-3 px-3 whitespace-nowrap">CLASSIFICAÇÃO</th>
                  <th className="py-3 px-3 min-w-[240px]">DESCRIÇÃO DA SOLICITAÇÃO</th>
                  <th className="py-3 px-3 min-w-[190px]">FORNECEDOR</th>
                  <th className="py-3 px-3 whitespace-nowrap">CNPJ FORNECEDOR</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">VALOR</th>
                  <th className="py-3 px-3 whitespace-nowrap">ORÇAMENTO</th>
                  <th className="py-3 px-3 whitespace-nowrap">SITUAÇÃO</th>
                  <th className="py-3 px-3 whitespace-nowrap">E-MAIL</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">RELATÓRIO / AÇÕES</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                {filteredOrders.map((order) => (
                  <tr
                    key={order.id}
                    className={`transition-colors align-top ${getStatusRowClass(
                      order.status
                    )}`}
                  >
                    <td
                      className="py-3 px-3 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap"
                      title={`Inserido em ${formatDateTimeBR(order.dataInsercao)}`}
                    >
                      {formatDateBR(order.dataInsercao)}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {order.chamado || '—'}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {order.loja}
                    </td>
                    <td className="py-3 px-3 text-slate-800 whitespace-nowrap">
                      {order.local}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                      <input
                        type="text"
                        aria-label={`Ordem de compra da loja ${order.loja}`}
                        value={order.ordemCompra ?? ''}
                        onChange={(e) =>
                          onUpdateOrdemCompra(order.id, e.target.value)
                        }
                        placeholder="Nº protocolo..."
                        className="w-36 px-2 py-1 text-xs font-mono font-medium text-slate-900 tabular-nums bg-white/75 border border-slate-300/80 rounded-md focus:outline-none focus:border-blue-600 focus:bg-white"
                      />
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      {order.classificacao}
                    </td>
                    <td className="py-3 px-3 text-slate-700 text-xs leading-relaxed max-w-xs">
                      <p className="line-clamp-2" title={order.descricao}>
                        {order.descricao}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-900 text-xs sm:text-sm">
                      {order.fornecedor}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {order.cnpjFornecedor}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrencyBRL(order.valor)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {order.orcamentoAnexo ? (
                        <div className="inline-flex items-center gap-1 max-w-[165px]">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewQuote({
                                orderLabel:
                                  order.chamado ||
                                  order.ordemCompra ||
                                  `Loja ${order.loja}`,
                                attachment: order.orcamentoAnexo!,
                              })
                            }
                            title={`Visualizar orçamento: ${order.orcamentoAnexo.nome}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-blue-700 bg-white/85 border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer min-w-0"
                          >
                            <Paperclip className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[100px]">
                              {order.orcamentoAnexo.nome}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateOrcamento(order.id, undefined)}
                            title="Remover orçamento"
                            className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer shrink-0"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            targetQuoteOrderIdRef.current = order.id;
                            quoteInputRef.current?.click();
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white/80 border border-slate-300/80 hover:bg-white hover:border-blue-500 hover:text-blue-700 rounded-md cursor-pointer"
                          title="Importar arquivo de orçamento"
                        >
                          <FileUp className="h-3.5 w-3.5" />
                          Importar
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        aria-label={`Situação da ordem ${order.ordemCompra || order.chamado || order.loja}`}
                        value={order.status}
                        onChange={(e) =>
                          onChangeStatus(order.id, e.target.value as OrderStatus)
                        }
                        className={`text-xs font-semibold bg-white/75 border border-slate-300/80 rounded-md px-2 py-1 focus:outline-none focus:border-blue-600 cursor-pointer ${getStatusTextClass(
                          order.status
                        )}`}
                      >
                        {STATUS_FILTERS.filter((s) => s !== 'Todos').map((s) => {
                          const needsChamado =
                            s === 'Aberto' &&
                            order.status !== 'Aberto' &&
                            !isChamadoOptionalClassification(order.classificacao) &&
                            !order.chamado?.trim();
                          return (
                            <option
                              key={s}
                              value={s}
                              disabled={needsChamado}
                              className="text-slate-900"
                            >
                              {needsChamado ? `${s} (requer chamado)` : s}
                            </option>
                          );
                        })}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          onClick={() => onSendGmail(order)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-red-700 bg-white/85 border border-red-200 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          title={`Enviar pelo Gmail usando ${userEmail}`}
                        >
                          <Mail className="h-3.5 w-3.5 shrink-0" />
                          Enviar Gmail
                        </button>
                        {(sentByOrderId.get(order.id)?.length || 0) > 0 && (
                          <button
                            type="button"
                            onClick={onOpenSentEmails}
                            className="text-[11px] font-medium text-emerald-800 hover:underline cursor-pointer"
                            title={`Enviado por ${sentByOrderId.get(order.id)![0].senderEmail}`}
                          >
                            Enviado ({sentByOrderId.get(order.id)!.length})
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onViewReport(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                          title="Abrir relatório final do pedido"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Relatório
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditOrder(order)}
                          className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                          title="Editar pedido"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateOrder(order)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                          title="Duplicar pedido"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(order.id)}
                          className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                          title="Excluir pedido"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <input
        ref={quoteInputRef}
        type="file"
        accept={QUOTE_FILE_ACCEPT}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          const targetId = targetQuoteOrderIdRef.current;
          e.target.value = '';
          if (!file || !targetId) return;
          try {
            const { attachment } = await readQuoteFile(file);
            onUpdateOrcamento(targetId, attachment);
          } catch (err) {
            onNotifyError(
              err instanceof Error
                ? err.message
                : 'Erro ao importar orçamento.'
            );
          }
        }}
        className="hidden"
      />

      <input
        ref={startQuoteInputRef}
        type="file"
        accept={QUOTE_FILE_ACCEPT}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onStartFromQuote(file);
        }}
        className="hidden"
      />

      {previewQuote && (
        <PdfPreviewModal
          open
          title={previewQuote.orderLabel}
          headerPrefix="Visualização de Orçamento"
          pdfUrl={previewQuote.attachment.dataUrl}
          filename={previewQuote.attachment.nome}
          mimeType={previewQuote.attachment.tipo}
          onClose={() => setPreviewQuote(null)}
          onDownload={() => downloadQuoteAttachment(previewQuote.attachment)}
        />
      )}

      <SyncedBottomScrollbar
        targetRef={tableWrapperRef}
        refreshKey={filteredOrders.length}
      />
    </div>
  );
}
