import React, { useMemo, useState } from 'react';
import { Mail, Paperclip, Search, X } from 'lucide-react';
import { SentEmailRecord } from '../types';
import { formatDateTimeBR } from '../utils/formatters';

interface SentEmailsModalProps {
  open: boolean;
  userEmail: string;
  sentEmails: SentEmailRecord[];
  onClose: () => void;
}

export function SentEmailsModal({
  open,
  userEmail,
  sentEmails,
  onClose,
}: SentEmailsModalProps) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...sentEmails].sort((a, b) =>
      b.sentAt.localeCompare(a.sentAt)
    );
    if (!q) return sorted;
    return sorted.filter(
      (item) =>
        item.subject.toLowerCase().includes(q) ||
        item.recipientEmail.toLowerCase().includes(q) ||
        item.loja.toLowerCase().includes(q) ||
        (item.chamado || '').toLowerCase().includes(q) ||
        item.classificacao.toLowerCase().includes(q)
    );
  }, [sentEmails, search]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sent-emails-modal-title"
        className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="sent-emails-modal-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                E-mails Enviados e Indexados
              </h2>
              <p className="text-xs text-slate-500">
                Conta conectada: <strong className="font-mono text-slate-700">{userEmail}</strong> · {sentEmails.length} envio(s)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Fechar histórico de e-mails"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por assunto, destinatário, loja ou chamado..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
          {filtered.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nenhum e-mail enviado nesta conta ainda
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Todos os pedidos, requisições e aprovações emergenciais enviados enquanto logado como {userEmail} ficarão indexados aqui.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <div key={item.id} className="p-4 hover:bg-slate-50/70 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                        item.tipoEnvio === 'emergencial'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-blue-50 text-blue-800 border-blue-200'
                      }`}
                    >
                      {item.tipoEnvio === 'emergencial' ? 'EMERGENCIAL' : item.classificacao}
                    </span>
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {item.subject}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                    {formatDateTimeBR(item.sentAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>
                    De: <strong className="font-mono text-slate-800">{item.senderEmail}</strong>
                  </span>
                  <span>
                    Para: <strong className="font-mono text-slate-800">{item.recipientEmail}</strong>
                  </span>
                  <span>Loja {item.loja}</span>
                  {item.chamado && (
                    <span className="font-mono">Chamado: {item.chamado}</span>
                  )}
                </div>

                {item.attachmentNames.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-600">
                    <Paperclip className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <span>Anexos: {item.attachmentNames.join(', ')}</span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
