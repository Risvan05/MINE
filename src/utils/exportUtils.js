import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { formatDate } from './calculations';

/**
 * Format INR currency safely for jsPDF default Helvetica font (uses "Rs." because Helvetica lacks the ₹ glyph).
 */
function pdfCurrency(val) {
  const num = Number(val || 0);
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0)}`;
}

/**
 * Generate a clean, industrial tax/weighbridge invoice PDF using jsPDF.
 */
export function generateInvoicePDF(invoice, settings, customer, product) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const factoryName = settings?.factory_name || 'M-Sand & P-Sand Quarry Factory';
  const factoryAddress = settings?.address || '';
  const factoryPhone = settings?.phone || '';
  const factoryGst = settings?.gst_number || '';

  // Header Banner
  doc.setFillColor(30, 64, 175); // Industrial blue
  doc.rect(0, 0, 210, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(factoryName, 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(factoryAddress, 14, 21);
  doc.text(`Phone: ${factoryPhone}${factoryGst ? `  |  GSTIN: ${factoryGst}` : ''}`, 14, 27);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('WEIGHBRIDGE INVOICE', 196, 15, { align: 'right' });
  doc.setFontSize(10);
  doc.text(`#${invoice.invoice_number}`, 196, 22, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Date: ${formatDate(invoice.invoice_date)}`, 196, 28, { align: 'right' });

  // Customer & Dispatch Metadata Boxes
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 42, 92, 34, 2, 2, 'FD');
  doc.roundedRect(110, 42, 86, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILLED TO (CUSTOMER)', 18, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(customer?.name || invoice.customer_name || 'Walk-in Customer', 18, 54);
  if (customer?.company_name) doc.text(customer.company_name, 18, 59);
  doc.setFontSize(8.5);
  doc.text(`Phone: ${customer?.phone || '—'}`, 18, 65);
  doc.text(`GSTIN: ${customer?.gst_number || 'N/A'}`, 18, 70);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('WEIGHBRIDGE & TRUCK DETAILS', 114, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Truck No: ${invoice.truck_number}`, 114, 55);
  doc.text(`Driver: ${invoice.driver_name || '—'}`, 114, 61);
  doc.text(`Payment Status: ${String(invoice.payment_status || 'pending').toUpperCase()}`, 114, 67);
  if (invoice.weighment_number) {
    doc.text(`Weighment ID: ${invoice.weighment_number}`, 114, 72);
  }

  // Weight & Line Item Table
  const emptyKg = invoice.empty_weight_kg ?? '—';
  const loadedKg = invoice.loaded_weight_kg ?? '—';

  autoTable(doc, {
    startY: 84,
    head: [['Material', 'Empty Wt (kg)', 'Loaded Wt (kg)', 'Net Wt (kg)', 'Net (Tonnes)', 'Rate / Tonne', 'Amount']],
    body: [
      [
        product?.name || invoice.product_name || 'Sand',
        emptyKg === '—' ? '—' : Number(emptyKg).toLocaleString('en-IN'),
        loadedKg === '—' ? '—' : Number(loadedKg).toLocaleString('en-IN'),
        Number(invoice.net_weight_kg).toLocaleString('en-IN'),
        Number(invoice.net_weight_tonnes).toFixed(3),
        pdfCurrency(invoice.rate_per_tonne),
        pdfCurrency(invoice.original_amount),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = doc.lastAutoTable.finalY + 8;

  // Totals Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(116, finalY, 80, 44, 2, 2, 'FD');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('Original Amount:', 120, finalY + 8);
  doc.text(pdfCurrency(invoice.original_amount), 192, finalY + 8, { align: 'right' });

  const adjSign = Number(invoice.rounding_adjustment) >= 0 ? '+' : '';
  doc.text(`Rounding (Nearest Rs.${invoice.rounding_rule}):`, 120, finalY + 15);
  doc.text(`${adjSign}${Number(invoice.rounding_adjustment).toFixed(2)}`, 192, finalY + 15, { align: 'right' });

  doc.setDrawColor(148, 163, 184);
  doc.line(120, finalY + 19, 192, finalY + 19);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('Final Invoice Total:', 120, finalY + 26);
  doc.text(pdfCurrency(invoice.final_amount), 192, finalY + 26, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Paid Amount:', 120, finalY + 33);
  doc.text(pdfCurrency(invoice.paid_amount), 192, finalY + 33, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(Number(invoice.balance_amount) > 0 ? 185 : 21, Number(invoice.balance_amount) > 0 ? 28 : 128, Number(invoice.balance_amount) > 0 ? 28 : 61);
  doc.text('Balance Due:', 120, finalY + 40);
  doc.text(pdfCurrency(invoice.balance_amount), 192, finalY + 40, { align: 'right' });

  // Terms & Signatures
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Terms & Conditions:', 14, finalY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const termsLines = doc.splitTextToSize(settings?.invoice_terms || 'Goods once dispatched will not be taken back.', 95);
  doc.text(termsLines, 14, finalY + 12);

  doc.setDrawColor(148, 163, 184);
  doc.line(14, finalY + 62, 65, finalY + 62);
  doc.line(145, finalY + 62, 196, finalY + 62);
  doc.text('Driver / Receiver Signature', 14, finalY + 67);
  doc.text('Authorized Weighbridge Signatory', 145, finalY + 67);

  doc.save(`${invoice.invoice_number}.pdf`);
}

/**
 * Export tabular report data to PDF using jsPDF + jspdf-autotable.
 */
export function exportReportPDF({ title, subtitle, columns, rows, filename = 'erp-report.pdf', factoryName = 'CrusherPro ERP' }) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(30, 64, 175);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${factoryName} — ${title}`, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle || `Generated on ${new Date().toLocaleString('en-IN')}`, 14, 18);

  autoTable(doc, {
    startY: 30,
    head: [columns.map((c) => c.header)],
    body: rows.map((row) => columns.map((c) => String(row[c.key] ?? '—'))),
    theme: 'striped',
    headStyles: { fillColor: [30, 64, 175], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: [15, 23, 42] },
    margin: { left: 14, right: 14 },
  });

  doc.save(filename);
}

/**
 * Export tabular report data to Excel (.xlsx) using SheetJS.
 */
export function exportReportExcel({ sheetName = 'Report', columns, rows, filename = 'erp-report.xlsx' }) {
  const formattedRows = rows.map((row) => {
    const obj = {};
    columns.forEach((col) => {
      obj[col.header] = row[col.key] ?? '';
    });
    return obj;
  });

  const worksheet = XLSX.utils.json_to_sheet(formattedRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, filename);
}
