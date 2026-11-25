// ============================================================
// Export — CSV & Excel with date-range filtering
// ============================================================

import { getSalesByDateRange } from './db.js';
import { fmt2, formatPeso, todayStr, parseDateUTC, toast } from './utils.js';

export function initExport() {
  document.getElementById('export-csv-btn').addEventListener('click', handleCSV);
  document.getElementById('export-xlsx-btn').addEventListener('click', handleXLSX);

  // Default date range: first of month → today
  const today = todayStr();
  const firstOfMonth = today.slice(0, 8) + '01';
  document.getElementById('export-start').value = firstOfMonth;
  document.getElementById('export-end').value = today;
}

async function getFilteredSales() {
  const start = document.getElementById('export-start').value;
  const end   = document.getElementById('export-end').value;
  const fuel  = document.getElementById('export-fuel').value;

  if (!start || !end) {
    toast('Select both start and end dates.', 'error');
    return null;
  }
  if (start > end) {
    toast('Start date must be before end date.', 'error');
    return null;
  }

  const gasType = fuel === 'all' ? undefined : fuel;
  const sales = await getSalesByDateRange(start, end, gasType);
  if (sales.length === 0) {
    toast('No records found in that date range.', 'warning');
    return null;
  }
  return { sales, start, end };
}

// ---- CSV Export ----
async function handleCSV() {
  const result = await getFilteredSales();
  if (!result) return;
  const { sales, start, end } = result;

  const header = 'Date,Fuel Type,Liters Sold,Price Per Liter (PHP),Total Amount (PHP),Customer Name,Notes';
  const rows = sales.map(s => {
    const fuelName = s.gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95';
    return [
      s.date,
      fuelName,
      s.liters.toFixed(2),
      s.pricePerLiter.toFixed(2),
      s.totalAmount.toFixed(2),
      csvEscape(s.customerName || ''),
      csvEscape(s.notes || '')
    ].join(',');
  });

  const csv = [header, ...rows].join('\n');
  downloadBlob(csv, `raja_gas_${start}_to_${end}.csv`, 'text/csv');
  toast(`CSV exported (${sales.length} records)`, 'success');
}

function csvEscape(str) {
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// ---- Excel Export ----
async function handleXLSX() {
  const result = await getFilteredSales();
  if (!result) return;
  const { sales, start, end } = result;

  if (typeof ExcelJS === 'undefined') {
    toast('Excel library failed to load. Check your internet connection.', 'error');
    return;
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Daily Ledger');

  sheet.columns = [
    { header: 'Date (Unleaded)',         key: 'u_dt',     width: 16 },
    { header: 'Unleaded Liters Sold',    key: 'u_liters', width: 18 },
    { header: 'Unleaded Amount Paid',    key: 'u_amt',    width: 18 },
    { header: 'Unit Price of Unleaded',  key: 'u_price',  width: 18 },
    { header: 'Date (Premium)',          key: 'p_dt',     width: 16 },
    { header: 'Premium Liters Sold',     key: 'p_liters', width: 18 },
    { header: 'Premium Amount Paid',     key: 'p_amt',    width: 18 },
    { header: 'Unit Price of Premium',   key: 'p_price',  width: 18 }
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D49B0' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  headerRow.height = 30;

  const allDays = [...new Set(sales.map(s => s.date))].sort();
  const moneyFmt = '#,##0.00';
  const dtFmt = 'mm/dd/yyyy';

  allDays.forEach(day => {
    const uEntries = sales.filter(s => s.gasType === 'unleaded91' && s.date === day);
    const pEntries = sales.filter(s => s.gasType === 'premium95' && s.date === day);
    const rowCount = Math.max(uEntries.length, pEntries.length);

    for (let i = 0; i < rowCount; i++) {
      const u = uEntries[i];
      const p = pEntries[i];
      const row = sheet.addRow({
        u_dt: u ? parseDateUTC(u.date) : null,
        u_liters: u ? +u.liters.toFixed(2) : null,
        u_amt: u ? +u.totalAmount.toFixed(2) : null,
        u_price: u ? u.pricePerLiter : null,
        p_dt: p ? parseDateUTC(p.date) : null,
        p_liters: p ? +p.liters.toFixed(2) : null,
        p_amt: p ? +p.totalAmount.toFixed(2) : null,
        p_price: p ? p.pricePerLiter : null
      });
      if (u) row.getCell('u_dt').numFmt = dtFmt;
      if (p) row.getCell('p_dt').numFmt = dtFmt;
      ['u_amt', 'p_amt', 'u_price', 'p_price'].forEach(k => { row.getCell(k).numFmt = moneyFmt; });
    }

    // Subtotal row
    const sum = (arr, fn) => arr.reduce((s, e) => s + fn(e), 0);
    const uLiters = sum(uEntries, e => e.liters);
    const uAmt    = sum(uEntries, e => e.totalAmount);
    const pLiters = sum(pEntries, e => e.liters);
    const pAmt    = sum(pEntries, e => e.totalAmount);
    const dayLabel = parseDateUTC(day).toLocaleDateString('en-PH', {
      year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
    });

    const totalRow = sheet.addRow({
      u_dt: `TOTAL — ${dayLabel}`,
      u_liters: uEntries.length ? +uLiters.toFixed(2) : null,
      u_amt: uEntries.length ? +uAmt.toFixed(2) : null,
      u_price: uEntries.length && uLiters > 0 ? +(uAmt / uLiters).toFixed(2) : null,
      p_dt: `TOTAL — ${dayLabel}`,
      p_liters: pEntries.length ? +pLiters.toFixed(2) : null,
      p_amt: pEntries.length ? +pAmt.toFixed(2) : null,
      p_price: pEntries.length && pLiters > 0 ? +(pAmt / pLiters).toFixed(2) : null
    });
    ['u_amt', 'p_amt', 'u_price', 'p_price'].forEach(k => { totalRow.getCell(k).numFmt = moneyFmt; });
    totalRow.eachCell({ includeEmpty: true }, cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
      cell.font = { bold: true };
      cell.border = { top: { style: 'thin' }, bottom: { style: 'thin' } };
    });
  });

  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    buffer,
    `raja_gas_ledger_${start}_to_${end}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  toast(`Excel exported (${sales.length} records)`, 'success');
}

function downloadBlob(content, filename, mime) {
  const blob = content instanceof ArrayBuffer
    ? new Blob([content], { type: mime })
    : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
