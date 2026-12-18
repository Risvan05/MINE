-- ============================================================================
-- CrusherPro ERP — M-Sand & P-Sand Mining Factory PostgreSQL Schema (Supabase)
-- ============================================================================
-- Run this script in your Supabase Dashboard -> SQL Editor.
-- All tables, constraints, triggers, RLS policies, and atomic RPCs are defined here.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. USERS & ROLE PROFILES (Linked to auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'weighbridge_operator'
    CHECK (role IN ('admin', 'accountant', 'supervisor', 'weighbridge_operator')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. FACTORY SETTINGS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.factory_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  factory_name TEXT NOT NULL DEFAULT 'Sri Venkateshwara M-Sand & Aggregates',
  tagline TEXT DEFAULT 'Crushing & Screening Plant',
  address TEXT NOT NULL DEFAULT 'Survey No. 42, Quarry Industrial Area, NH-48',
  phone TEXT NOT NULL DEFAULT '+91 98765 43210',
  email TEXT DEFAULT 'accounts@crusherpro.in',
  gst_number TEXT DEFAULT '29AABCU9603R1ZM',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  next_invoice_seq INTEGER NOT NULL DEFAULT 1001 CHECK (next_invoice_seq >= 1),
  invoice_terms TEXT NOT NULL DEFAULT '1. Goods once weighed and dispatched will not be taken back. 2. Payment due within 15 days unless agreed otherwise. 3. Subject to local jurisdiction.',
  rounding_rule INTEGER NOT NULL DEFAULT 5 CHECK (rounding_rule IN (1, 5, 10)),
  role_permissions JSONB NOT NULL DEFAULT '{
    "admin": ["dashboard","weighbridge","billing","products","stock","production","customers","suppliers","ledger","workers","machinery","diesel","reports","users","settings"],
    "accountant": ["dashboard","billing","products","stock","customers","suppliers","ledger","workers","diesel","reports"],
    "supervisor": ["dashboard","weighbridge","stock","production","workers","machinery","diesel","reports"],
    "weighbridge_operator": ["dashboard","weighbridge","billing","customers","stock"]
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES public.users(id)
);

INSERT INTO public.factory_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. PRODUCTS & HISTORICAL PRICE TRACKING
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'Sand',
  unit TEXT NOT NULL DEFAULT 'Tonne',
  current_rate NUMERIC(12,2) NOT NULL CHECK (current_rate > 0),
  hsn_code TEXT DEFAULT '2505',
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  rate_per_tonne NUMERIC(12,2) NOT NULL CHECK (rate_per_tonne > 0),
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  changed_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed core products M-Sand and P-Sand (required master catalog)
INSERT INTO public.products (code, name, category, unit, current_rate, hsn_code, description)
VALUES
  ('MSAND', 'M-Sand', 'Manufactured Sand', 'Tonne', 950.00, '25059000', 'Manufactured Sand (0-4.75mm) for concrete & RCC works'),
  ('PSAND', 'P-Sand', 'Plastering Sand', 'Tonne', 1150.00, '25059000', 'Fine Graded Plastering Sand (0-2.36mm) for masonry & plastering')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.product_price_history (product_id, rate_per_tonne, effective_from, notes)
SELECT id, current_rate, CURRENT_DATE, 'Initial base rate'
FROM public.products
WHERE NOT EXISTS (
  SELECT 1 FROM public.product_price_history pph WHERE pph.product_id = products.id
);

-- ----------------------------------------------------------------------------
-- 4. CUSTOMERS & SUPPLIERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  company_name TEXT,
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  gst_number TEXT,
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  opening_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  outstanding_balance NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General'
    CHECK (category IN ('Diesel & Fuel', 'Spares & Maintenance', 'Explosives & Quarry', 'Electricity & Utilities', 'Transport', 'General')),
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  gst_number TEXT,
  total_purchases NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_purchases >= 0),
  pending_balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (pending_balance >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. TRUCKS & WEIGHBRIDGE RECORDS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trucks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  truck_number TEXT NOT NULL UNIQUE,
  owner_name TEXT,
  driver_name TEXT,
  driver_phone TEXT,
  default_tare_weight_kg NUMERIC(12,2) DEFAULT 0 CHECK (default_tare_weight_kg >= 0),
  capacity_tonnes NUMERIC(8,2) DEFAULT 25 CHECK (capacity_tonnes >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.weighment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  weighment_number TEXT NOT NULL UNIQUE,
  weighment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  weighment_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  truck_id UUID REFERENCES public.trucks(id) ON DELETE SET NULL,
  truck_number TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  empty_weight_kg NUMERIC(12,2) NOT NULL CHECK (empty_weight_kg >= 0),
  loaded_weight_kg NUMERIC(12,2) NOT NULL CHECK (loaded_weight_kg >= empty_weight_kg),
  net_weight_kg NUMERIC(12,2) NOT NULL CHECK (net_weight_kg >= 0),
  net_weight_tonnes NUMERIC(12,3) NOT NULL CHECK (net_weight_tonnes >= 0),
  status TEXT NOT NULL DEFAULT 'billed' CHECK (status IN ('pending', 'billed', 'cancelled')),
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. INVOICES, PAYMENTS & EXPENSES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  weighment_id UUID UNIQUE REFERENCES public.weighment_records(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  truck_number TEXT NOT NULL,
  driver_name TEXT,
  net_weight_kg NUMERIC(12,2) NOT NULL CHECK (net_weight_kg > 0),
  net_weight_tonnes NUMERIC(12,3) NOT NULL CHECK (net_weight_tonnes > 0),
  -- Historical rate snapshot: changing product prices NEVER alters existing invoices
  rate_per_tonne NUMERIC(12,2) NOT NULL CHECK (rate_per_tonne > 0),
  original_amount NUMERIC(14,2) NOT NULL CHECK (original_amount >= 0),
  rounding_rule INTEGER NOT NULL CHECK (rounding_rule IN (1, 5, 10)),
  rounding_adjustment NUMERIC(12,2) NOT NULL DEFAULT 0,
  final_amount NUMERIC(14,2) NOT NULL CHECK (final_amount >= 0),
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  balance_amount NUMERIC(14,2) GENERATED ALWAYS AS (GREATEST(final_amount - paid_amount, 0)) STORED,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'partial', 'pending')),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_paid_lte_final CHECK (paid_amount <= final_amount)
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_number TEXT NOT NULL UNIQUE,
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('customer_receipt', 'supplier_payment')),
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE RESTRICT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE RESTRICT,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_mode TEXT NOT NULL DEFAULT 'Cash' CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer', 'Cheque', 'RTGS/NEFT')),
  reference_no TEXT,
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. MACHINERY, MAINTENANCE & DIESEL (defined before expenses/production FKs)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.machinery (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  machine_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  machine_type TEXT NOT NULL DEFAULT 'Crusher'
    CHECK (machine_type IN ('Primary Crusher', 'Secondary Cone', 'VSI Crusher', 'Vibrating Screen', 'Wheel Loader', 'Excavator', 'Tipper', 'Weighbridge', 'DG Set', 'Other')),
  model TEXT,
  serial_number TEXT,
  purchase_date DATE,
  status TEXT NOT NULL DEFAULT 'operational' CHECK (status IN ('operational', 'maintenance', 'breakdown', 'retired')),
  next_service_date DATE,
  total_hours NUMERIC(10,1) NOT NULL DEFAULT 0 CHECK (total_hours >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  category TEXT NOT NULL CHECK (category IN ('diesel', 'electricity', 'salary', 'repairs', 'supplier_purchase', 'miscellaneous')),
  description TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_mode TEXT NOT NULL DEFAULT 'Cash' CHECK (payment_mode IN ('Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit')),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  machinery_id UUID REFERENCES public.machinery(id) ON DELETE SET NULL,
  reference_no TEXT,
  is_paid BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.maintenance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_date DATE NOT NULL DEFAULT CURRENT_DATE,
  machinery_id UUID NOT NULL REFERENCES public.machinery(id) ON DELETE RESTRICT,
  maintenance_type TEXT NOT NULL CHECK (maintenance_type IN ('scheduled', 'breakdown', 'repair', 'inspection')),
  description TEXT NOT NULL,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  downtime_hours NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (downtime_hours >= 0),
  next_service_date DATE,
  technician_name TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.diesel_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_date DATE NOT NULL DEFAULT CURRENT_DATE,
  record_type TEXT NOT NULL CHECK (record_type IN ('purchase', 'consumption')),
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  machinery_id UUID REFERENCES public.machinery(id) ON DELETE SET NULL,
  truck_id UUID REFERENCES public.trucks(id) ON DELETE SET NULL,
  equipment_label TEXT,
  litres NUMERIC(10,2) NOT NULL CHECK (litres > 0),
  rate_per_litre NUMERIC(10,2) DEFAULT 0 CHECK (rate_per_litre >= 0),
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  meter_reading NUMERIC(12,1),
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. STOCK & PRODUCTION
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stock_date DATE NOT NULL DEFAULT CURRENT_DATE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  opening_stock_tonnes NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (opening_stock_tonnes >= 0),
  production_tonnes NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (production_tonnes >= 0),
  sales_tonnes NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (sales_tonnes >= 0),
  wastage_tonnes NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (wastage_tonnes >= 0),
  closing_stock_tonnes NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (closing_stock_tonnes >= 0),
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (stock_date, product_id)
);

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  movement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('opening', 'production', 'sale', 'wastage', 'adjustment')),
  quantity_tonnes NUMERIC(12,3) NOT NULL,
  reference_type TEXT,
  reference_id UUID,
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.production (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  production_date DATE NOT NULL DEFAULT CURRENT_DATE,
  shift TEXT NOT NULL DEFAULT 'Day' CHECK (shift IN ('Day', 'Night', 'General')),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_tonnes NUMERIC(12,3) NOT NULL CHECK (quantity_tonnes > 0),
  machinery_id UUID REFERENCES public.machinery(id) ON DELETE SET NULL,
  crusher_hours NUMERIC(6,2) DEFAULT 0 CHECK (crusher_hours >= 0),
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 9. WORKERS, ATTENDANCE & SALARIES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  designation TEXT NOT NULL,
  phone TEXT NOT NULL,
  salary_type TEXT NOT NULL DEFAULT 'monthly' CHECK (salary_type IN ('monthly', 'daily')),
  base_salary NUMERIC(12,2) NOT NULL CHECK (base_salary > 0),
  join_date DATE NOT NULL DEFAULT CURRENT_DATE,
  advance_balance NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (advance_balance >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  worker_id UUID NOT NULL REFERENCES public.workers(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'leave')),
  overtime_hours NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (overtime_hours >= 0),
  notes TEXT,
  marked_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attendance_date, worker_id)
);

