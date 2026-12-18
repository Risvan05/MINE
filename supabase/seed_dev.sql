-- ============================================================================
-- DEVELOPMENT SAMPLE DATA ONLY (Optional)
-- ============================================================================
-- Run AFTER schema.sql if you want realistic sample data to test the ERP.
-- To remove all sample data before going live, run supabase/cleanup_dev.sql.
-- ============================================================================

DO $$
DECLARE
  v_msand_id UUID;
  v_psand_id UUID;
  v_cust1 UUID := '11111111-1111-4111-8111-111111111101';
  v_cust2 UUID := '11111111-1111-4111-8111-111111111102';
  v_cust3 UUID := '11111111-1111-4111-8111-111111111103';
  v_sup1 UUID  := '22222222-2222-4222-8222-222222222201';
  v_sup2 UUID  := '22222222-2222-4222-8222-222222222202';
  v_mach1 UUID := '33333333-3333-4333-8333-333333333301';
  v_mach2 UUID := '33333333-3333-4333-8333-333333333302';
  v_mach3 UUID := '33333333-3333-4333-8333-333333333303';
  v_trk1 UUID  := '44444444-4444-4444-8444-444444444401';
  v_trk2 UUID  := '44444444-4444-4444-8444-444444444402';
  v_wrk1 UUID  := '55555555-5555-4555-8555-555555555501';
  v_wrk2 UUID  := '55555555-5555-4555-8555-555555555502';
  v_wrk3 UUID  := '55555555-5555-4555-8555-555555555503';
  v_wb1 UUID   := '66666666-6666-4666-8666-666666666601';
  v_wb2 UUID   := '66666666-6666-4666-8666-666666666602';
  v_inv1 UUID  := '77777777-7777-4777-8777-777777777701';
  v_inv2 UUID  := '77777777-7777-4777-8777-777777777702';
