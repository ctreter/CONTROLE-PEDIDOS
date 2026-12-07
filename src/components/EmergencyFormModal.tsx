import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Download,
  FileUp,
  Loader2,
  LogOut,
  Paperclip,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { PurchaseOrder, QuoteAttachment, Supplier } from '../types';
import {
  APPROVAL_RECIPIENT_EMAIL,
  APPROVAL_RECIPIENT_NAME,
  buildEmergencyApprovalEmailContent,
  buildEmergencyApprovalSubject,
  buildEmergencyFormDefaults,
  clearGmailAccessToken,
  EmergencyFormData,
  getCachedGmailSession,
  getGmailAccessToken,
  initGmailAuth,
  isGmailOAuthConfigured,
  PREFERRED_SENDER_EMAIL,
  sendOrderEmailViaGmail,
  signInWithGmail,
  signOutGmail,
} from '../utils/gmailClient';
import { downloadEmergencyFormPdf } from '../utils/pdfGenerator';
import {
  formatFileSize,
  QUOTE_FILE_ACCEPT,
  readQuoteFile,
} from '../utils/quoteAttachment';

import { GmailSentPayload } from './GmailSendModal';

interface EmergencyFormModalProps {
  order: PurchaseOrder | null;
  supplier?: Supplier;
  onClose: () => void;
  onAttachQuote: (orderId: string, attachment: QuoteAttachment) => void;
  onSent?: (payload: GmailSentPayload) => void;
}

const GROUP_COMPANIES = [
  'Studio Z',
  'Ouze',
  'Calcred',
  'Calinsurance',
  'Z&M',
];