CREATE TABLE IF NOT EXISTS public.worker_advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  worker_id UUID NOT NULL REFERENCES public.workers(id) ON DELETE RESTRICT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  reason TEXT,
  payment_mode TEXT NOT NULL DEFAULT 'Cash',
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.salaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  salary_month TEXT NOT NULL, -- Format YYYY-MM
  worker_id UUID NOT NULL REFERENCES public.workers(id) ON DELETE RESTRICT,
  days_worked NUMERIC(5,1) NOT NULL DEFAULT 0 CHECK (days_worked >= 0),
  base_amount NUMERIC(12,2) NOT NULL CHECK (base_amount >= 0),
  overtime_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (overtime_amount >= 0),
  advance_deducted NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (advance_deducted >= 0),
  net_payable NUMERIC(12,2) NOT NULL CHECK (net_payable >= 0),
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('paid', 'partial', 'pending')),
  payment_date DATE,
  payment_mode TEXT DEFAULT 'Cash',
  notes TEXT,
  created_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (salary_month, worker_id)
);

-- ----------------------------------------------------------------------------
-- 10. AUDIT LOGS (IMMUTABLE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name TEXT NOT NULL,
  record_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'RPC', 'CONFIG')),
  old_data JSONB,
  new_data JSONB,
  performed_by UUID REFERENCES public.users(id),
  performed_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 11. INDEXES FOR PERFORMANCE
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_weighment_date ON public.weighment_records(weighment_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices(invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON public.invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_payments_date ON public.payments(payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_date_cat ON public.expenses(expense_date DESC, category);
CREATE INDEX IF NOT EXISTS idx_stock_date_prod ON public.stock(stock_date DESC, product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_prod ON public.stock_movements(product_id, movement_date DESC);
CREATE INDEX IF NOT EXISTS idx_production_date ON public.production(production_date DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON public.attendance(attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_diesel_date ON public.diesel_records(record_date DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON public.audit_logs(created_at DESC);

-- ----------------------------------------------------------------------------
-- 12. HELPER SECURITY & INTEGRITY FUNCTIONS
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.users WHERE id = auth.uid() AND is_active = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users WHERE id = auth.uid() AND is_active = TRUE
  );
$$;

-- Auto-create profile row on auth.users signup; first user becomes admin
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_users BOOLEAN;
  v_role TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.users) INTO v_has_users;
  IF NOT v_has_users THEN
    v_role := 'admin';
  ELSE
    v_role := COALESCE(NULLIF(NEW.raw_user_meta_data->>'role', ''), 'weighbridge_operator');
    IF v_role NOT IN ('admin', 'accountant', 'supervisor', 'weighbridge_operator') THEN
      v_role := 'weighbridge_operator';
    END IF;
  END IF;

  INSERT INTO public.users (id, email, full_name, phone, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'phone',
    v_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- Immutable protection for financial records & audit logs
CREATE OR REPLACE FUNCTION public.prevent_financial_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Financial and audit records (%) cannot be deleted. Use reversal or cancellation workflows.', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_no_delete_invoices ON public.invoices;
CREATE TRIGGER trg_no_delete_invoices
  BEFORE DELETE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_payments ON public.payments;
CREATE TRIGGER trg_no_delete_payments
  BEFORE DELETE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_expenses ON public.expenses;
CREATE TRIGGER trg_no_delete_expenses
  BEFORE DELETE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_no_delete_salaries ON public.salaries;
CREATE TRIGGER trg_no_delete_salaries
  BEFORE DELETE ON public.salaries
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.audit_logs;
CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_financial_delete();

-- Protect historical invoice amounts/rates from mutation after confirmation
CREATE OR REPLACE FUNCTION public.protect_invoice_financial_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
    NEW.invoice_number IS DISTINCT FROM OLD.invoice_number OR
    NEW.rate_per_tonne IS DISTINCT FROM OLD.rate_per_tonne OR
    NEW.net_weight_kg IS DISTINCT FROM OLD.net_weight_kg OR
    NEW.net_weight_tonnes IS DISTINCT FROM OLD.net_weight_tonnes OR
    NEW.original_amount IS DISTINCT FROM OLD.original_amount OR
    NEW.rounding_rule IS DISTINCT FROM OLD.rounding_rule OR
    NEW.rounding_adjustment IS DISTINCT FROM OLD.rounding_adjustment OR
    NEW.final_amount IS DISTINCT FROM OLD.final_amount
  ) THEN
    RAISE EXCEPTION 'Confirmed invoice weights, historical rates, and billed totals cannot be altered.';
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_invoice_fields ON public.invoices;
CREATE TRIGGER trg_protect_invoice_fields
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.protect_invoice_financial_fields();

-- Helper: Ensure daily stock row exists by carrying forward latest closing stock
CREATE OR REPLACE FUNCTION public.ensure_daily_stock_row(p_product_id UUID, p_date DATE)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stock_id UUID;
  v_prev_closing NUMERIC(12,3);
BEGIN
  SELECT id INTO v_stock_id
  FROM public.stock
  WHERE product_id = p_product_id AND stock_date = p_date;

  IF v_stock_id IS NOT NULL THEN
    RETURN v_stock_id;
  END IF;

  SELECT COALESCE(closing_stock_tonnes, 0) INTO v_prev_closing
  FROM public.stock
  WHERE product_id = p_product_id AND stock_date < p_date
  ORDER BY stock_date DESC
  LIMIT 1;

  v_prev_closing := COALESCE(v_prev_closing, 0);

  INSERT INTO public.stock (
    stock_date, product_id, opening_stock_tonnes,
    production_tonnes, sales_tonnes, wastage_tonnes, closing_stock_tonnes
  )
  VALUES (
    p_date, p_product_id, v_prev_closing,
    0, 0, 0, v_prev_closing
  )
  RETURNING id INTO v_stock_id;

  RETURN v_stock_id;
END;
$$;

-- Helper: Write audit log entry
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_table_name TEXT,
  p_record_id TEXT,
  p_action TEXT,
  p_old_data JSONB,
  p_new_data JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
BEGIN
  SELECT email INTO v_email FROM public.users WHERE id = auth.uid();
  INSERT INTO public.audit_logs (table_name, record_id, action, old_data, new_data, performed_by, performed_by_email)
  VALUES (p_table_name, p_record_id, p_action, p_old_data, p_new_data, auth.uid(), v_email);
END;
$$;

-- ----------------------------------------------------------------------------
-- 13. ATOMIC BUSINESS WORKFLOW RPCs
-- ----------------------------------------------------------------------------

-- A. Atomic Weighbridge Entry + Automatic Billing + Stock Deduction + Customer Ledger
CREATE OR REPLACE FUNCTION public.create_weighment_and_invoice(
  p_invoice_number TEXT,
  p_weighment_date DATE,
  p_truck_number TEXT,
  p_driver_name TEXT,
  p_customer_id UUID,
  p_product_id UUID,
  p_empty_weight_kg NUMERIC,
  p_loaded_weight_kg NUMERIC,
  p_payment_type TEXT DEFAULT 'pending', -- 'paid' | 'partial' | 'pending'
  p_paid_amount NUMERIC DEFAULT 0,
  p_payment_mode TEXT DEFAULT 'Cash',
  p_reference_no TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_truck_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_net_kg NUMERIC(12,2);
  v_net_tonnes NUMERIC(12,3);
  v_rate NUMERIC(12,2);
  v_rounding_rule INTEGER;
  v_invoice_prefix TEXT;
  v_next_seq INTEGER;
  v_invoice_no TEXT;
  v_weighment_no TEXT;
  v_original_amt NUMERIC(14,2);
  v_final_amt NUMERIC(14,2);
  v_round_adj NUMERIC(12,2);
  v_paid NUMERIC(14,2);
  v_pay_status TEXT;
  v_stock_id UUID;
  v_avail_stock NUMERIC(12,3);
  v_weighment_id UUID;
  v_invoice_id UUID;
  v_pay_no TEXT;
BEGIN
  v_role := public.current_user_role();
  IF v_role NOT IN ('admin', 'accountant', 'supervisor', 'weighbridge_operator') THEN
    RAISE EXCEPTION 'Unauthorized: Active user role required to create weighments and invoices.';
  END IF;

  IF p_empty_weight_kg IS NULL OR p_loaded_weight_kg IS NULL OR p_empty_weight_kg < 0 OR p_loaded_weight_kg <= 0 THEN
    RAISE EXCEPTION 'Invalid weights: Empty weight must be >= 0 and loaded weight > 0.';
  END IF;

  IF p_loaded_weight_kg < p_empty_weight_kg THEN
    RAISE EXCEPTION 'Business rule violation: Loaded weight (% kg) cannot be less than empty weight (% kg).', p_loaded_weight_kg, p_empty_weight_kg;
  END IF;

  v_net_kg := ROUND((p_loaded_weight_kg - p_empty_weight_kg)::numeric, 2);
  IF v_net_kg <= 0 THEN
    RAISE EXCEPTION 'Net weight must be greater than 0 kg.';
  END IF;
  v_net_tonnes := ROUND((v_net_kg / 1000.0)::numeric, 3);

  -- Lock settings row for sequential invoice numbering
  SELECT rounding_rule, invoice_prefix, next_invoice_seq
  INTO v_rounding_rule, v_invoice_prefix, v_next_seq
  FROM public.factory_settings
  WHERE id = 1
  FOR UPDATE;

  IF p_invoice_number IS NULL OR btrim(p_invoice_number) = '' THEN
    v_invoice_no := v_invoice_prefix || '-' || to_char(p_weighment_date, 'YYYYMMDD') || '-' || LPAD(v_next_seq::text, 4, '0');
    UPDATE public.factory_settings SET next_invoice_seq = v_next_seq + 1, updated_at = NOW() WHERE id = 1;
  ELSE
    v_invoice_no := upper(btrim(p_invoice_number));
    IF EXISTS (SELECT 1 FROM public.invoices WHERE invoice_number = v_invoice_no) THEN
      RAISE EXCEPTION 'Duplicate invoice number: % already exists.', v_invoice_no;
    END IF;
  END IF;

  -- Snapshot effective rate: latest price history on or before weighment_date, fallback to products.current_rate
  SELECT rate_per_tonne INTO v_rate
  FROM public.product_price_history
  WHERE product_id = p_product_id AND effective_from <= p_weighment_date
  ORDER BY effective_from DESC, created_at DESC
  LIMIT 1;

  IF v_rate IS NULL THEN
    SELECT current_rate INTO v_rate FROM public.products WHERE id = p_product_id AND is_active = TRUE;
  END IF;

  IF v_rate IS NULL OR v_rate <= 0 THEN
    RAISE EXCEPTION 'Active product rate not found for selected product.';
  END IF;

  -- Ensure daily stock row and check available stock
  v_stock_id := public.ensure_daily_stock_row(p_product_id, p_weighment_date);
  SELECT closing_stock_tonnes INTO v_avail_stock FROM public.stock WHERE id = v_stock_id FOR UPDATE;

  IF v_avail_stock < v_net_tonnes THEN
    RAISE EXCEPTION 'Insufficient stock! Available: % tonnes, Required: % tonnes. Record opening stock or production first.', v_avail_stock, v_net_tonnes;
  END IF;

  -- Billing & Rounding Calculation
  v_original_amt := ROUND((v_net_tonnes * v_rate)::numeric, 2);
  v_final_amt := ROUND((v_original_amt / v_rounding_rule)::numeric, 0) * v_rounding_rule;
  v_round_adj := ROUND((v_final_amt - v_original_amt)::numeric, 2);

  IF p_payment_type = 'paid' THEN
    v_paid := v_final_amt;
    v_pay_status := 'paid';
  ELSIF p_payment_type = 'partial' THEN
    v_paid := COALESCE(p_paid_amount, 0);
    IF v_paid <= 0 OR v_paid >= v_final_amt THEN
      RAISE EXCEPTION 'Partial payment amount must be greater than 0 and less than final invoice total (%).', v_final_amt;
    END IF;
    v_pay_status := 'partial';
  ELSE
    v_paid := 0;
    v_pay_status := 'pending';
  END IF;

  v_weighment_no := 'WB-' || to_char(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text, 1, 4);

  -- 1. Insert weighment record
  INSERT INTO public.weighment_records (
    weighment_number, weighment_date, truck_id, truck_number, driver_name,
    customer_id, product_id, empty_weight_kg, loaded_weight_kg,
    net_weight_kg, net_weight_tonnes, status, notes, created_by
  )
  VALUES (
    v_weighment_no, p_weighment_date, p_truck_id, upper(btrim(p_truck_number)), btrim(p_driver_name),
    p_customer_id, p_product_id, p_empty_weight_kg, p_loaded_weight_kg,
    v_net_kg, v_net_tonnes, 'billed', p_notes, auth.uid()
  )
  RETURNING id INTO v_weighment_id;

  -- 2. Insert invoice with historical rate snapshot
  INSERT INTO public.invoices (
    invoice_number, invoice_date, weighment_id, customer_id, product_id,
    truck_number, driver_name, net_weight_kg, net_weight_tonnes,
    rate_per_tonne, original_amount, rounding_rule, rounding_adjustment,
    final_amount, paid_amount, payment_status, status, notes, created_by
  )
  VALUES (
    v_invoice_no, p_weighment_date, v_weighment_id, p_customer_id, p_product_id,
    upper(btrim(p_truck_number)), btrim(p_driver_name), v_net_kg, v_net_tonnes,
    v_rate, v_original_amt, v_rounding_rule, v_round_adj,
    v_final_amt, v_paid, v_pay_status, 'confirmed', p_notes, auth.uid()
  )
  RETURNING id INTO v_invoice_id;

  -- 3. Record payment if paid > 0
  IF v_paid > 0 THEN
    v_pay_no := 'RCPT-' || to_char(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text, 1, 4);
    INSERT INTO public.payments (
      payment_number, payment_date, payment_type, invoice_id, customer_id,
      amount, payment_mode, reference_no, notes, created_by
    )
    VALUES (
      v_pay_no, p_weighment_date, 'customer_receipt', v_invoice_id, p_customer_id,
      v_paid, COALESCE(p_payment_mode, 'Cash'), p_reference_no, 'Payment at weighbridge billing for ' || v_invoice_no, auth.uid()
    );
  END IF;

  -- 4. Deduct stock & log movement
  UPDATE public.stock
  SET
    sales_tonnes = sales_tonnes + v_net_tonnes,
    closing_stock_tonnes = closing_stock_tonnes - v_net_tonnes,
    updated_at = NOW()
  WHERE id = v_stock_id;

  -- Also propagate closing stock adjustment to any future dated stock rows if backdated
  UPDATE public.stock
  SET
    opening_stock_tonnes = opening_stock_tonnes - v_net_tonnes,
    closing_stock_tonnes = closing_stock_tonnes - v_net_tonnes,
    updated_at = NOW()
  WHERE product_id = p_product_id AND stock_date > p_weighment_date;

  INSERT INTO public.stock_movements (
    movement_date, product_id, movement_type, quantity_tonnes,
    reference_type, reference_id, notes, created_by
  )
  VALUES (
    p_weighment_date, p_product_id, 'sale', -v_net_tonnes,
    'invoice', v_invoice_id, 'Sold via ' || v_invoice_no || ' (' || upper(btrim(p_truck_number)) || ')', auth.uid()
  );

  -- 5. Update customer outstanding balance
  UPDATE public.customers
  SET
    outstanding_balance = outstanding_balance + (v_final_amt - v_paid),
    updated_at = NOW()
  WHERE id = p_customer_id;

  -- 6. Audit Log
  PERFORM public.write_audit_log(
    'invoices',
    v_invoice_id::text,
    'RPC',
    NULL,
    jsonb_build_object(
      'invoice_number', v_invoice_no,
      'weighment_number', v_weighment_no,
      'net_weight_tonnes', v_net_tonnes,
      'rate_per_tonne', v_rate,
      'final_amount', v_final_amt,
      'paid_amount', v_paid
    )
  );

  RETURN jsonb_build_object(
    'weighment_id', v_weighment_id,
    'invoice_id', v_invoice_id,
    'invoice_number', v_invoice_no,
    'net_weight_kg', v_net_kg,
    'net_weight_tonnes', v_net_tonnes,
    'rate_per_tonne', v_rate,
    'original_amount', v_original_amt,
    'rounding_adjustment', v_round_adj,
    'final_amount', v_final_amt,
    'paid_amount', v_paid,
    'payment_status', v_pay_status
  );
END;
$$;

-- B. Record Customer Payment Against Invoice or Account
CREATE OR REPLACE FUNCTION public.record_customer_payment(
  p_customer_id UUID,
  p_amount NUMERIC,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_invoice_id UUID DEFAULT NULL,
  p_payment_mode TEXT DEFAULT 'Cash',
  p_reference_no TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_inv RECORD;
  v_pay_id UUID;
  v_pay_no TEXT;
  v_new_paid NUMERIC(14,2);
  v_new_status TEXT;
BEGIN
  v_role := public.current_user_role();
  IF v_role NOT IN ('admin', 'accountant', 'weighbridge_operator') THEN
    RAISE EXCEPTION 'Unauthorized to record customer payments.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice not found.';
    END IF;
    IF p_amount > (v_inv.final_amount - v_inv.paid_amount) THEN
      RAISE EXCEPTION 'Payment (%s) exceeds invoice pending balance (%s).', p_amount, (v_inv.final_amount - v_inv.paid_amount);
    END IF;

    v_new_paid := v_inv.paid_amount + p_amount;
    v_new_status := CASE WHEN v_new_paid >= v_inv.final_amount THEN 'paid' ELSE 'partial' END;

    UPDATE public.invoices
    SET paid_amount = v_new_paid, payment_status = v_new_status
    WHERE id = p_invoice_id;
  END IF;

  v_pay_no := 'RCPT-' || to_char(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text, 1, 4);

  INSERT INTO public.payments (
    payment_number, payment_date, payment_type, invoice_id, customer_id,
    amount, payment_mode, reference_no, notes, created_by
  )
  VALUES (
    v_pay_no, p_payment_date, 'customer_receipt', p_invoice_id, p_customer_id,
    p_amount, p_payment_mode, p_reference_no, p_notes, auth.uid()
  )
  RETURNING id INTO v_pay_id;

  UPDATE public.customers
  SET outstanding_balance = GREATEST(outstanding_balance - p_amount, 0), updated_at = NOW()
  WHERE id = p_customer_id;

  PERFORM public.write_audit_log(
    'payments',
    v_pay_id::text,
    'INSERT',
    NULL,
    jsonb_build_object('payment_number', v_pay_no, 'customer_id', p_customer_id, 'invoice_id', p_invoice_id, 'amount', p_amount)
  );

  RETURN jsonb_build_object('payment_id', v_pay_id, 'payment_number', v_pay_no);
END;
$$;

-- C. Record Production Entry (Updates Stock Automatically)
CREATE OR REPLACE FUNCTION public.record_production_entry(
  p_production_date DATE,
  p_shift TEXT,
  p_product_id UUID,
  p_quantity_tonnes NUMERIC,
  p_machinery_id UUID DEFAULT NULL,
  p_crusher_hours NUMERIC DEFAULT 0,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_prod_id UUID;
  v_stock_id UUID;
BEGIN
  v_role := public.current_user_role();
  IF v_role NOT IN ('admin', 'supervisor') THEN
    RAISE EXCEPTION 'Unauthorized: Only Admin or Supervisor can record production.';
  END IF;

  IF p_quantity_tonnes IS NULL OR p_quantity_tonnes <= 0 THEN
    RAISE EXCEPTION 'Production quantity must be greater than 0 tonnes.';
  END IF;

  INSERT INTO public.production (
    production_date, shift, product_id, quantity_tonnes,
    machinery_id, crusher_hours, notes, created_by
  )
  VALUES (
    p_production_date, p_shift, p_product_id, ROUND(p_quantity_tonnes::numeric, 3),
    p_machinery_id, COALESCE(p_crusher_hours, 0), p_notes, auth.uid()
  )
  RETURNING id INTO v_prod_id;

  v_stock_id := public.ensure_daily_stock_row(p_product_id, p_production_date);

  UPDATE public.stock
  SET
    production_tonnes = production_tonnes + ROUND(p_quantity_tonnes::numeric, 3),
    closing_stock_tonnes = closing_stock_tonnes + ROUND(p_quantity_tonnes::numeric, 3),
    updated_at = NOW()
  WHERE id = v_stock_id;

  UPDATE public.stock
  SET
    opening_stock_tonnes = opening_stock_tonnes + ROUND(p_quantity_tonnes::numeric, 3),
    closing_stock_tonnes = closing_stock_tonnes + ROUND(p_quantity_tonnes::numeric, 3),
    updated_at = NOW()
  WHERE product_id = p_product_id AND stock_date > p_production_date;

  INSERT INTO public.stock_movements (
    movement_date, product_id, movement_type, quantity_tonnes,
    reference_type, reference_id, notes, created_by
  )
  VALUES (
    p_production_date, p_product_id, 'production', ROUND(p_quantity_tonnes::numeric, 3),
    'production', v_prod_id, 'Crusher production (' || p_shift || ' shift)', auth.uid()
  );

  PERFORM public.write_audit_log(
    'production', v_prod_id::text, 'INSERT', NULL,
    jsonb_build_object('product_id', p_product_id, 'quantity_tonnes', p_quantity_tonnes, 'date', p_production_date)
  );

  RETURN v_prod_id;
END;
$$;

-- D. Record Stock Opening / Wastage / Adjustment
CREATE OR REPLACE FUNCTION public.record_stock_adjustment(
  p_date DATE,
  p_product_id UUID,
  p_movement_type TEXT, -- 'opening' | 'wastage' | 'adjustment'
  p_quantity_tonnes NUMERIC,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_stock_id UUID;
  v_curr_closing NUMERIC(12,3);
  v_delta NUMERIC(12,3);
  v_mov_id UUID;
BEGIN
  v_role := public.current_user_role();
  IF v_role NOT IN ('admin', 'supervisor', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized to adjust stock.';
  END IF;

  IF p_quantity_tonnes IS NULL OR p_quantity_tonnes <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than 0 tonnes.';
  END IF;

  v_stock_id := public.ensure_daily_stock_row(p_product_id, p_date);
  SELECT closing_stock_tonnes INTO v_curr_closing FROM public.stock WHERE id = v_stock_id FOR UPDATE;

  IF p_movement_type = 'wastage' THEN
    IF v_curr_closing < p_quantity_tonnes THEN
      RAISE EXCEPTION 'Wastage (% t) cannot exceed available closing stock (% t).', p_quantity_tonnes, v_curr_closing;
    END IF;
    v_delta := -ROUND(p_quantity_tonnes::numeric, 3);
    UPDATE public.stock
    SET wastage_tonnes = wastage_tonnes + ROUND(p_quantity_tonnes::numeric, 3),
        closing_stock_tonnes = closing_stock_tonnes - ROUND(p_quantity_tonnes::numeric, 3),
        updated_at = NOW()
    WHERE id = v_stock_id;
  ELSIF p_movement_type = 'opening' THEN
    v_delta := ROUND(p_quantity_tonnes::numeric, 3);
    UPDATE public.stock
    SET opening_stock_tonnes = opening_stock_tonnes + v_delta,
        closing_stock_tonnes = closing_stock_tonnes + v_delta,
        updated_at = NOW()
    WHERE id = v_stock_id;
  ELSE
    v_delta := ROUND(p_quantity_tonnes::numeric, 3);
    UPDATE public.stock
    SET closing_stock_tonnes = closing_stock_tonnes + v_delta,
        updated_at = NOW()
    WHERE id = v_stock_id;
  END IF;

  UPDATE public.stock
  SET opening_stock_tonnes = GREATEST(opening_stock_tonnes + v_delta, 0),
      closing_stock_tonnes = GREATEST(closing_stock_tonnes + v_delta, 0),
      updated_at = NOW()
  WHERE product_id = p_product_id AND stock_date > p_date;

  INSERT INTO public.stock_movements (
    movement_date, product_id, movement_type, quantity_tonnes, notes, created_by
  )
  VALUES (
    p_date, p_product_id, p_movement_type, v_delta, p_notes, auth.uid()
  )
  RETURNING id INTO v_mov_id;

  PERFORM public.write_audit_log(
    'stock', v_stock_id::text, 'RPC', NULL,
    jsonb_build_object('movement_type', p_movement_type, 'delta_tonnes', v_delta, 'notes', p_notes)
  );

  RETURN v_mov_id;
END;
$$;

-- E. Update Product Price (Preserves historical invoices!)
CREATE OR REPLACE FUNCTION public.update_product_price(
  p_product_id UUID,
  p_new_rate NUMERIC,
  p_effective_from DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_old_rate NUMERIC(12,2);
  v_hist_id UUID;
BEGIN
  v_role := public.current_user_role();
  IF v_role NOT IN ('admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only Admin or Accountant can update product rates.';
  END IF;

  IF p_new_rate IS NULL OR p_new_rate <= 0 THEN
    RAISE EXCEPTION 'Rate per tonne must be greater than zero.';
  END IF;

  SELECT current_rate INTO v_old_rate FROM public.products WHERE id = p_product_id;

  INSERT INTO public.product_price_history (product_id, rate_per_tonne, effective_from, notes, changed_by)
  VALUES (p_product_id, p_new_rate, p_effective_from, p_notes, auth.uid())
  RETURNING id INTO v_hist_id;

  IF p_effective_from <= CURRENT_DATE THEN
    UPDATE public.products SET current_rate = p_new_rate, updated_at = NOW() WHERE id = p_product_id;
  END IF;

  PERFORM public.write_audit_log(
    'products', p_product_id::text, 'UPDATE',
    jsonb_build_object('rate_per_tonne', v_old_rate),
    jsonb_build_object('rate_per_tonne', p_new_rate, 'effective_from', p_effective_from)
  );

  RETURN v_hist_id;
END;
$$;

-- F. Record Supplier Purchase or Payment
CREATE OR REPLACE FUNCTION public.record_supplier_transaction(
  p_supplier_id UUID,
  p_tx_type TEXT, -- 'purchase' | 'payment'
  p_date DATE,
  p_amount NUMERIC,
  p_description TEXT,
  p_payment_mode TEXT DEFAULT 'Cash',
  p_is_paid_immediately BOOLEAN DEFAULT FALSE,
  p_reference_no TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_sup RECORD;
  v_exp_id UUID;
  v_pay_id UUID;
  v_pay_no TEXT;
BEGIN
  v_role := public.current_user_role();
  IF v_role NOT IN ('admin', 'accountant') THEN
    RAISE EXCEPTION 'Unauthorized: Only Admin or Accountant can record supplier transactions.';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be greater than zero.';
  END IF;

  SELECT * INTO v_sup FROM public.suppliers WHERE id = p_supplier_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Supplier not found.';
  END IF;

  IF p_tx_type = 'purchase' THEN
    INSERT INTO public.expenses (
      expense_date, category, description, amount, payment_mode,
      supplier_id, reference_no, is_paid, created_by
    )
    VALUES (
      p_date, 'supplier_purchase', p_description, p_amount,
      CASE WHEN p_is_paid_immediately THEN p_payment_mode ELSE 'Credit' END,
      p_supplier_id, p_reference_no, p_is_paid_immediately, auth.uid()
    )
    RETURNING id INTO v_exp_id;

    UPDATE public.suppliers
    SET
      total_purchases = total_purchases + p_amount,
      pending_balance = pending_balance + CASE WHEN p_is_paid_immediately THEN 0 ELSE p_amount END,
      updated_at = NOW()
    WHERE id = p_supplier_id;

    PERFORM public.write_audit_log('suppliers', p_supplier_id::text, 'RPC', NULL, jsonb_build_object('type', 'purchase', 'amount', p_amount, 'paid', p_is_paid_immediately));
    RETURN jsonb_build_object('expense_id', v_exp_id);
  ELSE
    IF p_amount > v_sup.pending_balance THEN
      RAISE EXCEPTION 'Payment (%) exceeds supplier pending balance (%).', p_amount, v_sup.pending_balance;
    END IF;

    v_pay_no := 'SPAY-' || to_char(NOW(), 'YYYYMMDDHH24MISS') || '-' || substr(gen_random_uuid()::text, 1, 4);
    INSERT INTO public.payments (
      payment_number, payment_date, payment_type, supplier_id,
      amount, payment_mode, reference_no, notes, created_by
    )
    VALUES (
      v_pay_no, p_date, 'supplier_payment', p_supplier_id,
      p_amount, p_payment_mode, p_reference_no, p_description, auth.uid()
    )
    RETURNING id INTO v_pay_id;

    UPDATE public.suppliers
    SET pending_balance = pending_balance - p_amount, updated_at = NOW()
    WHERE id = p_supplier_id;

    PERFORM public.write_audit_log('payments', v_pay_id::text, 'INSERT', NULL, jsonb_build_object('payment_number', v_pay_no, 'supplier_id', p_supplier_id, 'amount', p_amount));
    RETURN jsonb_build_object('payment_id', v_pay_id, 'payment_number', v_pay_no);
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 14. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trucks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weighment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.machinery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diesel_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_advances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Users table
CREATE POLICY "Active users view profiles" ON public.users
  FOR SELECT USING (public.is_active_user() OR id = auth.uid());
CREATE POLICY "Admin manages users" ON public.users
  FOR ALL USING (public.current_user_role() = 'admin') WITH CHECK (public.current_user_role() = 'admin');

-- Factory settings
CREATE POLICY "Active users read settings" ON public.factory_settings
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin updates settings" ON public.factory_settings
  FOR UPDATE USING (public.current_user_role() = 'admin') WITH CHECK (public.current_user_role() = 'admin');

-- Products & Price History
CREATE POLICY "Active users read products" ON public.products
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin accountant manage products" ON public.products
  FOR ALL USING (public.current_user_role() IN ('admin', 'accountant'))
  WITH CHECK (public.current_user_role() IN ('admin', 'accountant'));

CREATE POLICY "Active users read price history" ON public.product_price_history
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin accountant insert price history" ON public.product_price_history
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant'));

-- Customers & Trucks
CREATE POLICY "Active users read customers" ON public.customers
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Staff manage customers" ON public.customers
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'weighbridge_operator'));
CREATE POLICY "Admin accountant update customers" ON public.customers
  FOR UPDATE USING (public.current_user_role() IN ('admin', 'accountant', 'weighbridge_operator'));

CREATE POLICY "Active users read trucks" ON public.trucks
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Staff manage trucks" ON public.trucks
  FOR ALL USING (public.current_user_role() IN ('admin', 'supervisor', 'weighbridge_operator'))
  WITH CHECK (public.current_user_role() IN ('admin', 'supervisor', 'weighbridge_operator'));

-- Suppliers
CREATE POLICY "Active users read suppliers" ON public.suppliers
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin accountant manage suppliers" ON public.suppliers
  FOR ALL USING (public.current_user_role() IN ('admin', 'accountant'))
  WITH CHECK (public.current_user_role() IN ('admin', 'accountant'));

-- Weighments, Invoices, Payments (No DELETE allowed on financial records)
CREATE POLICY "Active users read weighments" ON public.weighment_records
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Operators insert weighments" ON public.weighment_records
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'supervisor', 'weighbridge_operator'));

CREATE POLICY "Active users read invoices" ON public.invoices
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Staff insert invoices" ON public.invoices
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'supervisor', 'weighbridge_operator'));
CREATE POLICY "Admin accountant update invoice payment status" ON public.invoices
  FOR UPDATE USING (public.current_user_role() IN ('admin', 'accountant'));

CREATE POLICY "Active users read payments" ON public.payments
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Staff insert payments" ON public.payments
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'weighbridge_operator'));

-- Expenses
CREATE POLICY "Active users read expenses" ON public.expenses
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin accountant supervisor insert expenses" ON public.expenses
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'supervisor'));
CREATE POLICY "Admin updates expenses" ON public.expenses
  FOR UPDATE USING (public.current_user_role() = 'admin');

-- Stock & Production
CREATE POLICY "Active users read stock" ON public.stock
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Staff manage stock" ON public.stock
  FOR ALL USING (public.current_user_role() IN ('admin', 'accountant', 'supervisor'))
  WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'supervisor'));

CREATE POLICY "Active users read stock movements" ON public.stock_movements
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Staff insert stock movements" ON public.stock_movements
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant', 'supervisor', 'weighbridge_operator'));

CREATE POLICY "Active users read production" ON public.production
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin supervisor insert production" ON public.production
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'supervisor'));