BEGIN
  SELECT id INTO v_msand_id FROM public.products WHERE code = 'MSAND';
  SELECT id INTO v_psand_id FROM public.products WHERE code = 'PSAND';

  -- Customers
  INSERT INTO public.customers (id, name, company_name, phone, address, gst_number, credit_limit, outstanding_balance)
  VALUES
    (v_cust1, 'Rajesh Builders', 'Rajesh Infra & Concrete Pvt Ltd', '9845011223', 'Plot 14, Peenya Industrial Estate, Bengaluru', '29AAACR5055K1Z8', 500000, 12540),
    (v_cust2, 'Kaveri ReadyMix', 'Kaveri RMC Solutions', '9900122334', 'Hosur Road, Bommasandra, Bengaluru', '29AABCK1234F1Z2', 750000, 0),
    (v_cust3, 'Nandi Constructions', 'Nandi Civil Works', '9739044556', 'Yelahanka New Town, Bengaluru', '29AADCN9988L1Z5', 300000, 0)
  ON CONFLICT (id) DO NOTHING;

  -- Suppliers
  INSERT INTO public.suppliers (id, name, category, phone, address, gst_number, total_purchases, pending_balance)
  VALUES
    (v_sup1, 'Bharat Petroleum Bulk Depot', 'Diesel & Fuel', '9880055667', 'NH-48 Highway Bunk, Nelamangala', '29AAACB1122G1Z1', 184000, 46000),
    (v_sup2, 'Metso Quarry Spares Co.', 'Spares & Maintenance', '9844077889', 'SP Road Industrial Mart, Bengaluru', '29AABCM3344H1Z9', 62500, 15000)
  ON CONFLICT (id) DO NOTHING;

  -- Trucks
  INSERT INTO public.trucks (id, truck_number, owner_name, driver_name, driver_phone, default_tare_weight_kg, capacity_tonnes)
  VALUES
    (v_trk1, 'KA-01-AB-4521', 'Sri Murugan Transport', 'Mahesh Kumar', '9845112201', 9450, 25),
    (v_trk2, 'KA-52-C-8890', 'Kaveri Fleet', 'Suresh Gowda', '9845112202', 11200, 32)
  ON CONFLICT (id) DO NOTHING;

  -- Machinery
  INSERT INTO public.machinery (id, machine_code, name, machine_type, model, purchase_date, status, next_service_date, total_hours)
  VALUES
    (v_mach1, 'MCH-01', 'Primary Jaw Crusher 110TPH', 'Primary Crusher', 'Terex Jaques JW42', CURRENT_DATE - 720, 'operational', CURRENT_DATE + 12, 3420.5),
    (v_mach2, 'MCH-02', 'VSI Sand Maker', 'VSI Crusher', 'Metso Barmac B7150', CURRENT_DATE - 540, 'operational', CURRENT_DATE + 5, 2890.0),
    (v_mach3, 'MCH-03', 'CAT 950 Wheel Loader', 'Wheel Loader', 'Caterpillar 950GC', CURRENT_DATE - 400, 'maintenance', CURRENT_DATE, 2115.0)
  ON CONFLICT (id) DO NOTHING;

  -- Workers
  INSERT INTO public.workers (id, worker_code, full_name, designation, phone, salary_type, base_salary, join_date, advance_balance)
  VALUES
    (v_wrk1, 'EMP-01', 'Ramesh Naik', 'Crusher Operator', '9740011001', 'monthly', 24000, CURRENT_DATE - 365, 2000),
    (v_wrk2, 'EMP-02', 'Venkatesh S', 'Loader Driver', '9740011002', 'monthly', 22000, CURRENT_DATE - 300, 0),
    (v_wrk3, 'EMP-03', 'Manjunath K', 'Plant Helper', '9740011003', 'daily', 750, CURRENT_DATE - 180, 500)
  ON CONFLICT (id) DO NOTHING;

  -- Stock & Production (Today & Yesterday)
  INSERT INTO public.production (production_date, shift, product_id, quantity_tonnes, machinery_id, crusher_hours, notes)
  VALUES
    (CURRENT_DATE - 1, 'Day', v_msand_id, 420.000, v_mach1, 9.5, 'Regular crusher shift'),
    (CURRENT_DATE - 1, 'Day', v_psand_id, 210.000, v_mach2, 8.0, 'Fine screen P-Sand batch'),
    (CURRENT_DATE, 'Day', v_msand_id, 380.000, v_mach1, 8.5, 'Morning production'),
    (CURRENT_DATE, 'Day', v_psand_id, 195.000, v_mach2, 7.5, 'Morning P-Sand screening');

  INSERT INTO public.stock (stock_date, product_id, opening_stock_tonnes, production_tonnes, sales_tonnes, wastage_tonnes, closing_stock_tonnes)
  VALUES
    (CURRENT_DATE - 1, v_msand_id, 500.000, 420.000, 22.000, 3.000, 895.000),
    (CURRENT_DATE - 1, v_psand_id, 300.000, 210.000, 0.000, 2.000, 508.000),
    (CURRENT_DATE, v_msand_id, 895.000, 380.000, 0.000, 0.000, 1275.000),
    (CURRENT_DATE, v_psand_id, 508.000, 195.000, 18.500, 0.000, 684.500)
  ON CONFLICT (stock_date, product_id) DO NOTHING;

  -- Sample Weighments & Invoices
  INSERT INTO public.weighment_records (id, weighment_number, weighment_date, truck_id, truck_number, driver_name, customer_id, product_id, empty_weight_kg, loaded_weight_kg, net_weight_kg, net_weight_tonnes, status)
  VALUES
    (v_wb1, 'WB-DEV-0001', CURRENT_DATE - 1, v_trk1, 'KA-01-AB-4521', 'Mahesh Kumar', v_cust1, v_msand_id, 9450, 31450, 22000, 22.000, 'billed'),
    (v_wb2, 'WB-DEV-0002', CURRENT_DATE, v_trk2, 'KA-52-C-8890', 'Suresh Gowda', v_cust2, v_psand_id, 11200, 29700, 18500, 18.500, 'billed')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.invoices (id, invoice_number, invoice_date, weighment_id, customer_id, product_id, truck_number, driver_name, net_weight_kg, net_weight_tonnes, rate_per_tonne, original_amount, rounding_rule, rounding_adjustment, final_amount, paid_amount, payment_status)
  VALUES
    (v_inv1, 'INV-DEV-1001', CURRENT_DATE - 1, v_wb1, v_cust1, v_msand_id, 'KA-01-AB-4521', 'Mahesh Kumar', 22000, 22.000, 950.00, 20900.00, 5, 0.00, 20900.00, 8360.00, 'partial'),
    (v_inv2, 'INV-DEV-1002', CURRENT_DATE, v_wb2, v_cust2, v_psand_id, 'KA-52-C-8890', 'Suresh Gowda', 18500, 18.500, 1150.00, 21275.00, 5, 0.00, 21275.00, 21275.00, 'paid')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.payments (payment_number, payment_date, payment_type, invoice_id, customer_id, amount, payment_mode, reference_no, notes)
  VALUES
    ('RCPT-DEV-01', CURRENT_DATE - 1, 'customer_receipt', v_inv1, v_cust1, 8360.00, 'UPI', 'UPI-448120', 'Partial advance payment'),
    ('RCPT-DEV-02', CURRENT_DATE, 'customer_receipt', v_inv2, v_cust2, 21275.00, 'RTGS/NEFT', 'NEFT-992103', 'Full settlement')
  ON CONFLICT (payment_number) DO NOTHING;

  -- Sample Expenses, Diesel, Maintenance & Attendance
  INSERT INTO public.expenses (expense_date, category, description, amount, payment_mode, supplier_id, is_paid)
  VALUES
    (CURRENT_DATE - 2, 'electricity', 'BESCOM HT Industrial Power Bill', 68400.00, 'Bank Transfer', NULL, TRUE),
    (CURRENT_DATE - 1, 'diesel', 'Bulk Diesel Purchase 1000L @ 92/L', 92000.00, 'Credit', v_sup1, FALSE),
    (CURRENT_DATE, 'repairs', 'Conveyor belt roller replacement', 7450.00, 'Cash', v_sup2, TRUE);

  INSERT INTO public.diesel_records (record_date, record_type, supplier_id, machinery_id, equipment_label, litres, rate_per_litre, total_amount, meter_reading, notes)
  VALUES
    (CURRENT_DATE - 1, 'purchase', v_sup1, NULL, 'Main Skid Tank', 1000.00, 92.00, 92000.00, NULL, 'Bulk tanker delivery'),
    (CURRENT_DATE, 'consumption', NULL, v_mach3, 'CAT 950 Wheel Loader', 145.00, 92.00, 13340.00, 2115.0, 'Day shift refueling');

  INSERT INTO public.maintenance (service_date, machinery_id, maintenance_type, description, cost, supplier_id, downtime_hours, next_service_date, technician_name)
  VALUES
    (CURRENT_DATE, v_mach3, 'scheduled', '500-hour hydraulic oil & filter service', 12500.00, v_sup2, 3.5, CURRENT_DATE + 45, 'Prakash Mechanics');

  INSERT INTO public.attendance (attendance_date, worker_id, status, overtime_hours)
  VALUES
    (CURRENT_DATE, v_wrk1, 'present', 2.0),
    (CURRENT_DATE, v_wrk2, 'present', 0.0),
    (CURRENT_DATE, v_wrk3, 'half_day', 0.0)
  ON CONFLICT (attendance_date, worker_id) DO NOTHING;
END $$;
