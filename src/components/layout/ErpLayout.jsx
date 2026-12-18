import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Building2,
  CreditCard,
  Factory,
  FileSpreadsheet,
  Fuel,
  HardHat,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Scale,
  Settings,
  Shield,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_LABELS } from '../../utils/calculations';

export const NAV_GROUPS = [
  {
    label: 'Core Operations',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { key: 'weighbridge', label: 'Truck Weighbridge', icon: Scale },
      { key: 'billing', label: 'Billing & Invoices', icon: Receipt },
    ],
  },
  {
    label: 'Production & Stock',
    items: [
      { key: 'production', label: 'Production', icon: Activity },
      { key: 'stock', label: 'Stock Management', icon: Boxes },
      { key: 'products', label: 'Products & Prices', icon: Package },
    ],
  },
  {
    label: 'Parties & Accounts',
    items: [
      { key: 'customers', label: 'Customers', icon: Users },
      { key: 'suppliers', label: 'Suppliers', icon: Building2 },
      { key: 'ledger', label: 'Credit & Debit', icon: CreditCard },
    ],
  },
  {
    label: 'Plant, Fleet & HR',
    items: [
      { key: 'machinery', label: 'Machinery', icon: Wrench },
      { key: 'diesel', label: 'Diesel Management', icon: Fuel },
      { key: 'workers', label: 'Workers & Payroll', icon: HardHat },
    ],
  },
  {
    label: 'Analytics & System',
    items: [
      { key: 'reports', label: 'Reports & Exports', icon: FileSpreadsheet },
      { key: 'users', label: 'User Management', icon: Shield },
      { key: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export default function ErpLayout({ activeModule, onNavigate, children }) {
  const { profile, settings, signOut, hasAccess } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const factoryName = settings?.factory_name || 'CrusherPro M-Sand ERP';
  const roundingRule = settings?.rounding_rule || 5;
  const currency = settings?.currency_symbol || '₹';

  const handleSelect = (key) => {
    onNavigate(key);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-100 select-none">
      {/* Brand Header */}
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0 shadow-inner">
            <Factory className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate">CrusherPro ERP</p>
            <p className="text-[11px] text-slate-400 truncate">M-Sand &amp; P-Sand Plant</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav aria-label="Primary ERP Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => hasAccess(item.key));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.key;
                  return (
                    <li key={item.key}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.key)}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white shadow-sm'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Active User Footer */}
      <div className="p-4 border-t border-slate-800 bg-slate-950/50">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">{profile?.full_name || 'User'}</p>
            <p className="text-xs text-blue-400 truncate">
              {ROLE_LABELS[profile?.role] || profile?.role || 'Staff'}
            </p>
          </div>
          <button
            type="button"
            onClick={signOut}
            title="Sign Out"
            aria-label="Sign Out"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-100">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-800">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10 shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 shadow-2xs no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-slate-900 truncate">{factoryName}</p>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                {settings?.gst_number && <span>GSTIN: {settings.gst_number}</span>}
                <span className="hidden sm:inline">•</span>
                <span className="hidden sm:inline">Rounding: Nearest {currency}{roundingRule}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {hasAccess('weighbridge') && activeModule !== 'weighbridge' && (
              <button
                type="button"
                onClick={() => handleSelect('weighbridge')}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
              >
                <Truck className="w-4 h-4" />
                <span className="hidden sm:inline">New Weighment</span>
                <span className="sm:hidden">Weigh</span>
              </button>
            )}
            {hasAccess('reports') && activeModule !== 'reports' && (
              <button
                type="button"
                onClick={() => handleSelect('reports')}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer"
              >
                <BarChart3 className="w-4 h-4 text-blue-700" />
                <span>Reports</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Module Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
