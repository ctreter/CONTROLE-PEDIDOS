import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FileUp,
  Loader2,
  LogOut,
  Mail,
  Paperclip,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { PurchaseOrder, QuoteAttachment } from '../types';
import {
  buildOrderEmailDefaults,
  clearGmailAccessToken,
  DEFAULT_RECIPIENT_EMAIL,
  DEFAULT_RECIPIENT_NAME,
  getCachedGmailSession,
  getGmailAccessToken,
  initGmailAuth,
  isGmailOAuthConfigured,
  PREFERRED_SENDER_EMAIL,
  sendOrderEmailViaGmail,
  signInWithGmail,
  signOutGmail,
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
  onClose: () => void;
  onAttachQuote: (orderId: string, attachment: QuoteAttachment) => void;
  onEmailSent: (payload: GmailSentPayload) => void;
}

export function GmailSendModal({
  order,
  onClose,
  onAttachQuote,
  onEmailSent,
}: GmailSendModalProps) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [authUser, setAuthUser] = useState<User | null>(
    () => getCachedGmailSession().user
  );
  const [hasToken, setHasToken] = useState<boolean>(
    () => getCachedGmailSession().hasToken
  );
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [extraAttachments, setExtraAttachments] = useState<QuoteAttachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const extraFileInputRef = useRef<HTMLInputElement>(null);

  const oauthConfigured = isGmailOAuthConfigured();

  useEffect(() => {
    const unsubscribe = initGmailAuth((user, tokenReady) => {
      setAuthUser(user);
      setHasToken(tokenReady);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!order) return;
    const defaults = buildOrderEmailDefaults(order);
    setSubject(defaults.subject);
    setBody(defaults.body);
    setExtraAttachments([]);
    setError('');
    const cached = getCachedGmailSession();
    setAuthUser(cached.user);
    setHasToken(cached.hasToken);
  }, [order]);

  if (!order) return null;

  const handleGoogleSignIn = async (forceAccountSelect = false): Promise<{ user: User; accessToken: string } | null> => {
    setError('');
    setIsLoggingIn(true);
    try {
      const { user, accessToken } = await signInWithGmail({
        loginHint: forceAccountSelect
          ? undefined
          : authUser?.email || PREFERRED_SENDER_EMAIL,
        forceAccountSelect,
      });
      setAuthUser(user);
      setHasToken(true);
      return { user, accessToken };
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível conectar a conta Gmail.'
      );
      return null;
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGmail();
    setAuthUser(null);
    setHasToken(false);
  };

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

    let token = await getGmailAccessToken();
    let activeEmail = authUser?.email || PREFERRED_SENDER_EMAIL;
    if (!token) {
      const signedIn = await handleGoogleSignIn();
      if (!signedIn) return;
      token = signedIn.accessToken;
      activeEmail = signedIn.user.email || activeEmail;
    }

    const allAttachments: QuoteAttachment[] = [
      ...(order.orcamentoAnexo ? [order.orcamentoAnexo] : []),
      ...extraAttachments,
    ];

    setIsSending(true);
    try {
      const sentResult = await sendOrderEmailViaGmail({
        accessToken: token,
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
        message.toLowerCase().includes('invalid credentials')
      ) {
        clearGmailAccessToken();
        setHasToken(false);
      }
      setError(message);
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
              <Mail className="h-5 w-5" />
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
          {!oauthConfigured && (
            <div className="flex items-start gap-2.5 px-3.5 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Integração do Gmail aguardando configuração
                </p>
                <p className="mt-0.5 text-amber-800">
                  Recarregue o aplicativo após concluir a conexão com o Gmail para habilitar a conta{' '}
                  <strong>{PREFERRED_SENDER_EMAIL}</strong>.
                </p>
              </div>
            </div>
          )}

          {/* Account connection strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            {!authUser ? (
              <>
                <div className="text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Conta de envio:</span>{' '}
                  Conecte com <strong>{PREFERRED_SENDER_EMAIL}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn(false)}
                  disabled={isLoggingIn || !oauthConfigured}
                  className="inline-flex items-center gap-2.5 px-3.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md shadow-xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  {isLoggingIn ? 'Conectando...' : 'Sign in with Google'}
                </button>
              </>
            ) : (
              <>
                <div className="text-xs text-slate-700">
                  <span className="font-medium text-emerald-700">
                    {hasToken ? 'Gmail conectado:' : 'Conta mantida:'}
                  </span>{' '}
                  <strong className="font-mono">{authUser.email}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGoogleSignIn(true)}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Trocar conta
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded cursor-pointer"
                  >
                    <LogOut className="h-3 w-3" />
                    Sair
                  </button>
                </div>
              </>
            )}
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

        {/* Footer (acts as explicit review & send confirmation) */}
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
              disabled={isSending || isLoggingIn || !oauthConfigured}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {isSending || isLoggingIn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {isLoggingIn
                ? 'Conectando Gmail...'
                : isSending
                  ? 'Enviando...'
                  : 'Enviar pelo Gmail'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
