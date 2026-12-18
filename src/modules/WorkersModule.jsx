import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck, HardHat, IndianRupee, Plus, Wallet } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { currentMonthISO, formatCurrency, formatDate, todayISO } from '../utils/calculations';

export default function WorkersModule() {
  const { settings, profile } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState('directory'); // 'directory' | 'attendance' | 'salaries'
  const [workers, setWorkers] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [loading, setLoading] = useState(true);

  const [attDate, setAttDate] = useState(todayISO());
  const [salaryMonth, setSalaryMonth] = useState(currentMonthISO());

  const [showAddWorker, setShowAddWorker] = useState(false);
  const [workerForm, setWorkerForm] = useState({
    worker_code: '',
    full_name: '',
    designation: 'Crusher Operator',
    phone: '',
    salary_type: 'monthly',
    base_salary: '',
    join_date: todayISO(),
  });

  const [advModalWorker, setAdvModalWorker] = useState(null);
  const [advForm, setAdvForm] = useState({ amount: '', advance_date: todayISO(), reason: '', payment_mode: 'Cash' });

  const [salModalWorker, setSalModalWorker] = useState(null);
  const [salForm, setSalForm] = useState({ days_worked: '26', overtime_amount: '0', advance_deducted: '0', payment_mode: 'Cash', notes: '' });

  const currency = settings?.currency_symbol || '₹';

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [wRes, aRes, sRes] = await Promise.all([
        supabase.from('workers').select('*').order('worker_code'),
        supabase.from('attendance').select('*, worker:workers(full_name, worker_code, designation)').eq('attendance_date', attDate),
        supabase.from('salaries').select('*, worker:workers(full_name, worker_code, designation)').order('salary_month', { ascending: false }),
      ]);
      if (wRes.error) throw wRes.error;
      if (aRes.error) throw aRes.error;
      if (sRes.error) throw sRes.error;

      setWorkers(wRes.data || []);
      setAttendance(aRes.data || []);
      setSalaries((sRes.data || []).map((s) => ({ ...s, worker_name: s.worker?.full_name || '—', worker_code: s.worker?.worker_code || '' })));
    } catch (err) {
      notify(err.message || 'Failed to load workers data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [attDate, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddWorker = async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('workers').insert({
        worker_code: workerForm.worker_code.trim().toUpperCase(),
        full_name: workerForm.full_name.trim(),
        designation: workerForm.designation.trim(),
        phone: workerForm.phone.trim(),
        salary_type: workerForm.salary_type,
        base_salary: Number(workerForm.base_salary),
        join_date: workerForm.join_date,
      });
      if (error) throw error;

      notify('Worker registered.', 'success');
      setShowAddWorker(false);
      setWorkerForm({ worker_code: '', full_name: '', designation: 'Crusher Operator', phone: '', salary_type: 'monthly', base_salary: '', join_date: todayISO() });
      await loadData();
    } catch (err) {
      notify(err.message || 'Failed to register worker.', 'error');
    }
  };

  const handleMarkAttendance = async (workerId, status) => {
    try {
      const { error } = await supabase.from('attendance').upsert(
        {
          attendance_date: attDate,
          worker_id: workerId,
          status,
          marked_by: profile?.id,
        },
        { onConflict: 'attendance_date,worker_id' }
      );
      if (error) throw error;
      notify(`Marked ${status.replace('_', ' ')} for ${attDate}.`, 'success', 2000);
      await loadData();
    } catch (err) {
      notify(err.message || 'Failed to mark attendance.', 'error');
    }
  };

  const handleIssueAdvance = async (e) => {
    e.preventDefault();
    if (!advModalWorker) return;
    const amt = Number(advForm.amount);
    try {
      const { error: advErr } = await supabase.from('worker_advances').insert({
        advance_date: advForm.advance_date,
        worker_id: advModalWorker.id,
        amount: amt,
        reason: advForm.reason.trim() || 'Salary advance',
        payment_mode: advForm.payment_mode,
        created_by: profile?.id,
      });
      if (advErr) throw advErr;

      const { error: updErr } = await supabase
        .from('workers')
        .update({ advance_balance: Number(advModalWorker.advance_balance || 0) + amt })
        .eq('id', advModalWorker.id);
      if (updErr) throw updErr;

      notify(`Advance of ${formatCurrency(amt, currency)} issued to ${advModalWorker.full_name}.`, 'success');
      setAdvModalWorker(null);
      await loadData();
    } catch (err) {
      notify(err.message || 'Failed to issue advance.', 'error');
    }
  };

  const openSalaryModal = (worker) => {
    setSalModalWorker(worker);
    setSalForm({
      days_worked: worker.salary_type === 'monthly' ? '26' : '24',
      overtime_amount: '0',
      advance_deducted: String(Math.min(Number(worker.advance_balance || 0), Number(worker.base_salary || 0))),
      payment_mode: 'Cash',
      notes: '',
    });
  };

  const handlePaySalary = async (e) => {
    e.preventDefault();
    if (!salModalWorker) return;

    const days = Number(salForm.days_worked || 0);
    const baseAmt =
      salModalWorker.salary_type === 'monthly'
        ? Math.round((Number(salModalWorker.base_salary) / 26) * days)
        : Math.round(Number(salModalWorker.base_salary) * days);
    const otAmt = Number(salForm.overtime_amount || 0);
    const advDed = Number(salForm.advance_deducted || 0);
    const netPay = Math.max(baseAmt + otAmt - advDed, 0);

    try {
      const { error: salErr } = await supabase.from('salaries').insert({
        salary_month: salaryMonth,
        worker_id: salModalWorker.id,
        days_worked: days,
        base_amount: baseAmt,
        overtime_amount: otAmt,
        advance_deducted: advDed,
        net_payable: netPay,
        paid_amount: netPay,
        payment_status: 'paid',
        payment_date: todayISO(),
        payment_mode: salForm.payment_mode,
        notes: salForm.notes.trim() || null,
        created_by: profile?.id,
      });
      if (salErr) throw salErr;

      if (advDed > 0) {
        await supabase
          .from('workers')
          .update({ advance_balance: Math.max(Number(salModalWorker.advance_balance || 0) - advDed, 0) })
          .eq('id', salModalWorker.id);
      }

      if (netPay > 0) {
        await supabase.from('expenses').insert({
          expense_date: todayISO(),
          category: 'salary',
          description: `Salary ${salaryMonth} — ${salModalWorker.full_name} (${salModalWorker.worker_code})`,
          amount: netPay,
          payment_mode: salForm.payment_mode,
          is_paid: true,
          created_by: profile?.id,
        });
      }

      notify(`Salary paid (${formatCurrency(netPay, currency)}) for ${salModalWorker.full_name}.`, 'success');
      setSalModalWorker(null);
      await loadData();
    } catch (err) {
      notify(err.message || 'Failed to process salary.', 'error');
    }
  };

  const attendanceMap = {};
  attendance.forEach((a) => {
    attendanceMap[a.worker_id] = a;
  });

  const totalAdvances = workers.reduce((s, w) => s + Number(w.advance_balance || 0), 0);

  const workerCols = [
    {
      key: 'full_name',
      header: 'Worker',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">{r.worker_code} • {r.designation}</p>
        </div>
      ),
    },
    { key: 'phone', header: 'Phone' },
    {
      key: 'base_salary',
      header: 'Wage / Salary',
      align: 'right',
      render: (r) => (
        <div>
          <p className="font-semibold">{formatCurrency(r.base_salary, currency)}</p>
          <p className="text-xs text-slate-500 capitalize">{r.salary_type}</p>
        </div>
      ),
    },
    {
      key: 'advance_balance',
      header: 'Advance Balance',
      align: 'right',
      render: (r) => (
        <span className={`font-semibold ${Number(r.advance_balance) > 0 ? 'text-amber-700' : 'text-slate-500'}`}>
          {formatCurrency(r.advance_balance, currency)}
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
              setAdvModalWorker(r);
              setAdvForm({ amount: '', advance_date: todayISO(), reason: '', payment_mode: 'Cash' });
            }}
            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100 cursor-pointer"
          >
            Advance
          </button>
          <button
            type="button"
            onClick={() => openSalaryModal(r)}
            className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer"
          >
            Pay Salary
          </button>
        </div>
      ),
    },
  ];

  const salaryCols = [
    { key: 'salary_month', header: 'Month' },
    { key: 'worker_name', header: 'Worker', render: (r) => `${r.worker_code} — ${r.worker_name}` },
    { key: 'days_worked', header: 'Days', align: 'right' },
    { key: 'base_amount', header: 'Earned', align: 'right', render: (r) => formatCurrency(r.base_amount, currency) },
    { key: 'advance_deducted', header: 'Adv. Deducted', align: 'right', render: (r) => formatCurrency(r.advance_deducted, currency) },
    { key: 'net_payable', header: 'Net Paid', align: 'right', render: (r) => <span className="font-bold text-emerald-700">{formatCurrency(r.paid_amount, currency)}</span> },
    { key: 'payment_date', header: 'Paid On', render: (r) => formatDate(r.payment_date) },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Workers, Attendance & Payroll"
        description="Manage plant operators, drivers, daily attendance, leave, salary advances, and monthly payroll."
        actions={
          <button
            type="button"
            onClick={() => setShowAddWorker(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Register Worker
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Workers" value={String(workers.filter((w) => w.is_active).length)} icon={HardHat} tone="blue" />
        <StatCard title={`Present on ${formatDate(attDate)}`} value={String(attendance.filter((a) => a.status === 'present').length)} icon={CalendarCheck} tone="emerald" />
        <StatCard title="Outstanding Worker Advances" value={formatCurrency(totalAdvances, currency)} icon={Wallet} tone="amber" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
          {[
            { id: 'directory', label: 'Workers Directory' },
            { id: 'attendance', label: 'Daily Attendance' },
            { id: 'salaries', label: 'Salary Payments' },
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

        {tab === 'attendance' && (
          <div className="flex items-center gap-2">
            <label htmlFor="att-date" className="text-xs font-semibold text-slate-600">Attendance Date:</label>
            <input
              id="att-date"
              type="date"
              value={attDate}
              onChange={(e) => setAttDate(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
        )}
      </div>

      {tab === 'directory' && (
        <DataTable
          caption="Workers Directory"
          columns={workerCols}
          rows={workers}
          loading={loading}
          searchPlaceholder="Search worker name, code, designation..."
          searchKeys={['full_name', 'worker_code', 'designation', 'phone']}
        />
      )}

      {tab === 'attendance' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Worker</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Current Status</th>
                  <th className="px-4 py-3">Mark Attendance ({formatDate(attDate)})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workers.map((w) => {
                  const rec = attendanceMap[w.id];
                  return (
                    <tr key={w.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{w.worker_code} — {w.full_name}</td>
                      <td className="px-4 py-3 text-slate-600">{w.designation}</td>
                      <td className="px-4 py-3">{rec ? <StatusBadge status={rec.status} /> : <span className="text-xs text-slate-400">Not marked</span>}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { id: 'present', label: 'Present' },
                            { id: 'half_day', label: 'Half Day' },
                            { id: 'leave', label: 'Leave' },
                            { id: 'absent', label: 'Absent' },
                          ].map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => handleMarkAttendance(w.id, st.id)}
                              className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                                rec?.status === st.id
                                  ? 'bg-blue-700 text-white border-blue-700'
                                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              {st.label}
                            </button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'salaries' && (
        <DataTable
          caption="Salary Disbursement History"
          columns={salaryCols}
          rows={salaries}
          loading={loading}
          searchPlaceholder="Search month or worker..."
          searchKeys={['salary_month', 'worker_name', 'worker_code']}
        />
      )}

      {/* Register Worker Modal */}
      <Modal open={showAddWorker} onClose={() => setShowAddWorker(false)} title="Register Worker" maxWidth="max-w-lg">
        <form onSubmit={handleAddWorker} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="w-code" className="block text-sm font-medium text-slate-700 mb-1">Worker Code *</label>
              <input id="w-code" required placeholder="EMP-04" value={workerForm.worker_code} onChange={(e) => setWorkerForm({ ...workerForm, worker_code: e.target.value.toUpperCase() })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase" />
            </div>
            <div>
              <label htmlFor="w-name" className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
              <input id="w-name" required value={workerForm.full_name} onChange={(e) => setWorkerForm({ ...workerForm, full_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="w-desig" className="block text-sm font-medium text-slate-700 mb-1">Designation *</label>
              <input id="w-desig" required value={workerForm.designation} onChange={(e) => setWorkerForm({ ...workerForm, designation: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="w-phone" className="block text-sm font-medium text-slate-700 mb-1">Phone *</label>
              <input id="w-phone" type="tel" required value={workerForm.phone} onChange={(e) => setWorkerForm({ ...workerForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="w-type" className="block text-sm font-medium text-slate-700 mb-1">Salary Type *</label>
              <select id="w-type" value={workerForm.salary_type} onChange={(e) => setWorkerForm({ ...workerForm, salary_type: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
                <option value="monthly">Monthly</option>
                <option value="daily">Daily Wage</option>
              </select>
            </div>
            <div>
              <label htmlFor="w-sal" className="block text-sm font-medium text-slate-700 mb-1">Base Rate ({currency}) *</label>
              <input id="w-sal" type="number" min="1" required value={workerForm.base_salary} onChange={(e) => setWorkerForm({ ...workerForm, base_salary: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="w-join" className="block text-sm font-medium text-slate-700 mb-1">Join Date</label>
              <input id="w-join" type="date" value={workerForm.join_date} onChange={(e) => setWorkerForm({ ...workerForm, join_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddWorker(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Save Worker</button>
          </div>
        </form>
      </Modal>

      {/* Advance Modal */}
      <Modal
        open={Boolean(advModalWorker)}
        onClose={() => setAdvModalWorker(null)}
        title={`Issue Advance — ${advModalWorker?.full_name || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleIssueAdvance} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adv-date" className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
              <input id="adv-date" type="date" required value={advForm.advance_date} onChange={(e) => setAdvForm({ ...advForm, advance_date: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="adv-amt" className="block text-sm font-medium text-slate-700 mb-1">Amount ({currency}) *</label>
              <input id="adv-amt" type="number" min="1" required value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div>
            <label htmlFor="adv-reason" className="block text-sm font-medium text-slate-700 mb-1">Reason</label>
            <input id="adv-reason" value={advForm.reason} onChange={(e) => setAdvForm({ ...advForm, reason: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdvModalWorker(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer">Issue Advance</button>
          </div>
        </form>
      </Modal>

      {/* Pay Salary Modal */}
      <Modal
        open={Boolean(salModalWorker)}
        onClose={() => setSalModalWorker(null)}
        title={`Process Salary — ${salModalWorker?.full_name || ''}`}
        subtitle={`Base: ${formatCurrency(salModalWorker?.base_salary, currency)} (${salModalWorker?.salary_type}) | Pending Advance: ${formatCurrency(salModalWorker?.advance_balance, currency)}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handlePaySalary} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sal-month" className="block text-sm font-medium text-slate-700 mb-1">Salary Month *</label>
              <input id="sal-month" type="month" required value={salaryMonth} onChange={(e) => setSalaryMonth(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm" />
            </div>
            <div>
              <label htmlFor="sal-days" className="block text-sm font-medium text-slate-700 mb-1">Days Worked *</label>
              <input id="sal-days" type="number" step="0.5" min="0" required value={salForm.days_worked} onChange={(e) => setSalForm({ ...salForm, days_worked: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sal-ot" className="block text-sm font-medium text-slate-700 mb-1">Overtime ({currency})</label>
              <input id="sal-ot" type="number" min="0" value={salForm.overtime_amount} onChange={(e) => setSalForm({ ...salForm, overtime_amount: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
            <div>
              <label htmlFor="sal-adv" className="block text-sm font-medium text-slate-700 mb-1">Advance Deducted ({currency})</label>
              <input id="sal-adv" type="number" min="0" max={salModalWorker?.advance_balance || 0} value={salForm.advance_deducted} onChange={(e) => setSalForm({ ...salForm, advance_deducted: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num" />
            </div>
          </div>
          <div>
            <label htmlFor="sal-mode" className="block text-sm font-medium text-slate-700 mb-1">Payment Mode</label>
            <select id="sal-mode" value={salForm.payment_mode} onChange={(e) => setSalForm({ ...salForm, payment_mode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white">
              <option value="Cash">Cash</option>
              <option value="Bank Transfer">Bank Transfer</option>
              <option value="UPI">UPI</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSalModalWorker(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">
              <IndianRupee className="w-4 h-4" />
              Pay &amp; Post Expense
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
