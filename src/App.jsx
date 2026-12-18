import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui/ToastProvider';
import LoginView from './components/auth/LoginView';
import ErpLayout from './components/layout/ErpLayout';
import DashboardModule from './modules/DashboardModule';
import WeighbridgeModule from './modules/WeighbridgeModule';
import BillingModule from './modules/BillingModule';
import ProductsModule from './modules/ProductsModule';
import StockModule from './modules/StockModule';
import ProductionModule from './modules/ProductionModule';
import CustomersModule from './modules/CustomersModule';
import SuppliersModule from './modules/SuppliersModule';
import LedgerModule from './modules/LedgerModule';
import WorkersModule from './modules/WorkersModule';
import MachineryModule from './modules/MachineryModule';
import DieselModule from './modules/DieselModule';
import ReportsModule from './modules/ReportsModule';
import UsersModule from './modules/UsersModule';
import SettingsModule from './modules/SettingsModule';

function ErpRouter() {
  const { user, profile, loading, hasAccess, signOut } = useAuth();
  const [activeModule, setActiveModule] = useState('dashboard');

  useEffect(() => {
    if (profile && !hasAccess(activeModule)) {
      setActiveModule('dashboard');
    }
  }, [profile, activeModule, hasAccess]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 border-4 border-blue-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Loading CrusherPro ERP...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  if (profile && profile.is_active === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 p-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 text-center space-y-4 shadow-md">
          <h1 className="text-lg font-bold text-slate-900">Account Disabled</h1>
          <p className="text-sm text-slate-600">
            Your ERP account ({profile.email}) is currently inactive. Contact your factory administrator.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardModule onNavigate={setActiveModule} />;
      case 'weighbridge':
        return <WeighbridgeModule />;
      case 'billing':
        return <BillingModule />;
      case 'products':
        return <ProductsModule />;
      case 'stock':
        return <StockModule />;
      case 'production':
        return <ProductionModule />;
      case 'customers':
        return <CustomersModule />;
      case 'suppliers':
        return <SuppliersModule />;
      case 'ledger':
        return <LedgerModule />;
      case 'workers':
        return <WorkersModule />;
      case 'machinery':
        return <MachineryModule />;
      case 'diesel':
        return <DieselModule />;
      case 'reports':
        return <ReportsModule />;
      case 'users':
        return <UsersModule />;
      case 'settings':
        return <SettingsModule />;
      default:
        return <DashboardModule onNavigate={setActiveModule} />;
    }
  };

  return (
    <ErpLayout activeModule={activeModule} onNavigate={setActiveModule}>
      {renderModule()}
    </ErpLayout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <ErpRouter />
      </ToastProvider>
    </AuthProvider>
  );
}
