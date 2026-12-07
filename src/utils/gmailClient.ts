import { PurchaseOrder, QuoteAttachment } from '../types';
import { formatCurrencyBRL } from './formatters';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'];
export const PREFERRED_SENDER_EMAIL = 'ctreter@gmail.com';
export const DEFAULT_RECIPIENT_NAME = 'JOSE MASCARENHAS';
export const DEFAULT_RECIPIENT_EMAIL = 'jose.mascarenhas@stz.com.br';
export const APPROVAL_RECIPIENT_NAME = 'FELIPE ARAUJO';
export const APPROVAL_RECIPIENT_EMAIL = 'felipe.araujo@stz.com.br';

export interface SessionUser {
  id: string;
  displayName?: string | null;
  emails?: Array<{ value?: string }>;
  photos?: Array<{ value?: string }>;
  email?: string;
  accessToken?: string;
  refreshToken?: string;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const res = await fetch('/api/user');
    if (res.ok) {
      return (await res.json()) as SessionUser;
    }
  } catch {
    // offline / erro de rede
  }
  return null;
}

export function initGmailAuth(
  onAuthChange?: (user: SessionUser | null, hasToken: boolean) => void
): () => void {
  let cancelled = false;
  (async () => {
    try {
      const user = await getSessionUser();
      if (cancelled) return;
      if (user) {
        onAuthChange?.(user, true);
      } else {
        onAuthChange?.(null, false);
      }
    } catch {
      if (!cancelled) onAuthChange?.(null, false);
    }
  })();
  return () => {
    cancelled = true;
  };
}

export async function signInWithGmailRedirect(): Promise<void> {
  window.location.href = '/auth/google';
}

export async function signInWithGmail(): Promise<{
  user: SessionUser;
  accessToken: string;
}> {
  window.location.href = '/auth/google';
  return new Promise(() => {});
}

export async function signOutGmail(): Promise<void> {}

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

function plainTextToHtml(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br>\n');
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

export async function sendOrderEmailViaGmail(params: {
  toEmail: string;
  toName?: string;
  subject: string;
  body: string;
  htmlBody?: string;
  attachment?: QuoteAttachment;
  attachments?: QuoteAttachment[];
}): Promise<{ id: string; threadId?: string }> {
  const allAttachments: QuoteAttachment[] = [
    ...(params.attachments ?? []),
    ...(params.attachment ? [params.attachment] : []),
  ];

  const response = await fetch('/api/gmail/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: params.toEmail,
      subject: params.subject,
      body: params.htmlBody ?? plainTextToHtml(params.body),
      attachments: allAttachments.map((att) => ({
        filename: att.nome,
        contentType: att.tipo || 'application/octet-stream',
        data: att.dataUrl.includes(',')
          ? (att.dataUrl.split(',')[1] || '')
          : att.dataUrl,
      })),
    }),
  });

  if (!response.ok) {
    const errorData = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(
      errorData?.error ||
        `Falha ao enviar e-mail pelo Gmail (código ${response.status}).`
    );
  }

  const data = (await response.json()) as {
    id?: string;
    threadId?: string;
  };

  if (!data.id) {
    throw new Error('Resposta inesperada do servidor de e-mail.');
  }

  return { id: data.id, threadId: data.threadId };
}

