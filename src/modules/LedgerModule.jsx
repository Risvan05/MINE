import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, CreditCard, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, formatDate, todayISO } from '../utils/calculations';

const EXPENSE_CATEGORIES = [
  { value: 'diesel', label: 'Diesel' },
  { value: 'electricity', label: 'Electricity' },
  { value: 'salary', label: 'Salary & Wages' },
  { value: 'repairs', label: 'Repairs & Spares' },
  { value: 'miscellaneous', label: 'Miscellaneous' },
];

export default function LedgerModule() {
  const { settings, profile } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState('expenses'); // 'expenses' | 'payments' | 'receivables'
  const [expenses, setExpenses] = useState([]);
  const [payments, setPayments] = useState([]);
  const [receivables, setReceivables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState('all');

  const [showAddExp, setShowAddExp] = useState(false);
  const [expForm, setExpForm] = useState({
    expense_date: todayISO(),
    category: 'electricity',
    description: '',
    amount: '',
    payment_mode: 'Cash',
    reference_no: '',
  });

  const currency = settings?.currency_symbol || '₹';

  const loadLedger = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [expRes, payRes, invRes] = await Promise.all([
        supabase.from('expenses').select('*, supplier:suppliers(name)').order('expense_date', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('payments').select('*, customer:customers(name), supplier:suppliers(name), invoice:invoices(invoice_number)').order('payment_date', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('invoices').select('*, customer:customers(name, phone)').gt('balance_amount', 0).order('invoice_date', { ascending: false }),
      ]);
      if (expRes.error) throw expRes.error;
      if (payRes.error) throw payRes.error;
      if (invRes.error) throw invRes.error;

      setExpenses((expRes.data || []).map((e) => ({ ...e, supplier_name: e.supplier?.name || '—' })));
      setPayments(
        (payRes.data || []).map((p) => ({
          ...p,
          party_name: p.customer?.name || p.supplier?.name || '—',
          invoice_no: p.invoice?.invoice_number || '—',
        }))
      );
      setReceivables((invRes.data || []).map((i) => ({ ...i, customer_name: i.customer?.name || '—' })));
    } catch (err) {
      notify(err.message || 'Failed to load credit & debit ledger.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const handleAddExpense = async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('expenses').insert({
        expense_date: expForm.expense_date,
        category: expForm.category,
        description: expForm.description.trim(),
        amount: Number(expForm.amount),
        payment_mode: expForm.payment_mode,
        reference_no: expForm.reference_no.trim() || null,
        is_paid: true,
        created_by: profile?.id,
      });
      if (error) throw error;

      notify('Expense recorded.', 'success');
      setShowAddExp(false);
      setExpForm({ expense_date: todayISO(), category: 'electricity', description: '', amount: '', payment_mode: 'Cash', reference_no: '' });
      await loadLedger();
    } catch (err) {
      notify(err.message || 'Failed to record expense.', 'error');
    }
  };

  const totalCollections = payments.filter((p) => p.payment_type === 'customer_receipt').reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalReceivable = receivables.reduce((s, r) => s + Number(r.balance_amount || 0), 0);

  const filteredExpenses = useMemo(() => {
    if (catFilter === 'all') return expenses;
    return expenses.filter((e) => e.category === catFilter);
  }, [expenses, catFilter]);

  const expenseCols = [
    { key: 'expense_date', header: 'Date', render: (r) => formatDate(r.expense_date) },
    { key: 'category', header: 'Category', render: (r) => <span className="capitalize font-medium px-2 py-0.5 rounded bg-slate-100 text-xs">{r.category.replace('_', ' ')}</span> },
    { key: 'description', header: 'Description' },
    { key: 'payment_mode', header: 'Mode' },
    { key: 'amount', header: 'Amount', align: 'right', render: (r) => <span className="font-bold text-red-700">{formatCurrency(r.amount, currency)}</span> },
  ];

  const paymentCols = [
    { key: 'payment_number', header: 'Ref #', render: (r) => <span className="font-mono-num font-semibold">{r.payment_number}</span> },
    { key: 'payment_date', header: 'Date', render: (r) => formatDate(r.payment_date) },
    {
      key: 'payment_type',
      header: 'Flow',
      render: (r) =>
        r.payment_type === 'customer_receipt' ? (
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">Credit (Receipt)</span>
        ) : (
          <span className="text-xs font-semibold text-red-700 bg-red-50 px-2 py-0.5 rounded">Debit (Supplier Pay)</span>
        ),
    },
    { key: 'party_name', header: 'Party' },
    { key: 'invoice_no', header: 'Invoice' },
    { key: 'payment_mode', header: 'Mode' },
    { key: 'amount', header: 'Amount', align: 'right', render: (r) => <span className="font-bold">{formatCurrency(r.amount, currency)}</span> },
  ];

  const receivableCols = [
    { key: 'invoice_number', header: 'Invoice #', render: (r) => <span className="font-mono-num font-semibold">{r.invoice_number}</span> },
    { key: 'invoice_date', header: 'Date', render: (r) => formatDate(r.invoice_date) },
    { key: 'customer_name', header: 'Customer' },
    { key: 'final_amount', header: 'Total', align: 'right', render: (r) => formatCurrency(r.final_amount, currency) },
    { key: 'paid_amount', header: 'Paid', align: 'right', render: (r) => formatCurrency(r.paid_amount, currency) },
    { key: 'balance_amount', header: 'Receivable', align: 'right', render: (r) => <span className="font-bold text-red-700">{formatCurrency(r.balance_amount, currency)}</span> },
    { key: 'payment_status', header: 'Status', render: (r) => <StatusBadge status={r.payment_status} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Credit, Debit & Expense Ledger"
        description="Monitor customer collections, pending receivables, and categorized plant expenses."
        actions={
          <button
            type="button"
            onClick={() => setShowAddExp(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Record Expense
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Collections (Credit)" value={formatCurrency(totalCollections, currency)} icon={ArrowUpCircle} tone="emerald" />
        <StatCard title="Total Expenses (Debit)" value={formatCurrency(totalExpenses, currency)} icon={ArrowDownCircle} tone="red" />
        <StatCard title="Open Invoice Receivables" value={formatCurrency(totalReceivable, currency)} icon={CreditCard} tone="amber" />
      </div>

      <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
        {[
          { id: 'expenses', label: 'Expenses' },
          { id: 'payments', label: 'Payment History' },
          { id: 'receivables', label: 'Pending Receivables' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              tab === t.id ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'expenses' && (
        <DataTable
          caption="Plant Expenses"
          columns={expenseCols}
          rows={filteredExpenses}
          loading={loading}
          searchPlaceholder="Search expense description or category..."
          searchKeys={['description', 'category', 'payment_mode']}
          filterSlot={
            <select
              aria-label="Filter expense category"
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
            >
              <option value="all">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              <option value="supplier_purchase">Supplier Purchases</option>
            </select>
          }
        />
      )}

      {tab === 'payments' && (
        <DataTable
          caption="Payment History"
          columns={paymentCols}
          rows={payments}
          loading={loading}
          searchPlaceholder="Search payment #, party, invoice..."
          searchKeys={['payment_number', 'party_name', 'invoice_no', 'payment_mode']}
        />
      )}

      {tab === 'receivables' && (
        <DataTable
          caption="Pending Invoice Receivables"
          columns={receivableCols}
          rows={receivables}
          loading={loading}
          searchPlaceholder="Search invoice or customer..."
          searchKeys={['invoice_number', 'customer_name']}
        />
      )}

      <Modal open={showAddExp} onClose={() => setShowAddExp(false)} title="Record Plant Expense" maxWidth="max-w-md">
        <form onSubmit={handleAddExpense} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ex-date" className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
              <input id="ex-date" type="date" required value={expForm.expense_date} onChange={(e) => setExpForm({ ...expForm, expense_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="ex-cat" className="block text-sm font-medium text-slate-700 mb-1">Category *</label>
              <select id="ex-cat" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                {EXPENSE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="ex-desc" className="block text-sm font-medium text-slate-700 mb-1">Description *</label>
            <input id="ex-desc" required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} placeholder="e.g. Monthly HT electricity bill" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ex-amt" className="block text-sm font-medium text-slate-700 mb-1">Amount ({currency}) *</label>
              <input id="ex-amt" type="number" step="0.01" min="1" required value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="ex-mode" className="block text-sm font-medium text-slate-700 mb-1">Payment Mode</label>
              <select id="ex-mode" value={expForm.payment_mode} onChange={(e) => setExpForm({ ...expForm, payment_mode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="ex-ref" className="block text-sm font-medium text-slate-700 mb-1">Bill / Reference No.</label>
            <input id="ex-ref" value={expForm.reference_no} onChange={(e) => setExpForm({ ...expForm, reference_no: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddExp(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Expense</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
