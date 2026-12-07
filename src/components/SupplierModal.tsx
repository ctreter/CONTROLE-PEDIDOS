import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Supplier } from '../types';
import { formatCnpj, isValidCnpjFormat } from '../utils/formatters';

interface SupplierModalProps {
  open: boolean;
  editingSupplier: Supplier | null;
  onClose: () => void;
  onSave: (supplier: Omit<Supplier, 'id' | 'criadoEm'>, existingId?: string) => void;
}

export function SupplierModal({
  open,
  editingSupplier,
  onClose,
  onSave,
}: SupplierModalProps) {
  const [nome, setNome] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [dadosPagamento, setDadosPagamento] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [ativo, setAtivo] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingSupplier) {
      setNome(editingSupplier.nome);
      setCnpj(editingSupplier.cnpj);
      setTelefone(editingSupplier.telefone || '');
      setEmail(editingSupplier.email || '');
      setDadosPagamento(editingSupplier.dadosPagamento || '');
      setObservacoes(editingSupplier.observacoes || '');
      setAtivo(editingSupplier.ativo);
    } else {
      setNome('');
      setCnpj('');
      setTelefone('');
      setEmail('');
      setDadosPagamento('');
      setObservacoes('');
      setAtivo(true);
    }
    setError('');
  }, [open, editingSupplier]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      setError('Informe a razão social ou nome do fornecedor.');
      return;
    }
    if (!isValidCnpjFormat(cnpj)) {
      setError('Informe um CNPJ válido com 14 dígitos.');
      return;
    }

    onSave(
      {
        nome: nome.trim(),
        cnpj: formatCnpj(cnpj),
        telefone: telefone.trim(),
        email: email.trim(),
        dadosPagamento: dadosPagamento.trim(),
        observacoes: observacoes.trim(),
        ativo,
      },
      editingSupplier?.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="supplier-modal-title"
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="supplier-modal-title" className="font-display text-lg font-semibold text-slate-900">
            {editingSupplier ? 'Editar Fornecedor' : 'Cadastrar Novo Fornecedor'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="px-3.5 py-2.5 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="sup-nome" className="block text-sm font-medium text-slate-700 mb-1.5">
                Razão Social / Nome do Fornecedor <span className="text-red-600">*</span>
              </label>
              <input
                id="sup-nome"
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: ClimaSul Refrigeração Ltda"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                required
              />
            </div>

            <div>
              <label htmlFor="sup-cnpj" className="block text-sm font-medium text-slate-700 mb-1.5">
                CNPJ do Fornecedor <span className="text-red-600">*</span>
              </label>
              <input
                id="sup-cnpj"
                type="text"
                value={cnpj}
                onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                required
              />
            </div>

            <div>
              <label htmlFor="sup-tel" className="block text-sm font-medium text-slate-700 mb-1.5">
                Telefone / WhatsApp
              </label>
              <input
                id="sup-tel"
                type="text"
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="(00) 00000-0000"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sup-email" className="block text-sm font-medium text-slate-700 mb-1.5">
                E-mail Comercial
              </label>
              <input
                id="sup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contato@fornecedor.com.br"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sup-pag" className="block text-sm font-medium text-slate-700 mb-1.5">
                Dados Bancários / Chave PIX (exibido no relatório)
              </label>
              <input
                id="sup-pag"
                type="text"
                value={dadosPagamento}
                onChange={(e) => setDadosPagamento(e.target.value)}
                placeholder="Ex: PIX CNPJ ou Banco / Agência / Conta"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sup-obs" className="block text-sm font-medium text-slate-700 mb-1.5">
                Observações / Área de Atendimento
              </label>
              <textarea
                id="sup-obs"
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Regiões atendidas, prazo de entrega ou observações contratuais"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-2 pt-1">
              <input
                id="sup-ativo"
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <label htmlFor="sup-ativo" className="text-sm text-slate-700">
                Fornecedor ativo para novos pedidos
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
            >
              {editingSupplier ? 'Salvar Alterações' : 'Salvar Fornecedor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
