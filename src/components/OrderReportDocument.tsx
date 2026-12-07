import React from 'react';
import { Pencil } from 'lucide-react';
import {
  isChamadoOptionalClassification,
  OrderStatus,
  PurchaseOrder,
  Store,
  Supplier,
} from '../types';
import {
  formatChamadoInput,
  formatCurrencyBRL,
  formatDateTimeBR,
  normalizeChamado,
} from '../utils/formatters';

const STATUS_OPTIONS: OrderStatus[] = [
  'Aguardando',
  'Aberto',
  'Preventiva',
  'Requisição Compras',
  'Aprovado',
  'Em Execução',
  'Concluído',
  'Cancelado',
];

interface OrderReportDocumentProps {
  order: PurchaseOrder;
  store?: Store;
  supplier?: Supplier;
  onUpdateOrdemCompra?: (orderId: string, ordemCompra: string) => void;
  onUpdateChamado?: (orderId: string, chamado: string) => void;
  onChangeStatus?: (orderId: string, status: OrderStatus) => void;
}

export function OrderReportDocument({
  order,
  store,
  supplier,
  onUpdateOrdemCompra,
  onUpdateChamado,
  onChangeStatus,
}: OrderReportDocumentProps) {
  const lojaCnpj = store?.cnpj || order.lojaCnpj || 'Não informado';
  const lojaEndereco = store?.endereco || order.lojaEndereco || 'Não informado';
  const lojaLocal = store
    ? `${store.cidade} - ${store.uf}`
    : order.local;

  const fornecedorNome = supplier?.nome || order.fornecedor;
  const fornecedorCnpj = supplier?.cnpj || order.cnpjFornecedor;

  return (
    <article className="bg-white border border-slate-300 rounded-lg p-6 sm:p-8 text-slate-900 space-y-6">
      {/* Cabeçalho do Relatório Final do Pedido */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-300">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold tracking-wide text-blue-700 uppercase">
            Relatório Final — Controle Interno
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <label
              htmlFor={`doc-ch-${order.id}`}
              className="font-display text-xl sm:text-2xl font-bold text-slate-900 whitespace-nowrap"
            >
              Chamado:
            </label>
            {onUpdateChamado ? (
              <div className="relative flex items-center w-full sm:w-56">
                <input
                  id={`doc-ch-${order.id}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={11}
                  value={order.chamado ?? ''}
                  onChange={(e) =>
                    onUpdateChamado(order.id, formatChamadoInput(e.target.value))
                  }
                  onBlur={() => {
                    if (order.chamado?.trim()) {
                      onUpdateChamado(order.id, normalizeChamado(order.chamado));
                    }
                  }}
                  placeholder="ch-00000000"
                  className="font-mono text-lg sm:text-xl font-bold text-slate-900 tabular-nums bg-blue-50/40 hover:bg-blue-50/70 focus:bg-white border border-blue-200 focus:border-blue-600 rounded-md pl-2.5 pr-8 py-0.5 w-full focus:outline-none print:border-transparent print:bg-transparent print:px-0 print:py-0"
                />
                <Pencil
                  className="h-3.5 w-3.5 text-blue-600/70 absolute right-2.5 pointer-events-none print:hidden"
                  aria-hidden="true"
                />
              </div>
            ) : (
              <span className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                {order.chamado || 'Não informado'}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 mt-1.5 font-mono tabular-nums">
            Data de inserção do pedido: {formatDateTimeBR(order.dataInsercao)}
          </p>
        </div>

        <div className="sm:text-right space-y-1.5 text-xs shrink-0">
          <div className="flex sm:justify-end items-center gap-1.5">
            <label htmlFor={`doc-oc-${order.id}`} className="text-slate-500">
              Ordem de Compra:
            </label>
            {onUpdateOrdemCompra ? (
              <input
                id={`doc-oc-${order.id}`}
                type="text"
                value={order.ordemCompra ?? ''}
                onChange={(e) => onUpdateOrdemCompra(order.id, e.target.value)}
                placeholder="Nº do protocolo"
                className="font-mono font-semibold text-slate-900 text-xs sm:text-right bg-blue-50/40 hover:bg-blue-50/70 focus:bg-white border border-blue-200 focus:border-blue-600 rounded px-2 py-0.5 w-40 focus:outline-none print:border-transparent print:bg-transparent print:px-0 print:py-0"
              />
            ) : (
              <span className="font-mono font-semibold text-slate-900">
                {order.ordemCompra || 'Protocolo não informado'}
              </span>
            )}
          </div>
          <div className="flex sm:justify-end items-center gap-1.5">
            <label htmlFor={`doc-st-${order.id}`} className="text-slate-500">
              Situação:
            </label>
            {onChangeStatus ? (
              <select
                id={`doc-st-${order.id}`}
                value={order.status}
                onChange={(e) =>
                  onChangeStatus(order.id, e.target.value as OrderStatus)
                }
                className="font-semibold text-slate-900 text-xs bg-slate-50/70 hover:bg-slate-100/70 focus:bg-white border border-slate-300 focus:border-blue-600 rounded px-2 py-0.5 focus:outline-none cursor-pointer print:border-transparent print:bg-transparent print:px-0 print:py-0 print:appearance-none"
              >
                {STATUS_OPTIONS.map((st) => {
                  const needsChamado =
                    st === 'Aberto' &&
                    order.status !== 'Aberto' &&
                    !isChamadoOptionalClassification(order.classificacao) &&
                    !order.chamado?.trim();
                  return (
                    <option key={st} value={st} disabled={needsChamado}>
                      {needsChamado ? `${st} (requer chamado)` : st}
                    </option>
                  );
                })}
              </select>
            ) : (
              <span className="font-semibold text-slate-900">{order.status}</span>
            )}
          </div>
          <div>
            <span className="text-slate-500">Classificação: </span>
            <span className="font-medium text-slate-800">{order.classificacao}</span>
          </div>
        </div>
      </div>

      {/* Bloco 1 e 2: Loja Solicitante (Faturamento/Entrega) + Fornecedor */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Dados da Loja */}
        <section className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Unidade / Loja Solicitante (Faturamento e Entrega)
          </h3>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <span className="block text-xs text-slate-500">Loja</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {order.loja}
              </span>
            </div>
            <div>
              <span className="block text-xs text-slate-500">Local</span>
              <span className="font-medium text-slate-900">{lojaLocal}</span>
            </div>
          </div>
          <div className="text-sm">
            <span className="block text-xs text-slate-500">CNPJ da Unidade</span>
            <span className="font-mono text-slate-800 tabular-nums">{lojaCnpj}</span>
          </div>
          <div className="text-sm">
            <span className="block text-xs text-slate-500">Endereço Completo</span>
            <span className="text-xs leading-relaxed text-slate-800">
              {lojaEndereco}
            </span>
          </div>
        </section>

        {/* Dados do Fornecedor */}
        <section className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
            Dados do Fornecedor Contratado
          </h3>
          <div className="text-sm">
            <span className="block text-xs text-slate-500">Fornecedor</span>
            <span className="font-semibold text-slate-900">{fornecedorNome}</span>
          </div>
          <div className="text-sm">
            <span className="block text-xs text-slate-500">CNPJ Fornecedor</span>
            <span className="font-mono text-slate-800 tabular-nums">
              {fornecedorCnpj}
            </span>
          </div>
          {(supplier?.telefone || supplier?.email) && (
            <div className="text-xs text-slate-700 pt-1 space-y-0.5">
              {supplier.telefone && (
                <p className="font-mono tabular-nums">
                  <span className="font-sans text-slate-500">Telefone:</span>{' '}
                  {supplier.telefone}
                </p>
              )}
              {supplier.email && (
                <p>
                  <span className="text-slate-500">E-mail:</span> {supplier.email}
                </p>
              )}
            </div>
          )}
          {supplier?.dadosPagamento && (
            <div className="text-xs text-slate-700 pt-1">
              <span className="text-slate-500">Dados bancários / PIX:</span>{' '}
              {supplier.dadosPagamento}
            </div>
          )}
        </section>
      </div>

      {/* Bloco 3: Detalhamento da Solicitação e Valor */}
      <section className="border border-slate-200 rounded-lg overflow-hidden">
        <div className="bg-slate-100 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs font-semibold text-slate-700">
          <span>Detalhamento da Solicitação</span>
          <span>Valor Autorizado</span>
        </div>
        <div className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-2 flex-1">
            <div className="text-xs text-slate-500">
              Classificação:{' '}
              <span className="font-medium text-slate-800">
                {order.classificacao}
              </span>{' '}
              · Chamado:{' '}
              <span className="font-mono font-medium text-slate-800">
                {order.chamado || 'Não informado'}
              </span>
            </div>
            <p className="text-sm text-slate-900 leading-relaxed whitespace-pre-line">
              {order.descricao}
            </p>
          </div>
          <div className="sm:text-right shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
            <span className="block text-xs text-slate-500">VALOR TOTAL</span>
            <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
              {formatCurrencyBRL(order.valor)}
            </span>
          </div>
        </div>
      </section>

      {/* Bloco 4: Condições e Informações Adicionais */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-t border-slate-200 pt-4">
        <div>
          <span className="text-slate-500 block">Solicitante / Responsável</span>
          <span className="font-medium text-slate-800">
            {order.solicitante || 'Não informado'}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Condição de Pagamento</span>
          <span className="font-medium text-slate-800">
            {order.condicaoPagamento || 'Conforme cadastro / acordo comercial'}
          </span>
        </div>
        {order.observacoes && (
          <div className="sm:col-span-2">
            <span className="text-slate-500 block">Observações</span>
            <span className="text-slate-800">{order.observacoes}</span>
          </div>
        )}
        {order.orcamentoAnexo && (
          <div className="sm:col-span-2">
            <span className="text-slate-500 block">Orçamento Importado</span>
            <span className="font-mono text-slate-800">
              {order.orcamentoAnexo.nome}
            </span>
          </div>
        )}
      </section>

      {/* Bloco 5: Conferência e Assinaturas */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-8 text-xs text-slate-600">
        <div className="border-t border-slate-300 pt-2 text-center">
          Solicitante / Loja {order.loja}
        </div>
        <div className="border-t border-slate-300 pt-2 text-center">
          Aprovação / Compras Internas
        </div>
        <div className="border-t border-slate-300 pt-2 text-center">
          Recebimento / Conferência NF
        </div>
      </section>
    </article>
  );
}
