pimport React, { useCallback, useEffect, useState } from 'react';
import { History, Shield, UserCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import { ROLE_LABELS, ROLES } from '../utils/calculations';

export default function UsersModule() {
  const { profile } = useAuth();
  const { notify, confirm } = useToast();

  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [tab, setTab] = useState('users'); // 'users' | 'audit'
  const [loading, setLoading] = useState(true);

  const loadUsersAndLogs = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [uRes, aRes] = await Promise.all([
        supabase.from('users').select('*').order('created_at', { ascending: true }),
        supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(200),
      ]);
      if (uRes.error) throw uRes.error;
      setUsers(uRes.data || []);
      if (!aRes.error) setAuditLogs(aRes.data || []);
    } catch (err) {
      notify(err.message || 'Failed to load user records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadUsersAndLogs();
  }, [loadUsersAndLogs]);

  const handleRoleChange = async (userRow, newRole) => {
    if (userRow.id === profile?.id && newRole !== ROLES.ADMIN) {
      notify('You cannot demote your own active Admin account.', 'error');
      return;
    }

    const ok = await confirm({
      title: 'Change User Role',
      message: `Assign role "${ROLE_LABELS[newRole]}" to ${userRow.full_name} (${userRow.email})?`,
      confirmLabel: 'Update Role',
    });
    if (!ok) return;

    try {
      const { error } = await supabase
        .from('users')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('id', userRow.id);
      if (error) throw error;

      notify(`Updated ${userRow.full_name}'s role to ${ROLE_LABELS[newRole]}.`, 'success');
      await loadUsersAndLogs();
    } catch (err) {
      notify(err.message || 'Failed to update role.', 'error');
    }
  };

  const handleToggleActive = async (userRow) => {
    if (userRow.id === profile?.id) {
      notify('You cannot deactivate your own active session.', 'error');
      return;
    }

    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: !userRow.is_active, updated_at: new Date().toISOString() })
        .eq('id', userRow.id);
      if (error) throw error;
      notify(`User ${userRow.is_active ? 'deactivated' : 'activated'}.`, 'success');
      await loadUsersAndLogs();
    } catch (err) {
      notify(err.message || 'Failed to update user status.', 'error');
    }
  };

  const userCols = [
    {
      key: 'full_name',
      header: 'User',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900">{r.full_name}</p>
          <p className="text-xs text-slate-500">{r.email}</p>
        </div>
      ),
    },
    { key: 'phone', header: 'Phone', render: (r) => r.phone || '—' },
    {
      key: 'role',
      header: 'Assigned Role',
      render: (r) => (
        <select
          aria-label={`Role for ${r.full_name}`}
          value={r.role}
          onChange={(e) => handleRoleChange(r, e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-medium"
        >
          {Object.entries(ROLE_LABELS).map(([val, lbl]) => (
            <option key={val} value={val}>{lbl}</option>
          ))}
        </select>
      ),
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (r) => <StatusBadge status={r.is_active ? 'operational' : 'cancelled'} label={r.is_active ? 'Active' : 'Disabled'} />,
    },
    {
      key: 'actions',
      header: 'Access',
      render: (r) => (
        <button
          type="button"
          onClick={() => handleToggleActive(r)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium hover:bg-slate-100 cursor-pointer"
        >
          {r.is_active ? 'Disable' : 'Enable'}
        </button>
      ),
    },
  ];

  const auditCols = [
    { key: 'created_at', header: 'Timestamp', render: (r) => new Date(r.created_at).toLocaleString('en-IN') },
    { key: 'performed_by_email', header: 'Actor', render: (r) => r.performed_by_email || 'System' },
    { key: 'table_name', header: 'Table', render: (r) => <span className="font-mono text-xs font-semibold">{r.table_name}</span> },
    { key: 'action', header: 'Action', render: (r) => <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-xs font-semibold">{r.action}</span> },
    {
      key: 'new_data',
      header: 'Payload Summary',
      render: (r) => <span className="text-xs font-mono text-slate-600 max-w-md truncate block">{JSON.stringify(r.new_data || r.old_data || {})}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management & Audit Trail"
        description="Assign Admin, Accountant, Supervisor, and Weighbridge Operator roles and review immutable financial audit logs."
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Registered Users" value={String(users.length)} icon={UserCheck} tone="blue" />
        <StatCard title="Active Accounts" value={String(users.filter((u) => u.is_active).length)} icon={Shield} tone="emerald" />
        <StatCard title="Audit Log Events" value={String(auditLogs.length)} icon={History} tone="slate" />
      </div>

      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
        <strong>Adding New Users:</strong> Staff members can register via the Login screen (<em>Register User</em>) or be invited from your Supabase Auth dashboard. New accounts default to <strong>Weighbridge Operator</strong> until an Admin promotes them here.
      </div>

      <div className="inline-flex rounded-lg border border-slate-300 bg-white p-1">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${tab === 'users' ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          Staff &amp; Roles
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${tab === 'audit' ? 'bg-blue-700 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          Immutable Audit Logs
        </button>
      </div>

      {tab === 'users' ? (
        <DataTable caption="ERP Users" columns={userCols} rows={users} loading={loading} searchPlaceholder="Search user name, email, role..." searchKeys={['full_name', 'email', 'role']} />
      ) : (
        <DataTable caption="Audit Logs" columns={auditCols} rows={auditLogs} loading={loading} searchPlaceholder="Search table, actor, action..." searchKeys={['table_name', 'performed_by_email', 'action']} />
      )}
    </div>
  );
}
