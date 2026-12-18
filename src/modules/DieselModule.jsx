import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Fuel, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, formatDate, todayISO } from '../utils/calculations';

export default function DieselModule() {
  const { settings, profile } = useAuth();
  const { notify } = useToast();

  const [records, setRecords] = useState([]);
  const [machines, setMachines] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalMode, setModalMode] = useState(null); // 'purchase' | 'consumption'
  const [form, setForm] = useState({
    record_date: todayISO(),
    supplier_id: '',
    machinery_id: '',
    equipment_label: '',
    litres: '',
    rate_per_litre: '92',
    meter_reading: '',
    notes: '',
  });

  const currency = settings?.currency_symbol || '₹';

  const loadDiesel = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [dRes, mRes, sRes] = await Promise.all([
        supabase.from('diesel_records').select('*, supplier:suppliers(name), machinery:machinery(name, machine_code)').order('record_date', { ascending: false }).order('created_at', { ascending: false }),
        supabase.from('machinery').select('id, name, machine_code').order('name'),
        supabase.from('suppliers').select('id, name').order('name'),
      ]);
      if (dRes.error) throw dRes.error;
      setRecords(
        (dRes.data || []).map((r) => ({
          ...r,
          target_label: r.record_type === 'purchase' ? r.supplier?.name || r.equipment_label || 'Bulk Tank' : r.machinery ? `${r.machinery.machine_code} — ${r.machinery.name}` : r.equipment_label || 'Plant Equipment',
        }))
      );
      setMachines(mRes.data || []);
      setSuppliers(sRes.data || []);
    } catch (err) {
      notify(err.message || 'Failed to load diesel records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadDiesel();
  }, [loadDiesel]);

  const stats = useMemo(() => {
    const purchased = records.filter((r) => r.record_type === 'purchase').reduce((s, r) => s + Number(r.litres || 0), 0);
    const consumed = records.filter((r) => r.record_type === 'consumption').reduce((s, r) => s + Number(r.litres || 0), 0);
    const totalSpend = records.filter((r) => r.record_type === 'purchase').reduce((s, r) => s + Number(r.total_amount || 0), 0);
    return {
      purchased,
      consumed,
      tankBalance: Math.max(purchased - consumed, 0),
      totalSpend,
    };
  }, [records]);

  const handleSave = async (e) => {
    e.preventDefault();
    const litres = Number(form.litres);
    const rate = Number(form.rate_per_litre || 0);
    const totalAmt = Math.round(litres * rate * 100) / 100;

    if (modalMode === 'consumption' && litres > stats.tankBalance) {
      notify(`Consumption (${litres} L) exceeds tank balance (${stats.tankBalance.toFixed(1)} L).`, 'error');
      return;
    }

    try {
      const { error } = await supabase.from('diesel_records').insert({
        record_date: form.record_date,
        record_type: modalMode,
        supplier_id: modalMode === 'purchase' && form.supplier_id ? form.supplier_id : null,
        machinery_id: modalMode === 'consumption' && form.machinery_id ? form.machinery_id : null,
        equipment_label: form.equipment_label.trim() || (modalMode === 'purchase' ? 'Main Skid Tank' : null),
        litres,
        rate_per_litre: rate,
        total_amount: totalAmt,
        meter_reading: form.meter_reading ? Number(form.meter_reading) : null,
        notes: form.notes.trim() || null,
        created_by: profile?.id,
      });
      if (error) throw error;

      if (modalMode === 'purchase' && totalAmt > 0) {
        await supabase.from('expenses').insert({
          expense_date: form.record_date,
          category: 'diesel',
          description: `Diesel purchase ${litres} L @ ${currency}${rate}/L`,
          amount: totalAmt,
          supplier_id: form.supplier_id || null,
          payment_mode: 'Cash',
          is_paid: true,
          created_by: profile?.id,
        });
      }

      notify(modalMode === 'purchase' ? 'Diesel purchase logged.' : 'Diesel consumption logged.', 'success');
      setModalMode(null);
      setForm({ record_date: todayISO(), supplier_id: '', machinery_id: '', equipment_label: '', litres: '', rate_per_litre: '92', meter_reading: '', notes: '' });
      await loadDiesel();
    } catch (err) {
      notify(err.message || 'Failed to save diesel record.', 'error');
    }
  };

  const columns = [
    { key: 'record_date', header: 'Date', render: (r) => formatDate(r.record_date) },
    {
      key: 'record_type',
      header: 'Type',
      render: (r) =>
        r.record_type === 'purchase' ? (
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">Purchase (+)</span>
        ) : (
          <span className="text-xs font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded">Issued / Consumed (-)</span>
        ),
    },
    { key: 'target_label', header: 'Supplier / Equipment' },
    { key: 'litres', header: 'Litres', align: 'right', render: (r) => <span className="font-bold">{Number(r.litres).toFixed(2)} L</span> },
    { key: 'rate_per_litre', header: 'Rate/L', align: 'right', render: (r) => formatCurrency(r.rate_per_litre, currency) },
    { key: 'total_amount', header: 'Total Cost', align: 'right', render: (r) => formatCurrency(r.total_amount, currency) },
    { key: 'notes', header: 'Notes' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Diesel Stock & Consumption"
        description="Track bulk diesel purchases, fuel rates, and daily issue to loaders, excavators, DG sets, and tippers."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModalMode('consumption')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
            >
              <TrendingDown className="w-4 h-4 text-amber-700" />
              Issue Diesel
            </button>
            <button
              type="button"
              onClick={() => setModalMode('purchase')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Buy Diesel
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard title="Current Skid Tank Stock" value={`${stats.tankBalance.toFixed(1)} L`} icon={Fuel} tone="blue" />
        <StatCard title="Total Diesel Purchased" value={`${stats.purchased.toFixed(1)} L`} icon={TrendingUp} tone="emerald" />
        <StatCard title="Total Consumed" value={`${stats.consumed.toFixed(1)} L`} icon={TrendingDown} tone="amber" />
        <StatCard title="Total Fuel Spend" value={formatCurrency(stats.totalSpend, currency)} icon={Fuel} tone="red" />
      </div>

      <DataTable
        caption="Diesel Ledger"
        columns={columns}
        rows={records}
        loading={loading}
        searchPlaceholder="Search equipment, supplier, notes..."
        searchKeys={['target_label', 'record_type', 'notes']}
      />

      <Modal
        open={Boolean(modalMode)}
        onClose={() => setModalMode(null)}
        title={modalMode === 'purchase' ? 'Record Diesel Purchase' : 'Issue Diesel to Equipment'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="ds-date" className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
            <input id="ds-date" type="date" required value={form.record_date} onChange={(e) => setForm({ ...form, record_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>

          {modalMode === 'purchase' ? (
            <div>
              <label htmlFor="ds-sup" className="block text-sm font-medium text-slate-700 mb-1">Fuel Supplier</label>
              <select id="ds-sup" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="">Select Supplier...</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          ) : (
            <div>
              <label htmlFor="ds-mach" className="block text-sm font-medium text-slate-700 mb-1">Machine / Equipment *</label>
              <select id="ds-mach" value={form.machinery_id} onChange={(e) => setForm({ ...form, machinery_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="">Other Vehicle / Equipment</option>
                {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ds-lit" className="block text-sm font-medium text-slate-700 mb-1">Litres *</label>
              <input id="ds-lit" type="number" step="0.1" min="0.1" required value={form.litres} onChange={(e) => setForm({ ...form, litres: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="ds-rate" className="block text-sm font-medium text-slate-700 mb-1">Rate / Litre ({currency})</label>
              <input id="ds-rate" type="number" step="0.01" min="0" value={form.rate_per_litre} onChange={(e) => setForm({ ...form, rate_per_litre: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>

          <div>
            <label htmlFor="ds-notes" className="block text-sm font-medium text-slate-700 mb-1">Notes / Vehicle Label</label>
            <input id="ds-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalMode(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Entry</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
