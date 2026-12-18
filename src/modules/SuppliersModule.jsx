import React, { useCallback, useEffect, useState } from 'react';
import { Building2, CreditCard, Plus, ShoppingCart } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, todayISO } from '../utils/calculations';

export default function SuppliersModule() {
  const { settings } = useAuth();
  const { notify } = useToast();

  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', category: 'Spares & Maintenance', phone: '', address: '', gst_number: '' });

  const [txModal, setTxModal] = useState(null); // { supplier, type: 'purchase' | 'payment' }
  const [txForm, setTxForm] = useState({
    date: todayISO(),
    amount: '',
    description: '',
    payment_mode: 'Bank Transfer',
    is_paid_immediately: false,
    reference_no: '',
  });

  const currency = settings?.currency_symbol || '₹';

  const loadSuppliers = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.from('suppliers').select('*').order('name');
      if (error) throw error;
      setSuppliers(data || []);
    } catch (err) {
      notify(err.message || 'Failed to load suppliers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const handleAddSupplier = async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('suppliers').insert({
        name: form.name.trim(),
        category: form.category,
        phone: form.phone.trim(),
        address: form.address.trim() || null,
        gst_number: form.gst_number.trim().toUpperCase() || null,
      });
      if (error) throw error;

      notify('Supplier registered.', 'success');
      setShowAdd(false);
      setForm({ name: '', category: 'Spares & Maintenance', phone: '', address: '', gst_number: '' });
      await loadSuppliers();
    } catch (err) {
      notify(err.message || 'Failed to create supplier.', 'error');
    }
  };

  const handleTxSubmit = async (e) => {
    e.preventDefault();
    if (!txModal) return;
    try {
      const { error } = await supabase.rpc('record_supplier_transaction', {
        p_supplier_id: txModal.supplier.id,
        p_tx_type: txModal.type,
        p_date: txForm.date,
        p_amount: Number(txForm.amount),
        p_description: txForm.description.trim(),
        p_payment_mode: txForm.payment_mode,
        p_is_paid_immediately: txForm.is_paid_immediately,
        p_reference_no: txForm.reference_no.trim() || null,
      });
      if (error) throw error;

      notify(txModal.type === 'purchase' ? 'Supplier purchase recorded.' : 'Supplier payment recorded.', 'success');
      setTxModal(null);
      await loadSuppliers();
    } catch (err) {
      notify(err.message || 'Transaction failed.', 'error');
    }
  };

  const totalPending = suppliers.reduce((s, sp) => s + Number(sp.pending_balance || 0), 0);
  const totalPurchases = suppliers.reduce((s, sp) => s + Number(sp.total_purchases || 0), 0);

  const columns = [
    {
      key: 'name',
      header: 'Supplier Name',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.name}</p>
          <p className="text-xs text-slate-500">{r.category}</p>
        </div>
      ),
    },
    { key: 'phone', header: 'Phone' },
    { key: 'gst_number', header: 'GSTIN', render: (r) => r.gst_number || '—' },
    { key: 'total_purchases', header: 'Total Purchases', align: 'right', render: (r) => formatCurrency(r.total_purchases, currency) },
    {
      key: 'pending_balance',
      header: 'Pending Payable',
      align: 'right',
      render: (r) => (
        <span className={`font-bold ${Number(r.pending_balance) > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
          {formatCurrency(r.pending_balance, currency)}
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
            onClick={() => {
              setTxModal({ supplier: r, type: 'purchase' });
              setTxForm({ date: todayISO(), amount: '', description: '', payment_mode: 'Bank Transfer', is_paid_immediately: false, reference_no: '' });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100 cursor-pointer"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Purchase
          </button>
          {Number(r.pending_balance) > 0 && (
            <button
              type="button"
              onClick={() => {
                setTxModal({ supplier: r, type: 'payment' });
                setTxForm({ date: todayISO(), amount: String(r.pending_balance), description: `Payment to ${r.name}`, payment_mode: 'Bank Transfer', is_paid_immediately: true, reference_no: '' });
              }}
              className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
            >
              Pay
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers & Payables"
        description="Track crusher spares, diesel bunks, quarry vendors, purchases, and pending vendor balances."
        actions={
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Supplier
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Suppliers" value={String(suppliers.length)} icon={Building2} tone="blue" />
        <StatCard title="Total Purchases" value={formatCurrency(totalPurchases, currency)} icon={ShoppingCart} tone="slate" />
        <StatCard title="Pending Supplier Payables" value={formatCurrency(totalPending, currency)} icon={CreditCard} tone="red" />
      </div>

      <DataTable
        caption="Suppliers List"
        columns={columns}
        rows={suppliers}
        loading={loading}
        searchPlaceholder="Search supplier name, category, GSTIN..."
        searchKeys={['name', 'category', 'phone', 'gst_number']}
      />

      {/* Add Supplier Modal */}
      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Supplier" maxWidth="max-w-lg">
        <form onSubmit={handleAddSupplier} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="s-name" className="block text-sm font-medium text-slate-700 mb-1">Supplier Name *</label>
              <input id="s-name" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="s-cat" className="block text-sm font-medium text-slate-700 mb-1">Category *</label>
              <select id="s-cat" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="Diesel & Fuel">Diesel &amp; Fuel</option>
                <option value="Spares & Maintenance">Spares &amp; Maintenance</option>
                <option value="Explosives & Quarry">Explosives &amp; Quarry</option>
                <option value="Electricity & Utilities">Electricity &amp; Utilities</option>
                <option value="Transport">Transport</option>
                <option value="General">General</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="s-phone" className="block text-sm font-medium text-slate-700 mb-1">Phone *</label>
              <input id="s-phone" type="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="s-gst" className="block text-sm font-medium text-slate-700 mb-1">GSTIN</label>
              <input id="s-gst" value={form.gst_number} onChange={(e) => setForm({ ...form, gst_number: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
          </div>
          <div>
            <label htmlFor="s-addr" className="block text-sm font-medium text-slate-700 mb-1">Address</label>
            <textarea id="s-addr" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Supplier</button>
          </div>
        </form>
      </Modal>

      {/* Purchase / Payment Modal */}
      <Modal
        open={Boolean(txModal)}
        onClose={() => setTxModal(null)}
        title={txModal?.type === 'purchase' ? `Record Purchase — ${txModal?.supplier?.name}` : `Pay Supplier — ${txModal?.supplier?.name}`}
        subtitle={txModal?.type === 'payment' ? `Pending Payable: ${formatCurrency(txModal?.supplier?.pending_balance, currency)}` : undefined}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleTxSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="stx-date" className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
              <input id="stx-date" type="date" required value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="stx-amt" className="block text-sm font-medium text-slate-700 mb-1">Amount ({currency}) *</label>
              <input id="stx-amt" type="number" step="0.01" min="1" required value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div>
            <label htmlFor="stx-desc" className="block text-sm font-medium text-slate-700 mb-1">Description / Bill No. *</label>
            <input id="stx-desc" required value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} placeholder="e.g. Jaw plates & toggle pins" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          {txModal?.type === 'purchase' && (
            <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input type="checkbox" checked={txForm.is_paid_immediately} onChange={(e) => setTxForm({ ...txForm, is_paid_immediately: e.target.checked })} className="rounded" />
              Paid immediately (do not add to pending payable)
            </label>
          )}
          {(txModal?.type === 'payment' || txForm.is_paid_immediately) && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="stx-mode" className="block text-sm font-medium text-slate-700 mb-1">Mode</label>
                <select id="stx-mode" value={txForm.payment_mode} onChange={(e) => setTxForm({ ...txForm, payment_mode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="RTGS/NEFT">RTGS/NEFT</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label htmlFor="stx-ref" className="block text-sm font-medium text-slate-700 mb-1">Ref No.</label>
                <input id="stx-ref" value={txForm.reference_no} onChange={(e) => setTxForm({ ...txForm, reference_no: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTxModal(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Confirm</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
