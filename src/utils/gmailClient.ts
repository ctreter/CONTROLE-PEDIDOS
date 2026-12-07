import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import defaultFirebaseConfig from '../../firebase-applet-config.json';
import { PurchaseOrder, QuoteAttachment } from '../types';
import { formatCurrencyBRL } from './formatters';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'];
export const PREFERRED_SENDER_EMAIL = 'ctreter@gmail.com';
export const DEFAULT_RECIPIENT_NAME = 'JOSE MASCARENHAS';
export const DEFAULT_RECIPIENT_EMAIL = 'jose.mascarenhas@stz.com.br';
export const APPROVAL_RECIPIENT_NAME = 'FELIPE ARAUJO';
export const APPROVAL_RECIPIENT_EMAIL = 'felipe.araujo@stz.com.br';

const TOKEN_TTL_MS = 50 * 60 * 1000; // 50 minutes in-memory safety window

function resolveFirebaseConfig() {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const envAppId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
  const envStorageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim();
  const envMessagingSenderId =
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();

  if (envApiKey && envAuthDomain && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      appId: envAppId || '',
      storageBucket: envStorageBucket || '',
      messagingSenderId: envMessagingSenderId || '',
    };
  }

  return {
    ...defaultFirebaseConfig,
    ...(envAuthDomain ? { authDomain: envAuthDomain } : {}),
  };
}

const firebaseConfig = resolveFirebaseConfig();

export function getActiveFirebaseProjectId(): string {
  return firebaseConfig?.projectId || '';
}

export function isGmailOAuthConfigured(): boolean {
  return Boolean(
    firebaseConfig?.apiKey &&
      firebaseConfig?.authDomain &&
      firebaseConfig?.projectId
  );
}

export class GmailAuthError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'GmailAuthError';
    this.code = code;
  }
}

let firebaseAppInstance: FirebaseApp | null = null;
let persistenceConfigured = false;
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

function ensureAuth() {
  if (!isGmailOAuthConfigured()) return null;
  if (!firebaseAppInstance) {
    firebaseAppInstance =
      getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  const auth = getAuth(firebaseAppInstance);
  if (!persistenceConfigured) {
    persistenceConfigured = true;
    void setPersistence(auth, browserLocalPersistence).catch(() => {
      // Fallback to default Firebase persistence if restricted
    });
  }
  return auth;
}

function hasValidInMemoryToken(): boolean {
  return Boolean(cachedAccessToken && Date.now() < cachedTokenExpiresAt);
}

export function getCachedGmailSession(): {
  user: User | null;
  hasToken: boolean;
} {
  const auth = ensureAuth();
  return {
    user: auth?.currentUser ?? null,
    hasToken: hasValidInMemoryToken(),
  };
}

export function initGmailAuth(
  onAuthChange?: (user: User | null, hasToken: boolean) => void
): () => void {
  const auth = ensureAuth();
  if (!auth) {
    if (onAuthChange) onAuthChange(null, false);
    return () => {};
  }

  void getRedirectResult(auth)
    .then((result) => {
      if (!result) return;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
      }
      if (onAuthChange) {
        onAuthChange(result.user, hasValidInMemoryToken());
      }
    })
    .catch((err) => {
      console.error('Erro ao concluir redirecionamento Google:', err);
    });

  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (onAuthChange) onAuthChange(user, hasValidInMemoryToken());
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      cachedTokenExpiresAt = 0;
      if (onAuthChange) onAuthChange(null, false);
    }
  });
}

