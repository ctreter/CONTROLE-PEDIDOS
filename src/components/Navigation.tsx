import React from 'react';
import {
  ArrowLeftRight,
  Building2,
  ClipboardList,
  FileBarChart2,
  LogOut,
  Mail,
  Menu,
  Store as StoreIcon,
  X,
} from 'lucide-react';
import { ActiveTab } from '../types';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  counts: {
    orders: number;
    suppliers: number;
    stores: number;
  };
  userEmail: string;
  onSwitchAccount: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'pedidos', label: 'Pedidos Internos', icon: ClipboardList },
  { id: 'fornecedores', label: 'Fornecedores', icon: Building2 },
  { id: 'lojas', label: 'Lojas', icon: StoreIcon },
  { id: 'relatorios', label: 'Relatórios', icon: FileBarChart2 },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  counts,
  userEmail,
  onSwitchAccount,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const getCount = (id: ActiveTab) => {
    if (id === 'pedidos') return counts.orders;
    if (id === 'fornecedores') return counts.suppliers;
    if (id === 'lojas') return counts.stores;
    return null;
  };

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        <div className="flex h-16 items-center justify-between px-5 border-b border-slate-200">
          <span className="font-display text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            CONTROLE DE PEDIDOS STZ
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="px-3 py-4 space-y-1" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const count = getCount(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-700' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {count !== null && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-blue-700 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="px-4 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-3">
        <div>
          <p className="font-medium text-slate-700">Base integrada</p>
          <p className="mt-0.5 tabular-nums">
            {counts.stores} lojas · {counts.suppliers} fornecedores
          </p>
        </div>

        <div className="pt-3 border-t border-slate-200 space-y-2">
          <div className="min-w-0">
            <span className="block text-[11px] text-slate-400">Conta Google ativa</span>
            <span
              className="block font-mono text-[11px] font-semibold text-slate-800 truncate"
              title={userEmail}
            >
              {userEmail}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSwitchAccount}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer whitespace-nowrap"
            >
              <ArrowLeftRight className="h-3 w-3 shrink-0" />
              Alternar Conta
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              title="Sair desta conta Google"
            >
              <LogOut className="h-3 w-3 shrink-0" />
              Sair
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:block lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}

interface TopBarProps {
  activeTab: ActiveTab;
  userEmail: string;
  sentEmailCount: number;
  isSwitchingAccount?: boolean;
  onOpenMobileMenu: () => void;
  onOpenSentEmails: () => void;
  onSwitchAccount: () => void;
  onNewOrder: () => void;
}

const TAB_TITLES: Record<ActiveTab, { section: string; page: string }> = {
  pedidos: { section: 'Compras', page: 'CONTROLE DE PEDIDOS STZ' },
  fornecedores: { section: 'Cadastros', page: 'Fornecedores' },
  lojas: { section: 'Cadastros', page: 'Base de Lojas' },
  relatorios: { section: 'Documentos', page: 'Relatórios Finais' },
};

export function TopBar({
  activeTab,
  userEmail,
  sentEmailCount,
  isSwitchingAccount = false,
  onOpenMobileMenu,
  onOpenSentEmails,
  onSwitchAccount,
  onNewOrder,
}: TopBarProps) {
  const { section, page } = TAB_TITLES[activeTab];

  return (
    <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          aria-label="Abrir menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav className="flex items-center gap-2 text-sm min-w-0" aria-label="Breadcrumb">
          <span className="text-slate-400 whitespace-nowrap shrink-0 hidden sm:inline">
            {section}
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-slate-900 truncate">
            {page}
          </h1>
        </nav>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSentEmails}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
          title={`E-mails enviados e indexados para ${userEmail}`}
        >
          <Mail className="h-3.5 w-3.5 text-slate-500" />
          E-mails Enviados ({sentEmailCount})
        </button>

        <button
          type="button"
          onClick={onSwitchAccount}
          disabled={isSwitchingAccount}
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50"
          title={`Conectado como ${userEmail}. Clique para alternar de conta Google`}
        >
          <span className="font-mono truncate max-w-[170px]">{userEmail}</span>
          <ArrowLeftRight className="h-3.5 w-3.5 text-blue-700 shrink-0" />
        </button>

        <button
          type="button"
          onClick={onNewOrder}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Novo Pedido
        </button>
      </div>
    </header>
  );
}
