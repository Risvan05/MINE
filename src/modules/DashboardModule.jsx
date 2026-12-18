import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Boxes,
  CreditCard,
  IndianRupee,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import { currentMonthISO, formatCurrency, formatDate, formatTonnes, todayISO } from '../utils/calculations';

const PIE_COLORS = ['#1d4ed8', '#0ea5e9', '#64748b'];

export default function DashboardModule({ onNavigate }) {
  const { settings, products, hasAccess } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [metrics, setMetrics] = useState({
    todaySales: 0,
    todayTonnes: 0,
    monthSales: 0,
    monthTonnes: 0,
    totalProductionMonth: 0,
    todayProduction: 0,
    msandSales: 0,
    psandSales: 0,
    msandStock: 0,
    psandStock: 0,
    totalCredit: 0,
    monthExpenses: 0,
    pendingPayments: 0,
    todayTruckCount: 0,
  });
  const [trendData, setTrendData] = useState([]);
  const [incomeExpenseData, setIncomeExpenseData] = useState([]);
  const [productSplit, setProductSplit] = useState([]);
  const [recentInvoices, setRecentInvoices] = useState([]);

  const currency = settings?.currency_symbol || '₹';

  const loadDashboard = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError(null);

    try {
      const today = todayISO();
      const monthPrefix = currentMonthISO();
      const monthStart = `${monthPrefix}-01`;

      // Compute 14-day window start
      const d14 = new Date();
      d14.setDate(d14.getDate() - 13);
      const start14 = d14.toISOString().slice(0, 10);

      const [invRes, prodRes, expRes, payRes, custRes, supRes, stockRes] = await Promise.all([
        supabase
          .from('invoices')
          .select('id, invoice_number, invoice_date, truck_number, net_weight_tonnes, final_amount, paid_amount, balance_amount, payment_status, product_id, customer:customers(name), product:products(name, code)')
          .eq('status', 'confirmed')
          .order('invoice_date', { ascending: false })
          .order('created_at', { ascending: false }),
        supabase
          .from('production')
          .select('production_date, quantity_tonnes, product_id')
          .gte('production_date', start14 < monthStart ? start14 : monthStart),
        supabase
          .from('expenses')
          .select('expense_date, amount, category')
          .gte('expense_date', start14 < monthStart ? start14 : monthStart),
        supabase
          .from('payments')
          .select('payment_date, amount, payment_type')
          .gte('payment_date', start14 < monthStart ? start14 : monthStart),
        supabase.from('customers').select('outstanding_balance'),
        supabase.from('suppliers').select('pending_balance'),
        supabase
          .from('stock')
          .select('stock_date, product_id, closing_stock_tonnes, product:products(code, name)')
          .order('stock_date', { ascending: false })
          .limit(30),
      ]);

      if (invRes.error) throw invRes.error;
      if (prodRes.error) throw prodRes.error;
      if (expRes.error) throw expRes.error;
      if (payRes.error) throw payRes.error;

      const invoices = invRes.data || [];
      const productions = prodRes.data || [];
      const expenses = expRes.data || [];
      const payments = payRes.data || [];
      const customers = custRes.data || [];
      const suppliers = supRes.data || [];
      const stockRows = stockRes.data || [];

      const todayInvs = invoices.filter((i) => i.invoice_date === today);
      const monthInvs = invoices.filter((i) => i.invoice_date >= monthStart);

      const todaySales = todayInvs.reduce((s, i) => s + Number(i.final_amount || 0), 0);
      const todayTonnes = todayInvs.reduce((s, i) => s + Number(i.net_weight_tonnes || 0), 0);
      const monthSales = monthInvs.reduce((s, i) => s + Number(i.final_amount || 0), 0);
      const monthTonnes = monthInvs.reduce((s, i) => s + Number(i.net_weight_tonnes || 0), 0);

      const msandSales = monthInvs
        .filter((i) => i.product?.code === 'MSAND')
        .reduce((s, i) => s + Number(i.final_amount || 0), 0);
      const psandSales = monthInvs
        .filter((i) => i.product?.code === 'PSAND')
        .reduce((s, i) => s + Number(i.final_amount || 0), 0);

      const totalProductionMonth = productions
        .filter((p) => p.production_date >= monthStart)
        .reduce((s, p) => s + Number(p.quantity_tonnes || 0), 0);
      const todayProduction = productions
        .filter((p) => p.production_date === today)
        .reduce((s, p) => s + Number(p.quantity_tonnes || 0), 0);

      // Latest closing stock per product
      const latestStockByCode = {};
      for (const row of stockRows) {
        const code = row.product?.code;
        if (code && latestStockByCode[code] === undefined) {
          latestStockByCode[code] = Number(row.closing_stock_tonnes || 0);
        }
      }

      const totalCredit = customers.reduce((s, c) => s + Number(c.outstanding_balance || 0), 0);
      const pendingSupplier = suppliers.reduce((s, sp) => s + Number(sp.pending_balance || 0), 0);
      const pendingInvoiceAmt = invoices.reduce((s, i) => s + Number(i.balance_amount || 0), 0);
      const monthExpenses = expenses
        .filter((e) => e.expense_date >= monthStart)
        .reduce((s, e) => s + Number(e.amount || 0), 0);

      setMetrics({
        todaySales,
        todayTonnes,
        monthSales,
        monthTonnes,
        totalProductionMonth,
        todayProduction,
        msandSales,
        psandSales,
        msandStock: latestStockByCode.MSAND ?? 0,
        psandStock: latestStockByCode.PSAND ?? 0,
        totalCredit,
        monthExpenses,
        pendingPayments: pendingInvoiceAmt + pendingSupplier,
        todayTruckCount: todayInvs.length,
      });

      // Build 14-day chart arrays
      const dayMap = {};
      for (let idx = 13; idx >= 0; idx--) {
        const d = new Date();
        d.setDate(d.getDate() - idx);
        const iso = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
        dayMap[iso] = { date: iso, label, sales: 0, production: 0, income: 0, expenses: 0 };
      }

      invoices.forEach((inv) => {
        if (dayMap[inv.invoice_date]) {
          dayMap[inv.invoice_date].sales += Number(inv.final_amount || 0);
        }
      });
      productions.forEach((pr) => {
        if (dayMap[pr.production_date]) {
          dayMap[pr.production_date].production += Number(pr.quantity_tonnes || 0);
        }
      });
      payments.forEach((py) => {
        if (dayMap[py.payment_date] && py.payment_type === 'customer_receipt') {
          dayMap[py.payment_date].income += Number(py.amount || 0);
        }
      });
      expenses.forEach((ex) => {
        if (dayMap[ex.expense_date]) {
          dayMap[ex.expense_date].expenses += Number(ex.amount || 0);
        }
      });

      const series = Object.values(dayMap);
      setTrendData(series);
      setIncomeExpenseData(series);

      setProductSplit([
        { name: 'M-Sand', value: Math.round(msandSales) },
        { name: 'P-Sand', value: Math.round(psandSales) },
      ]);

      setRecentInvoices(invoices.slice(0, 8));
    } catch (err) {
      setError(err.message || 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [products]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plant Operations Dashboard"
        description="Live summary of weighbridge dispatch, M-Sand & P-Sand production, stock levels, and cashflow."
        actions={
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard
          title="Today's Sales"
          value={formatCurrency(metrics.todaySales, currency)}
          subtitle={`${formatTonnes(metrics.todayTonnes)} dispatched`}
          icon={IndianRupee}
          tone="blue"
        />
        <StatCard
          title="Monthly Sales"
          value={formatCurrency(metrics.monthSales, currency)}
          subtitle={`${formatTonnes(metrics.monthTonnes)} this month`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          title="Total Production (Month)"
          value={formatTonnes(metrics.totalProductionMonth)}
          subtitle={`Today: ${formatTonnes(metrics.todayProduction)}`}
          icon={Activity}
          tone="blue"
        />
        <StatCard
          title="Available Stock"
          value={formatTonnes(metrics.msandStock + metrics.psandStock)}
          subtitle={`M-Sand: ${metrics.msandStock.toFixed(1)}t | P-Sand: ${metrics.psandStock.toFixed(1)}t`}
          icon={Boxes}
          tone="slate"
        />
        <StatCard
          title="Today's Trucks"
          value={String(metrics.todayTruckCount)}
          subtitle="Weighed & billed today"
          icon={Truck}
          tone="blue"
        />
      </div>

      {/* Secondary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="M-Sand Sales (Month)"
          value={formatCurrency(metrics.msandSales, currency)}
          subtitle={`Stock: ${formatTonnes(metrics.msandStock)}`}
          icon={TrendingUp}
          tone="blue"
        />
        <StatCard
          title="P-Sand Sales (Month)"
          value={formatCurrency(metrics.psandSales, currency)}
          subtitle={`Stock: ${formatTonnes(metrics.psandStock)}`}
          icon={TrendingUp}
          tone="emerald"
        />
        <StatCard
          title="Customer Credit (Receivable)"
          value={formatCurrency(metrics.totalCredit, currency)}
          subtitle={`Total Pending (Cust + Supp): ${formatCurrency(metrics.pendingPayments, currency)}`}
          icon={CreditCard}
          tone="amber"
        />
        <StatCard
          title="Monthly Expenses"
          value={formatCurrency(metrics.monthExpenses, currency)}
          subtitle="Diesel, electricity, repairs, salary"
          icon={TrendingDown}
          tone="red"
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sales & Production 14-Day Chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">14-Day Sales &amp; Production</h2>
              <p className="text-xs text-slate-500">Daily revenue ({currency}) vs crusher output (tonnes)</p>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="left" dataKey="sales" name={`Sales (${currency})`} fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="right" dataKey="production" name="Production (t)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Product Mix Pie Chart */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">M-Sand vs P-Sand Sales</h2>
          <p className="text-xs text-slate-500 mb-4">Current month revenue share</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={productSplit}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="45%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={4}
                >
                  {productSplit.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => formatCurrency(v, currency)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Income vs Expense + Recent Invoices */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900">Collections vs Expenses (14 Days)</h2>
          <p className="text-xs text-slate-500 mb-4">Daily customer receipts vs plant operating expenses</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={incomeExpenseData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip formatter={(v) => formatCurrency(v, currency)} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="income" name="Collections" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="expenses" name="Expenses" stroke="#dc2626" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Recent Weighbridge Invoices</h2>
              <p className="text-xs text-slate-500">Latest confirmed dispatches</p>
            </div>
            {hasAccess('billing') && (
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                View All Invoices
              </button>
            )}
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2 pr-3">Invoice</th>
                  <th className="py-2 pr-3">Customer / Truck</th>
                  <th className="py-2 pr-3 text-right">Weight</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No invoices recorded yet.
                    </td>
                  </tr>
                ) : (
                  recentInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900 font-mono-num">{inv.invoice_number}</p>
                        <p className="text-xs text-slate-500">{formatDate(inv.invoice_date)}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-slate-800">{inv.customer?.name || '—'}</p>
                        <p className="text-xs text-slate-500">{inv.truck_number} • {inv.product?.name}</p>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-num">
                        {Number(inv.net_weight_tonnes).toFixed(3)} t
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-num font-semibold">
                        {formatCurrency(inv.final_amount, currency)}
                      </td>
                      <td className="py-2.5 text-right">
                        <StatusBadge status={inv.payment_status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
