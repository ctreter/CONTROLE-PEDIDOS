import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FileUp,
  Loader2,
  Paperclip,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { PurchaseOrder, QuoteAttachment } from '../types';
import {
  buildOrderEmailDefaults,
  DEFAULT_RECIPIENT_EMAIL,
  DEFAULT_RECIPIENT_NAME,
  sendOrderEmailViaGmail,
} from '../utils/gmailClient';
import {
  formatFileSize,
  QUOTE_FILE_ACCEPT,
  readQuoteFile,
} from '../utils/quoteAttachment';

export interface GmailSentPayload {
  order: PurchaseOrder;
  gmailMessageId: string;
  senderEmail: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  attachmentNames: string[];
}

interface GmailSendModalProps {
  order: PurchaseOrder | null;
  senderEmail?: string;
  onClose: () => void;
  onAttachQuote: (orderId: string, attachment: QuoteAttachment) => void;
  onEmailSent: (payload: GmailSentPayload) => void;
}

export function GmailSendModal({
  order,
  senderEmail,
  onClose,
  onAttachQuote,
  onEmailSent,
}: GmailSendModalProps) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [extraAttachments, setExtraAttachments] = useState<QuoteAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extraFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!order) return;
    const defaults = buildOrderEmailDefaults(order);
    setSubject(defaults.subject);
    setBody(defaults.body);
    setExtraAttachments([]);
    setError('');
  }, [order]);

  if (!order) return null;

  const handleAttachMissingQuote = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    try {
      const { attachment } = await readQuoteFile(file);
      onAttachQuote(order.id, attachment);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao anexar orçamento.'
      );
    }
  };

  const handleAddExtraAttachments = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
    let currentTotal =
      (order.orcamentoAnexo?.tamanho ?? 0) +
      extraAttachments.reduce((acc, a) => acc + a.tamanho, 0);

    const added: QuoteAttachment[] = [];
    try {
      for (const file of Array.from(files)) {
        const { attachment } = await readQuoteFile(file);
        if (currentTotal + attachment.tamanho > MAX_TOTAL_BYTES) {
          throw new Error(
            'O tamanho total dos anexos ultrapassa o limite de 20 MB para envio por e-mail.'
          );
        }
        currentTotal += attachment.tamanho;
        added.push(attachment);
      }
      if (added.length > 0) {
        setExtraAttachments((prev) => [...prev, ...added]);
      }
    } catch (err) {
      if (added.length > 0) {
        setExtraAttachments((prev) => [...prev, ...added]);
      }
      setError(
        err instanceof Error ? err.message : 'Erro ao adicionar anexo(s).'
      );
    }
  };

  const handleRemoveExtraAttachment = (index: number) => {
    setExtraAttachments((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSendDirect = async () => {
    setError('');

    if (!subject.trim()) {
      setError('Informe o assunto do e-mail.');
      return;
    }

    const allAttachments: QuoteAttachment[] = [
      ...(order.orcamentoAnexo ? [order.orcamentoAnexo] : []),
      ...extraAttachments,
    ];

    const activeEmail = senderEmail || 'usuário';

    setIsSending(true);
    try {
      const sentResult = await sendOrderEmailViaGmail({
        toEmail: DEFAULT_RECIPIENT_EMAIL,
        toName: DEFAULT_RECIPIENT_NAME,
        subject: subject.trim(),
        body,
        attachments: allAttachments,
      });
      onEmailSent({
        order,
        gmailMessageId: sentResult.id,
        senderEmail: activeEmail,
        recipientEmail: DEFAULT_RECIPIENT_EMAIL,
        recipientName: DEFAULT_RECIPIENT_NAME,
        subject: subject.trim(),
        attachmentNames: allAttachments.map((a) => a.nome),
      });
      onClose();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Erro ao enviar e-mail pelo Gmail.';
      if (
        message.includes('401') ||
        message.toLowerCase().includes('invalid credentials') ||
        message.toLowerCase().includes('não autenticado')
      ) {
        setError(
          'Sessão expirada. Faça logout e login novamente para reconectar o Gmail.'
        );
      } else {
        setError(message);
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gmail-modal-title"
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-red-50 text-red-700 flex items-center justify-center shrink-0">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
              </svg>
            </div>
            <div>
              <h2
                id="gmail-modal-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                Enviar Pedido por E-mail (Gmail)
              </h2>
              <p className="text-xs text-slate-500">
                Loja {order.loja} · {order.classificacao} · Destinatário:{' '}
                {DEFAULT_RECIPIENT_NAME} ({DEFAULT_RECIPIENT_EMAIL})
              </p>
            </div>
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

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          {/* Account info strip */}
          <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-700">
              <span className="font-medium text-emerald-700">Enviando como:</span>{' '}
              <strong className="font-mono">{senderEmail || 'usuário conectado'}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Destinatário
              </label>
              <input
                type="text"
                readOnly
                value={DEFAULT_RECIPIENT_NAME}
                className="w-full px-3 py-2 text-sm font-medium bg-slate-100 text-slate-800 border border-slate-200 rounded-lg"
              />
            </div>

            <div>
              <label
                htmlFor="gmail-to-email"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                E-mail do Destinatário
              </label>
              <input
                id="gmail-to-email"
                type="email"
                readOnly
                value={DEFAULT_RECIPIENT_EMAIL}
                className="w-full px-3 py-2 text-sm font-mono bg-slate-100 text-slate-800 border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="gmail-subject"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Assunto <span className="text-red-600">*</span>
            </label>
            <input
              id="gmail-subject"
              type="text"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setError('');
              }}
              className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="gmail-body"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Descrição / Corpo do E-mail
            </label>
            <textarea
              id="gmail-body"
              rows={8}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono leading-relaxed border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          {/* Attachment section */}
          <div className="px-3.5 py-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept={QUOTE_FILE_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleAttachMissingQuote(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={extraFileInputRef}
              type="file"
              multiple
              accept={`${QUOTE_FILE_ACCEPT},.zip`}
              onChange={(e) => {
                void handleAddExtraAttachments(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              {order.orcamentoAnexo ? (
                <div className="flex items-center gap-2 text-xs text-slate-800 min-w-0">
                  <Paperclip className="h-4 w-4 text-blue-700 shrink-0" />
                  <span className="font-medium truncate">
                    Orçamento: {order.orcamentoAnexo.nome}
                  </span>
                  <span className="text-slate-500 font-mono shrink-0">
                    ({formatFileSize(order.orcamentoAnexo.tamanho)})
                  </span>
                </div>
              ) : (
                <span className="text-xs text-amber-800">
                  Nenhum orçamento anexado a este pedido ainda.
                </span>
              )}

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 rounded-md cursor-pointer"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {order.orcamentoAnexo ? 'Trocar Orçamento' : 'Anexar Orçamento'}
                </button>
                <button
                  type="button"
                  onClick={() => extraFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Acrescentar Anexos
                </button>
              </div>
            </div>

            {extraAttachments.length > 0 && (
              <div className="pt-2 border-t border-slate-200 space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500">
                  Anexos adicionais ({extraAttachments.length}):
                </p>
                <ul className="space-y-1">
                  {extraAttachments.map((att, idx) => (
                    <li
                      key={`${att.nome}-${att.tamanho}-${idx}`}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded text-xs text-slate-800"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Paperclip className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                        <span className="truncate font-medium">{att.nome}</span>
                        <span className="text-slate-500 font-mono shrink-0">
                          ({formatFileSize(att.tamanho)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveExtraAttachment(idx)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer shrink-0"
                        aria-label={`Remover anexo ${att.nome}`}
                        title="Remover anexo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Always-visible error bar above footer */}
        {error && (
          <div className="px-6 py-2.5 border-t border-slate-200 bg-white shrink-0">
            <div
              role="alert"
              className="flex items-start gap-2 px-3.5 py-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" />
              <span>{error}</span>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 shrink-0">
          <p className="text-[11px] text-slate-500">
            Ao enviar, o pedido será atualizado para <strong>Aberto</strong> no relatório.
          </p>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSending}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleSendDirect()}
              disabled={isSending}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {isSending ? 'Enviando...' : 'Enviar pelo Gmail'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

