export type OrderStatus =
  | 'Aguardando'
  | 'Aberto'
  | 'Preventiva'
  | 'Requisição Compras'
  | 'Aprovado'
  | 'Em Execução'
  | 'Concluído'
  | 'Cancelado';

export interface Store {
  id: string;
  codigo: string; // LOJA (ex: "1005")
  cidade: string; // ex: "TANGARÁ"
  uf: string;     // ex: "MT"
  cnpj: string;   // ex: "15.048.754/0005-12"
  endereco: string;
}

export interface Supplier {
  id: string;
  nome: string;           // FORNECEDOR (Razão Social / Nome Fantasia)
  cnpj: string;           // CNPJ FORNECEDOR
  telefone?: string;
  email?: string;
  dadosPagamento?: string; // PIX ou Dados Bancários para o Pedido de Compra
  observacoes?: string;
  ativo: boolean;
  criadoEm: string;
}

export interface QuoteAttachment {
  nome: string;
  tipo: string;
  tamanho: number;
  dataUrl: string;
  importadoEm: string;
}

export interface PurchaseOrder {
  id: string;
  ordemCompra: string;      // Ordem de Compra (número de protocolo interno da empresa)
  dataInsercao: string;     // ISO datetime da inserção do pedido (ex: "2026-12-02T14:20:00")
  storeId?: string;
  loja: string;             // Coluna LOJA (ex: "1075")
  local: string;            // Coluna LOCAL (ex: "PALHOÇA - SC")
  lojaCnpj: string;         // Puxado da base de lojas para o relatório final
  lojaEndereco: string;     // Puxado da base de lojas para o relatório final
  chamado: string;          // Coluna CHAMADO
  classificacao: string;    // Coluna CLASSIFICAÇÃO
  descricao: string;        // Coluna DESCRIÇÃO DA SOLICITAÇÃO
  supplierId?: string;
  fornecedor: string;       // Coluna FORNECEDOR (preenchido a partir do cadastro)
  cnpjFornecedor: string;   // Coluna CNPJ FORNECEDOR (preenchido a partir do cadastro)
  valor: number;            // Coluna VALOR (numérico em BRL)
  status: OrderStatus;
  solicitante?: string;
  condicaoPagamento?: string;
  observacoes?: string;
  orcamentoAnexo?: QuoteAttachment;
}

export type ActiveTab = 'pedidos' | 'fornecedores' | 'lojas' | 'relatorios';

export const CLASSIFICACOES_PADRAO = [
  'PEDIDO DE COMPRAS',
  'REQUISIÇÃO COMPRAS',
  'EMERGENCIAL',
  'PREVENTIVA',
] as const;

export function isChamadoOptionalClassification(classificacao?: string): boolean {
  const upper = (classificacao || '').trim().toUpperCase();
  return (
    upper.includes('REQUISI') ||
    upper.includes('PREVENT') ||
    upper.includes('EMERG')
  );
}

export interface SentEmailRecord {
  id: string;
  gmailMessageId: string;
  orderId: string;
  loja: string;
  chamado?: string;
  classificacao: string;
  tipoEnvio: 'pedido' | 'emergencial';
  senderEmail: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  attachmentNames: string[];
  sentAt: string;
}
