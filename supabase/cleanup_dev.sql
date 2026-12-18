-- ============================================================================
-- CLEANUP DEVELOPMENT SAMPLE DATA
-- ============================================================================
-- Warning: This clears transactional and master sample data while keeping your
-- user accounts, factory_settings, and core products (M-Sand & P-Sand).
-- Triggers protecting deletes on financial tables are temporarily bypassed.
-- ============================================================================

ALTER TABLE public.invoices DISABLE TRIGGER trg_no_delete_invoices;
ALTER TABLE public.payments DISABLE TRIGGER trg_no_delete_payments;
ALTER TABLE public.expenses DISABLE TRIGGER trg_no_delete_expenses;
ALTER TABLE public.salaries DISABLE TRIGGER trg_no_delete_salaries;
ALTER TABLE public.audit_logs DISABLE TRIGGER trg_immutable_audit_logs;

TRUNCATE TABLE
  public.audit_logs,
  public.payments,
  public.invoices,
  public.weighment_records,
  public.stock_movements,
  public.stock,
  public.production,
  public.diesel_records,
  public.maintenance,
  public.expenses,
  public.attendance,
  public.worker_advances,
  public.salaries,
  public.workers,
  public.machinery,
  public.trucks,
  public.suppliers,
  public.customers
RESTART IDENTITY CASCADE;

UPDATE public.factory_settings SET next_invoice_seq = 1001;

ALTER TABLE public.invoices ENABLE TRIGGER trg_no_delete_invoices;
ALTER TABLE public.payments ENABLE TRIGGER trg_no_delete_payments;
ALTER TABLE public.expenses ENABLE TRIGGER trg_no_delete_expenses;
ALTER TABLE public.salaries ENABLE TRIGGER trg_no_delete_salaries;
ALTER TABLE public.audit_logs ENABLE TRIGGER trg_immutable_audit_logs;