function mapFirebaseAuthError(err: unknown): GmailAuthError {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code: unknown }).code)
      : undefined;

  if (code === 'auth/popup-blocked') {
    return new GmailAuthError(
      'O navegador bloqueou a janela de login do Google. Libere pop-ups para este site ou utilize o login por redirecionamento.',
      code
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new GmailAuthError(
      'A janela de login do Google foi fechada antes de concluir a autenticação.',
      code
    );
  }
  if (code === 'auth/unauthorized-domain') {
    const currentHost =
      typeof window !== 'undefined' ? window.location.hostname : '';
    return new GmailAuthError(
      currentHost
        ? `O domínio "${currentHost}" não está autorizado no Firebase Authentication. Adicione este domínio em Firebase Console > Authentication > Settings > Authorized domains.`
        : 'Este domínio não está autorizado nas configurações de autenticação do Google.',
      code
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new GmailAuthError(
      'O provedor Google não está ativado no Firebase Authentication. Ative "Google" em Sign-in method no Firebase Console.',
      code
    );
  }
  if (err instanceof GmailAuthError) return err;
  if (err instanceof Error) return new GmailAuthError(err.message, code);
  return new GmailAuthError('Não foi possível conectar a conta Gmail.', code);
}

function buildGoogleProvider(options?: {
  loginHint?: string;
  forceAccountSelect?: boolean;
  currentUserEmail?: string | null;
}) {
  const targetHint = options?.forceAccountSelect
    ? options?.loginHint
    : options?.loginHint || options?.currentUserEmail || PREFERRED_SENDER_EMAIL;

  const isSameAsCurrent =
    Boolean(options?.currentUserEmail) &&
    Boolean(targetHint) &&
    options!.currentUserEmail!.toLowerCase() === targetHint!.toLowerCase();

  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }

  const customParams: Record<string, string> = {};
  if (targetHint) {
    customParams.login_hint = targetHint;
  }
  if (
    options?.forceAccountSelect ||
    (options?.currentUserEmail && !isSameAsCurrent)
  ) {
    customParams.prompt = 'select_account';
  }
  provider.setCustomParameters(customParams);

  return { provider, isSameAsCurrent };
}

export async function signInWithGmailRedirect(options?: {
  loginHint?: string;
  forceAccountSelect?: boolean;
}): Promise<void> {
  const auth = ensureAuth();
  if (!auth) {
    throw new GmailAuthError(
      'Integração com o Gmail não configurada neste projeto.'
    );
  }
  const { provider } = buildGoogleProvider({
    loginHint: options?.loginHint,
    forceAccountSelect: options?.forceAccountSelect,
    currentUserEmail: auth.currentUser?.email,
  });
  await signInWithRedirect(auth, provider);
}

