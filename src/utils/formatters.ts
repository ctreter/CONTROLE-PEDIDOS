import { PurchaseOrder, Store } from '../types';

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

export function isValidCnpjFormat(cnpj: string): boolean {
  const digits = cnpj.replace(/\D/g, '');
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;
  return true;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    // Handle YYYY-MM-DD directly
    const parts = isoDate.split('T')[0].split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoDate;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBR(isoDate: string): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return formatDateBR(isoDate);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function toLocalDateTimeInputValue(isoDate?: string): string {
  const d = isoDate ? new Date(isoDate) : new Date();
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = safeDate.getFullYear();
  const month = pad(safeDate.getMonth() + 1);
  const day = pad(safeDate.getDate());
  const hours = pad(safeDate.getHours());
  const minutes = pad(safeDate.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function formatStoreLocal(store: Pick<Store, 'cidade' | 'uf'>): string {
  return `${store.cidade.trim()} - ${store.uf.trim().toUpperCase()}`;
}

export function parseCurrencyInput(raw: string): number {
  const cleaned = raw.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function formatChamadoInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (!digits) return '';
  return `ch-${digits}`;
}

export function normalizeChamado(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (!digits) return '';
  return `ch-${digits.padStart(8, '0')}`;
}

export function exportOrdersToCsv(orders: PurchaseOrder[], filename = 'pedidos-internos.csv'): void {
  const headers = [
    'DATA INSERÇÃO',
    'CHAMADO',
    'LOJA',
    'LOCAL',
    'ORDEM DE COMPRA',
    'CLASSIFICAÇÃO',
    'DESCRIÇÃO DA SOLICITAÇÃO',
    'FORNECEDOR',
    'CNPJ FORNECEDOR',
    'VALOR',
    'STATUS',
    'CNPJ LOJA',
    'ENDEREÇO LOJA',
    'SOLICITANTE',
    'CONDIÇÃO PAGAMENTO',
  ];

  const escapeCell = (val: string | number | undefined) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = orders.map((o) => [
    formatDateTimeBR(o.dataInsercao),
    o.chamado,
    o.loja,
    o.local,
    o.ordemCompra,
    o.classificacao,
    o.descricao,
    o.fornecedor,
    o.cnpjFornecedor,
    o.valor.toFixed(2).replace('.', ','),
    o.status,
    o.lojaCnpj,
    o.lojaEndereco,
    o.solicitante || '',
    o.condicaoPagamento || '',
  ]);

  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))].join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
