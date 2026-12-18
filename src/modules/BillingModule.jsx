import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Download, Eye, FileSpreadsheet, IndianRupee } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatCard, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import { formatCurrency, formatDate, formatTonnes, todayISO } from '../utils/calculations';
import { exportReportExcel, generateInvoicePDF } from '../utils/exportUtils';

export default function BillingModule() {
  const { settings } = useAuth();
  const { notify } = useToast();

  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [paymentModalInv, setPaymentModalInv] = useState(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    payment_date: todayISO(),
    payment_mode: 'Cash',
    reference_no: '',
    notes: '',
  });
  const [submittingPay, setSubmittingPay] = useState(false);

  const currency = settings?.currency_symbol || '₹';

  const loadInvoices = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('invoices')
        .select('*, customer:customers(*), product:products(*), weighment:weighment_records(weighment_number, empty_weight_kg, loaded_weight_kg)')
        .order('invoice_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) throw error;
      setInvoices(
        (data || []).map((inv) => ({
          ...inv,
          customer_name: inv.customer?.name || '',
          product_name: inv.product?.name || '',
          empty_weight_kg: inv.weighment?.empty_weight_kg,
          loaded_weight_kg: inv.weighment?.loaded_weight_kg,
          weighment_number: inv.weighment?.weighment_number,
        }))
      );
    } catch (err) {
      notify(err.message || 'Failed to load invoices.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  const filteredInvoices = useMemo(() => {
    if (statusFilter === 'all') return invoices;
    return invoices.filter((i) => i.payment_status === statusFilter);
  }, [invoices, statusFilter]);

  const summary = useMemo(() => {
    return invoices.reduce(
      (acc, inv) => {
        acc.total += Number(inv.final_amount || 0);
        acc.paid += Number(inv.paid_amount || 0);
        acc.pending += Number(inv.balance_amount || 0);
        return acc;
      },
      { total: 0, paid: 0, pending: 0 }
    );
  }, [invoices]);

  const openPaymentModal = (inv) => {
    setPaymentModalInv(inv);
    setPayForm({
      amount: String(inv.balance_amount),
      payment_date: todayISO(),
      payment_mode: 'Cash',
      reference_no: '',
      notes: `Settlement for ${inv.invoice_number}`,
    });
  };

  const handleCollectPayment = async (e) => {
    e.preventDefault();
    if (!paymentModalInv) return;

    const amt = Number(payForm.amount);
    if (!amt || amt <= 0 || amt > Number(paymentModalInv.balance_amount)) {
      notify(`Payment must be between ₹1 and ${formatCurrency(paymentModalInv.balance_amount, currency)}.`, 'error');
      return;
    }

    setSubmittingPay(true);
    try {
      const { error } = await supabase.rpc('record_customer_payment', {
        p_customer_id: paymentModalInv.customer_id,
        p_amount: amt,
        p_payment_date: payForm.payment_date,
        p_invoice_id: paymentModalInv.id,
        p_payment_mode: payForm.payment_mode,
        p_reference_no: payForm.reference_no.trim() || null,
        p_notes: payForm.notes.trim() || null,
      });

      if (error) throw error;
      notify(`Payment of ${formatCurrency(amt, currency)} recorded for ${paymentModalInv.invoice_number}.`, 'success');
      setPaymentModalInv(null);
      await loadInvoices();
    } catch (err) {
      notify(err.message || 'Failed to record payment.', 'error');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleExportExcel = () => {
    exportReportExcel({
      sheetName: 'Invoices',
      filename: `invoices_${todayISO()}.xlsx`,
      columns: [
        { header: 'Invoice No', key: 'invoice_number' },
        { header: 'Date', key: 'invoice_date' },
        { header: 'Customer', key: 'customer_name' },
        { header: 'Truck', key: 'truck_number' },
        { header: 'Product', key: 'product_name' },
        { header: 'Net Tonnes', key: 'net_weight_tonnes' },
        { header: 'Rate/Tonne', key: 'rate_per_tonne' },
        { header: 'Original Amt', key: 'original_amount' },
        { header: 'Rounding Adj', key: 'rounding_adjustment' },
        { header: 'Final Amt', key: 'final_amount' },
        { header: 'Paid Amt', key: 'paid_amount' },
        { header: 'Balance', key: 'balance_amount' },
        { header: 'Status', key: 'payment_status' },
      ],
      rows: filteredInvoices,
    });
  };

  const columns = [
    {
      key: 'invoice_number',
      header: 'Invoice No.',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 font-mono-num">{r.invoice_number}</p>
          <p className="text-xs text-slate-500">{formatDate(r.invoice_date)}</p>
        </div>
      ),
    },
    {
      key: 'customer_name',
      header: 'Customer & Truck',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.customer_name}</p>
          <p className="text-xs text-slate-500">{r.truck_number}</p>
        </div>
      ),
    },
    {
      key: 'product_name',
      header: 'Product & Rate',
      render: (r) => (
        <div>
          <p className="font-medium text-blue-800">{r.product_name}</p>
          <p className="text-xs text-slate-500 font-mono-num">{formatCurrency(r.rate_per_tonne, currency)}/t (Snapshot)</p>
        </div>
      ),
    },
    {
      key: 'net_weight_tonnes',
      header: 'Net Tonnes',
      align: 'right',
      render: (r) => formatTonnes(r.net_weight_tonnes),
    },
    {
      key: 'final_amount',
      header: 'Final Total',
      align: 'right',
      render: (r) => (
        <div>
          <p className="font-bold text-slate-900">{formatCurrency(r.final_amount, currency)}</p>
          <p className="text-[11px] text-slate-500">
            Adj: {Number(r.rounding_adjustment) >= 0 ? '+' : ''}{Number(r.rounding_adjustment).toFixed(2)} (₹{r.rounding_rule})
          </p>
        </div>
      ),
    },
    {
      key: 'balance_amount',
      header: 'Paid / Balance',
      align: 'right',
      render: (r) => (
        <div>
          <p className="text-xs text-emerald-700">Paid: {formatCurrency(r.paid_amount, currency)}</p>
          <p className={`text-xs font-semibold ${Number(r.balance_amount) > 0 ? 'text-red-700' : 'text-slate-500'}`}>
            Due: {formatCurrency(r.balance_amount, currency)}
          </p>
        </div>
      ),
    },
    {
      key: 'payment_status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.payment_status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedInvoice(r)}
            title="View Invoice Breakdown"
            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <Eye className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => generateInvoicePDF(r, settings, r.customer, r.product)}
            title="Download PDF Invoice"
            className="p-1.5 rounded-lg border border-slate-200 text-blue-700 hover:bg-blue-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>
          {Number(r.balance_amount) > 0 && (
            <button
              type="button"
              onClick={() => openPaymentModal(r)}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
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
        title="Billing & Invoices"
        description="Immutable invoice ledger preserving historical product rates, rounding adjustments, and payment collections."
        actions={
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            Export Excel
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Total Invoiced" value={formatCurrency(summary.total, currency)} subtitle={`${invoices.length} invoices`} icon={IndianRupee} tone="blue" />
        <StatCard title="Total Collected" value={formatCurrency(summary.paid, currency)} icon={CreditCard} tone="emerald" />
        <StatCard title="Pending Receivables" value={formatCurrency(summary.pending, currency)} icon={CreditCard} tone="red" />
      </div>

      <DataTable
        caption="Invoices Ledger"
        columns={columns}
        rows={filteredInvoices}
        loading={loading}
        searchPlaceholder="Search invoice number, customer, truck..."
        searchKeys={['invoice_number', 'customer_name', 'truck_number', 'product_name']}
        filterSlot={
          <div className="flex items-center gap-1.5">
            {['all', 'paid', 'partial', 'pending'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-blue-700 text-white'
                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        }
      />

      {/* Invoice Details Modal */}
      <Modal
        open={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={`Invoice ${selectedInvoice?.invoice_number || ''}`}
        subtitle={`Issued on ${formatDate(selectedInvoice?.invoice_date)}`}
      >
        {selectedInvoice && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Customer</p>
                <p className="font-semibold text-slate-900">{selectedInvoice.customer_name}</p>
                <p className="text-xs text-slate-600">{selectedInvoice.customer?.phone}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Truck &amp; Weighment</p>
                <p className="font-semibold text-slate-900">{selectedInvoice.truck_number}</p>
                <p className="text-xs text-slate-600">Driver: {selectedInvoice.driver_name || '—'}</p>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
              <div className="flex justify-between p-3">
                <span className="text-slate-600">Material &amp; Historical Rate</span>
                <span className="font-semibold font-mono-num">
                  {selectedInvoice.product_name} @ {formatCurrency(selectedInvoice.rate_per_tonne, currency)}/t
                </span>
              </div>
              <div className="flex justify-between p-3">
                <span className="text-slate-600">Net Weight</span>
                <span className="font-semibold font-mono-num">
                  {formatTonnes(selectedInvoice.net_weight_tonnes)} ({selectedInvoice.net_weight_kg} kg)
                </span>
              </div>
              <div className="flex justify-between p-3">
                <span className="text-slate-600">Original Amount</span>
                <span className="font-mono-num">{formatCurrency(selectedInvoice.original_amount, currency)}</span>
              </div>
              <div className="flex justify-between p-3">
                <span className="text-slate-600">Rounding Adjustment (Nearest {currency}{selectedInvoice.rounding_rule})</span>
                <span className="font-mono-num">
                  {Number(selectedInvoice.rounding_adjustment) >= 0 ? '+' : ''}
                  {Number(selectedInvoice.rounding_adjustment).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between p-3 bg-blue-50 font-bold text-blue-900">
                <span>Final Invoice Total</span>
                <span className="font-mono-num">{formatCurrency(selectedInvoice.final_amount, currency)}</span>
              </div>
              <div className="flex justify-between p-3">
                <span className="text-slate-600">Paid / Balance Due</span>
                <span className="font-mono-num">
                  {formatCurrency(selectedInvoice.paid_amount, currency)} /{' '}
                  <strong className="text-red-700">{formatCurrency(selectedInvoice.balance_amount, currency)}</strong>
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => generateInvoicePDF(selectedInvoice, settings, selectedInvoice.customer, selectedInvoice.product)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Download PDF
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Collect Payment Modal */}
      <Modal
        open={Boolean(paymentModalInv)}
        onClose={() => setPaymentModalInv(null)}
        title={`Collect Payment — ${paymentModalInv?.invoice_number || ''}`}
        subtitle={`Pending Balance: ${formatCurrency(paymentModalInv?.balance_amount, currency)}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCollectPayment} className="space-y-4">
          <div>
            <label htmlFor="cp-amt" className="block text-sm font-medium text-slate-700 mb-1">
              Receipt Amount ({currency}) <span className="text-red-600">*</span>
            </label>
            <input
              id="cp-amt"
              type="number"
              step="0.01"
              min="1"
              max={paymentModalInv?.balance_amount}
              required
              autoFocus
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cp-date" className="block text-sm font-medium text-slate-700 mb-1">
                Payment Date
              </label>
              <input
                id="cp-date"
                type="date"
                required
                value={payForm.payment_date}
                onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="cp-mode" className="block text-sm font-medium text-slate-700 mb-1">
                Mode
              </label>
              <select
                id="cp-mode"
                value={payForm.payment_mode}
                onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="RTGS/NEFT">RTGS/NEFT</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="cp-ref" className="block text-sm font-medium text-slate-700 mb-1">
              Reference / UTR No.
            </label>
            <input
              id="cp-ref"
              value={payForm.reference_no}
              onChange={(e) => setPayForm({ ...payForm, reference_no: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentModalInv(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingPay}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              {submittingPay ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
