import React, { useCallback, useEffect, useState } from 'react';
import { History, IndianRupee, Lock, Package, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, formatDate, todayISO } from '../utils/calculations';

export default function ProductsModule() {
  const { settings, products, refreshGlobals, profile } = useAuth();
  const { notify, confirm } = useToast();

  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [priceModalProd, setPriceModalProd] = useState(null);
  const [newRate, setNewRate] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [showAddProd, setShowAddProd] = useState(false);
  const [prodForm, setProdForm] = useState({ code: '', name: '', category: 'Sand', current_rate: '', hsn_code: '25059000', description: '' });

  const currency = settings?.currency_symbol || '₹';
  const canEdit = ['admin', 'accountant'].includes(profile?.role);

  const loadHistory = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('product_price_history')
        .select('*, product:products(name, code), user:users(full_name)')
        .order('effective_from', { ascending: false })
        .order('created_at', { ascending: false });
      if (error) throw error;
      setHistory(
        (data || []).map((h) => ({
          ...h,
          product_name: h.product?.name || '—',
          changed_by_name: h.user?.full_name || 'System',
        }))
      );
    } catch (err) {
      notify(err.message || 'Failed to load price history.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openPriceModal = (product) => {
    setPriceModalProd(product);
    setNewRate(String(product.current_rate));
    setEffectiveFrom(todayISO());
    setNotes('');
  };

  const handleUpdatePrice = async (e) => {
    e.preventDefault();
    if (!priceModalProd) return;

    const rateNum = Number(newRate);
    if (!rateNum || rateNum <= 0) {
      notify('Rate per tonne must be greater than zero.', 'error');
      return;
    }

    const ok = await confirm({
      title: 'Confirm Price Revision',
      message: `Change ${priceModalProd.name} rate to ${formatCurrency(rateNum, currency)}/tonne effective ${formatDate(effectiveFrom)}? Existing past invoices will NOT be modified.`,
      confirmLabel: 'Update Rate',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const { error } = await supabase.rpc('update_product_price', {
        p_product_id: priceModalProd.id,
        p_new_rate: rateNum,
        p_effective_from: effectiveFrom,
        p_notes: notes.trim() || 'Rate revision',
      });
      if (error) throw error;

      notify(`${priceModalProd.name} rate updated. Historical invoices remain preserved.`, 'success');
      setPriceModalProd(null);
      await Promise.all([refreshGlobals(), loadHistory()]);
    } catch (err) {
      notify(err.message || 'Failed to update product price.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    try {
      const { data, error } = await supabase
        .from('products')
        .insert({
          code: prodForm.code.trim().toUpperCase(),
          name: prodForm.name.trim(),
          category: prodForm.category.trim(),
          current_rate: Number(prodForm.current_rate),
          hsn_code: prodForm.hsn_code.trim() || '2505',
          description: prodForm.description.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;

      await supabase.from('product_price_history').insert({
        product_id: data.id,
        rate_per_tonne: Number(prodForm.current_rate),
        effective_from: todayISO(),
        notes: 'Initial product creation',
        changed_by: profile?.id,
      });

      notify(`Product "${data.name}" added.`, 'success');
      setShowAddProd(false);
      setProdForm({ code: '', name: '', category: 'Sand', current_rate: '', hsn_code: '25059000', description: '' });
      await Promise.all([refreshGlobals(), loadHistory()]);
    } catch (err) {
      notify(err.message || 'Failed to add product.', 'error');
    }
  };

  const historyColumns = [
    { key: 'effective_from', header: 'Effective Date', render: (r) => formatDate(r.effective_from) },
    { key: 'product_name', header: 'Product', render: (r) => <span className="font-semibold text-blue-800">{r.product_name}</span> },
    { key: 'rate_per_tonne', header: 'Rate / Tonne', align: 'right', render: (r) => <span className="font-bold">{formatCurrency(r.rate_per_tonne, currency)}</span> },
    { key: 'notes', header: 'Revision Notes' },
    { key: 'changed_by_name', header: 'Updated By' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products & Pricing Management"
        description="Manage M-Sand and P-Sand rates per tonne with effective dates. Historical invoice prices are permanently preserved."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={() => setShowAddProd(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Product Grade
            </button>
          )
        }
      />

      <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900 flex items-start gap-3">
        <Lock className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Historical Invoice Price Integrity Active</p>
          <p className="text-blue-800 text-xs mt-0.5">
            Every confirmed invoice stores an immutable snapshot of <code className="font-mono">rate_per_tonne</code> at billing time. Updating rates below applies only to future dispatches from the effective date onward.
          </p>
        </div>
      </div>

      {/* Product Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {products.map((prod) => (
          <div key={prod.id} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-lg bg-blue-50 text-blue-700">
                    <Package className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">{prod.name}</h2>
                    <p className="text-xs text-slate-500">Code: {prod.code} • HSN: {prod.hsn_code || '2505'}</p>
                  </div>
                </div>
                <StatusBadge status={prod.is_active ? 'operational' : 'cancelled'} label={prod.is_active ? 'Active' : 'Inactive'} />
              </div>
              <p className="mt-3 text-sm text-slate-600">{prod.description || 'Graded aggregate product'}</p>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500 uppercase font-semibold">Current Rate / Tonne</p>
                <p className="text-2xl font-bold text-blue-800 font-mono-num">
                  {formatCurrency(prod.current_rate, currency)}
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => openPriceModal(prod)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <IndianRupee className="w-3.5 h-3.5" />
                  Change Price
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Price History Table */}
      <div className="space-y-2">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <History className="w-4 h-4 text-blue-700" />
          Product Price Revision History
        </h2>
        <DataTable
          caption="Product Price Change Log"
          columns={historyColumns}
          rows={history}
          loading={loading}
          searchPlaceholder="Search product or notes..."
          searchKeys={['product_name', 'notes', 'changed_by_name']}
        />
      </div>

      {/* Change Price Modal */}
      <Modal
        open={Boolean(priceModalProd)}
        onClose={() => setPriceModalProd(null)}
        title={`Update Price — ${priceModalProd?.name || ''}`}
        subtitle={`Current Rate: ${formatCurrency(priceModalProd?.current_rate, currency)}/tonne`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleUpdatePrice} className="space-y-4">
          <div>
            <label htmlFor="pr-rate" className="block text-sm font-medium text-slate-700 mb-1">
              New Rate per Tonne ({currency}) <span className="text-red-600">*</span>
            </label>
            <input
              id="pr-rate"
              type="number"
              step="0.01"
              min="1"
              required
              autoFocus
              value={newRate}
              onChange={(e) => setNewRate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div>
            <label htmlFor="pr-date" className="block text-sm font-medium text-slate-700 mb-1">
              Effective From Date <span className="text-red-600">*</span>
            </label>
            <input
              id="pr-date"
              type="date"
              required
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pr-notes" className="block text-sm font-medium text-slate-700 mb-1">
              Reason / Remarks
            </label>
            <input
              id="pr-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Fuel surcharge adjustment"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPriceModalProd(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">
              {saving ? 'Updating...' : 'Save New Price'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Product Modal */}
      <Modal open={showAddProd} onClose={() => setShowAddProd(false)} title="Add Product Grade" maxWidth="max-w-md">
        <form onSubmit={handleAddProduct} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="np-code" className="block text-sm font-medium text-slate-700 mb-1">Code *</label>
              <input id="np-code" required value={prodForm.code} onChange={(e) => setProdForm({ ...prodForm, code: e.target.value.toUpperCase() })} placeholder="e.g. 20MM" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
            <div>
              <label htmlFor="np-name" className="block text-sm font-medium text-slate-700 mb-1">Name *</label>
              <input id="np-name" required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} placeholder="e.g. 20mm Aggregate" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="np-rate" className="block text-sm font-medium text-slate-700 mb-1">Rate/Tonne ({currency}) *</label>
              <input id="np-rate" type="number" step="0.01" min="1" required value={prodForm.current_rate} onChange={(e) => setProdForm({ ...prodForm, current_rate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="np-hsn" className="block text-sm font-medium text-slate-700 mb-1">HSN Code</label>
              <input id="np-hsn" value={prodForm.hsn_code} onChange={(e) => setProdForm({ ...prodForm, hsn_code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div>
            <label htmlFor="np-desc" className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <textarea id="np-desc" rows={2} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddProd(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Product</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
