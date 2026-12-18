import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus, Wrench } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, formatDate, todayISO } from '../utils/calculations';

export default function MachineryModule() {
  const { settings, profile } = useAuth();
  const { notify } = useToast();

  const [machines, setMachines] = useState([]);
  const [maintenanceLogs, setMaintenanceLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddMachine, setShowAddMachine] = useState(false);
  const [showAddService, setShowAddService] = useState(false);

  const [machForm, setMachForm] = useState({
    machine_code: '',
    name: '',
    machine_type: 'Primary Crusher',
    model: '',
    status: 'operational',
    next_service_date: todayISO(),
    total_hours: '0',
  });

  const [srvForm, setSrvForm] = useState({
    service_date: todayISO(),
    machinery_id: '',
    maintenance_type: 'scheduled',
    description: '',
    cost: '',
    downtime_hours: '0',
    next_service_date: '',
    technician_name: '',
  });

  const currency = settings?.currency_symbol || '₹';

  const loadMachinery = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [mRes, lRes] = await Promise.all([
        supabase.from('machinery').select('*').order('machine_code'),
        supabase.from('maintenance').select('*, machinery:machinery(name, machine_code)').order('service_date', { ascending: false }),
      ]);
      if (mRes.error) throw mRes.error;
      if (lRes.error) throw lRes.error;

      setMachines(mRes.data || []);
      setMaintenanceLogs(
        (lRes.data || []).map((l) => ({
          ...l,
          machine_label: l.machinery ? `${l.machinery.machine_code} — ${l.machinery.name}` : '—',
        }))
      );
      if (!srvForm.machinery_id && mRes.data?.length > 0) {
        setSrvForm((f) => ({ ...f, machinery_id: mRes.data[0].id }));
      }
    } catch (err) {
      notify(err.message || 'Failed to load machinery.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, srvForm.machinery_id]);

  useEffect(() => {
    loadMachinery();
  }, [loadMachinery]);

  const handleAddMachine = async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('machinery').insert({
        machine_code: machForm.machine_code.trim().toUpperCase(),
        name: machForm.name.trim(),
        machine_type: machForm.machine_type,
        model: machForm.model.trim() || null,
        status: machForm.status,
        next_service_date: machForm.next_service_date || null,
        total_hours: Number(machForm.total_hours || 0),
      });
      if (error) throw error;
      notify('Machine registered.', 'success');
      setShowAddMachine(false);
      await loadMachinery();
    } catch (err) {
      notify(err.message || 'Failed to add machine.', 'error');
    }
  };

  const handleStatusChange = async (machineId, newStatus) => {
    try {
      const { error } = await supabase.from('machinery').update({ status: newStatus, updated_at: new Date().toISOString() }).eq('id', machineId);
      if (error) throw error;
      notify(`Machine status updated to ${newStatus}.`, 'success');
      await loadMachinery();
    } catch (err) {
      notify(err.message || 'Failed to update status.', 'error');
    }
  };

  const handleAddMaintenance = async (e) => {
    e.preventDefault();
    const costNum = Number(srvForm.cost || 0);
    try {
      const { error } = await supabase.from('maintenance').insert({
        service_date: srvForm.service_date,
        machinery_id: srvForm.machinery_id,
        maintenance_type: srvForm.maintenance_type,
        description: srvForm.description.trim(),
        cost: costNum,
        downtime_hours: Number(srvForm.downtime_hours || 0),
        next_service_date: srvForm.next_service_date || null,
        technician_name: srvForm.technician_name.trim() || null,
        created_by: profile?.id,
      });
      if (error) throw error;

      if (srvForm.next_service_date) {
        await supabase
          .from('machinery')
          .update({ next_service_date: srvForm.next_service_date, status: 'operational' })
          .eq('id', srvForm.machinery_id);
      }

      if (costNum > 0) {
        await supabase.from('expenses').insert({
          expense_date: srvForm.service_date,
          category: 'repairs',
          description: `${srvForm.maintenance_type.toUpperCase()}: ${srvForm.description.trim()}`,
          amount: costNum,
          machinery_id: srvForm.machinery_id,
          payment_mode: 'Cash',
          is_paid: true,
          created_by: profile?.id,
        });
      }

      notify('Service / breakdown log recorded.', 'success');
      setShowAddService(false);
      setSrvForm((f) => ({ ...f, description: '', cost: '', downtime_hours: '0', technician_name: '' }));
      await loadMachinery();
    } catch (err) {
      notify(err.message || 'Failed to save maintenance log.', 'error');
    }
  };

  const totalMaintCost = maintenanceLogs.reduce((s, l) => s + Number(l.cost || 0), 0);
  const breakdowns = machines.filter((m) => m.status === 'breakdown' || m.status === 'maintenance').length;

  const maintCols = [
    { key: 'service_date', header: 'Date', render: (r) => formatDate(r.service_date) },
    { key: 'machine_label', header: 'Machine', render: (r) => <span className="font-semibold text-slate-900">{r.machine_label}</span> },
    { key: 'maintenance_type', header: 'Type', render: (r) => <StatusBadge status={r.maintenance_type === 'breakdown' ? 'breakdown' : 'confirmed'} label={r.maintenance_type} /> },
    { key: 'description', header: 'Service / Breakdown Details' },
    { key: 'downtime_hours', header: 'Downtime', align: 'right', render: (r) => `${Number(r.downtime_hours || 0).toFixed(1)} hrs` },
    { key: 'cost', header: 'Cost', align: 'right', render: (r) => <span className="font-bold text-red-700">{formatCurrency(r.cost, currency)}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Machinery & Maintenance"
        description="Track crushers, VSI units, loaders, service schedules, breakdowns, and repair costs."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddService(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
            >
              <Wrench className="w-4 h-4 text-blue-700" />
              Log Service / Breakdown
            </button>
            <button
              type="button"
              onClick={() => setShowAddMachine(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Machine
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Registered Equipment" value={String(machines.length)} icon={Wrench} tone="blue" />
        <StatCard title="In Maintenance / Breakdown" value={String(breakdowns)} icon={AlertTriangle} tone={breakdowns > 0 ? 'amber' : 'emerald'} />
        <StatCard title="Cumulative Service Cost" value={formatCurrency(totalMaintCost, currency)} icon={Wrench} tone="red" />
      </div>

      {/* Equipment Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {machines.map((m) => (
          <div key={m.id} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-mono-num font-bold text-blue-700">{m.machine_code}</p>
                <h2 className="text-base font-bold text-slate-900">{m.name}</h2>
                <p className="text-xs text-slate-500">{m.machine_type} {m.model ? `• ${m.model}` : ''}</p>
              </div>
              <StatusBadge status={m.status} />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
              <div>
                <span className="text-slate-500 block">Next Service</span>
                <span className="font-semibold text-slate-800">{formatDate(m.next_service_date)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Meter Hours</span>
                <span className="font-semibold font-mono-num text-slate-800">{Number(m.total_hours || 0).toFixed(1)} hrs</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label htmlFor={`ms-${m.id}`} className="text-xs text-slate-500 font-medium">Status:</label>
              <select
                id={`ms-${m.id}`}
                value={m.status}
                onChange={(e) => handleStatusChange(m.id, e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="operational">Operational</option>
                <option value="maintenance">Maintenance</option>
                <option value="breakdown">Breakdown</option>
              </select>
            </div>
          </div>
        ))}
      </div>

      <DataTable
        caption="Maintenance & Breakdown History"
        columns={maintCols}
        rows={maintenanceLogs}
        loading={loading}
        searchPlaceholder="Search machine, service type, or description..."
        searchKeys={['machine_label', 'maintenance_type', 'description']}
      />

      {/* Add Machine Modal */}
      <Modal open={showAddMachine} onClose={() => setShowAddMachine(false)} title="Add Plant Machinery" maxWidth="max-w-md">
        <form onSubmit={handleAddMachine} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="m-code" className="block text-sm font-medium text-slate-700 mb-1">Code *</label>
              <input id="m-code" required placeholder="MCH-04" value={machForm.machine_code} onChange={(e) => setMachForm({ ...machForm, machine_code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
            <div>
              <label htmlFor="m-type" className="block text-sm font-medium text-slate-700 mb-1">Type *</label>
              <select id="m-type" value={machForm.machine_type} onChange={(e) => setMachForm({ ...machForm, machine_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="Primary Crusher">Primary Crusher</option>
                <option value="Secondary Cone">Secondary Cone</option>
                <option value="VSI Crusher">VSI Crusher</option>
                <option value="Vibrating Screen">Vibrating Screen</option>
                <option value="Wheel Loader">Wheel Loader</option>
                <option value="Excavator">Excavator</option>
                <option value="DG Set">DG Set</option>
                <option value="Weighbridge">Weighbridge</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="m-name" className="block text-sm font-medium text-slate-700 mb-1">Machine Name *</label>
            <input id="m-name" required value={machForm.name} onChange={(e) => setMachForm({ ...machForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="m-mod" className="block text-sm font-medium text-slate-700 mb-1">Model</label>
              <input id="m-mod" value={machForm.model} onChange={(e) => setMachForm({ ...machForm, model: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="m-svc" className="block text-sm font-medium text-slate-700 mb-1">Next Service</label>
              <input id="m-svc" type="date" value={machForm.next_service_date} onChange={(e) => setMachForm({ ...machForm, next_service_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddMachine(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Machine</button>
          </div>
        </form>
      </Modal>

      {/* Log Service / Breakdown Modal */}
      <Modal open={showAddService} onClose={() => setShowAddService(false)} title="Log Maintenance / Breakdown" maxWidth="max-w-md">
        <form onSubmit={handleAddMaintenance} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sv-date" className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
              <input id="sv-date" type="date" required value={srvForm.service_date} onChange={(e) => setSrvForm({ ...srvForm, service_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="sv-type" className="block text-sm font-medium text-slate-700 mb-1">Type *</label>
              <select id="sv-type" value={srvForm.maintenance_type} onChange={(e) => setSrvForm({ ...srvForm, maintenance_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="scheduled">Scheduled Service</option>
                <option value="breakdown">Breakdown</option>
                <option value="repair">Repair</option>
                <option value="inspection">Inspection</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="sv-mach" className="block text-sm font-medium text-slate-700 mb-1">Machine *</label>
            <select id="sv-mach" required value={srvForm.machinery_id} onChange={(e) => setSrvForm({ ...srvForm, machinery_id: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="sv-desc" className="block text-sm font-medium text-slate-700 mb-1">Work Description *</label>
            <textarea id="sv-desc" rows={2} required value={srvForm.description} onChange={(e) => setSrvForm({ ...srvForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sv-cost" className="block text-sm font-medium text-slate-700 mb-1">Service Cost ({currency})</label>
              <input id="sv-cost" type="number" min="0" step="0.01" value={srvForm.cost} onChange={(e) => setSrvForm({ ...srvForm, cost: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="sv-down" className="block text-sm font-medium text-slate-700 mb-1">Downtime (Hrs)</label>
              <input id="sv-down" type="number" min="0" step="0.5" value={srvForm.downtime_hours} onChange={(e) => setSrvForm({ ...srvForm, downtime_hours: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div>
            <label htmlFor="sv-next" className="block text-sm font-medium text-slate-700 mb-1">Update Next Service Date</label>
            <input id="sv-next" type="date" value={srvForm.next_service_date} onChange={(e) => setSrvForm({ ...srvForm, next_service_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddService(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Log</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