-- Workers, Attendance, Advances, Salaries
CREATE POLICY "Active users read workers" ON public.workers
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin supervisor accountant manage workers" ON public.workers
  FOR ALL USING (public.current_user_role() IN ('admin', 'supervisor', 'accountant'))
  WITH CHECK (public.current_user_role() IN ('admin', 'supervisor', 'accountant'));

CREATE POLICY "Active users read attendance" ON public.attendance
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin supervisor manage attendance" ON public.attendance
  FOR ALL USING (public.current_user_role() IN ('admin', 'supervisor'))
  WITH CHECK (public.current_user_role() IN ('admin', 'supervisor'));

CREATE POLICY "Active users read advances" ON public.worker_advances
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin accountant insert advances" ON public.worker_advances
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant'));

CREATE POLICY "Active users read salaries" ON public.salaries
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin accountant manage salaries" ON public.salaries
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'accountant'));
CREATE POLICY "Admin accountant update salaries" ON public.salaries
  FOR UPDATE USING (public.current_user_role() IN ('admin', 'accountant'));

-- Machinery, Maintenance & Diesel
CREATE POLICY "Active users read machinery" ON public.machinery
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin supervisor manage machinery" ON public.machinery
  FOR ALL USING (public.current_user_role() IN ('admin', 'supervisor'))
  WITH CHECK (public.current_user_role() IN ('admin', 'supervisor'));

CREATE POLICY "Active users read maintenance" ON public.maintenance
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin supervisor insert maintenance" ON public.maintenance
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'supervisor', 'accountant'));

CREATE POLICY "Active users read diesel" ON public.diesel_records
  FOR SELECT USING (public.is_active_user());
CREATE POLICY "Admin supervisor accountant insert diesel" ON public.diesel_records
  FOR INSERT WITH CHECK (public.current_user_role() IN ('admin', 'supervisor', 'accountant'));

-- Audit Logs (Read-only for admin & accountant; append-only)
CREATE POLICY "Admin accountant read audit logs" ON public.audit_logs
  FOR SELECT USING (public.current_user_role() IN ('admin', 'accountant'));
CREATE POLICY "Active users append audit logs" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_active_user());
