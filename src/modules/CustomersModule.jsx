import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, Eye, Plus, Users } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, formatDate, formatTonnes, todayISO } from '../utils/calculations';

export default function CustomersModule() {
  const { settings } = useAuth();
  const { notify } = useToast();

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', company_name: '', phone: '', address: '', gst_number: '', credit_limit: '0' });

  const [ledgerCust, setLedgerCust] = useState(null);
  const [custInvoices, setCustInvoices] = useState([]);
  const [custPayments, setCustPayments] = useState([]);
  const [payModalCust, setPayModalCust] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', payment_date: todayISO(), payment_mode: 'Cash', reference_no: '', notes: '' });

  const currency = settings?.currency_symbol || '₹';

  const loadCustomers = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.from('customers').select('*').order('name');
      if (error) throw error;
      setCustomers(data || []);
    } catch (err) {
      notify(err.message || 'Failed to load customers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const openCustomerHistory = async (cust) => {
    setLedgerCust(cust);
    const [invRes, payRes] = await Promise.all([
      supabase
        .from('invoices')
        .select('*, product:products(name)')
        .eq('customer_id', cust.id)
        .order('invoice_date', { ascending: false }),
      supabase
        .from('payments')
        .select('*')
        .eq('customer_id', cust.id)
        .order('payment_date', { ascending: false }),
    ]);
    setCustInvoices(invRes.data || []);
    setCustPayments(payRes.data || []);
  };

  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('customers').insert({
        name: form.name.trim(),
        company_name: form.company_name.trim() || null,
        phone: form.phone.trim(),
        address: form.address.trim() || null,
        gst_number: form.gst_number.trim().toUpperCase() || null,
        credit_limit: Number(form.credit_limit || 0),
      });
      if (error) throw error;

      notify('Customer added successfully.', 'success');
      setShowAdd(false);
      setForm({ name: '', company_name: '', phone: '', address: '', gst_number: '', credit_limit: '0' });
      await loadCustomers();
    } catch (err) {
      notify(err.message || 'Failed to save customer.', 'error');
    }
  };

  const handleCollectCustomerBalance = async (e) => {
    e.preventDefault();
    if (!payModalCust) return;
    try {
      const { error } = await supabase.rpc('record_customer_payment', {
        p_customer_id: payModalCust.id,
        p_amount: Number(payForm.amount),
        p_payment_date: payForm.payment_date,
        p_invoice_id: null,
        p_payment_mode: payForm.payment_mode,
        p_reference_no: payForm.reference_no.trim() || null,
        p_notes: payForm.notes.trim() || 'On-account customer collection',
      });
      if (error) throw error;

      notify('Customer payment recorded.', 'success');
      setPayModalCust(null);
      await loadCustomers();
    } catch (err) {
      notify(err.message || 'Failed to record payment.', 'error');
    }
  };

  const totalOutstanding = customers.reduce((s, c) => s + Number(c.outstanding_balance || 0), 0);

  const columns = [
    {
      key: 'name',
      header: 'Customer / Company',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.name}</p>
          {r.company_name && <p className="text-xs text-slate-500">{r.company_name}</p>}
        </div>
      ),
    },
    { key: 'phone', header: 'Phone' },
    { key: 'gst_number', header: 'GSTIN', render: (r) => r.gst_number || '—' },
    { key: 'address', header: 'Address', render: (r) => <span className="max-w-xs truncate block">{r.address || '—'}</span> },
    {
      key: 'outstanding_balance',
      header: 'Outstanding',
      align: 'right',
      render: (r) => (
        <span className={`font-bold ${Number(r.outstanding_balance) > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
          {formatCurrency(r.outstanding_balance, currency)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openCustomerHistory(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            History
          </button>
          {Number(r.outstanding_balance) > 0 && (
            <button
              type="button"
              onClick={() => {
                setPayModalCust(r);
                setPayForm({ amount: String(r.outstanding_balance), payment_date: todayISO(), payment_mode: 'Cash', reference_no: '', notes: '' });
              }}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
            >
              Collect
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers & Receivables"
        description="Manage builders, RMC plants, and contractors with purchase history, payments, and credit balances."
        actions={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <StatCard title="Registered Customers" value={String(customers.length)} icon={Users} tone="blue" />
        <StatCard title="Total Customer Receivables" value={formatCurrency(totalOutstanding, currency)} icon={CreditCard} tone="amber" />
      </div>

      <DataTable
        caption="Customers Directory"
        columns={columns}
        rows={customers}
        loading={loading}
        searchPlaceholder="Search customer name, phone, GSTIN..."
        searchKeys={['name', 'company_name', 'phone', 'gst_number']}
      />

      {/* Add Customer Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Customer" maxWidth="max-w-lg">
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-name" className="block text-sm font-medium text-slate-700 mb-1">Contact / Party Name *</label>
              <input id="c-name" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="c-comp" className="block text-sm font-medium text-slate-700 mb-1">Company Name</label>
              <input id="c-comp" value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="c-phone" className="block text-sm font-medium text-slate-700 mb-1">Phone *</label>
              <input id="c-phone" type="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="c-gst" className="block text-sm font-medium text-slate-700 mb-1">GST Number</label>
              <input id="c-gst" value={form.gst_number} onChange={(e) => setForm({ ...form, gst_number: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
            <div>
              <label htmlFor="c-lim" className="block text-sm font-medium text-slate-700 mb-1">Credit Limit ({currency})</label>
              <input id="c-lim" type="number" min="0" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div>
            <label htmlFor="c-addr" className="block text-sm font-medium text-slate-700 mb-1">Address</label>
            <textarea id="c-addr" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Customer</button>
          </div>
        </form>
      </Modal>

      {/* Customer Purchase & Payment History Modal */}
      <Modal
        open={Boolean(ledgerCust)}
        onClose={() => setLedgerCust(null)}
        title={`Customer Ledger — ${ledgerCust?.name || ''}`}
        subtitle={`Outstanding Balance: ${formatCurrency(ledgerCust?.outstanding_balance, currency)}`}
        maxWidth="max-w-3xl"
      >
        <div className="space-y-5 text-sm">
          <div>
            <h3 className="font-semibold text-slate-900 mb-2">Purchase / Invoice History ({custInvoices.length})</h3>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Invoice</th>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Material</th>
                    <th className="p-2.5 text-right">Weight</th>
                    <th className="p-2.5 text-right">Total</th>
                    <th className="p-2.5 text-right">Due</th>
                    <th className="p-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {custInvoices.length === 0 ? (
                    <tr><td colSpan={7} className="p-4 text-center text-slate-400">No purchases yet.</td></tr>
                  ) : custInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="p-2.5 font-mono-num font-semibold">{inv.invoice_number}</td>
                      <td className="p-2.5">{formatDate(inv.invoice_date)}</td>
                      <td className="p-2.5">{inv.product?.name}</td>
                      <td className="p-2.5 text-right font-mono-num">{formatTonnes(inv.net_weight_tonnes)}</td>
                      <td className="p-2.5 text-right font-mono-num">{formatCurrency(inv.final_amount, currency)}</td>
                      <td className="p-2.5 text-right font-mono-num text-red-700">{formatCurrency(inv.balance_amount, currency)}</td>
                      <td className="p-2.5"><StatusBadge status={inv.payment_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="font-semibold text-slate-900 mb-2">Payments Received ({custPayments.length})</h3>
            <div className="border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Receipt #</th>
                    <th className="p-2.5">Date</th>
                    <th className="p-2.5">Mode</th>
                    <th className="p-2.5">Ref</th>
                    <th className="p-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {custPayments.length === 0 ? (
                    <tr><td colSpan={5} className="p-4 text-center text-slate-400">No payments recorded.</td></tr>
                  ) : custPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono-num font-semibold">{p.payment_number}</td>
                      <td className="p-2.5">{formatDate(p.payment_date)}</td>
                      <td className="p-2.5">{p.payment_mode}</td>
                      <td className="p-2.5">{p.reference_no || '—'}</td>
                      <td className="p-2.5 text-right font-mono-num font-semibold text-emerald-700">{formatCurrency(p.amount, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Modal>

      {/* Collect Payment Modal */}
      <Modal
        open={Boolean(payModalCust)}
        onClose={() => setPayModalCust(null)}
        title={`Collect Payment — ${payModalCust?.name || ''}`}
        subtitle={`Outstanding: ${formatCurrency(payModalCust?.outstanding_balance, currency)}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCollectCustomerBalance} className="space-y-4">
          <div>
            <label htmlFor="cb-amt" className="block text-sm font-medium text-slate-700 mb-1">Amount ({currency}) *</label>
            <input id="cb-amt" type="number" step="0.01" min="1" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cb-date" className="block text-sm font-medium text-slate-700 mb-1">Date</label>
              <input id="cb-date" type="date" required value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="cb-mode" className="block text-sm font-medium text-slate-700 mb-1">Mode</label>
              <select id="cb-mode" value={payForm.payment_mode} onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="RTGS/NEFT">RTGS/NEFT</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cb-ref" className="block text-sm font-medium text-slate-700 mb-1">Reference / Notes</label>
            <input id="cb-ref" value={payForm.reference_no} onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayModalCust(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">Save Receipt</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
