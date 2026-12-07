import React, { useEffect, useRef, useState } from 'react';
import {
  INITIAL_ORDERS,
  INITIAL_SUPPLIERS,
  SUPPLIERS_FROM_SHEET,
} from './data/initialData';
import { INITIAL_STORES } from './data/stores';
import {
  ActiveTab,
  isChamadoOptionalClassification,
  OrderStatus,
  PurchaseOrder,
  QuoteAttachment,
  Store,
  Supplier,
} from './types';
import { Sidebar, TopBar } from './components/Navigation';
import { OrdersView } from './components/OrdersView';
import { SuppliersView } from './components/SuppliersView';
import { StoresView } from './components/StoresView';
import { ReportsView } from './components/ReportsView';
import { InitialQuoteDraft, OrderFormModal } from './components/OrderFormModal';
import { SupplierModal } from './components/SupplierModal';
import { OrderReportModal } from './components/OrderReportModal';
import { GmailSendModal } from './components/GmailSendModal';
import { DEFAULT_RECIPIENT_EMAIL, initGmailAuth } from './utils/gmailClient';
import { parseQuoteWithAI, readQuoteFile } from './utils/quoteAttachment';

const STORAGE_KEYS = {
  orders: 'pedidos_internos_orders_v2',
  suppliers: 'pedidos_internos_suppliers_v2',
  stores: 'pedidos_internos_stores_v1',
  sheetSeeded: 'pedidos_internos_sheet_suppliers_seeded_v1',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

function loadSuppliersWithSheetSeed(): Supplier[] {
  const existing = loadFromStorage<Supplier[]>(
    STORAGE_KEYS.suppliers,
    INITIAL_SUPPLIERS
  );
  try {
    if (localStorage.getItem(STORAGE_KEYS.sheetSeeded) === '1') {
      return existing;
    }
    const existingCnpjs = new Set(
      existing.map((s) => s.cnpj.replace(/\D/g, ''))
    );
    const missing = SUPPLIERS_FROM_SHEET.filter(
      (s) => !existingCnpjs.has(s.cnpj.replace(/\D/g, ''))
    );
    localStorage.setItem(STORAGE_KEYS.sheetSeeded, '1');
    return missing.length > 0 ? [...missing, ...existing] : existing;
  } catch {
    return existing;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('pedidos');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [orders, setOrders] = useState<PurchaseOrder[]>(() =>
    loadFromStorage(STORAGE_KEYS.orders, INITIAL_ORDERS)
  );
  const [suppliers, setSuppliers] = useState<Supplier[]>(loadSuppliersWithSheetSeed);
  const [stores, setStores] = useState<Store[]>(() =>
    loadFromStorage(STORAGE_KEYS.stores, INITIAL_STORES)
  );

  // Modals state
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const [initialQuoteDraft, setInitialQuoteDraft] =
    useState<InitialQuoteDraft | null>(null);
  const [isParsingNewQuote, setIsParsingNewQuote] = useState(false);

  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const onSupplierCreatedCallbackRef = useRef<((sup: Supplier) => void) | null>(null);
  const suppliersRef = useRef<Supplier[]>(suppliers);
  suppliersRef.current = suppliers;

  const [reportOrder, setReportOrder] = useState<PurchaseOrder | null>(null);
  const [gmailOrder, setGmailOrder] = useState<PurchaseOrder | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'order' | 'supplier';
    id: string;
    label: string;
  } | null>(null);
  const [statusToast, setStatusToast] = useState<{
    message: string;
    tone: 'warning' | 'success';
  } | null>(null);
  const warningTimerRef = useRef<number | null>(null);

  const showStatusWarning = (msg: string) => {
    setStatusToast({ message: msg, tone: 'warning' });
    if (warningTimerRef.current) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
    }, 4500);
  };

  const showStatusSuccess = (msg: string) => {
    setStatusToast({ message: msg, tone: 'success' });
    if (warningTimerRef.current) {
      window.clearTimeout(warningTimerRef.current);
    }
    warningTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
    }, 4500);
  };

  useEffect(() => {
    return initGmailAuth();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // Ignore quota errors
    }
  }, [orders]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.suppliers, JSON.stringify(suppliers));
    } catch {
      // Ignore quota errors
    }
  }, [suppliers]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.stores, JSON.stringify(stores));
    } catch {
      // Ignore quota errors
    }
  }, [stores]);

  // Handlers: Orders
  const handleOpenNewOrder = () => {
    setEditingOrder(null);
    setInitialQuoteDraft(null);
    setOrderModalOpen(true);
  };

  const handleStartOrderFromQuote = async (file: File) => {
    setIsParsingNewQuote(true);
    try {
      const { attachment, extractedValor } = await readQuoteFile(file);
      let draft: InitialQuoteDraft = { attachment, extractedValor };
      try {
        const extracted = await parseQuoteWithAI(attachment);
        draft = { attachment, extracted, extractedValor };
      } catch (aiErr) {
        draft = {
          attachment,
          extractedValor,
          parseError:
            aiErr instanceof Error
              ? aiErr.message
              : 'Leitura automática indisponível para este arquivo.',
        };
      }
      setEditingOrder(null);
      setInitialQuoteDraft(draft);
      setOrderModalOpen(true);
    } catch (err) {
      showStatusWarning(
        err instanceof Error
          ? err.message
          : 'Não foi possível importar o arquivo de orçamento.'
      );
    } finally {
      setIsParsingNewQuote(false);
    }
  };

  const handleOpenEditOrder = (order: PurchaseOrder) => {
    setInitialQuoteDraft(null);
    setEditingOrder(order);
    setOrderModalOpen(true);
  };

  const handleSaveOrder = (
    orderData: Omit<PurchaseOrder, 'id'>,
    existingId?: string
  ) => {
    if (existingId) {
      setOrders((prev) =>
        prev.map((o) => (o.id === existingId ? { ...orderData, id: existingId } : o))
      );
    } else {
      const newOrder: PurchaseOrder = {
        ...orderData,
        id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      setOrders((prev) => [newOrder, ...prev]);
      setActiveTab('pedidos');
    }
  };

  const handleDuplicateOrder = (order: PurchaseOrder) => {
    const duplicated: PurchaseOrder = {
      ...order,
      id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ordemCompra: '',
      dataInsercao: new Date().toISOString(),
      status: 'Aguardando',
      orcamentoAnexo: undefined,
    };
    setOrders((prev) => [duplicated, ...prev]);
  };

  const handleChangeOrderStatus = (
    id: string,
    status: OrderStatus,
    options?: { bypassChamadoCheck?: boolean }
  ) => {
    const target = orders.find((o) => o.id === id);
    if (
      status === 'Aberto' &&
      !options?.bypassChamadoCheck &&
      !isChamadoOptionalClassification(target?.classificacao) &&
      !target?.chamado?.trim()
    ) {
      showStatusWarning(
        'Não é possível colocar na situação "Aberto" sem preencher o número do chamado.'
      );
      return;
    }
    setStatusToast(null);
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status } : o)));
  };

  const handleUpdateOrdemCompra = (id: string, ordemCompra: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, ordemCompra } : o))
    );
  };

  const handleUpdateChamado = (id: string, chamado: string) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, chamado } : o))
    );
  };

  const handleUpdateOrcamento = (id: string, orcamentoAnexo?: QuoteAttachment) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === id ? { ...o, orcamentoAnexo } : o))
    );
  };

  // Handlers: Suppliers
  const handleOpenNewSupplier = () => {
    onSupplierCreatedCallbackRef.current = null;
    setEditingSupplier(null);
    setSupplierModalOpen(true);
  };

  const handleRequestNewSupplierFromOrder = (
    onCreated: (created: Supplier) => void
  ) => {
    onSupplierCreatedCallbackRef.current = onCreated;
    setEditingSupplier(null);
    setSupplierModalOpen(true);
  };

  const handleOpenEditSupplier = (supplier: Supplier) => {
    onSupplierCreatedCallbackRef.current = null;
    setEditingSupplier(supplier);
    setSupplierModalOpen(true);
  };

  const handleSaveSupplier = (
    data: Omit<Supplier, 'id' | 'criadoEm'>,
    existingId?: string
  ) => {
    if (existingId) {
      setSuppliers((prev) =>
        prev.map((s) =>
          s.id === existingId ? { ...s, ...data } : s
        )
      );
      // Sync supplier name/CNPJ onto linked open orders if edited
      setOrders((prev) =>
        prev.map((o) =>
          o.supplierId === existingId
            ? { ...o, fornecedor: data.nome, cnpjFornecedor: data.cnpj }
            : o
        )
      );
    } else {
      const created: Supplier = {
        ...data,
        id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        criadoEm: new Date().toISOString(),
      };
      setSuppliers((prev) => [created, ...prev]);
      if (onSupplierCreatedCallbackRef.current) {
        onSupplierCreatedCallbackRef.current(created);
        onSupplierCreatedCallbackRef.current = null;
      }
    }
  };

  const handleAutoRegisterSupplier = (input: {
    nome: string;
    cnpj: string;
    telefone?: string;
    email?: string;
    dadosPagamento?: string;
  }): Supplier => {
    const cleanDigits = input.cnpj.replace(/\D/g, '');
    const existing = suppliersRef.current.find(
      (s) => s.cnpj.replace(/\D/g, '') === cleanDigits
    );
    if (existing) return existing;

    const created: Supplier = {
      id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nome: input.nome.trim(),
      cnpj: input.cnpj,
      telefone: input.telefone?.trim() || undefined,
      email: input.email?.trim() || undefined,
      dadosPagamento: input.dadosPagamento?.trim() || undefined,
      ativo: true,
      criadoEm: new Date().toISOString(),
    };
    suppliersRef.current = [created, ...suppliersRef.current];
    setSuppliers((prev) => {
      if (prev.some((s) => s.cnpj.replace(/\D/g, '') === cleanDigits)) {
        return prev;
      }
      return [created, ...prev];
    });
    return created;
  };

  // Handlers: Stores
  const handleSaveStore = (data: Omit<Store, 'id'>, existingId?: string) => {
    if (existingId) {
      setStores((prev) =>
        prev.map((s) => (s.id === existingId ? { ...data, id: existingId } : s))
      );
    } else {
      const created: Store = {
        ...data,
        id: `loja-${data.codigo}-${Date.now()}`,
      };
      setStores((prev) => [...prev, created]);
    }
  };

  // Confirmation modal action
  const executeDelete = () => {
    if (!confirmDelete) return;
    if (confirmDelete.type === 'order') {
      setOrders((prev) => prev.filter((o) => o.id !== confirmDelete.id));
    } else {
      setSuppliers((prev) => prev.filter((s) => s.id !== confirmDelete.id));
    }
    setConfirmDelete(null);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        counts={{
          orders: orders.length,
          suppliers: suppliers.length,
          stores: stores.length,
        }}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNewOrder={handleOpenNewOrder}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'pedidos' && (
            <OrdersView
              orders={orders}
              onNewOrder={handleOpenNewOrder}
              onStartFromQuote={handleStartOrderFromQuote}
              isParsingNewQuote={isParsingNewQuote}
              onEditOrder={handleOpenEditOrder}
              onDuplicateOrder={handleDuplicateOrder}
              onDeleteOrder={(id) => {
                const target = orders.find((o) => o.id === id);
                setConfirmDelete({
                  type: 'order',
                  id,
                  label: target
                    ? `o registro ${
                        target.ordemCompra
                          ? `OC ${target.ordemCompra}`
                          : target.chamado
                            ? `Chamado ${target.chamado}`
                            : 'sem chamado'
                      } (Loja ${target.loja})`
                    : 'este pedido',
                });
              }}
              onViewReport={(order) => setReportOrder(order)}
              onSendGmail={(order) => setGmailOrder(order)}
              onChangeStatus={handleChangeOrderStatus}
              onUpdateOrdemCompra={handleUpdateOrdemCompra}
              onUpdateOrcamento={handleUpdateOrcamento}
              onNotifyError={showStatusWarning}
            />
          )}

          {activeTab === 'fornecedores' && (
            <SuppliersView
              suppliers={suppliers}
              onAddSupplier={handleOpenNewSupplier}
              onEditSupplier={handleOpenEditSupplier}
              onDeleteSupplier={(id) => {
                const target = suppliers.find((s) => s.id === id);
                setConfirmDelete({
                  type: 'supplier',
                  id,
                  label: target ? `o fornecedor "${target.nome}"` : 'este fornecedor',
                });
              }}
            />
          )}

          {activeTab === 'lojas' && (
            <StoresView stores={stores} onSaveStore={handleSaveStore} />
          )}

          {activeTab === 'relatorios' && (
            <ReportsView
              orders={orders}
              stores={stores}
              suppliers={suppliers}
              onUpdateOrdemCompra={handleUpdateOrdemCompra}
              onUpdateChamado={handleUpdateChamado}
              onUpdateOrcamento={handleUpdateOrcamento}
              onChangeStatus={handleChangeOrderStatus}
              onNotifyError={showStatusWarning}
              onNotifySuccess={showStatusSuccess}
            />
          )}
        </main>
      </div>

      {/* Order Form Modal */}
      <OrderFormModal
        open={orderModalOpen}
        editingOrder={editingOrder}
        initialQuoteDraft={initialQuoteDraft}
        stores={stores}
        suppliers={suppliers}
        onClose={() => {
          setOrderModalOpen(false);
          setInitialQuoteDraft(null);
        }}
        onSave={handleSaveOrder}
        onRequestNewSupplier={handleRequestNewSupplierFromOrder}
        onAutoRegisterSupplier={handleAutoRegisterSupplier}
      />

      {/* Supplier Form Modal (also usable inline from Order Form) */}
      <SupplierModal
        open={supplierModalOpen}
        editingSupplier={editingSupplier}
        onClose={() => {
          setSupplierModalOpen(false);
          onSupplierCreatedCallbackRef.current = null;
        }}
        onSave={handleSaveSupplier}
      />

      {/* Individual Final Report Modal */}
      <OrderReportModal
        order={
          reportOrder
            ? orders.find((o) => o.id === reportOrder.id) || reportOrder
            : null
        }
        stores={stores}
        suppliers={suppliers}
        onClose={() => setReportOrder(null)}
        onUpdateOrdemCompra={handleUpdateOrdemCompra}
        onUpdateChamado={handleUpdateChamado}
        onUpdateOrcamento={handleUpdateOrcamento}
        onChangeStatus={handleChangeOrderStatus}
        onNotifyError={showStatusWarning}
        onNotifySuccess={showStatusSuccess}
      />

      {/* Gmail Send Modal */}
      <GmailSendModal
        order={
          gmailOrder
            ? orders.find((o) => o.id === gmailOrder.id) || gmailOrder
            : null
        }
        onClose={() => setGmailOrder(null)}
        onAttachQuote={(orderId, attachment) =>
          handleUpdateOrcamento(orderId, attachment)
        }
        onEmailSent={(sentOrder) => {
          handleChangeOrderStatus(sentOrder.id, 'Aberto', {
            bypassChamadoCheck: true,
          });
          showStatusSuccess(
            `E-mail enviado para ${DEFAULT_RECIPIENT_EMAIL} e situação alterada para "Aberto".`
          );
        }}
      />

      {/* Delete Confirmation Dialog */}
      {confirmDelete && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">
              Confirmar exclusão
            </h3>
            <p className="text-sm text-slate-600">
              Tem certeza que deseja excluir {confirmDelete.label}? Esta ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={executeDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Status Validation / Confirmation Toast */}
      {statusToast && (
        <div
          role="alert"
          className={`no-print fixed bottom-5 right-5 z-[60] max-w-md px-4 py-3 rounded-lg shadow-lg flex items-start gap-3 text-sm border ${
            statusToast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <span className="flex-1 font-medium">{statusToast.message}</span>
          <button
            type="button"
            onClick={() => setStatusToast(null)}
            className={`font-semibold text-xs cursor-pointer ${
              statusToast.tone === 'success'
                ? 'text-emerald-700 hover:text-emerald-950'
                : 'text-amber-700 hover:text-amber-950'
            }`}
          >
            Fechar
          </button>
        </div>
      )}
    </div>
  );
}
