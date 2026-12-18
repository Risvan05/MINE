import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calculateInvoiceBilling,
  calculateStockClosing,
  calculateWeighment,
  generateInvoiceNumber,
  hasModulePermission,
  kgToTonnes,
  ROLES,
  roundToRule,
} from '../src/utils/calculations.js';

test('kgToTonnes converts 1000 kg = 1.000 tonne accurately', () => {
  assert.equal(kgToTonnes(1000), 1);
  assert.equal(kgToTonnes(22000), 22);
  assert.equal(kgToTonnes(18540), 18.54);
  assert.equal(kgToTonnes(0), 0);
  assert.equal(kgToTonnes(-500), 0);
});

test('calculateWeighment enforces non-negative net weight rule', () => {
  const valid = calculateWeighment(9450, 31450);
  assert.equal(valid.valid, true);
  assert.equal(valid.netWeightKg, 22000);
  assert.equal(valid.netWeightTonnes, 22);

  const negative = calculateWeighment(15000, 12000);
  assert.equal(negative.valid, false);
  assert.match(negative.error, /cannot be less than empty weight/i);

  const zeroNet = calculateWeighment(10000, 10000);
  assert.equal(zeroNet.valid, false);
  assert.match(zeroNet.error, /greater than 0 kg/i);

  const negativeTare = calculateWeighment(-100, 10000);
  assert.equal(negativeTare.valid, false);
});

test('roundToRule accurately rounds to nearest ₹1, ₹5, and ₹10', () => {
  const r1 = roundToRule(1234.49, 1);
  assert.equal(r1.finalAmount, 1234);
  assert.equal(r1.roundingAdjustment, -0.49);

  const r5Down = roundToRule(1232.2, 5);
  assert.equal(r5Down.finalAmount, 1230);
  assert.equal(r5Down.roundingAdjustment, -2.2);

  const r5Up = roundToRule(1233.0, 5);
  assert.equal(r5Up.finalAmount, 1235);
  assert.equal(r5Up.roundingAdjustment, 2);

  const r10 = roundToRule(1236, 10);
  assert.equal(r10.finalAmount, 1240);
  assert.equal(r10.roundingAdjustment, 4);
});

test('calculateInvoiceBilling calculates tonnes * rate, rounding, and payment status', () => {
  // 18.500 tonnes * ₹1150 = ₹21,275.00
  const paid = calculateInvoiceBilling({
    netWeightTonnes: 18.5,
    ratePerTonne: 1150,
    roundingRule: 5,
    paymentType: 'paid',
  });
  assert.equal(paid.valid, true);
  assert.equal(paid.originalAmount, 21275);
  assert.equal(paid.finalAmount, 21275);
  assert.equal(paid.paidAmount, 21275);
  assert.equal(paid.balanceAmount, 0);
  assert.equal(paid.paymentStatus, 'paid');

  // 12.345 tonnes * ₹950 = ₹11,727.75 -> nearest ₹10 = ₹11,730 (+2.25)
  const partial = calculateInvoiceBilling({
    netWeightTonnes: 12.345,
    ratePerTonne: 950,
    roundingRule: 10,
    paymentType: 'partial',
    paidAmount: 5000,
  });
  assert.equal(partial.valid, true);
  assert.equal(partial.originalAmount, 11727.75);
  assert.equal(partial.finalAmount, 11730);
  assert.equal(partial.roundingAdjustment, 2.25);
  assert.equal(partial.paidAmount, 5000);
  assert.equal(partial.balanceAmount, 6730);
  assert.equal(partial.paymentStatus, 'partial');

  // Reject partial >= finalAmount
  const badPartial = calculateInvoiceBilling({
    netWeightTonnes: 10,
    ratePerTonne: 950,
    roundingRule: 5,
    paymentType: 'partial',
    paidAmount: 9500,
  });
  assert.equal(badPartial.valid, false);
});

test('generateInvoiceNumber formats standardized unique invoice numbers', () => {
  assert.equal(generateInvoiceNumber('inv', '2026-12-07', 42), 'INV-20261207-0042');
  assert.equal(generateInvoiceNumber('MS', '2026-12-07', 1001), 'MS-20261207-1001');
});

test('calculateStockClosing computes opening + production - sales - wastage', () => {
  const closing = calculateStockClosing({
    opening: 500,
    production: 420.5,
    sales: 180.25,
    wastage: 5.25,
  });
  assert.equal(closing, 735);
});

test('hasModulePermission enforces role-based access control', () => {
  assert.equal(hasModulePermission(ROLES.ADMIN, 'settings'), true);
  assert.equal(hasModulePermission(ROLES.WEIGHBRIDGE_OPERATOR, 'weighbridge'), true);
  assert.equal(hasModulePermission(ROLES.WEIGHBRIDGE_OPERATOR, 'settings'), false);
  assert.equal(hasModulePermission(ROLES.WEIGHBRIDGE_OPERATOR, 'users'), false);
  assert.equal(hasModulePermission(ROLES.SUPERVISOR, 'production'), true);
  assert.equal(hasModulePermission(ROLES.SUPERVISOR, 'billing'), false);
  assert.equal(hasModulePermission(ROLES.ACCOUNTANT, 'ledger'), true);
});

test('Supabase schema defines all required tables, constraints, triggers, and RLS', () => {
  const schemaPath = path.resolve(process.cwd(), 'supabase/schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');

  const requiredTables = [
    'users', 'products', 'customers', 'suppliers', 'trucks',
    'weighment_records', 'invoices', 'payments', 'expenses',
    'stock', 'production', 'workers', 'attendance', 'salaries',
    'machinery', 'maintenance', 'diesel_records', 'audit_logs',
  ];

  for (const tbl of requiredTables) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`), `Missing table ${tbl}`);
    assert.match(sql, new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY`), `RLS not enabled on ${tbl}`);
  }

  assert.match(sql, /invoice_number TEXT NOT NULL UNIQUE/);
  assert.match(sql, /CHECK \(loaded_weight_kg >= empty_weight_kg\)/);
  assert.match(sql, /trg_no_delete_invoices/);
  assert.match(sql, /trg_protect_invoice_fields/);
  assert.match(sql, /create_weighment_and_invoice/);
});
