import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Filter } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import { currentMonthISO, formatCurrency, formatDate, todayISO } from '../utils/calculations';
import { exportReportExcel, exportReportPDF } from '../utils/exportUtils';

const REPORT_TYPES = [
  { id: 'sales', label: 'Sales & Invoices Report' },
  { id: 'production', label: 'Production Report' },
  { id: 'stock', label: 'Stock Summary Report' },
  { id: 'trucks', label: 'Trucks & Weighbridge Report' },
  { id: 'customers', label: 'Customers Outstanding Report' },
  { id: 'expenses', label: 'Expenses Report' },
  { id: 'credit', label: 'Credit (Customer Receipts) Report' },
  { id: 'debit', label: 'Debit (Expenses & Supplier Pay) Report' },
  { id: 'workers', label: 'Workers & Salaries Report' },
];

export default function ReportsModule() {
  const { settings } = useAuth();
  const { notify } = useToast();

  const [reportType, setReportType] = useState('sales');
  const [period, setPeriod] = useState('monthly'); // 'daily' | 'monthly' | 'yearly' | 'custom'
  const [fromDate, setFromDate] = useState(`${currentMonthISO()}-01`);
  const [toDate, setToDate] = useState(todayISO());
  const [columns, setColumns] = useState([]);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  const currency = settings?.currency_symbol || '₹';

  const applyPeriodPreset = (p) => {
    setPeriod(p);
    const today = todayISO();
    if (p === 'daily') {
      setFromDate(today);
      setToDate(today);
    } else if (p === 'monthly') {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    } else if (p === 'yearly') {
      setFromDate(`${today.slice(0, 4)}-01-01`);
      setToDate(today);
    }
  };

  const runReport = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      let cols = [];
      let dataRows = [];

      if (reportType === 'sales') {
        const { data, error } = await supabase
          .from('invoices')
          .select('*, customer:customers(name), product:products(name)')
          .gte('invoice_date', fromDate)
          .lte('invoice_date', toDate)
          .order('invoice_date', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Invoice #', key: 'invoice_number' },
          { header: 'Date', key: 'date_fmt' },
          { header: 'Customer', key: 'customer_name' },
          { header: 'Truck', key: 'truck_number' },
          { header: 'Product', key: 'product_name' },
          { header: 'Tonnes', key: 'tonnes', align: 'right' },
          { header: 'Rate', key: 'rate', align: 'right' },
          { header: 'Final Total', key: 'total', align: 'right' },
          { header: 'Paid', key: 'paid', align: 'right' },
          { header: 'Balance', key: 'balance', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          invoice_number: r.invoice_number,
          date_fmt: formatDate(r.invoice_date),
          customer_name: r.customer?.name || '—',
          truck_number: r.truck_number,
          product_name: r.product?.name || '—',
          tonnes: Number(r.net_weight_tonnes).toFixed(3),
          rate: Number(r.rate_per_tonne).toFixed(2),
          total: Number(r.final_amount).toFixed(2),
          paid: Number(r.paid_amount).toFixed(2),
          balance: Number(r.balance_amount).toFixed(2),
        }));
      } else if (reportType === 'production') {
        const { data, error } = await supabase
          .from('production')
          .select('*, product:products(name), machinery:machinery(name)')
          .gte('production_date', fromDate)
          .lte('production_date', toDate)
          .order('production_date', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Date', key: 'date_fmt' },
          { header: 'Shift', key: 'shift' },
          { header: 'Product', key: 'product_name' },
          { header: 'Quantity (t)', key: 'qty', align: 'right' },
          { header: 'Machine', key: 'machine' },
          { header: 'Hours', key: 'hours', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          date_fmt: formatDate(r.production_date),
          shift: r.shift,
          product_name: r.product?.name || '—',
          qty: Number(r.quantity_tonnes).toFixed(3),
          machine: r.machinery?.name || 'Main Plant',
          hours: Number(r.crusher_hours || 0).toFixed(1),
        }));
      } else if (reportType === 'stock') {
        const { data, error } = await supabase
          .from('stock')
          .select('*, product:products(name)')
          .gte('stock_date', fromDate)
          .lte('stock_date', toDate)
          .order('stock_date', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Date', key: 'date_fmt' },
          { header: 'Product', key: 'product_name' },
          { header: 'Opening (t)', key: 'opening', align: 'right' },
          { header: 'Production (t)', key: 'production', align: 'right' },
          { header: 'Sales (t)', key: 'sales', align: 'right' },
          { header: 'Wastage (t)', key: 'wastage', align: 'right' },
          { header: 'Closing (t)', key: 'closing', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          date_fmt: formatDate(r.stock_date),
          product_name: r.product?.name || '—',
          opening: Number(r.opening_stock_tonnes).toFixed(3),
          production: Number(r.production_tonnes).toFixed(3),
          sales: Number(r.sales_tonnes).toFixed(3),
          wastage: Number(r.wastage_tonnes).toFixed(3),
          closing: Number(r.closing_stock_tonnes).toFixed(3),
        }));
      } else if (reportType === 'trucks') {
        const { data, error } = await supabase
          .from('weighment_records')
          .select('*, customer:customers(name), product:products(name)')
          .gte('weighment_date', fromDate)
          .lte('weighment_date', toDate)
          .order('weighment_date', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Weighment #', key: 'weighment_number' },
          { header: 'Date', key: 'date_fmt' },
          { header: 'Truck No', key: 'truck_number' },
          { header: 'Driver', key: 'driver_name' },
          { header: 'Customer', key: 'customer_name' },
          { header: 'Material', key: 'product_name' },
          { header: 'Empty (kg)', key: 'empty_kg', align: 'right' },
          { header: 'Loaded (kg)', key: 'loaded_kg', align: 'right' },
          { header: 'Net (t)', key: 'net_t', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          weighment_number: r.weighment_number,
          date_fmt: formatDate(r.weighment_date),
          truck_number: r.truck_number,
          driver_name: r.driver_name,
          customer_name: r.customer?.name || '—',
          product_name: r.product?.name || '—',
          empty_kg: Number(r.empty_weight_kg).toFixed(0),
          loaded_kg: Number(r.loaded_weight_kg).toFixed(0),
          net_t: Number(r.net_weight_tonnes).toFixed(3),
        }));
      } else if (reportType === 'customers') {
        const { data, error } = await supabase.from('customers').select('*').order('outstanding_balance', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Customer', key: 'name' },
          { header: 'Company', key: 'company_name' },
          { header: 'Phone', key: 'phone' },
          { header: 'GSTIN', key: 'gst_number' },
          { header: 'Credit Limit', key: 'credit_limit', align: 'right' },
          { header: 'Outstanding', key: 'outstanding', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          name: r.name,
          company_name: r.company_name || '—',
          phone: r.phone,
          gst_number: r.gst_number || '—',
          credit_limit: Number(r.credit_limit || 0).toFixed(2),
          outstanding: Number(r.outstanding_balance || 0).toFixed(2),
        }));
      } else if (reportType === 'expenses' || reportType === 'debit') {
        const { data, error } = await supabase
          .from('expenses')
          .select('*')
          .gte('expense_date', fromDate)
          .lte('expense_date', toDate)
          .order('expense_date', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Date', key: 'date_fmt' },
          { header: 'Category', key: 'category' },
          { header: 'Description', key: 'description' },
          { header: 'Mode', key: 'payment_mode' },
          { header: 'Amount', key: 'amount', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          date_fmt: formatDate(r.expense_date),
          category: r.category.toUpperCase(),
          description: r.description,
          payment_mode: r.payment_mode,
          amount: Number(r.amount).toFixed(2),
        }));
      } else if (reportType === 'credit') {
        const { data, error } = await supabase
          .from('payments')
          .select('*, customer:customers(name), invoice:invoices(invoice_number)')
          .eq('payment_type', 'customer_receipt')
          .gte('payment_date', fromDate)
          .lte('payment_date', toDate)
          .order('payment_date', { ascending: false });
        if (error) throw error;

        cols = [
          { header: 'Receipt #', key: 'payment_number' },
          { header: 'Date', key: 'date_fmt' },
          { header: 'Customer', key: 'customer_name' },
          { header: 'Invoice #', key: 'invoice_no' },
          { header: 'Mode', key: 'payment_mode' },
          { header: 'Amount', key: 'amount', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          payment_number: r.payment_number,
          date_fmt: formatDate(r.payment_date),
          customer_name: r.customer?.name || '—',
          invoice_no: r.invoice?.invoice_number || 'On-Account',
          payment_mode: r.payment_mode,
          amount: Number(r.amount).toFixed(2),
        }));
      } else if (reportType === 'workers') {
        const { data, error } = await supabase
          .from('workers')
          .select('*')
          .order('worker_code');
        if (error) throw error;

        cols = [
          { header: 'Code', key: 'worker_code' },
          { header: 'Name', key: 'full_name' },
          { header: 'Designation', key: 'designation' },
          { header: 'Phone', key: 'phone' },
          { header: 'Pay Type', key: 'salary_type' },
          { header: 'Base Rate', key: 'base_salary', align: 'right' },
          { header: 'Advance Bal', key: 'advance', align: 'right' },
        ];
        dataRows = (data || []).map((r) => ({
          id: r.id,
          worker_code: r.worker_code,
          full_name: r.full_name,
          designation: r.designation,
          phone: r.phone,
          salary_type: r.salary_type,
          base_salary: Number(r.base_salary).toFixed(2),
          advance: Number(r.advance_balance || 0).toFixed(2),
        }));
      }

      setColumns(cols);
      setRows(dataRows);
    } catch (err) {
      notify(err.message || 'Failed to generate report.', 'error');
    } finally {
      setLoading(false);
    }
  }, [reportType, fromDate, toDate, notify]);

  useEffect(() => {
    runReport();
  }, [runReport]);

  const activeTitle = REPORT_TYPES.find((r) => r.id === reportType)?.label || 'ERP Report';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & Business Analytics"
        description="Generate daily, monthly, yearly, or custom date-range reports with one-click PDF and Excel exports."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() =>
                exportReportPDF({
                  title: activeTitle,
                  subtitle: `Period: ${formatDate(fromDate)} to ${formatDate(toDate)} | Currency: ${currency}`,
                  columns,
                  rows,
                  filename: `${reportType}_report_${fromDate}_to_${toDate}.pdf`,
                  factoryName: settings?.factory_name,
                })
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export PDF
            </button>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() =>
                exportReportExcel({
                  sheetName: reportType.toUpperCase(),
                  columns,
                  rows,
                  filename: `${reportType}_report_${fromDate}_to_${toDate}.xlsx`,
                })
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-sm font-semibold text-slate-700 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              Export Excel
            </button>
          </div>
        }
      />

      {/* Report Selector & Period Controls */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
        <div>
          <label htmlFor="rep-type" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
            Report Module
          </label>
          <select
            id="rep-type"
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white font-medium"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>{rt.label}</option>
            ))}
          </select>
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase text-slate-600 mb-1">Period Preset</span>
          <div className="grid grid-cols-4 gap-1">
            {['daily', 'monthly', 'yearly', 'custom'].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => applyPeriodPreset(p)}
                className={`py-2 px-1 rounded-lg text-xs font-semibold capitalize border cursor-pointer ${
                  period === p
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="rep-from" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
            From Date
          </label>
          <input
            id="rep-from"
            type="date"
            value={fromDate}
            onChange={(e) => { setPeriod('custom'); setFromDate(e.target.value); }}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>

        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <label htmlFor="rep-to" className="block text-xs font-semibold uppercase text-slate-600 mb-1">
              To Date
            </label>
            <input
              id="rep-to"
              type="date"
              value={toDate}
              onChange={(e) => { setPeriod('custom'); setToDate(e.target.value); }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            type="button"
            onClick={runReport}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Filter className="w-4 h-4" />
            Apply
          </button>
        </div>
      </div>

      {/* Quick Numeric Summary if applicable */}
      {reportType === 'sales' && rows.length > 0 && (
        <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex flex-wrap gap-6 text-sm text-blue-950">
          <span>Invoices: <strong>{rows.length}</strong></span>
          <span>Total Tonnes: <strong className="font-mono-num">{rows.reduce((s, r) => s + Number(r.tonnes), 0).toFixed(3)} t</strong></span>
          <span>Total Billed: <strong className="font-mono-num">{formatCurrency(rows.reduce((s, r) => s + Number(r.total), 0), currency)}</strong></span>
          <span>Collected: <strong className="font-mono-num text-emerald-700">{formatCurrency(rows.reduce((s, r) => s + Number(r.paid), 0), currency)}</strong></span>
        </div>
      )}

      <DataTable
        caption={activeTitle}
        columns={columns}
        rows={rows}
        loading={loading}
        pageSize={15}
        searchPlaceholder="Filter within report..."
      />
    </div>
  );
}
