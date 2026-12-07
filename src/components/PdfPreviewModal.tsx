import React, { useRef } from 'react';
import { Download, FileText, MessageCircle, Printer, X } from 'lucide-react';

interface PdfPreviewModalProps {
  open: boolean;
  title: string;
  headerPrefix?: string;
  pdfUrl: string | null;
  filename: string;
  mimeType?: string;
  onClose: () => void;
  onDownload: () => void;
  onOpenWhatsApp?: () => void;
}

export function PdfPreviewModal({
  open,
  title,
  headerPrefix = 'Visualização de PDF',
  pdfUrl,
  filename,
  mimeType = 'application/pdf',
  onClose,
  onDownload,
  onOpenWhatsApp,
}: PdfPreviewModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  if (!open || !pdfUrl) return null;

  const isImage = mimeType.startsWith('image/');
  const isPdf =
    mimeType === 'application/pdf' ||
    filename.toLowerCase().endsWith('.pdf') ||
    pdfUrl.startsWith('blob:');

  const handlePrintPdf = () => {
    if (isImage) {
      window.print();
      return;
    }
    try {
      const frameWin = iframeRef.current?.contentWindow;
      if (frameWin) {
        frameWin.focus();
        frameWin.print();
        return;
      }
    } catch {
      // Fallback to page print
    }
    window.print();
  };

  return (
    <div className="no-print fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-slate-900/65">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-preview-title"
        className="w-full max-w-5xl h-[92vh] bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="pdf-preview-title"
              className="font-display text-sm sm:text-base font-semibold text-slate-900 truncate"
            >
              {headerPrefix} — {title}
            </h2>
            <p className="text-xs text-slate-500 font-mono truncate">{filename}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenWhatsApp && (
              <button
                type="button"
                onClick={onOpenWhatsApp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Enviar por WhatsApp
              </button>
            )}
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar Arquivo
            </button>
            {(isPdf || isImage) && (
              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Fechar visualização"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Embedded Viewer */}
        <div className="flex-1 min-h-0 bg-slate-200 flex items-center justify-center overflow-auto">
          {isImage ? (
            <img
              src={pdfUrl}
              alt={filename}
              className="max-w-full max-h-full object-contain p-4"
            />
          ) : isPdf ? (
            <iframe
              ref={iframeRef}
              src={pdfUrl}
              title={`${headerPrefix} ${title}`}
              className="w-full h-full border-0"
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 max-w-md text-center space-y-4 shadow-sm m-4">
              <div className="mx-auto h-12 w-12 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">{filename}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Pré-visualização direta indisponível para este formato. Clique abaixo para baixar e abrir o arquivo.
                </p>
              </div>
              <button
                type="button"
                onClick={onDownload}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
              >
                <Download className="h-4 w-4" />
                Baixar Orçamento
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
