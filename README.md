# CrusherPro ERP — M-Sand & P-Sand Mining Factory Management System

A full-stack industrial ERP web application built with **React.js (JavaScript)**, **Tailwind CSS**, **Supabase (PostgreSQL + Auth + RLS)**, **Recharts**, **jsPDF**, and **SheetJS** to replace Excel-based operations for M-Sand & P-Sand crushing plants.

## Included Modules (All 15 Implemented & Database-Connected)

1. **Dashboard**: Live today/monthly sales, production totals, M-Sand vs P-Sand split, available stock, customer credit, expenses, pending payables, truck count, and Recharts visualizations.
2. **Truck Weighbridge**: Tare/gross weight entry, non-negative net weight validation (`loaded >= empty`), automatic kg-to-tonnes conversion (`1000 kg = 1 tonne`), registered truck auto-fill, and instant stock verification.
3. **Automatic Billing**: Fetches effective product rate per tonne, applies configurable rounding (`₹1`, `₹5`, or `₹10`), displays original amount, adjustment & final total, prevents duplicate invoice numbers, supports Full/Partial/Pending payments, and exports PDF invoices.
4. **Products & Prices**: Manage M-Sand & P-Sand rates with effective dates and price revision logs. Invoices snapshot `rate_per_tonne` so historical bills never change.
5. **Stock Management**: Separate M-Sand and P-Sand daily ledgers (opening, production, sales, wastage, closing) with automatic deduction on confirmed sales.
6. **Production**: Daily shift-wise production entries linked to crusher machinery, automatically incrementing stock.
7. **Customers**: Directory, GSTIN, credit limit, purchase & payment history, and balance collection.
8. **Suppliers**: Vendor directory, purchases, and pending balance settlement.
9. **Credit & Debit**: Receivables, payment receipts, categorized expenses (diesel, electricity, salary, repairs, miscellaneous).
10. **Workers & Payroll**: Registration, daily attendance (Present/Half-Day/Leave/Absent), salary advances, and payroll settlement.
11. **Machinery & Maintenance**: Equipment status, service schedules, breakdown logs, and repair costs.
12. **Diesel Management**: Skid tank fuel purchases, equipment consumption tracking, and live tank stock balance.
13. **Reports & Exports**: Daily, monthly, yearly, and custom date-range reports across all modules with **PDF** and **Excel (.xlsx)** export.
14. **User Management & Audit Trail**: Role assignment (`admin`, `accountant`, `supervisor`, `weighbridge_operator`) and immutable audit logs.
15. **Settings**: Factory profile, GSTIN, invoice prefix/sequence, rounding rules, and role permissions matrix.

---

## Supabase Configuration Guide

### 1. Create Project & Run Database Schema
1. Create a new project in [Supabase](https://supabase.com/).
2. Open **SQL Editor** in your Supabase Dashboard.
3. Copy the entire contents of `supabase/schema.sql` and run it. This creates all 18+ tables, constraints, immutable financial triggers, Row Level Security (RLS) policies, and atomic RPC functions.

### 2. Optional Development Sample Data
- To load realistic sample M-Sand/P-Sand records for testing, run `supabase/seed_dev.sql` in the SQL Editor.
- To wipe sample data before production go-live while keeping your settings and product catalog, run `supabase/cleanup_dev.sql`.

### 3. Configure Environment Variables
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your Supabase **Project URL** and **Anon (public) key**:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-public-anon-key
   ```
   > **Security Notice:** Never place the Supabase `service_role` key in frontend code or `.env` variables prefixed with `VITE_`.

### 4. Run Locally & Create First Admin User
```bash
npm install
npm run dev
```
Open the app in your browser and click **Register User**. The very first registered user is automatically assigned the **Administrator** role by the database trigger `handle_new_auth_user`. Subsequent users default to **Weighbridge Operator** until promoted in **User Management**.

---

## Testing & Production Build
```bash
npm test
npm run build
```
