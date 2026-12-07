import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eye,
  FileUp,
  Mail,
  MessageCircle,
  Paperclip,
  Printer,
  X,
} from 'lucide-react';
import {
  isChamadoOptionalClassification,
  OrderStatus,
  PurchaseOrder,
  QuoteAttachment,
  Store,
  Supplier,
} from '../types';
import {
  formatChamadoInput,
  formatCurrencyBRL,
  formatDateTimeBR,
  normalizeChamado,
} from '../utils/formatters';
import {
  buildOrderPdfDoc,
  buildOrderWhatsAppText,
  createOrderPdfBlobUrl,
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
import { WhatsAppShareModal } from './WhatsAppShareModal';

interface OrderReportModalProps {
  order: PurchaseOrder | null;
  stores: Store[];
  suppliers: Supplier[];
  onClose: () => void;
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

export function OrderReportModal({
  order,
  stores,
  suppliers,
  onClose,
  onUpdateOrdemCompra,
  onUpdateChamado,
  onUpdateOrcamento,
  onChangeStatus,
  onRecordSentEmail,
  onNotifyError,
  onNotifySuccess,
}: OrderReportModalProps) {
  const [copied, setCopied] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{
    url: string;
    filename: string;
  } | null>(null);
  const [quotePreviewOpen, setQuotePreviewOpen] = useState(false);
  const quoteInputRef = useRef<HTMLInputElement>(null);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);
  const [gmailOpen, setGmailOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);

  useEffect(() => {
    return () => {
      if (pdfPreview?.url) {
        URL.revokeObjectURL(pdfPreview.url);
      }
    };
  }, [pdfPreview]);

  if (!order) return null;

  const store =
    stores.find((s) => s.id === order.storeId) ||
    stores.find((s) => s.codigo === order.loja);

  const supplier =
    suppliers.find((s) => s.id === order.supplierId) ||
    suppliers.find((s) => s.cnpj === order.cnpjFornecedor);

  const handleCopySummary = async () => {
    const text = [
      `CHAMADO: ${order.chamado || 'Não informado'}`,
      `DATA DE INSERÇÃO: ${formatDateTimeBR(order.dataInsercao)}`,
      `LOJA: ${order.loja} (${order.local})`,
      `CNPJ LOJA: ${store?.cnpj || order.lojaCnpj}`,
      `ENDEREÇO LOJA: ${store?.endereco || order.lojaEndereco}`,
      `ORDEM DE COMPRA: ${order.ordemCompra || 'Não informada'}`,
      `CLASSIFICAÇÃO: ${order.classificacao}`,
      `DESCRIÇÃO: ${order.descricao}`,
      `FORNECEDOR: ${order.fornecedor}`,
      `CNPJ FORNECEDOR: ${order.cnpjFornecedor}`,
      `VALOR: ${formatCurrencyBRL(order.valor)}`,
      `SITUAÇÃO: ${order.status}`,
      order.condicaoPagamento ? `PAGAMENTO: ${order.condicaoPagamento}` : '',
      order.observacoes ? `OBS: ${order.observacoes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored if clipboard denied in sandbox
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 print:static print:p-0 print:bg-white">
      <div className="print-only-container w-full max-w-4xl bg-slate-50 border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Toolbar */}
        <div className="no-print px-6 py-4 bg-white border-b border-slate-200 shrink-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Relatório Final — {order.chamado ? `Chamado ${order.chamado}` : order.ordemCompra || `Loja ${order.loja}`}
              </h2>
              <p className="text-xs text-slate-500">
                Informe o Chamado, a Ordem de Compra e ajuste a situação diretamente antes de imprimir ou salvar em PDF.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar Resumo
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = createOrderPdfBlobUrl(order, store, supplier);
                  setPdfPreview((prev) => {
                    if (prev?.url) URL.revokeObjectURL(prev.url);
                    return { url: next.url, filename: next.filename };
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                Visualizar PDF
              </button>
              <button
                type="button"
                onClick={() => downloadOrderPdf(order, store, supplier)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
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
                Imprimir
              </button>
              <button
                type="button"
                onClick={() => setWhatsAppOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Enviar WhatsApp
              </button>
              <button
                type="button"
                onClick={() => setGmailOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5" />
                Enviar Gmail
              </button>
              <button
                type="button"
                onClick={() => setEmergencyOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer"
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
                    onUpdateOrcamento(order.id, attachment);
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
              {order.orcamentoAnexo ? (
                <button
                  type="button"
                  onClick={() => setQuotePreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  Ver Orçamento
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => quoteInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Importar Orçamento
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Fechar relatório"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Campos editáveis diretamente no relatório: Chamado, Ordem de Compra e Situação */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
            <div className="sm:col-span-4 flex flex-col sm:flex-row sm:items-center gap-2">
              <label
                htmlFor="report-modal-ch"
                className="text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                Chamado:
              </label>
              <input
                id="report-modal-ch"
                type="text"
                inputMode="numeric"
                maxLength={11}
                value={order.chamado ?? ''}
                onChange={(e) =>
                  onUpdateChamado(order.id, formatChamadoInput(e.target.value))
                }
                onBlur={() => {
                  if (order.chamado?.trim()) {
                    onUpdateChamado(order.id, normalizeChamado(order.chamado));
                  }
                }}
                placeholder="ch-00000000"
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="sm:col-span-5 flex flex-col sm:flex-row sm:items-center gap-2">
              <label
                htmlFor="report-modal-oc"
                className="text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                Ordem de Compra:
              </label>
              <input
                id="report-modal-oc"
                type="text"
                value={order.ordemCompra ?? ''}
                onChange={(e) => onUpdateOrdemCompra(order.id, e.target.value)}
                placeholder="Nº do protocolo..."
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="sm:col-span-3 flex flex-col sm:flex-row sm:items-center gap-2">
              <label
                htmlFor="report-modal-status"
                className="text-xs font-medium text-slate-700 whitespace-nowrap"
              >
                Situação:
              </label>
              <select
                id="report-modal-status"
                value={order.status}
                onChange={(e) =>
                  onChangeStatus(order.id, e.target.value as OrderStatus)
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 cursor-pointer"
              >
                {STATUS_OPTIONS.map((st) => {
                  const needsChamado =
                    st === 'Aberto' &&
                    order.status !== 'Aberto' &&
                    !isChamadoOptionalClassification(order.classificacao) &&
                    !order.chamado?.trim();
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

        {/* Printable Document Preview */}
        <div className="p-4 sm:p-6 overflow-y-auto print:p-0 print:overflow-visible">
          <OrderReportDocument
            order={order}
            store={store}
            supplier={supplier}
            onUpdateOrdemCompra={onUpdateOrdemCompra}
            onUpdateChamado={onUpdateChamado}
            onChangeStatus={onChangeStatus}
          />
        </div>
      </div>

      <PdfPreviewModal
        open={Boolean(pdfPreview)}
        title={
          order.chamado
            ? `Chamado ${order.chamado}`
            : order.ordemCompra || `Loja ${order.loja}`
        }
        pdfUrl={pdfPreview?.url || null}
        filename={pdfPreview?.filename || getOrderPdfFilename(order)}
        onClose={() => setPdfPreview(null)}
        onDownload={() => downloadOrderPdf(order, store, supplier)}
        onOpenWhatsApp={() => {
          setPdfPreview(null);
          setWhatsAppOpen(true);
        }}
      />

      {order.orcamentoAnexo && (
        <PdfPreviewModal
          open={quotePreviewOpen}
          title={order.orcamentoAnexo.nome}
          headerPrefix="Visualização de Orçamento"
          pdfUrl={order.orcamentoAnexo.dataUrl}
          filename={order.orcamentoAnexo.nome}
          mimeType={order.orcamentoAnexo.tipo}
          onClose={() => setQuotePreviewOpen(false)}
          onDownload={() => downloadQuoteAttachment(order.orcamentoAnexo!)}
        />
      )}

      <WhatsAppShareModal
        open={whatsAppOpen}
        title={
          order.chamado
            ? `Chamado ${order.chamado} — Loja ${order.loja}`
            : `Pedido Loja ${order.loja}`
        }
        defaultPhone={supplier?.telefone || ''}
        defaultMessage={buildOrderWhatsAppText(order, store, supplier)}
        pdfFilename={getOrderPdfFilename(order)}
        onGeneratePdfBlob={() =>
          buildOrderPdfDoc(order, store, supplier).output('blob')
        }
        onDownloadPdf={() => downloadOrderPdf(order, store, supplier)}
        onClose={() => setWhatsAppOpen(false)}
      />

      <GmailSendModal
        order={gmailOpen ? order : null}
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
        order={emergencyOpen ? order : null}
        supplier={supplier}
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