export async function signInWithGmail(options?: {
  loginHint?: string;
  forceAccountSelect?: boolean;
}): Promise<{ user: User; accessToken: string }> {
  const auth = ensureAuth();
  if (!auth) {
    throw new GmailAuthError(
      'Integração com o Gmail não configurada neste projeto.'
    );
  }

  const currentUser = auth.currentUser;
  const { provider, isSameAsCurrent } = buildGoogleProvider({
    loginHint: options?.loginHint,
    forceAccountSelect: options?.forceAccountSelect,
    currentUserEmail: currentUser?.email,
  });

  try {
    isSigningIn = true;
    const result =
      currentUser && isSameAsCurrent && !options?.forceAccountSelect
        ? await reauthenticateWithPopup(currentUser, provider)
        : await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new GmailAuthError(
        'O Google não retornou permissão de envio para o Gmail. Tente conectar novamente marcando a permissão de envio.'
      );
    }
    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    // If reauthentication failed because user session mismatched, fallback to fresh popup
    if (
      currentUser &&
      !options?.forceAccountSelect &&
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      String((err as { code: unknown }).code) === 'auth/user-mismatch'
    ) {
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new GmailAuthError(
          'Não foi possível obter permissão de envio para o Gmail.'
        );
      }
      cachedAccessToken = credential.accessToken;
      cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
      return { user: result.user, accessToken: cachedAccessToken };
    }
    throw mapFirebaseAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function getGmailAccessToken(): Promise<string | null> {
  if (!hasValidInMemoryToken()) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function clearGmailAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export async function signOutGmail(): Promise<void> {
  const auth = ensureAuth();
  if (auth) {
    await auth.signOut();
  }
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
}

export function buildOrderEmailDefaults(order: PurchaseOrder): {
  recipientName: string;
  subject: string;
  body: string;
} {
  const rawUpper = (order.classificacao || '').trim().toUpperCase();
  const classification =
    rawUpper.includes('PREVENT')
      ? 'PREVENTIVA'
      : rawUpper.includes('EMERG')
        ? 'EMERGENCIAL'
        : rawUpper === 'REQUISIÇÃO COMPRA' ||
            rawUpper.includes('REQUISI') ||
            order.status === 'Requisição Compras'
          ? 'REQUISIÇÃO COMPRAS'
          : rawUpper === 'SPOT' || !rawUpper
            ? 'PEDIDO DE COMPRAS'
            : order.classificacao.trim().toUpperCase();

  const subject = `${classification} - LOJA ${order.loja}`;

  const lines: string[] = [
    `Solicito através desta o ${classification}, conforme dados do pedido abaixo:`,
    '',
    `Loja: ${order.loja} — ${order.local}`,
  ];

  if (order.chamado?.trim()) {
    lines.push(`Chamado: ${order.chamado.trim()}`);
  } else if (classification === 'PEDIDO DE COMPRAS') {
    lines.push('Chamado: Não informado');
  }

  lines.push(`Classificação: ${classification}`);
  lines.push(`Valor: ${formatCurrencyBRL(order.valor)}`);
  lines.push(`Fornecedor: ${order.fornecedor} (CNPJ: ${order.cnpjFornecedor})`);

  if (order.ordemCompra) {
    lines.push(`Ordem de Compra: ${order.ordemCompra}`);
  }

  lines.push('');
  lines.push('Descrição da Solicitação:');
  lines.push(order.descricao);

  if (order.orcamentoAnexo) {
    lines.push('');
    lines.push(`Orçamento anexo: ${order.orcamentoAnexo.nome}`);
  }

  return {
    recipientName: DEFAULT_RECIPIENT_NAME,
    subject,
    body: lines.join('\n'),
  };
}

export interface EmergencyFormData {
  tituloDemanda: string;
  valorEstimado: string;
  empresaContratante: string;
  fornecedor: string;
  justificativaTecnica: string;
  aprovadoresIndicados: string;
}

export function buildEmergencyApprovalSubject(order: PurchaseOrder): string {
  return `APROVAÇÃO EMERGENCIAL LOJA ${order.loja}`.trim();
}

export function buildEmergencyFormDefaults(
  order: PurchaseOrder,
  supplierNameOverride?: string
): EmergencyFormData {
  const rawDesc = (order.descricao || '').replace(/\s+/g, ' ').trim();
  const lojaStr = (order.loja || '').trim();
  const hasStoreRef =
    lojaStr &&
    (rawDesc.toUpperCase().includes(`LOJA STZ ${lojaStr.toUpperCase()}`) ||
      rawDesc.toUpperCase().includes(`LOJA ${lojaStr.toUpperCase()}`));

  const tituloBase = rawDesc ? rawDesc.toUpperCase() : 'CONTRATAÇÃO EMERGENCIAL';
  const tituloDemanda = hasStoreRef
    ? tituloBase
    : `${tituloBase} LOJA STZ ${lojaStr}`.trim();

  const fornecedorNome = (supplierNameOverride || order.fornecedor || '').trim();
  const fornecedorCnpj = (order.cnpjFornecedor || '').trim();
  const fornecedor = fornecedorCnpj
    ? `${fornecedorNome} (CNPJ: ${fornecedorCnpj})`
    : fornecedorNome;

  const justificativaBase = (order.observacoes || '').trim();
  const chamadoInfo = order.chamado ? ` (Chamado ${order.chamado})` : '';
  const justificativaTecnica =
    justificativaBase ||
    `Atendimento emergencial na Loja STZ ${lojaStr}${chamadoInfo} necessário para evitar comprometimento da operação da loja e garantir a segurança de colaboradores e clientes.`;

  return {
    tituloDemanda,
    valorEstimado: formatCurrencyBRL(order.valor),
    empresaContratante: 'Studio Z',
    fornecedor,
    justificativaTecnica,
    aprovadoresIndicados: 'Felipe Araujo.',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildEmergencyApprovalEmailContent(
  data: EmergencyFormData,
  attachmentName?: string
): { textBody: string; htmlBody: string } {
  const titulo = data.tituloDemanda.trim();
  const valor = data.valorEstimado.trim();
  const empresa = data.empresaContratante.trim() || 'Studio Z';
  const fornecedor = data.fornecedor.trim();
  const justificativa = data.justificativaTecnica.trim();
  const aprovadores = data.aprovadoresIndicados.trim() || 'Felipe Araujo.';

  const textLines = [
    'Prezado Felipe !',
    '',
    `Segue formulário de compra EMERGENCIAL para ${titulo} , PARA SUA AVALIAÇÃO E APROVAÇÃO`,
    '',
    'Em conformidade com Política de Compras – Grupo: Studio Z, Ouze, Calcred, Calinsurance e Z&M',
    '',
    '------------------------------------------------------------------------',
    `Título da demanda (descrição básica): ${titulo}`,
    `Valor total estimado da contratação (por empresa): ${valor}`,
    `Empresa(s) contratante(s) (Studio Z | Ouze | Calcred | Calinsurance | Z&M): ${empresa}`,
    `Fornecedor (quando já definido tecnicamente): ${fornecedor}`,
    'MODALIDADES ESPECIAIS DE COMPRA (assinalar opção correspondente):',
    'Compra Emergencial – Compras de materiais, bens e serviços em caráter de urgência, sob riscos de comprometer a operação do negócio, segurança de colaboradores diretos e indiretos, clientes e civis, além da contenção de danos fiscais, econômicos e ambientais.',
    `Justificativa técnica para a utilização de modalidade especial de compra: ${justificativa || 'Não informada'}`,
    '',
    'Aprovadores conforme Política:',
    'Compras por Especialidade: Até R$ 50.000,00 (Diretor da Área Solicitante) | R$ 50.000,01 a R$ 100.000,00 (Diretor da Área Solicitante + Diretor Financeiro) | Acima de R$ 100.000,00 (Diretor da Área Solicitante + Diretor Financeiro + CEO)',
    'Compras Emergenciais: Até R$ 10.000,00 (Gerente da área requisitante) | De R$ 10.000,01 a R$ 50.000,00 (Diretor da área requisitante) | Acima de R$ 50.000,00 (Diretor da área requisitante + Diretor Financeiro)',
    '',
    `Aprovador(es) da demanda de compra na modalidade indicada: ${aprovadores}`,
    '------------------------------------------------------------------------',
  ];

  if (attachmentName) {
    textLines.push('', `Orçamento anexo: ${attachmentName}`);
  }

  const safeTitulo = escapeHtml(titulo);
  const safeValor = escapeHtml(valor);
  const safeEmpresa = escapeHtml(empresa);
  const safeFornecedor = escapeHtml(fornecedor);
  const safeJustificativa = escapeHtml(justificativa).replace(/\r?\n/g, '<br />');
  const safeAprovadores = escapeHtml(aprovadores);
  const safeAttachment = attachmentName ? escapeHtml(attachmentName) : '';

  const htmlBody = `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:16px;font-family:Calibri,Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;background-color:#ffffff;">
  <div style="max-width:740px;margin:0 auto;">
    <p style="margin:0 0 12px 0;">Prezado Felipe !</p>
    <p style="margin:0 0 12px 0;">Segue formulário de compra <strong>EMERGENCIAL</strong> para <strong>${safeTitulo}</strong> , PARA SUA AVALIAÇÃO E APROVAÇÃO</p>
    <p style="margin:0 0 14px 0;">Em conformidade com Política de Compras – Grupo: Studio Z, Ouze, Calcred, Calinsurance e Z&amp;M</p>

    <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;border:1.5px solid #0f172a;font-size:13px;">
      <tr>
        <td style="border:1px solid #0f172a;padding:8px 10px;">
          Título da demanda (descrição básica): <strong>${safeTitulo}</strong>
        </td>
      </tr>
      <tr>
        <td style="border:1px solid #0f172a;padding:8px 10px;">
          <div style="margin-bottom:6px;">Valor total estimado da contratação (por empresa):</div>
          <div style="font-weight:700;">${safeValor}</div>
        </td>
      </tr>
      <tr>
        <td style="border:1px solid #0f172a;padding:8px 10px;">
          <div style="margin-bottom:6px;">Empresa(s) contratante(s) (Studio Z | Ouze | Calcred | Calinsurance | Z&amp;M):</div>
          <div style="padding-left:6px;">${safeEmpresa}</div>
        </td>
      </tr>
      <tr>
        <td style="border:1px solid #0f172a;padding:8px 10px;">
          <div style="margin-bottom:6px;">Fornecedor (quando já definido tecnicamente):</div>
          <div>${safeFornecedor}</div>
        </td>
      </tr>
      <tr>
        <td style="border:1px solid #0f172a;padding:8px 10px;">
          <div style="margin-bottom:4px;">MODALIDADES ESPECIAIS DE COMPRA (assinalar opção correspondente):</div>
          <div><strong>Compra Emergencial</strong> – Compras de materiais, bens e serviços em caráter de urgência, sob riscos de comprometer a operação do negócio, segurança de colaboradores diretos e indiretos, clientes e civis, além da contenção de danos fiscais, econômicos e ambientais.</div>
        </td>
      </tr>
      <tr>
        <td style="border:1px solid #0f172a;padding:8px 10px;">
          <div style="margin-bottom:6px;">Justificativa técnica para a utilização de modalidade especial de compra:</div>
          <div style="min-height:24px;">${safeJustificativa || '&nbsp;'}</div>
        </td>
      </tr>
      <tr>
        <td style="border:1px solid #0f172a;padding:10px;">
          <div style="margin-bottom:8px;">Aprovadores conforme Política</div>
          <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;">
            <tr>
              <td style="width:49%;vertical-align:top;padding-right:6px;">
                <div style="font-weight:700;margin-bottom:4px;font-size:12px;">Compras por Especialidade</div>
                <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:12px;">
                  <tr>
                    <th align="left" style="border:1px solid #0f172a;padding:5px 6px;background:#f8fafc;">Valor da Aquisição:</th>
                    <th align="left" style="border:1px solid #0f172a;padding:5px 6px;background:#f8fafc;">Aprovador:</th>
                  </tr>
                  <tr>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Até R$ 50.000,00</td>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Diretor da Área Solicitante</td>
                  </tr>
                  <tr>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">R$ 50.000,01 a R$ 100.000,00</td>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Diretor da Área Solicitante + Diretor Financeiro</td>
                  </tr>
                  <tr>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Acima de R$ 100.000,00</td>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Diretor da Área Solicitante + Diretor Financeiro + CEO</td>
                  </tr>
                </table>
              </td>
              <td style="width:49%;vertical-align:top;padding-left:6px;">
                <div style="font-weight:700;margin-bottom:4px;font-size:12px;">Compras Emergenciais</div>
                <table cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;font-size:12px;">
                  <tr>
                    <th align="left" style="border:1px solid #0f172a;padding:5px 6px;background:#f8fafc;">Valor da Aquisição:</th>
                    <th align="left" style="border:1px solid #0f172a;padding:5px 6px;background:#f8fafc;">Aprovador:</th>
                  </tr>
                  <tr>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Até R$ 10.000,00</td>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Gerente da área requisitante</td>
                  </tr>
                  <tr>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">De R$ 10.000,01 a R$ 50.000,00</td>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Diretor da área requisitante</td>
                  </tr>
                  <tr>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Acima de R$ 50.000,00</td>
                    <td style="border:1px solid #0f172a;padding:5px 6px;">Diretor da área requisitante + Diretor Financeiro</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <div style="margin-top:12px;margin-bottom:4px;">Aprovador(es) da demanda de compra na modalidade indicada:</div>
          <div><strong>${safeAprovadores}</strong></div>
        </td>
      </tr>
    </table>
    ${
      safeAttachment
        ? `<p style="margin:12px 0 0 0;font-size:12px;color:#334155;"><strong>Orçamento em anexo:</strong> ${safeAttachment}</p>`
        : ''
    }
  </div>
</body>
</html>`;

  return {
    textBody: textLines.join('\n'),
    htmlBody,
  };
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function encodeBase64UrlFromUtf8(str: string): string {
  return encodeBase64Utf8(str)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function encodeRfc2047(text: string): string {
  return `=?UTF-8?B?${encodeBase64Utf8(text)}?=`;
}

function chunkBase64(b64: string, width = 76): string {
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += width) {
    chunks.push(b64.slice(i, i + width));
  }
  return chunks.join('\r\n');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendOrderEmailViaGmail(params: {
  accessToken: string;
  toEmail: string;
  toName?: string;
  subject: string;
  body: string;
  htmlBody?: string;
  attachment?: QuoteAttachment;
  attachments?: QuoteAttachment[];
}): Promise<{ id: string }> {
  const safeToEmail = sanitizeHeaderValue(params.toEmail);
  const safeToName = sanitizeHeaderValue(params.toName || DEFAULT_RECIPIENT_NAME);
  const safeSubject = sanitizeHeaderValue(params.subject);
  const randSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const mixedBoundary = `mix_${randSuffix}`;
  const altBoundary = `alt_${randSuffix}`;

  const allAttachments: QuoteAttachment[] = [
    ...(params.attachments ?? []),
    ...(params.attachment ? [params.attachment] : []),
  ];

  const toHeader = safeToName
    ? `${encodeRfc2047(safeToName)} <${safeToEmail}>`
    : safeToEmail;

  const headers = [
    `To: ${toHeader}`,
    `Subject: ${encodeRfc2047(safeSubject)}`,
    'MIME-Version: 1.0',
  ];

  const buildBodyParts = (): string[] => {
    if (!params.htmlBody) {
      return [
        'Content-Type: text/plain; charset="UTF-8"',
        'Content-Transfer-Encoding: base64',
        '',
        chunkBase64(encodeBase64Utf8(params.body)),
      ];
    }
    return [
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      `--${altBoundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      chunkBase64(encodeBase64Utf8(params.body)),
      '',
      `--${altBoundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      chunkBase64(encodeBase64Utf8(params.htmlBody)),
      '',
      `--${altBoundary}--`,
    ];
  };

  let mimeMessage = '';

  if (allAttachments.length > 0) {
    headers.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`);

    const attachmentParts = allAttachments.flatMap((att) => {
      const cleanFileName = sanitizeHeaderValue(att.nome).replace(/"/g, '');
      const mimeType =
        sanitizeHeaderValue(att.tipo) || 'application/octet-stream';
      const rawBase64 = att.dataUrl.includes(',')
        ? att.dataUrl.split(',')[1] || ''
        : att.dataUrl;

      return [
        '',
        `--${mixedBoundary}`,
        `Content-Type: ${mimeType}; name="${encodeRfc2047(cleanFileName)}"`,
        `Content-Disposition: attachment; filename="${encodeRfc2047(cleanFileName)}"`,
        'Content-Transfer-Encoding: base64',
        '',
        chunkBase64(rawBase64),
      ];
    });

    mimeMessage = [
      ...headers,
      '',
      `--${mixedBoundary}`,
      ...buildBodyParts(),
      ...attachmentParts,
      '',
      `--${mixedBoundary}--`,
      '',
    ].join('\r\n');
  } else {
    mimeMessage = [...headers, ...buildBodyParts(), ''].join('\r\n');
  }

  const raw = encodeBase64UrlFromUtf8(mimeMessage);

  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      error?: { message?: string };
    };
    throw new Error(
      errPayload.error?.message ||
        `Falha ao enviar e-mail pelo Gmail (código ${response.status}).`
    );
  }

  return (await response.json()) as { id: string };
}
