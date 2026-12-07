import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, MessageCircle, Share2, X } from 'lucide-react';
import { buildWhatsAppUrl } from '../utils/pdfGenerator';

interface WhatsAppShareModalProps {
  open: boolean;
  title: string;
  defaultPhone?: string;
  defaultMessage: string;
  pdfFilename: string;
  onGeneratePdfBlob: () => Blob;
  onDownloadPdf: () => void;
  onClose: () => void;
}

export function WhatsAppShareModal({
  open,
  title,
  defaultPhone = '',
  defaultMessage,
  pdfFilename,
  onGeneratePdfBlob,
  onDownloadPdf,
  onClose,
}: WhatsAppShareModalProps) {
  const [phone, setPhone] = useState(defaultPhone);
  const [message, setMessage] = useState(defaultMessage);
  const [copied, setCopied] = useState(false);
  const [shareHint, setShareHint] = useState('');

  useEffect(() => {
    if (!open) return;
    setPhone(defaultPhone);
    setMessage(defaultMessage);
    setCopied(false);
    setShareHint('');
  }, [open, defaultPhone, defaultMessage]);

  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
      return false;
    }
    try {
      const dummy = new File([''], 'teste.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [dummy] });
    } catch {
      return false;
    }
  }, []);

  if (!open) return null;

  const waUrl = buildWhatsAppUrl(phone, message);

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard denial
    }
  };

  const handleNativeSharePdf = async () => {
    try {
      const blob = onGeneratePdfBlob();
      const file = new File([blob], pdfFilename, { type: 'application/pdf' });
      await navigator.share({
        title,
        text: message,
        files: [file],
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setShareHint(
          'Não foi possível compartilhar o arquivo diretamente neste navegador. Use "Baixar PDF" para anexar no WhatsApp.'
        );
      }
    }
  };

  return (
    <div className="no-print fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-900/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-share-title"
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <MessageCircle className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="whatsapp-share-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                Enviar Relatório por WhatsApp
              </h2>
              <p className="text-xs text-slate-500 truncate max-w-sm">{title}</p>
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
        <div className="p-5 space-y-4 overflow-y-auto">
          <div>
            <label
              htmlFor="wa-phone"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Número do WhatsApp (opcional — deixe em branco para escolher o contato no WhatsApp)
            </label>
            <input
              id="wa-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="(48) 99999-9999"
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          <div>
            <label
              htmlFor="wa-message"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Resumo do Relatório para Envio
            </label>
            <textarea
              id="wa-message"
              rows={9}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono leading-relaxed border border-slate-300 rounded-lg bg-slate-50/70 focus:bg-white focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>

          {shareHint && (
            <div className="px-3 py-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              {shareHint}
            </div>
          )}

          <p className="text-xs text-slate-500">
            Dica: se desejar enviar também o arquivo PDF em anexo no WhatsApp Web, clique em{' '}
            <strong className="text-slate-700">Baixar PDF</strong> e arraste o arquivo{' '}
            <span className="font-mono text-slate-700">{pdfFilename}</span> para a conversa.
          </p>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar PDF
            </button>
            <button
              type="button"
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  Copiado
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copiar Mensagem
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canShareFiles && (
              <button
                type="button"
                onClick={handleNativeSharePdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartilhar PDF
              </button>
            )}
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Abrir no WhatsApp
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
