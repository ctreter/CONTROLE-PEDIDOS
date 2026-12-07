import React, { useEffect, useMemo, useState } from 'react';
import { Edit2, Plus, Search, X } from 'lucide-react';
import { Store } from '../types';
import { formatCnpj, isValidCnpjFormat } from '../utils/formatters';

interface StoresViewProps {
  stores: Store[];
  onSaveStore: (store: Omit<Store, 'id'>, existingId?: string) => void;
}

export function StoresView({ stores, onSaveStore }: StoresViewProps) {
  const [search, setSearch] = useState('');
  const [ufFilter, setUfFilter] = useState('TODAS');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);

  const [codigo, setCodigo] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [endereco, setEndereco] = useState('');
  const [error, setError] = useState('');

  const ufs = useMemo(() => {
    const set = new Set(stores.map((s) => s.uf.toUpperCase()));
    return ['TODAS', ...Array.from(set).sort()];
  }, [stores]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stores.filter((s) => {
      if (ufFilter !== 'TODAS' && s.uf.toUpperCase() !== ufFilter) return false;
      if (!q) return true;
      return (
        s.codigo.toLowerCase().includes(q) ||
        s.cidade.toLowerCase().includes(q) ||
        s.uf.toLowerCase().includes(q) ||
        s.cnpj.toLowerCase().includes(q) ||
        s.endereco.toLowerCase().includes(q)
      );
    });
  }, [stores, search, ufFilter]);

  useEffect(() => {
    if (!modalOpen) return;
    if (editingStore) {
      setCodigo(editingStore.codigo);
      setCidade(editingStore.cidade);
      setUf(editingStore.uf);
      setCnpj(editingStore.cnpj);
      setEndereco(editingStore.endereco);
    } else {
      setCodigo('');
      setCidade('');
      setUf('');
      setCnpj('15.048.754/');
      setEndereco('');
    }
    setError('');
  }, [modalOpen, editingStore]);

  const handleOpenNew = () => {
    setEditingStore(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (store: Store) => {
    setEditingStore(store);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigo.trim() || !cidade.trim() || !uf.trim()) {
      setError('Preencha código da loja, cidade e UF.');
      return;
    }
    if (!isValidCnpjFormat(cnpj)) {
      setError('Informe um CNPJ válido com 14 dígitos.');
      return;
    }
    if (!endereco.trim()) {
      setError('Informe o endereço completo da loja.');
      return;
    }

    onSaveStore(
      {
        codigo: codigo.trim(),
        cidade: cidade.trim().toUpperCase(),
        uf: uf.trim().toUpperCase().slice(0, 2),
        cnpj: formatCnpj(cnpj),
        endereco: endereco.trim().toUpperCase(),
      },
      editingStore?.id
    );
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Base Integrada de Lojas
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {stores.length} unidades cadastradas com CNPJ e endereço completo para emissão automática nos relatórios de pedido.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenNew}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Nova Loja
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código da loja, cidade, CNPJ ou endereço..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="flex items-center gap-3">
          <label htmlFor="uf-filter" className="text-xs font-medium text-slate-600 whitespace-nowrap">
            Filtrar UF:
          </label>
          <select
            id="uf-filter"
            value={ufFilter}
            onChange={(e) => setUfFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-blue-600"
          >
            {ufs.map((u) => (
              <option key={u} value={u}>
                {u === 'TODAS' ? 'Todos os estados' : u}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {filtered.length} exibidas
          </span>
        </div>
      </div>

      {/* Stores Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Loja</th>
                <th className="py-3 px-4">Local (Cidade / UF)</th>
                <th className="py-3 px-4">CNPJ</th>
                <th className="py-3 px-4">Endereço Completo</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Nenhuma loja encontrada para os critérios informados.
                  </td>
                </tr>
              ) : (
                filtered.map((store) => (
                  <tr key={store.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {store.codigo}
                    </td>
                    <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">
                      {store.cidade} · {store.uf}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {store.cnpj}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 min-w-[280px]">
                      {store.endereco}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(store)}
                        className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors cursor-pointer"
                        title="Editar dados da loja"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Store Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h3 className="font-display text-lg font-semibold text-slate-900">
                {editingStore ? `Editar Loja ${editingStore.codigo}` : 'Cadastrar Nova Loja'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="px-3 py-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Código Loja *
                  </label>
                  <input
                    type="text"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                    placeholder="1195"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Cidade *
                  </label>
                  <input
                    type="text"
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    placeholder="FLORIANÓPOLIS"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    UF *
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={uf}
                    onChange={(e) => setUf(e.target.value.toUpperCase())}
                    placeholder="SC"
                    className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  CNPJ da Loja *
                </label>
                <input
                  type="text"
                  value={cnpj}
                  onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                  placeholder="15.048.754/0000-00"
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Endereço Completo *
                </label>
                <textarea
                  rows={2}
                  value={endereco}
                  onChange={(e) => setEndereco(e.target.value)}
                  placeholder="RUA / AVENIDA, Nº, BAIRRO, CIDADE - UF"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                >
                  Salvar Loja
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
