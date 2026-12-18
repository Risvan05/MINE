import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatDate, formatTonnes, todayISO } from '../utils/calculations';

export default function StockModule() {
  const { products, profile } = useAuth();
  const { notify } = useToast();

  const [stockRows, setStockRows] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('daily'); // 'daily' | 'movements'
  const [productFilter, setProductFilter] = useState('all');

  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjForm, setAdjForm] = useState({
    date: todayISO(),
    product_id: '',
    movement_type: 'wastage',
    quantity_tonnes: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  const canAdjust = ['admin', 'supervisor', 'accountant'].includes(profile?.role);

  const loadStock = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [stkRes, movRes] = await Promise.all([
        supabase
          .from('stock')
          .select('*, product:products(name, code)')
          .order('stock_date', { ascending: false }),
        supabase
          .from('stock_movements')
          .select('*, product:products(name, code)')
          .order('movement_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300),
      ]);
      if (stkRes.error) throw stkRes.error;
      if (movRes.error) throw movRes.error;

      setStockRows((stkRes.data || []).map((r) => ({ ...r, product_name: r.product?.name || '—' })));
      setMovements((movRes.data || []).map((m) => ({ ...m, product_name: m.product?.name || '—' })));
    } catch (err) {
      notify(err.message || 'Failed to load stock data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadStock();
  }, [loadStock]);

  useEffect(() => {
    if (!adjForm.product_id && products.length > 0) {
      setAdjForm((f) => ({ ...f, product_id: products[0].id }));
    }
  }, [products, adjForm.product_id]);

  // Latest closing stock per product
  const latestByProduct = useMemo(() => {
    return products.map((prod) => {
      const latest = stockRows.find((s) => s.product_id === prod.id);
      return {
        product: prod,
        closing: Number(latest?.closing_stock_tonnes || 0),
        opening: Number(latest?.opening_stock_tonnes || 0),
        production: Number(latest?.production_tonnes || 0),
        sales: Number(latest?.sales_tonnes || 0),
        wastage: Number(latest?.wastage_tonnes || 0),
        lastDate: latest?.stock_date,
      };
    });
  }, [products, stockRows]);

  const filteredStock = useMemo(() => {
    if (productFilter === 'all') return stockRows;
    return stockRows.filter((s) => s.product_id === productFilter);
  }, [stockRows, productFilter]);

  const filteredMovements = useMemo(() => {
    if (productFilter === 'all') return movements;
    return movements.filter((m) => m.product_id === productFilter);
  }, [movements, productFilter]);

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase.rpc('record_stock_adjustment', {
        p_date: adjForm.date,
        p_product_id: adjForm.product_id,
        p_movement_type: adjForm.movement_type,
        p_quantity_tonnes: Number(adjForm.quantity_tonnes),
        p_notes: adjForm.notes.trim() || null,
      });
      if (error) throw error;

      notify(`Stock ${adjForm.movement_type} recorded successfully.`, 'success');
      setShowAdjustModal(false);
      setAdjForm((f) => ({ ...f, quantity_tonnes: '', notes: '' }));
      await loadStock();
    } catch (err) {
      notify(err.message || 'Failed to adjust stock.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const dailyColumns = [
    { key: 'stock_date', header: 'Date', render: (r) => formatDate(r.stock_date) },
    { key: 'product_name', header: 'Product', render: (r) => <span className="font-semibold text-blue-800">{r.product_name}</span> },
    { key: 'opening_stock_tonnes', header: 'Opening (t)', align: 'right', render: (r) => formatTonnes(r.opening_stock_tonnes) },
    { key: 'production_tonnes', header: 'Production (+)', align: 'right', render: (r) => <span className="text-emerald-700 font-medium">+{Number(r.production_tonnes).toFixed(3)} t</span> },
    { key: 'sales_tonnes', header: 'Sales (-)', align: 'right', render: (r) => <span className="text-blue-700 font-medium">-{Number(r.sales_tonnes).toFixed(3)} t</span> },
    { key: 'wastage_tonnes', header: 'Wastage (-)', align: 'right', render: (r) => <span className="text-amber-700">-{Number(r.wastage_tonnes).toFixed(3)} t</span> },
    { key: 'closing_stock_tonnes', header: 'Closing Stock', align: 'right', render: (r) => <span className="font-bold text-slate-900">{formatTonnes(r.closing_stock_tonnes)}</span> },
  ];

  const movementColumns = [
    { key: 'movement_date', header: 'Date', render: (r) => formatDate(r.movement_date) },
    { key: 'product_name', header: 'Product', render: (r) => <span className="font-semibold text-blue-800">{r.product_name}</span> },
    {
      key: 'movement_type',
      header: 'Type',
      render: (r) => (
        <span className="inline-flex items-center gap-1 capitalize text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800">
          {Number(r.quantity_tonnes) >= 0 ? <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600" /> : <ArrowDownRight className="w-3.5 h-3.5 text-red-600" />}
          {r.movement_type}
        </span>
      ),
    },
    {
      key: 'quantity_tonnes',
      header: 'Delta (Tonnes)',
      align: 'right',
      render: (r) => (
        <span className={`font-bold ${Number(r.quantity_tonnes) >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
          {Number(r.quantity_tonnes) >= 0 ? '+' : ''}{Number(r.quantity_tonnes).toFixed(3)} t
        </span>
      ),
    },
    { key: 'notes', header: 'Reference / Notes' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Management (M-Sand & P-Sand)"
        description="Track opening stock, daily crusher production, confirmed sales deductions, wastage, and closing balances."
        actions={
          canAdjust && (
            <button
              type="button"
              onClick={() => setShowAdjustModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Log Opening / Wastage
            </button>
          )
        }
      />

      {/* Current Closing Stock Cards per Product */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {latestByProduct.map((item) => (
          <StatCard
            key={item.product.id}
            title={`${item.product.name} Closing Stock`}
            value={formatTonnes(item.closing)}
            subtitle={
              item.lastDate
                ? `As of ${formatDate(item.lastDate)} • Prod: +${item.production.toFixed(1)}t | Sales: -${item.sales.toFixed(1)}t`
                : 'No stock movements recorded yet'
            }
            icon={item.closing < 50 ? AlertTriangle : Boxes}
            tone={item.closing < 50 ? 'amber' : 'blue'}
          />
        ))}
      </div>

      {/* Tabs & Product Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              tab === 'daily' ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Daily Stock Summary
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
              tab === 'movements' ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            Stock Movement Ledger
          </button>
        </div>

        <select
          aria-label="Filter by product"
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
        >
          <option value="all">All Products</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {tab === 'daily' ? (
        <DataTable
          caption="Daily Stock Summary"
          columns={dailyColumns}
          rows={filteredStock}
          loading={loading}
          searchPlaceholder="Search by product or date..."
          searchKeys={['product_name', 'stock_date']}
        />
      ) : (
        <DataTable
          caption="Stock Movement Ledger"
          columns={movementColumns}
          rows={filteredMovements}
          loading={loading}
          searchPlaceholder="Search movements or invoice reference..."
          searchKeys={['product_name', 'movement_type', 'notes']}
        />
      )}

      {/* Stock Adjustment / Opening / Wastage Modal */}
      <Modal
        open={showAdjustModal}
        onClose={() => setShowAdjustModal(false)}
        title="Record Opening Stock / Wastage / Adjustment"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAdjustSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-date" className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
              <input id="st-date" type="date" required value={adjForm.date} onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="st-prod" className="block text-sm font-medium text-slate-700 mb-1">Product *</label>
              <select id="st-prod" required value={adjForm.product_id} onChange={(e) => setAdjForm({ ...adjForm, product_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="st-type" className="block text-sm font-medium text-slate-700 mb-1">Entry Type *</label>
              <select id="st-type" value={adjForm.movement_type} onChange={(e) => setAdjForm({ ...adjForm, movement_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="wastage">Wastage / Spillage (-)</option>
                <option value="opening">Opening Stock (+)</option>
                <option value="adjustment">Positive Adjustment (+)</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-qty" className="block text-sm font-medium text-slate-700 mb-1">Tonnes *</label>
              <input id="st-qty" type="number" step="0.001" min="0.001" required value={adjForm.quantity_tonnes} onChange={(e) => setAdjForm({ ...adjForm, quantity_tonnes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div>
            <label htmlFor="st-notes" className="block text-sm font-medium text-slate-700 mb-1">Notes *</label>
            <input id="st-notes" required placeholder="e.g. Yard moisture loss / Opening physical count" value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAdjustModal(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">
              {saving ? 'Saving...' : 'Save Stock Entry'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
