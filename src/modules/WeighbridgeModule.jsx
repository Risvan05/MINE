import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  Scale,
  Truck,
  UserPlus,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/ToastProvider';
import { PageHeader, StatusBadge } from '../components/ui/StatCard';
import DataTable from '../components/ui/DataTable';
import Modal from '../components/ui/Modal';
import {
  calculateInvoiceBilling,
  calculateWeighment,
  formatCurrency,
  formatDate,
  formatKg,
  formatTonnes,
  generateInvoiceNumber,
  todayISO,
} from '../utils/calculations';
import { generateInvoicePDF } from '../utils/exportUtils';

export default function WeighbridgeModule() {
  const { settings, products, refreshGlobals } = useAuth();
  const { notify, confirm } = useToast();

  const [customers, setCustomers] = useState([]);
  const [trucks, setTrucks] = useState([]);
  const [stockMap, setStockMap] = useState({});
  const [weighments, setWeighments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lastCreatedInvoice, setLastCreatedInvoice] = useState(null);

  // Weighment + Billing form state
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [weighmentDate, setWeighmentDate] = useState(todayISO());
  const [truckNumber, setTruckNumber] = useState('');
  const [selectedTruckId, setSelectedTruckId] = useState('');
  const [driverName, setDriverName] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [emptyWeightKg, setEmptyWeightKg] = useState('');
  const [loadedWeightKg, setLoadedWeightKg] = useState('');
  const [paymentType, setPaymentType] = useState('paid');
  const [paidAmount, setPaidAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  // Quick Add Customer / Truck modals
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', gst_number: '', address: '' });
  const [showAddTruck, setShowAddTruck] = useState(false);
  const [newTruck, setNewTruck] = useState({ truck_number: '', driver_name: '', driver_phone: '', default_tare_weight_kg: '', owner_name: '' });

  const currency = settings?.currency_symbol || '₹';
  const roundingRule = settings?.rounding_rule || 5;

  const loadData = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const [custRes, trkRes, wbRes, stkRes] = await Promise.all([
        supabase.from('customers').select('*').eq('is_active', true).order('name'),
        supabase.from('trucks').select('*').eq('is_active', true).order('truck_number'),
        supabase
          .from('weighment_records')
          .select('*, customer:customers(name), product:products(name, code), invoice:invoices(id, invoice_number, final_amount, paid_amount, balance_amount, payment_status, rate_per_tonne, original_amount, rounding_rule, rounding_adjustment)')
          .order('weighment_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('stock')
          .select('product_id, closing_stock_tonnes, stock_date')
          .order('stock_date', { ascending: false }),
      ]);

      if (custRes.error) throw custRes.error;
      if (trkRes.error) throw trkRes.error;
      if (wbRes.error) throw wbRes.error;

      setCustomers(custRes.data || []);
      setTrucks(trkRes.data || []);
      setWeighments(wbRes.data || []);

      const latestStock = {};
      (stkRes.data || []).forEach((row) => {
        if (latestStock[row.product_id] === undefined) {
          latestStock[row.product_id] = Number(row.closing_stock_tonnes || 0);
        }
      });
      setStockMap(latestStock);
    } catch (err) {
      notify(err.message || 'Failed to load weighbridge records.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!productId && products.length > 0) {
      setProductId(products[0].id);
    }
  }, [products, productId]);

  useEffect(() => {
    if (settings) {
      setInvoiceNumber(
        generateInvoiceNumber(settings.invoice_prefix, weighmentDate, settings.next_invoice_seq)
      );
    }
  }, [settings, weighmentDate]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) || null,
    [products, productId]
  );

  const availableStock = productId ? stockMap[productId] ?? 0 : 0;

  const weighCalc = useMemo(
    () => calculateWeighment(emptyWeightKg, loadedWeightKg),
    [emptyWeightKg, loadedWeightKg]
  );

  const billingCalc = useMemo(() => {
    if (!weighCalc.valid || !selectedProduct) {
      return { valid: false };
    }
    return calculateInvoiceBilling({
      netWeightTonnes: weighCalc.netWeightTonnes,
      ratePerTonne: selectedProduct.current_rate,
      roundingRule,
      paymentType,
      paidAmount,
    });
  }, [weighCalc, selectedProduct, roundingRule, paymentType, paidAmount]);

  const handleTruckPick = (truckNo) => {
    setTruckNumber(truckNo.toUpperCase());
    const matched = trucks.find((t) => t.truck_number.toUpperCase() === truckNo.trim().toUpperCase());
    if (matched) {
      setSelectedTruckId(matched.id);
      if (matched.driver_name) setDriverName(matched.driver_name);
      if (matched.default_tare_weight_kg > 0) setEmptyWeightKg(String(matched.default_tare_weight_kg));
    } else {
      setSelectedTruckId('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!weighCalc.valid) {
      notify(weighCalc.error, 'error');
      return;
    }
    if (!customerId) {
      notify('Please select a customer.', 'error');
      return;
    }
    if (!selectedProduct) {
      notify('Please select M-Sand or P-Sand.', 'error');
      return;
    }
    if (weighCalc.netWeightTonnes > availableStock) {
      notify(
        `Insufficient ${selectedProduct.name} stock! Available: ${availableStock.toFixed(3)} t, Required: ${weighCalc.netWeightTonnes.toFixed(3)} t.`,
        'error'
      );
      return;
    }
    if (!billingCalc.valid) {
      notify(billingCalc.error || 'Please check billing payment details.', 'error');
      return;
    }

    const ok = await confirm({
      title: 'Confirm Weighment & Generate Invoice',
      message: `Confirm dispatch of ${weighCalc.netWeightTonnes.toFixed(3)} tonnes of ${selectedProduct.name} (${truckNumber.toUpperCase()}) for ${formatCurrency(billingCalc.finalAmount, currency)}? Stock and customer ledger will update immediately.`,
      confirmLabel: 'Confirm & Generate Invoice',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc('create_weighment_and_invoice', {
        p_invoice_number: invoiceNumber.trim() || null,
        p_weighment_date: weighmentDate,
        p_truck_number: truckNumber.trim().toUpperCase(),
        p_driver_name: driverName.trim(),
        p_customer_id: customerId,
        p_product_id: productId,
        p_empty_weight_kg: Number(emptyWeightKg),
        p_loaded_weight_kg: Number(loadedWeightKg),
        p_payment_type: paymentType,
        p_paid_amount: paymentType === 'partial' ? Number(paidAmount) : 0,
        p_payment_mode: paymentMode,
        p_reference_no: referenceNo.trim() || null,
        p_notes: notes.trim() || null,
        p_truck_id: selectedTruckId || null,
      });

      if (error) throw error;

      const custObj = customers.find((c) => c.id === customerId);
      setLastCreatedInvoice({
        ...data,
        invoice_date: weighmentDate,
        truck_number: truckNumber.trim().toUpperCase(),
        driver_name: driverName.trim(),
        empty_weight_kg: Number(emptyWeightKg),
        loaded_weight_kg: Number(loadedWeightKg),
        rounding_rule: roundingRule,
        balance_amount: Math.max(Number(data.final_amount) - Number(data.paid_amount), 0),
        customer: custObj,
        product: selectedProduct,
      });

      notify(`Invoice ${data.invoice_number} generated and stock updated!`, 'success');

      // Reset weighment fields for next truck
      setLoadedWeightKg('');
      setPaidAmount('');
      setReferenceNo('');
      setNotes('');
      await Promise.all([refreshGlobals(), loadData()]);
    } catch (err) {
      notify(err.message || 'Failed to save weighment and invoice.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickAddCustomer = async (e) => {
    e.preventDefault();
    try {
      const { data, error } = await supabase
        .from('customers')
        .insert({
          name: newCustomer.name.trim(),
          phone: newCustomer.phone.trim(),
          gst_number: newCustomer.gst_number.trim() || null,
          address: newCustomer.address.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;

      setCustomers((prev) => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setCustomerId(data.id);
      setShowAddCustomer(false);
      setNewCustomer({ name: '', phone: '', gst_number: '', address: '' });
      notify(`Customer "${data.name}" registered.`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to create customer.', 'error');
    }
  };

  const handleQuickAddTruck = async (e) => {
    e.preventDefault();
    try {
      const { data, error } = await supabase
        .from('trucks')
        .insert({
          truck_number: newTruck.truck_number.trim().toUpperCase(),
          driver_name: newTruck.driver_name.trim() || null,
          driver_phone: newTruck.driver_phone.trim() || null,
          default_tare_weight_kg: Number(newTruck.default_tare_weight_kg || 0),
          owner_name: newTruck.owner_name.trim() || null,
        })
        .select()
        .single();
      if (error) throw error;

      setTrucks((prev) => [...prev, data]);
      handleTruckPick(data.truck_number);
      setShowAddTruck(false);
      setNewTruck({ truck_number: '', driver_name: '', driver_phone: '', default_tare_weight_kg: '', owner_name: '' });
      notify(`Truck ${data.truck_number} saved.`, 'success');
    } catch (err) {
      notify(err.message || 'Failed to register truck.', 'error');
    }
  };

  const columns = [
    {
      key: 'weighment_date',
      header: 'Date & Invoice',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 font-mono-num">
            {r.invoice?.invoice_number || r.weighment_number}
          </p>
          <p className="text-xs text-slate-500">{formatDate(r.weighment_date)}</p>
        </div>
      ),
    },
    {
      key: 'truck_number',
      header: 'Truck & Driver',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-800">{r.truck_number}</p>
          <p className="text-xs text-slate-500">{r.driver_name}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => r.customer?.name || '—',
    },
    {
      key: 'product',
      header: 'Material',
      render: (r) => (
        <span className="font-medium text-blue-800 bg-blue-50 px-2 py-0.5 rounded text-xs">
          {r.product?.name || '—'}
        </span>
      ),
    },
    {
      key: 'empty_weight_kg',
      header: 'Tare (kg)',
      align: 'right',
      render: (r) => formatKg(r.empty_weight_kg),
    },
    {
      key: 'loaded_weight_kg',
      header: 'Gross (kg)',
      align: 'right',
      render: (r) => formatKg(r.loaded_weight_kg),
    },
    {
      key: 'net_weight_tonnes',
      header: 'Net Weight',
      align: 'right',
      render: (r) => (
        <div>
          <p className="font-bold text-slate-900">{formatTonnes(r.net_weight_tonnes)}</p>
          <p className="text-xs text-slate-500">{formatKg(r.net_weight_kg)}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Billed',
      align: 'right',
      render: (r) =>
        r.invoice ? (
          <div>
            <p className="font-semibold text-slate-900">{formatCurrency(r.invoice.final_amount, currency)}</p>
            <StatusBadge status={r.invoice.payment_status} />
          </div>
        ) : (
          '—'
        ),
    },
    {
      key: 'actions',
      header: 'PDF',
      render: (r) =>
        r.invoice ? (
          <button
            type="button"
            onClick={() =>
              generateInvoicePDF(
                {
                  ...r.invoice,
                  invoice_date: r.weighment_date,
                  truck_number: r.truck_number,
                  driver_name: r.driver_name,
                  empty_weight_kg: r.empty_weight_kg,
                  loaded_weight_kg: r.loaded_weight_kg,
                  net_weight_kg: r.net_weight_kg,
                  net_weight_tonnes: r.net_weight_tonnes,
                  weighment_number: r.weighment_number,
                },
                settings,
                r.customer,
                r.product
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Truck Weighbridge & Automatic Billing"
        description="Capture empty & loaded truck weights, verify net tonnage, compute rounded bills, and automatically deduct plant stock."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddTruck(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
            >
              <Truck className="w-4 h-4 text-blue-700" />
              Register Truck
            </button>
            <button
              type="button"
              onClick={() => setShowAddCustomer(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-blue-700" />
              New Customer
            </button>
          </div>
        }
      />

      {lastCreatedInvoice && (
        <div
          role="status"
          className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-sm text-emerald-900">
              <p className="font-semibold">
                Invoice {lastCreatedInvoice.invoice_number} confirmed for {lastCreatedInvoice.truck_number}
              </p>
              <p className="text-emerald-800">
                Net Weight: {formatTonnes(lastCreatedInvoice.net_weight_tonnes)} • Total:{' '}
                {formatCurrency(lastCreatedInvoice.final_amount, currency)} • Status:{' '}
                <strong className="uppercase">{lastCreatedInvoice.payment_status}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              generateInvoicePDF(
                lastCreatedInvoice,
                settings,
                lastCreatedInvoice.customer,
                lastCreatedInvoice.product
              )
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            Download Invoice PDF
          </button>
        </div>
      )}

      {/* Weighbridge Entry + Live Billing Preview */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Scale className="w-5 h-5 text-blue-700" />
              Weighment Entry Ticket
            </h2>
            <span className="text-xs font-medium text-slate-500">1,000 kg = 1.000 Metric Tonne</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="wb-inv-no" className="block text-sm font-medium text-slate-700 mb-1">
                Invoice Number <span className="text-red-600">*</span>
              </label>
              <input
                id="wb-inv-no"
                type="text"
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="wb-date" className="block text-sm font-medium text-slate-700 mb-1">
                Weighment Date <span className="text-red-600">*</span>
              </label>
              <input
                id="wb-date"
                type="date"
                required
                value={weighmentDate}
                onChange={(e) => setWeighmentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="wb-product" className="block text-sm font-medium text-slate-700 mb-1">
                Material (Product) <span className="text-red-600">*</span>
              </label>
              <select
                id="wb-product"
                required
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatCurrency(p.current_rate, currency)}/t)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="wb-truck" className="block text-sm font-medium text-slate-700 mb-1">
                Truck Number <span className="text-red-600">*</span>
              </label>
              <input
                id="wb-truck"
                list="registered-trucks-list"
                required
                placeholder="e.g. KA-01-AB-4521"
                value={truckNumber}
                onChange={(e) => handleTruckPick(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <datalist id="registered-trucks-list">
                {trucks.map((t) => (
                  <option key={t.id} value={t.truck_number}>
                    {t.driver_name || ''} {t.default_tare_weight_kg ? `(Tare ${t.default_tare_weight_kg} kg)` : ''}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="wb-driver" className="block text-sm font-medium text-slate-700 mb-1">
                Driver Name <span className="text-red-600">*</span>
              </label>
              <input
                id="wb-driver"
                type="text"
                required
                placeholder="Driver full name"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="wb-customer" className="block text-sm font-medium text-slate-700 mb-1">
                Customer <span className="text-red-600">*</span>
              </label>
              <select
                id="wb-customer"
                required
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="">Select Customer...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {Number(c.outstanding_balance) > 0 ? `(Bal: ${formatCurrency(c.outstanding_balance, currency)})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Weights Entry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <label htmlFor="wb-empty" className="block text-sm font-semibold text-slate-700 mb-1">
                Empty Truck Weight (Tare in kg) <span className="text-red-600">*</span>
              </label>
              <input
                id="wb-empty"
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="e.g. 9450"
                value={emptyWeightKg}
                onChange={(e) => setEmptyWeightKg(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-lg font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <label htmlFor="wb-loaded" className="block text-sm font-semibold text-slate-700 mb-1">
                Loaded Truck Weight (Gross in kg) <span className="text-red-600">*</span>
              </label>
              <input
                id="wb-loaded"
                type="number"
                step="0.01"
                min="1"
                required
                placeholder="e.g. 31450"
                value={loadedWeightKg}
                onChange={(e) => setLoadedWeightKg(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-lg font-bold font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Live Weight Validation Error */}
          {(emptyWeightKg !== '' || loadedWeightKg !== '') && !weighCalc.valid && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{weighCalc.error}</span>
            </div>
          )}

          {/* Stock Availability Check */}
          {selectedProduct && (
            <div
              className={`p-3 rounded-lg border text-sm flex items-center justify-between ${
                weighCalc.valid && weighCalc.netWeightTonnes > availableStock
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-blue-50 border-blue-200 text-blue-900'
              }`}
            >
              <span>
                Available <strong>{selectedProduct.name}</strong> Closing Stock:
              </span>
              <span className="font-bold font-mono-num">{formatTonnes(availableStock)}</span>
            </div>
          )}

          <div>
            <label htmlFor="wb-notes" className="block text-sm font-medium text-slate-700 mb-1">
              Remarks / Site Delivery Notes
            </label>
            <input
              id="wb-notes"
              type="text"
              placeholder="Optional site name, PO number, or remarks"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Right Column: Live Automatic Billing Summary */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
              Automatic Billing Summary
            </h2>

            {/* Net Weight Readout */}
            <div className="p-4 rounded-xl bg-blue-900 text-white space-y-1">
              <p className="text-xs uppercase tracking-wider text-blue-200 font-semibold">Calculated Net Weight</p>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono-num">
                  {weighCalc.valid ? weighCalc.netWeightTonnes.toFixed(3) : '0.000'} t
                </span>
                <span className="text-sm text-blue-200 font-mono-num">
                  {weighCalc.valid ? formatKg(weighCalc.netWeightKg) : '0 kg'}
                </span>
              </div>
            </div>

            {/* Pricing & Rounding Breakdown */}
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Product Rate / Tonne</span>
                <span className="font-semibold font-mono-num text-slate-900">
                  {selectedProduct ? formatCurrency(selectedProduct.current_rate, currency) : '—'}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Original Amount (Tonnes × Rate)</span>
                <span className="font-mono-num text-slate-900">
                  {billingCalc.originalAmount !== undefined
                    ? formatCurrency(billingCalc.originalAmount, currency)
                    : formatCurrency(0, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Rounding (Nearest {currency}{roundingRule})</span>
                <span className="font-mono-num text-slate-700">
                  {billingCalc.roundingAdjustment !== undefined
                    ? `${billingCalc.roundingAdjustment >= 0 ? '+' : ''}${billingCalc.roundingAdjustment.toFixed(2)}`
                    : '0.00'}
                </span>
              </div>
              <div className="pt-2.5 border-t border-slate-200 flex justify-between items-baseline">
                <span className="font-bold text-slate-900">Final Bill Amount</span>
                <span className="text-2xl font-bold text-blue-800 font-mono-num">
                  {billingCalc.finalAmount !== undefined
                    ? formatCurrency(billingCalc.finalAmount, currency)
                    : formatCurrency(0, currency)}
                </span>
              </div>
            </div>

            {/* Payment Selection */}
            <fieldset className="pt-3 border-t border-slate-200 space-y-3">
              <legend className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Payment Collection
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'paid', label: 'Full Paid' },
                  { id: 'partial', label: 'Partial' },
                  { id: 'pending', label: 'Credit' },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`text-center py-2 px-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      paymentType === opt.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentType"
                      value={opt.id}
                      checked={paymentType === opt.id}
                      onChange={(e) => setPaymentType(e.target.value)}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>

              {paymentType === 'partial' && (
                <div>
                  <label htmlFor="wb-paid-amt" className="block text-xs font-medium text-slate-700 mb-1">
                    Amount Paid Now ({currency}) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="wb-paid-amt"
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="Enter partial payment"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num"
                  />
                </div>
              )}

              {paymentType !== 'pending' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="wb-pay-mode" className="block text-xs font-medium text-slate-700 mb-1">
                      Payment Mode
                    </label>
                    <select
                      id="wb-pay-mode"
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="RTGS/NEFT">RTGS/NEFT</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="wb-pay-ref" className="block text-xs font-medium text-slate-700 mb-1">
                      Ref / UTR No.
                    </label>
                    <input
                      id="wb-pay-ref"
                      type="text"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>
              )}
            </fieldset>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer"
          >
            {submitting ? 'Saving Weighment & Invoice...' : 'Save Weighment & Generate Invoice'}
          </button>
        </div>
      </form>

      {/* Weighbridge Log Table */}
      <DataTable
        caption="Weighbridge Dispatch History"
        columns={columns}
        rows={weighments}
        loading={loading}
        searchPlaceholder="Search by truck number, driver, or invoice..."
        searchKeys={['truck_number', 'driver_name', 'weighment_number']}
      />

      {/* Quick Add Customer Modal */}
      <Modal
        open={showAddCustomer}
        onClose={() => setShowAddCustomer(false)}
        title="Register New Customer"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickAddCustomer} className="space-y-4">
          <div>
            <label htmlFor="qc-name" className="block text-sm font-medium text-slate-700 mb-1">
              Customer Name <span className="text-red-600">*</span>
            </label>
            <input
              id="qc-name"
              required
              autoFocus
              value={newCustomer.name}
              onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label htmlFor="qc-phone" className="block text-sm font-medium text-slate-700 mb-1">
              Phone Number <span className="text-red-600">*</span>
            </label>
            <input
              id="qc-phone"
              type="tel"
              required
              value={newCustomer.phone}
              onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label htmlFor="qc-gst" className="block text-sm font-medium text-slate-700 mb-1">
              GST Number
            </label>
            <input
              id="qc-gst"
              value={newCustomer.gst_number}
              onChange={(e) => setNewCustomer({ ...newCustomer, gst_number: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase"
            />
          </div>
          <div>
            <label htmlFor="qc-addr" className="block text-sm font-medium text-slate-700 mb-1">
              Address
            </label>
            <textarea
              id="qc-addr"
              rows={2}
              value={newCustomer.address}
              onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddCustomer(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4 inline mr-1" />
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Add Truck Modal */}
      <Modal
        open={showAddTruck}
        onClose={() => setShowAddTruck(false)}
        title="Register Fleet / Customer Truck"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleQuickAddTruck} className="space-y-4">
          <div>
            <label htmlFor="qt-num" className="block text-sm font-medium text-slate-700 mb-1">
              Truck Registration No. <span className="text-red-600">*</span>
            </label>
            <input
              id="qt-num"
              required
              autoFocus
              placeholder="KA-01-AB-4521"
              value={newTruck.truck_number}
              onChange={(e) => setNewTruck({ ...newTruck, truck_number: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="qt-drv" className="block text-sm font-medium text-slate-700 mb-1">
                Default Driver
              </label>
              <input
                id="qt-drv"
                value={newTruck.driver_name}
                onChange={(e) => setNewTruck({ ...newTruck, driver_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label htmlFor="qt-tare" className="block text-sm font-medium text-slate-700 mb-1">
                Tare Weight (kg)
              </label>
              <input
                id="qt-tare"
                type="number"
                min="0"
                value={newTruck.default_tare_weight_kg}
                onChange={(e) => setNewTruck({ ...newTruck, default_tare_weight_kg: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label htmlFor="qt-owner" className="block text-sm font-medium text-slate-700 mb-1">
              Owner / Transporter
            </label>
            <input
              id="qt-owner"
              value={newTruck.owner_name}
              onChange={(e) => setNewTruck({ ...newTruck, owner_name: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddTruck(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold cursor-pointer"
            >
              Save Truck
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
