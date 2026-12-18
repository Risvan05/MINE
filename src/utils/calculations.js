/**
 * Core ERP arithmetic, weighbridge conversion, rounding, billing, and RBAC utilities.
 * All business rules are strictly enforced here and mirrored in PostgreSQL constraints/RPCs.
 */

export const VALID_ROUNDING_RULES = [1, 5, 10];

export const ROLES = {
  ADMIN: 'admin',
  ACCOUNTANT: 'accountant',
  SUPERVISOR: 'supervisor',
  WEIGHBRIDGE_OPERATOR: 'weighbridge_operator',
};

export const ROLE_LABELS = {
  admin: 'Administrator',
  accountant: 'Accountant',
  supervisor: 'Plant Supervisor',
  weighbridge_operator: 'Weighbridge Operator',
};

export const DEFAULT_ROLE_PERMISSIONS = {
  admin: [
    'dashboard', 'weighbridge', 'billing', 'products', 'stock', 'production',
    'customers', 'suppliers', 'ledger', 'workers', 'machinery', 'diesel',
    'reports', 'users', 'settings',
  ],
  accountant: [
    'dashboard', 'billing', 'products', 'stock', 'customers',
    'suppliers', 'ledger', 'workers', 'diesel', 'reports',
  ],
  supervisor: [
    'dashboard', 'weighbridge', 'stock', 'production',
    'workers', 'machinery', 'diesel', 'reports',
  ],
  weighbridge_operator: [
    'dashboard', 'weighbridge', 'billing', 'customers', 'stock',
  ],
};

/**
 * Convert kilograms to metric tonnes (1000 kg = 1 tonne), rounded to 3 decimal places.
 */
export function kgToTonnes(kg) {
  const num = Number(kg);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round((num / 1000) * 1000) / 1000;
}

/**
 * Validate and calculate weighbridge net weight.
 * Rule: Weight difference must never be negative.
 */
export function calculateWeighment(emptyWeightKg, loadedWeightKg) {
  const empty = Number(emptyWeightKg);
  const loaded = Number(loadedWeightKg);

  if (!Number.isFinite(empty) || empty < 0) {
    return { valid: false, error: 'Empty (tare) weight must be 0 or greater.', netWeightKg: 0, netWeightTonnes: 0 };
  }
  if (!Number.isFinite(loaded) || loaded <= 0) {
    return { valid: false, error: 'Loaded (gross) weight must be greater than 0 kg.', netWeightKg: 0, netWeightTonnes: 0 };
  }
  if (loaded < empty) {
    return {
      valid: false,
      error: `Loaded weight (${loaded} kg) cannot be less than empty weight (${empty} kg).`,
      netWeightKg: 0,
      netWeightTonnes: 0,
    };
  }

  const netWeightKg = Math.round((loaded - empty) * 100) / 100;
  if (netWeightKg <= 0) {
    return {
      valid: false,
      error: 'Net weight must be greater than 0 kg.',
      netWeightKg: 0,
      netWeightTonnes: 0,
    };
  }

  const netWeightTonnes = kgToTonnes(netWeightKg);
  return {
    valid: true,
    error: null,
    emptyWeightKg: empty,
    loadedWeightKg: loaded,
    netWeightKg,
    netWeightTonnes,
  };
}

/**
 * Round currency amount to nearest ₹1, ₹5, or ₹10 according to factory settings.
 */
export function roundToRule(amount, rule = 5) {
  const numericAmount = Number(amount);
  const roundingRule = VALID_ROUNDING_RULES.includes(Number(rule)) ? Number(rule) : 1;

  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return {
      originalAmount: 0,
      roundingRule,
      roundingAdjustment: 0,
      finalAmount: 0,
    };
  }

  const originalAmount = Math.round(numericAmount * 100) / 100;
  const finalAmount = Math.round(originalAmount / roundingRule) * roundingRule;
  const roundingAdjustment = Math.round((finalAmount - originalAmount) * 100) / 100;

  return {
    originalAmount,
    roundingRule,
    roundingAdjustment,
    finalAmount,
  };
}

/**
 * Compute full invoice billing preview & validate payment breakdown.
 */
export function calculateInvoiceBilling({
  netWeightTonnes,
  ratePerTonne,
  roundingRule = 5,
  paymentType = 'pending',
  paidAmount = 0,
}) {
  const tonnes = Number(netWeightTonnes);
  const rate = Number(ratePerTonne);

  if (!Number.isFinite(tonnes) || tonnes <= 0) {
    return { valid: false, error: 'Net weight in tonnes must be greater than zero.' };
  }
  if (!Number.isFinite(rate) || rate <= 0) {
    return { valid: false, error: 'Product rate per tonne must be greater than zero.' };
  }

  const rawAmount = Math.round(tonnes * rate * 100) / 100;
  const rounded = roundToRule(rawAmount, roundingRule);

  let resolvedPaid = 0;
  let paymentStatus = 'pending';

  if (paymentType === 'paid') {
    resolvedPaid = rounded.finalAmount;
    paymentStatus = 'paid';
  } else if (paymentType === 'partial') {
    resolvedPaid = Math.round(Number(paidAmount) * 100) / 100;
    if (!Number.isFinite(resolvedPaid) || resolvedPaid <= 0 || resolvedPaid >= rounded.finalAmount) {
      return {
        valid: false,
        error: `Partial payment must be between ₹1 and ₹${rounded.finalAmount - 1}.`,
        ...rounded,
      };
    }
    paymentStatus = 'partial';
  }

  const balanceAmount = Math.round((rounded.finalAmount - resolvedPaid) * 100) / 100;

  return {
    valid: true,
    error: null,
    netWeightTonnes: tonnes,
    ratePerTonne: rate,
    ...rounded,
    paidAmount: resolvedPaid,
    balanceAmount,
    paymentStatus,
  };
}

/**
 * Generate standardized unique invoice number from prefix, date, and sequence.
 */
export function generateInvoiceNumber(prefix = 'INV', dateStr, sequence = 1001) {
  const cleanPrefix = (prefix || 'INV').trim().toUpperCase();
  const datePart = (dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
  const seqPart = String(sequence).padStart(4, '0');
  return `${cleanPrefix}-${datePart}-${seqPart}`;
}

/**
 * Compute daily closing stock: opening + production - sales - wastage
 */
export function calculateStockClosing({ opening = 0, production = 0, sales = 0, wastage = 0 }) {
  const closing = Number(opening) + Number(production) - Number(sales) - Number(wastage);
  return Math.round(closing * 1000) / 1000;
}

/**
 * Format INR currency in Indian numbering system (e.g. ₹1,24,500.00)
 */
export function formatCurrency(value, symbol = '₹') {
  const num = Number(value || 0);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
  return `${symbol}${formatted}`;
}

export function formatTonnes(value) {
  const num = Number(value || 0);
  return `${(Number.isFinite(num) ? num : 0).toFixed(3)} t`;
}

export function formatKg(value) {
  const num = Number(value || 0);
  return `${new Intl.NumberFormat('en-IN').format(Number.isFinite(num) ? num : 0)} kg`;
}

export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function todayISO() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 10);
}

export function currentMonthISO() {
  return todayISO().slice(0, 7);
}

/**
 * Check if a user role has access to a given module key.
 */
export function hasModulePermission(role, moduleKey, customPermissions) {
  if (!role) return false;
  if (role === ROLES.ADMIN) return true;
  const map = customPermissions || DEFAULT_ROLE_PERMISSIONS;
  const allowed = map[role] || DEFAULT_ROLE_PERMISSIONS[role] || [];
  return allowed.includes(moduleKey);
}
