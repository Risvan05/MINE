import React, { useEffect, useState } from 'react';
import { Save, Settings, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader } from '../components/ui/StatCard';
import { DEFAULT_ROLE_PERMISSIONS, ROLE_LABELS } from '../utils/calculations';
import { NAV_GROUPS } from '../components/layout/ErpLayout';

const ALL_MODULES = NAV_GROUPS.flatMap((g) => g.items);

export default function SettingsModule() {
  const { settings, refreshGlobals, profile } = useAuth();
  const { notify } = useToast();

  const [form, setForm] = useState({
    factory_name: '',
    tagline: '',
    address: '',
    phone: '',
    email: '',
    gst_number: '',
    currency_symbol: '₹',
    invoice_prefix: 'INV',
    next_invoice_seq: 1001,
    rounding_rule: 5,
    invoice_terms: '',
    role_permissions: DEFAULT_ROLE_PERMISSIONS,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) {
      setForm({
        factory_name: settings.factory_name || '',
        tagline: settings.tagline || '',
        address: settings.address || '',
        phone: settings.phone || '',
        email: settings.email || '',
        gst_number: settings.gst_number || '',
        currency_symbol: settings.currency_symbol || '₹',
        invoice_prefix: settings.invoice_prefix || 'INV',
        next_invoice_seq: settings.next_invoice_seq || 1001,
        rounding_rule: settings.rounding_rule || 5,
        invoice_terms: settings.invoice_terms || '',
        role_permissions: settings.role_permissions || DEFAULT_ROLE_PERMISSIONS,
      });
    }
  }, [settings]);

  const togglePermission = (role, modKey) => {
    if (role === 'admin') return; // Admin always retains full access
    setForm((prev) => {
      const current = prev.role_permissions[role] || [];
      const exists = current.includes(modKey);
      const updated = exists ? current.filter((k) => k !== modKey) : [...current, modKey];
      return {
        ...prev,
        role_permissions: {
          ...prev.role_permissions,
          [role]: updated,
        },
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase
        .from('factory_settings')
        .update({
          factory_name: form.factory_name.trim(),
          tagline: form.tagline.trim(),
          address: form.address.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          gst_number: form.gst_number.trim().toUpperCase(),
          currency_symbol: form.currency_symbol.trim() || '₹',
          invoice_prefix: form.invoice_prefix.trim().toUpperCase() || 'INV',
          next_invoice_seq: Number(form.next_invoice_seq),
          rounding_rule: Number(form.rounding_rule),
          invoice_terms: form.invoice_terms.trim(),
          role_permissions: form.role_permissions,
          updated_at: new Date().toISOString(),
          updated_by: profile?.id,
        })
        .eq('id', 1);
      if (error) throw error;

      await supabase.rpc('write_audit_log', {
        p_table_name: 'factory_settings',
        p_record_id: '1',
        p_action: 'CONFIG',
        p_old_data: null,
        p_new_data: { rounding_rule: Number(form.rounding_rule), invoice_prefix: form.invoice_prefix },
      });

      await refreshGlobals();
      notify('Factory settings & permissions saved!', 'success');
    } catch (err) {
      notify(err.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <PageHeader
        title="Factory Settings & Configuration"
        description="Configure quarry identity, GST details, invoice numbering, automatic billing rounding rules, and role permissions."
        actions={
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Factory Profile */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Settings className="w-4 h-4 text-blue-700" />
            Factory Profile
          </h2>
          <div>
            <label htmlFor="fs-name" className="block text-sm font-medium text-slate-700 mb-1">Factory / Business Name *</label>
            <input id="fs-name" required value={form.factory_name} onChange={(e) => setForm({ ...form, factory_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="fs-phone" className="block text-sm font-medium text-slate-700 mb-1">Phone *</label>
              <input id="fs-phone" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="fs-gst" className="block text-sm font-medium text-slate-700 mb-1">GSTIN</label>
              <input id="fs-gst" value={form.gst_number} onChange={(e) => setForm({ ...form, gst_number: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
          </div>
          <div>
            <label htmlFor="fs-email" className="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input id="fs-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div>
            <label htmlFor="fs-addr" className="block text-sm font-medium text-slate-700 mb-1">Plant Address *</label>
            <textarea id="fs-addr" rows={2} required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
        </div>

        {/* Billing & Rounding Rules */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
            Invoice Numbering &amp; Rounding Rules
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="fs-pref" className="block text-sm font-medium text-slate-700 mb-1">Invoice Prefix</label>
              <input id="fs-pref" required value={form.invoice_prefix} onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase font-mono-num" />
            </div>
            <div>
              <label htmlFor="fs-seq" className="block text-sm font-medium text-slate-700 mb-1">Next Sequence</label>
              <input id="fs-seq" type="number" min="1" required value={form.next_invoice_seq} onChange={(e) => setForm({ ...form, next_invoice_seq: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="fs-curr" className="block text-sm font-medium text-slate-700 mb-1">Currency Symbol</label>
              <input id="fs-curr" required value={form.currency_symbol} onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-slate-700 mb-2">
              Automatic Bill Rounding Rule
            </legend>
            <div className="grid grid-cols-3 gap-3">
              {[1, 5, 10].map((rule) => (
                <label
                  key={rule}
                  className={`p-3 rounded-xl border text-center cursor-pointer transition-colors ${
                    Number(form.rounding_rule) === rule
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <input
                    type="radio"
                    name="roundingRule"
                    value={rule}
                    checked={Number(form.rounding_rule) === rule}
                    onChange={() => setForm({ ...form, rounding_rule: rule })}
                    className="sr-only"
                  />
                  <span className="block text-base font-bold">Nearest ₹{rule}</span>
                  <span className="text-[11px] opacity-80">Round to {rule}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor="fs-terms" className="block text-sm font-medium text-slate-700 mb-1">PDF Invoice Terms &amp; Conditions</label>
            <textarea id="fs-terms" rows={3} value={form.invoice_terms} onChange={(e) => setForm({ ...form, invoice_terms: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
        </div>
      </div>

      {/* Role Permissions Matrix */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-700" />
          Module Permissions by Role
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
              <tr>
                <th className="px-4 py-3">ERP Module</th>
                {Object.entries(ROLE_LABELS).map(([roleKey, label]) => (
                  <th key={roleKey} className="px-4 py-3 text-center">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ALL_MODULES.map((mod) => (
                <tr key={mod.key} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-medium text-slate-800">{mod.label}</td>
                  {Object.keys(ROLE_LABELS).map((roleKey) => {
                    const checked = roleKey === 'admin' || (form.role_permissions[roleKey] || []).includes(mod.key);
                    return (
                      <td key={roleKey} className="px-4 py-2.5 text-center">
                        <input
                          type="checkbox"
                          disabled={roleKey === 'admin'}
                          checked={checked}
                          aria-label={`${mod.label} access for ${ROLE_LABELS[roleKey]}`}
                          onChange={() => togglePermission(roleKey, mod.key)}
                          className="w-4 h-4 accent-blue-700 cursor-pointer disabled:opacity-50"
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </form>
  );
}
