import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, FileSpreadsheet, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import { formatDate, formatTonnes, todayISO } from '../utils/calculations';
import { exportReportExcel } from '../utils/exportUtils';

export default function ProductionModule() {
  const { products, profile } = useAuth();
  const { notify } = useToast();

  const [entries, setEntries] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    production_date: todayISO(),
    shift: 'Day',
    product_id: '',
    quantity_tonnes: '',
    machinery_id: '',
    crusher_hours: '',
    notes: '',
  });

  const canRecord = ['admin', 'supervisor'].includes(profile?.role);

  const loadProduction = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [prodRes, machRes] = await Promise.all([
        supabase
          .from('production')
          .select('*, product:products(name, code), machinery:machinery(name, machine_code)')
          .order('production_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300),
        supabase.from('machinery').select('id, name, machine_code').order('name'),
      ]);
      if (prodRes.error) throw prodRes.error;
      if (machRes.error) throw machRes.error;

      setEntries(
        (prodRes.data || []).map((r) => ({
          ...r,
          product_name: r.product?.name || '—',
          product_code: r.product?.code || '',
          machine_name: r.machinery ? `${r.machinery.machine_code} (${r.machinery.name})` : 'Main Plant',
        }))
      );
      setMachines(machRes.data || []);
    } catch (err) {
      notify(err.message || 'Failed to load production logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadProduction();
  }, [loadProduction]);

  useEffect(() => {
    if (!form.product_id && products.length > 0) {
      setForm((f) => ({ ...f, product_id: products[0].id }));
    }
  }, [products, form.product_id]);

  const summary = useMemo(() => {
    const today = todayISO();
    const todayTotal = entries.filter((e) => e.production_date === today).reduce((s, e) => s + Number(e.quantity_tonnes), 0);
    const msandTotal = entries.filter((e) => e.product_code === 'MSAND').reduce((s, e) => s + Number(e.quantity_tonnes), 0);
    const psandTotal = entries.filter((e) => e.product_code === 'PSAND').reduce((s, e) => s + Number(e.quantity_tonnes), 0);
    return { todayTotal, msandTotal, psandTotal };
  }, [entries]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase.rpc('record_production_entry', {
        p_production_date: form.production_date,
        p_shift: form.shift,
        p_product_id: form.product_id,
        p_quantity_tonnes: Number(form.quantity_tonnes),
        p_machinery_id: form.machinery_id || null,
        p_crusher_hours: Number(form.crusher_hours || 0),
        p_notes: form.notes.trim() || null,
      });
      if (error) throw error;

      notify('Production recorded and stock updated automatically!', 'success');
      setForm((f) => ({ ...f, quantity_tonnes: '', crusher_hours: '', notes: '' }));
      await loadProduction();
    } catch (err) {
      notify(err.message || 'Failed to save production entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    { key: 'production_date', header: 'Date', render: (r) => formatDate(r.production_date) },
    { key: 'shift', header: 'Shift' },
    { key: 'product_name', header: 'Product', render: (r) => <span className="font-semibold text-blue-800">{r.product_name}</span> },
    { key: 'quantity_tonnes', header: 'Output (Tonnes)', align: 'right', render: (r) => <span className="font-bold text-emerald-700">{formatTonnes(r.quantity_tonnes)}</span> },
    { key: 'machine_name', header: 'Crusher / Unit' },
    { key: 'crusher_hours', header: 'Run Hours', align: 'right', render: (r) => `${Number(r.crusher_hours || 0).toFixed(1)} hrs` },
    { key: 'notes', header: 'Notes' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Crusher Production Entries"
        description="Log daily M-Sand and P-Sand shift output. Stock balances update automatically on save."
        actions={
          <button
            type="button"
            onClick={() =>
              exportReportExcel({
                sheetName: 'Production',
                filename: `production_${todayISO()}.xlsx`,
                columns: [
                  { header: 'Date', key: 'production_date' },
                  { header: 'Shift', key: 'shift' },
                  { header: 'Product', key: 'product_name' },
                  { header: 'Quantity (t)', key: 'quantity_tonnes' },
                  { header: 'Machine', key: 'machine_name' },
                  { header: 'Hours', key: 'crusher_hours' },
                  { header: 'Notes', key: 'notes' },
                ],
                rows: entries,
              })
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Export Excel
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Today's Production" value={formatTonnes(summary.todayTotal)} icon={Activity} tone="blue" />
        <StatCard title="Cumulative M-Sand Output" value={formatTonnes(summary.msandTotal)} icon={Activity} tone="emerald" />
        <StatCard title="Cumulative P-Sand Output" value={formatTonnes(summary.psandTotal)} icon={Activity} tone="slate" />
      </div>

      {canRecord && (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Record Daily Production</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div>
              <label htmlFor="pr-date" className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
              <input id="pr-date" type="date" required value={form.production_date} onChange={(e) => setForm({ ...form, production_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="pr-shift" className="block text-xs font-medium text-slate-700 mb-1">Shift *</label>
              <select id="pr-shift" value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="Day">Day Shift</option>
                <option value="Night">Night Shift</option>
                <option value="General">General</option>
              </select>
            </div>
            <div>
              <label htmlFor="pr-prod" className="block text-xs font-medium text-slate-700 mb-1">Product *</label>
              <select id="pr-prod" required value={form.product_id} onChange={(e) => setForm({ ...form, product_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pr-qty" className="block text-xs font-medium text-slate-700 mb-1">Quantity (Tonnes) *</label>
              <input id="pr-qty" type="number" step="0.001" min="0.001" required placeholder="e.g. 320" value={form.quantity_tonnes} onChange={(e) => setForm({ ...form, quantity_tonnes: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="pr-mach" className="block text-xs font-medium text-slate-700 mb-1">Crusher / Machine</label>
              <select id="pr-mach" value={form.machinery_id} onChange={(e) => setForm({ ...form, machinery_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="">Main Plant</option>
                {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pr-hrs" className="block text-xs font-medium text-slate-700 mb-1">Run Hours</label>
              <input id="pr-hrs" type="number" step="0.5" min="0" placeholder="8.5" value={form.crusher_hours} onChange={(e) => setForm({ ...form, crusher_hours: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <input
              type="text"
              placeholder="Optional production notes / feed boulder quality..."
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Saving...' : 'Add Production'}
            </button>
          </div>
        </form>
      )}

      <DataTable
        caption="Production History"
        columns={columns}
        rows={entries}
        loading={loading}
        searchPlaceholder="Search product, shift, machine, or notes..."
        searchKeys={['product_name', 'shift', 'machine_name', 'notes']}
      />
    </div>
  );
}