export function EmergencyFormModal({
  order,
  supplier,
  onClose,
  onAttachQuote,
  onSent,
}: EmergencyFormModalProps) {
  const [subject, setSubject] = useState('');
  const [formData, setFormData] = useState<EmergencyFormData>({
    tituloDemanda: '',
    valorEstimado: '',
    empresaContratante: 'Studio Z',
    fornecedor: '',
    justificativaTecnica: '',
    aprovadoresIndicados: 'Felipe Araujo.',
  });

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
    setSubject(buildEmergencyApprovalSubject(order));
    setFormData(buildEmergencyFormDefaults(order, supplier?.nome));
    setExtraAttachments([]);
    setError('');
    const cached = getCachedGmailSession();
    setAuthUser(cached.user);
    setHasToken(cached.hasToken);
  }, [order, supplier?.nome]);

  if (!order) return null;

  const valorNumerico = order.valor || 0;
  const faixaEmergencial =
    valorNumerico <= 10000
      ? 'ate10k'
      : valorNumerico <= 50000
        ? '10ka50k'
        : 'acima50k';

  const handleGoogleSignIn = async (
    forceAccountSelect = false
  ): Promise<{ user: User; accessToken: string } | null> => {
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

  const handleAttachQuote = async (file: File | undefined) => {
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

  const handleSendForApproval = async () => {
    setError('');

    if (!subject.trim()) {
      setError('Informe o assunto do e-mail.');
      return;
    }
    if (!formData.tituloDemanda.trim()) {
      setError('Informe o título da demanda no formulário.');
      return;
    }

    let token = await getGmailAccessToken();
    let activeEmail = authUser?.email || PREFERRED_SENDER_EMAIL;
    if (!token) {
      const signedIn = await handleGoogleSignIn(false);
      if (!signedIn) return;
      token = signedIn.accessToken;
      activeEmail = signedIn.user.email || activeEmail;
    }

    const allAttachments: QuoteAttachment[] = [
      ...(order.orcamentoAnexo ? [order.orcamentoAnexo] : []),
      ...extraAttachments,
    ];

    const { textBody, htmlBody } = buildEmergencyApprovalEmailContent(
      formData,
      order.orcamentoAnexo?.nome
    );

    setIsSending(true);
    try {
      const sentResult = await sendOrderEmailViaGmail({
        accessToken: token,
        toEmail: APPROVAL_RECIPIENT_EMAIL,
        toName: APPROVAL_RECIPIENT_NAME,
        subject: subject.trim(),
        body: textBody,
        htmlBody,
        attachments: allAttachments,
      });
      if (onSent) {
        onSent({
          order,
          gmailMessageId: sentResult.id,
          senderEmail: activeEmail,
          recipientEmail: APPROVAL_RECIPIENT_EMAIL,
          recipientName: APPROVAL_RECIPIENT_NAME,
          subject: subject.trim(),
          attachmentNames: allAttachments.map((a) => a.nome),
        });
      }
      onClose();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Erro ao enviar formulário emergencial pelo Gmail.';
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
    <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 bg-slate-900/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="emergency-modal-title"
        className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="emergency-modal-title"
                className="font-display text-base font-semibold text-slate-900"
              >
                Formulário de Compra Emergencial — Aprovação
              </h2>
              <p className="text-xs text-slate-500">
                Loja {order.loja} · Aprovação fixa: {APPROVAL_RECIPIENT_NAME} ({APPROVAL_RECIPIENT_EMAIL})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadEmergencyFormPdf(order, formData)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Fechar formulário emergencial"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 space-y-4 overflow-y-auto bg-slate-50/70">
          {!oauthConfigured && (
            <div className="flex items-start gap-2.5 px-3.5 py-3 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
              <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  Integração do Gmail aguardando configuração
                </p>
                <p className="mt-0.5 text-amber-800">
                  Recarregue o aplicativo após concluir a conexão com o Gmail.
                </p>
              </div>
            </div>
          )}

          {/* Gmail Session Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg">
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

          {/* Fixed Recipient & Subject */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Aprovador Destinatário (Fixo)
                </label>
                <input
                  type="text"
                  readOnly
                  value={APPROVAL_RECIPIENT_NAME}
                  className="w-full px-3 py-1.5 text-sm font-medium bg-slate-100 text-slate-800 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="emergency-to-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  E-mail de Aprovação (Fixo)
                </label>
                <input
                  id="emergency-to-email"
                  type="email"
                  readOnly
                  value={APPROVAL_RECIPIENT_EMAIL}
                  className="w-full px-3 py-1.5 text-sm font-mono bg-slate-100 text-slate-800 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="emergency-subject"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assunto do E-mail <span className="text-red-600">*</span>
              </label>
              <input
                id="emergency-subject"
                type="text"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setError('');
                }}
                className="w-full px-3 py-1.5 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>

          {/* WYSIWYG Emergency Form Document (goes in the email body) */}
          <div className="bg-white border border-slate-300 rounded-lg p-5 sm:p-6 shadow-xs space-y-3 text-slate-900">
            <div className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-1.5">
              Pré-visualização editável do formulário que será inserido diretamente no corpo do e-mail:
            </div>

            <div className="space-y-2 text-sm leading-relaxed pt-1">
              <p>Prezado Felipe !</p>
              <p>
                Segue formulário de compra <strong>EMERGENCIAL</strong> para{' '}
                <strong>{formData.tituloDemanda || `LOJA STZ ${order.loja}`}</strong> , PARA SUA AVALIAÇÃO E APROVAÇÃO
              </p>
              <p className="text-slate-800">
                Em conformidade com Política de Compras – Grupo: Studio Z, Ouze, Calcred, Calinsurance e Z&amp;M
              </p>
            </div>

            {/* Bordered Table matching attached PDF */}
            <div className="border-2 border-slate-900 divide-y divide-slate-900 text-sm">
              {/* Row 1: Título da demanda */}
              <div className="p-3 space-y-1.5">
                <label
                  htmlFor="ef-titulo"
                  className="block text-xs font-medium text-slate-700"
                >
                  Título da demanda (descrição básica):
                </label>
                <input
                  id="ef-titulo"
                  type="text"
                  value={formData.tituloDemanda}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, tituloDemanda: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 text-sm font-semibold text-slate-900 bg-blue-50/40 border border-slate-300 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Row 2: Valor total estimado */}
              <div className="p-3 space-y-1.5">
                <label
                  htmlFor="ef-valor"
                  className="block text-xs font-medium text-slate-700"
                >
                  Valor total estimado da contratação (por empresa):
                </label>
                <input
                  id="ef-valor"
                  type="text"
                  value={formData.valorEstimado}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, valorEstimado: e.target.value }))
                  }
                  className="w-full sm:w-64 px-2.5 py-1.5 text-sm font-mono font-bold text-slate-900 bg-blue-50/40 border border-slate-300 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Row 3: Empresa(s) contratante(s) */}
              <div className="p-3 space-y-1.5">
                <label
                  htmlFor="ef-empresa"
                  className="block text-xs font-medium text-slate-700"
                >
                  Empresa(s) contratante(s) (Studio Z | Ouze | Calcred | Calinsurance | Z&amp;M):
                </label>
                <input
                  id="ef-empresa"
                  type="text"
                  list="ef-company-list"
                  value={formData.empresaContratante}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      empresaContratante: e.target.value,
                    }))
                  }
                  className="w-full sm:w-72 px-2.5 py-1.5 text-sm font-medium text-slate-900 bg-blue-50/40 border border-slate-300 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                />
                <datalist id="ef-company-list">
                  {GROUP_COMPANIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              {/* Row 4: Fornecedor */}
              <div className="p-3 space-y-1.5">
                <label
                  htmlFor="ef-fornecedor"
                  className="block text-xs font-medium text-slate-700"
                >
                  Fornecedor (quando já definido tecnicamente):
                </label>
                <input
                  id="ef-fornecedor"
                  type="text"
                  value={formData.fornecedor}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, fornecedor: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 text-sm font-medium text-slate-900 bg-blue-50/40 border border-slate-300 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Row 5: Modalidades Especiais */}
              <div className="p-3 space-y-1 bg-slate-50/70">
                <p className="text-xs font-medium text-slate-700">
                  MODALIDADES ESPECIAIS DE COMPRA (assinalar opção correspondente):
                </p>
                <p className="text-xs sm:text-sm text-slate-900 leading-relaxed">
                  <strong>Compra Emergencial</strong> – Compras de materiais, bens e serviços em caráter de urgência, sob riscos de comprometer a operação do negócio, segurança de colaboradores diretos e indiretos, clientes e civis, além da contenção de danos fiscais, econômicos e ambientais.
                </p>
              </div>

              {/* Row 6: Justificativa técnica */}
              <div className="p-3 space-y-1.5">
                <label
                  htmlFor="ef-justificativa"
                  className="block text-xs font-medium text-slate-700"
                >
                  Justificativa técnica para a utilização de modalidade especial de compra:
                </label>
                <textarea
                  id="ef-justificativa"
                  rows={3}
                  value={formData.justificativaTecnica}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      justificativaTecnica: e.target.value,
                    }))
                  }
                  placeholder="Descreva a justificativa técnica / urgência para a compra emergencial..."
                  className="w-full px-2.5 py-1.5 text-sm text-slate-900 bg-blue-50/40 border border-slate-300 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                />
              </div>

              {/* Row 7: Aprovadores conforme Política */}
              <div className="p-3 space-y-3">
                <p className="text-xs font-medium text-slate-700">
                  Aprovadores conforme Política
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 mb-1">
                      Compras por Especialidade
                    </p>
                    <table className="w-full border-collapse border border-slate-900">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-900 px-2 py-1 text-left">
                            Valor da Aquisição:
                          </th>
                          <th className="border border-slate-900 px-2 py-1 text-left">
                            Aprovador:
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-slate-900 px-2 py-1">
                            Até R$ 50.000,00
                          </td>
                          <td className="border border-slate-900 px-2 py-1">
                            Diretor da Área Solicitante
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-slate-900 px-2 py-1">
                            R$ 50.000,01 a R$ 100.000,00
                          </td>
                          <td className="border border-slate-900 px-2 py-1">
                            Diretor da Área Solicitante + Diretor Financeiro
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-slate-900 px-2 py-1">
                            Acima de R$ 100.000,00
                          </td>
                          <td className="border border-slate-900 px-2 py-1">
                            Diretor da Área Solicitante + Diretor Financeiro + CEO
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div>
                    <p className="font-bold text-slate-900 mb-1">
                      Compras Emergenciais
                    </p>
                    <table className="w-full border-collapse border border-slate-900">
                      <thead>
                        <tr className="bg-slate-100">
                          <th className="border border-slate-900 px-2 py-1 text-left">
                            Valor da Aquisição:
                          </th>
                          <th className="border border-slate-900 px-2 py-1 text-left">
                            Aprovador:
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          className={
                            faixaEmergencial === 'ate10k' ? 'bg-amber-50 font-semibold' : ''
                          }
                        >
                          <td className="border border-slate-900 px-2 py-1">
                            Até R$ 10.000,00
                          </td>
                          <td className="border border-slate-900 px-2 py-1">
                            Gerente da área requisitante
                          </td>
                        </tr>
                        <tr
                          className={
                            faixaEmergencial === '10ka50k' ? 'bg-amber-50 font-semibold' : ''
                          }
                        >
                          <td className="border border-slate-900 px-2 py-1">
                            De R$ 10.000,01 a R$ 50.000,00
                          </td>
                          <td className="border border-slate-900 px-2 py-1">
                            Diretor da área requisitante
                          </td>
                        </tr>
                        <tr
                          className={
                            faixaEmergencial === 'acima50k' ? 'bg-amber-50 font-semibold' : ''
                          }
                        >
                          <td className="border border-slate-900 px-2 py-1">
                            Acima de R$ 50.000,00
                          </td>
                          <td className="border border-slate-900 px-2 py-1">
                            Diretor da área requisitante + Diretor Financeiro
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="pt-2 space-y-1">
                  <label
                    htmlFor="ef-aprovador"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Aprovador(es) da demanda de compra na modalidade indicada:
                  </label>
                  <input
                    id="ef-aprovador"
                    type="text"
                    value={formData.aprovadoresIndicados}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        aprovadoresIndicados: e.target.value,
                      }))
                    }
                    className="w-full sm:w-72 px-2.5 py-1.5 text-sm font-semibold text-slate-900 bg-blue-50/40 border border-slate-300 rounded focus:bg-white focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Quote Attachment Bar */}
          <div className="px-4 py-3 bg-white border border-slate-200 rounded-lg space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept={QUOTE_FILE_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleAttachQuote(file);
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
                    Orçamento em anexo: {order.orcamentoAnexo.nome}
                  </span>
                  <span className="text-slate-500 font-mono shrink-0">
                    ({formatFileSize(order.orcamentoAnexo.tamanho)})
                  </span>
                </div>
              ) : (
                <span className="text-xs text-amber-800">
                  Nenhum orçamento anexado ainda. Anexe o orçamento para seguir junto no e-mail.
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
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs text-slate-800"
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

        {/* Error bar */}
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
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 bg-slate-50 shrink-0">
          <p className="text-[11px] text-slate-500">
            Destinatário fixo: <strong>{APPROVAL_RECIPIENT_EMAIL}</strong> · Ao enviar, a situação muda para <strong>Aberto</strong>.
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
              onClick={() => void handleSendForApproval()}
              disabled={isSending || isLoggingIn || !oauthConfigured}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg cursor-pointer"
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
                  : 'Enviar para Aprovação (Gmail)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
