import { QuoteAttachment } from '../types';
import { formatCnpj, parseCurrencyInput } from './formatters';

export const MAX_QUOTE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export const QUOTE_FILE_ACCEPT =
  '.pdf,image/png,image/jpeg,image/webp,.csv,.txt,.xls,.xlsx,.doc,.docx';

export interface ExtractedQuoteData {
  fornecedorNome: string;
  fornecedorCnpj: string;
  fornecedorTelefone?: string;
  fornecedorEmail?: string;
  fornecedorDadosPagamento?: string;
  lojaCodigo?: string;
  lojaCnpj?: string;
  chamado?: string;
  classificacao?: string;
  descricao: string;
  valorTotal: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function inferMimeType(file: File): string {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.csv')) return 'text/csv';
  if (lowerName.endsWith('.txt')) return 'text/plain';
  if (lowerName.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lowerName.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lowerName.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lowerName.endsWith('.doc')) return 'application/msword';
  if (lowerName.endsWith('.zip')) return 'application/zip';

  const rawType = (file.type || '').toLowerCase().trim();
  if (
    rawType === 'application/x-pdf' ||
    rawType === 'application/acrobat' ||
    rawType === 'applications/vnd.pdf' ||
    rawType === 'text/pdf'
  ) {
    return 'application/pdf';
  }
  if (rawType && rawType !== 'application/octet-stream') {
    return rawType;
  }
  return 'application/octet-stream';
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao ler arquivo.'));
      }
    };
    reader.onerror = () => reject(new Error('Erro ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsText(file, 'utf-8');
  });
}

export async function readQuoteFile(file: File): Promise<{
  attachment: QuoteAttachment;
  extractedValor?: number;
}> {
  if (file.size > MAX_QUOTE_FILE_BYTES) {
    throw new Error(
      `O arquivo "${file.name}" excede o limite de 8 MB (${formatFileSize(
        file.size
      )}). Reduza o tamanho do arquivo para importar.`
    );
  }

  const dataUrl = await readAsDataUrl(file);
  const inferredType = inferMimeType(file);
  let extractedValor: number | undefined;

  const isPlainText =
    inferredType === 'text/plain' ||
    inferredType === 'text/csv' ||
    /\.(txt|csv)$/i.test(file.name);

  if (isPlainText) {
    const text = await readAsText(file);
    const matches = text.match(/R\$\s*[\d.]+,\d{2}/gi);
    if (matches && matches.length > 0) {
      const last = matches[matches.length - 1];
      const parsed = parseCurrencyInput(last);
      if (parsed > 0) extractedValor = parsed;
    }
  }

  return {
    attachment: {
      nome: file.name,
      tipo: inferredType,
      tamanho: file.size,
      dataUrl,
      importadoEm: new Date().toISOString(),
    },
    extractedValor,
  };
}

export async function parseQuoteWithAI(
  attachment: QuoteAttachment
): Promise<ExtractedQuoteData> {
  const response = await fetch('/api/parse-quote', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: attachment.nome,
      mimeType: attachment.tipo,
      base64Data: attachment.dataUrl,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    extracted?: Partial<ExtractedQuoteData>;
    error?: string;
  };

  if (!response.ok || !payload.extracted) {
    throw new Error(
      payload.error || 'Não foi possível extrair os dados do orçamento.'
    );
  }

  const raw = payload.extracted;
  const rawCnpjDigits = String(raw.fornecedorCnpj || '').replace(/\D/g, '');
  const formattedCnpj =
    rawCnpjDigits.length === 14 ? formatCnpj(rawCnpjDigits) : String(raw.fornecedorCnpj || '').trim();

  return {
    fornecedorNome: String(raw.fornecedorNome || '').trim(),
    fornecedorCnpj: formattedCnpj,
    fornecedorTelefone: String(raw.fornecedorTelefone || '').trim() || undefined,
    fornecedorEmail: String(raw.fornecedorEmail || '').trim() || undefined,
    fornecedorDadosPagamento:
      String(raw.fornecedorDadosPagamento || '').trim() || undefined,
    lojaCodigo: String(raw.lojaCodigo || '').trim() || undefined,
    lojaCnpj: String(raw.lojaCnpj || '').trim() || undefined,
    chamado: String(raw.chamado || '').trim() || undefined,
    classificacao: String(raw.classificacao || '').trim() || undefined,
    descricao: String(raw.descricao || '').trim(),
    valorTotal:
      typeof raw.valorTotal === 'number' && Number.isFinite(raw.valorTotal)
        ? Math.max(0, raw.valorTotal)
        : 0,
  };
}

export function downloadQuoteAttachment(attachment: QuoteAttachment): void {
  const link = document.createElement('a');
  link.href = attachment.dataUrl;
  link.download = attachment.nome;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
