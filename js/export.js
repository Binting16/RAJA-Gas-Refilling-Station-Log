// ============================================================
// Export — CSV & 6-Sheet Auto-Totaling Excel (.xlsx)
// ============================================================

import { getSalesByDateRange, getTankHistoryByDateRange } from './db.js';
import {
  todayStr, parseDateUTC, formatTime12h, formatMonthPH,
  getWeekRange, getMonthRange, getYearRange, toast
} from './utils.js';

export function initExport() {
  document.getElementById('export-csv-btn').addEventListener('click', handleCSV);
  document.getElementById('export-xlsx-btn').addEventListener('click', handleXLSX);

  const today = todayStr();
  const firstOfMonth = today.slice(0, 8) + '01';
  document.getElementById('export-start').value = firstOfMonth;
  document.getElementById('export-end').value   = today;
}

async function getFilteredData() {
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
  const [sales, tankHistory] = await Promise.all([
    getSalesByDateRange(start, end, gasType),
    getTankHistoryByDateRange(start, end, gasType)
  ]);

  if (sales.length === 0 && tankHistory.length === 0) {
    toast('No records found in that date range.', 'warning');
    return null;
  }
  return { sales, tankHistory, start, end };
}

// ---- CSV Export ----
async function handleCSV() {
  const result = await getFilteredData();
  if (!result) return;
  const { sales, start, end } = result;

  if (sales.length === 0) {
    toast('No sale records found in that date range.', 'warning');
    return;
  }

  const header = 'Date,Time,Fuel Type,Liters Sold,Price Per Liter (PHP),Total Amount (PHP),Customer Name,Notes';
  const rows = sales.map(s => {
    const fuelName = s.gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95';
    return [
      s.date,
      s.time || '',
      fuelName,
      s.liters.toFixed(2),
      s.pricePerLiter.toFixed(2),
      s.totalAmount.toFixed(2),
      csvEscape(s.customerName || ''),
      csvEscape(s.notes || '')
    ].join(',');
  });

  const csv = [header, ...rows].join('\n');
  downloadBlob(csv, `raja_gas_${start}_to_${end}.csv`, 'text/csv;charset=utf-8');
  toast(`CSV exported (${sales.length} records)`, 'success');
}

function csvEscape(str) {
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// ---- 6-Sheet Formula-Driven Excel Export ----
const MONEY_FMT = '#,##0.00';
const LITER_FMT = '#,##0.00';
const DATE_FMT  = 'mm/dd/yyyy';

function styleHeaderRow(sheet) {
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.eachCell(cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D49B0' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  headerRow.height = 30;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
}

function styleGrandTotalRow(row) {
  row.eachCell({ includeEmpty: true }, cell => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF0FD' } };
    cell.font = { bold: true };
    cell.border = { top: { style: 'thin' }, bottom: { style: 'double' } };
  });
}

async function handleXLSX() {
  const result = await getFilteredData();
  if (!result) return;
  const { sales, tankHistory, start, end } = result;

  if (typeof ExcelJS === 'undefined') {
    toast('Excel library failed to load. Check your internet connection.', 'error');
    return;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'RAJA Gas Refilling Station';
  workbook.created = new Date();

  buildDailyLedgerSheet(workbook, sales);
  const dailyRowCount = buildDailySummarySheet(workbook, sales);
  buildWeeklySummarySheet(workbook, sales, dailyRowCount);
  const monthlyRowCount = buildMonthlySummarySheet(workbook, sales, dailyRowCount);
  buildAnnualSummarySheet(workbook, sales, monthlyRowCount);
  buildTankHistorySheet(workbook, tankHistory);

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    buffer,
    `raja_gas_ledger_${start}_to_${end}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  toast(`Excel exported (${sales.length} sales, 6 sheets)`, 'success');
}

// Sheet 1: Daily Ledger (side-by-side transactions + daily SUM subtotals)
function buildDailyLedgerSheet(workbook, sales) {
  const sheet = workbook.addWorksheet('Daily Ledger');
  sheet.columns = [
    { header: 'Date (Unleaded)',        key: 'u_dt',     width: 14 },
    { header: 'Time (Unleaded)',        key: 'u_tm',     width: 12 },
    { header: 'Unleaded Liters',        key: 'u_liters', width: 15 },
    { header: 'Unleaded Amount (₱)',    key: 'u_amt',    width: 17 },
    { header: 'Unleaded ₱/L',           key: 'u_price',  width: 13 },
    { header: 'Date (Premium)',         key: 'p_dt',     width: 14 },
    { header: 'Time (Premium)',         key: 'p_tm',     width: 12 },
    { header: 'Premium Liters',         key: 'p_liters', width: 15 },
    { header: 'Premium Amount (₱)',     key: 'p_amt',    width: 17 },
    { header: 'Premium ₱/L',            key: 'p_price',  width: 13 }
  ];
  styleHeaderRow(sheet);

  const allDays = [...new Set(sales.map(s => s.date))].sort();
  let curRow = 2;

  allDays.forEach(day => {
    const uEntries = sales.filter(s => s.gasType === 'unleaded91' && s.date === day);
    const pEntries = sales.filter(s => s.gasType === 'premium95' && s.date === day);
    const rowCount = Math.max(uEntries.length, pEntries.length);
    const startRow = curRow;

    for (let i = 0; i < rowCount; i++) {
      const u = uEntries[i];
      const p = pEntries[i];
      const row = sheet.addRow({
        u_dt: u ? parseDateUTC(u.date) : null,
        u_tm: u ? formatTime12h(u.time) : null,
        u_liters: u ? +u.liters.toFixed(2) : null,
        u_amt: u ? +u.totalAmount.toFixed(2) : null,
        u_price: u ? u.pricePerLiter : null,
        p_dt: p ? parseDateUTC(p.date) : null,
        p_tm: p ? formatTime12h(p.time) : null,
        p_liters: p ? +p.liters.toFixed(2) : null,
        p_amt: p ? +p.totalAmount.toFixed(2) : null,
        p_price: p ? p.pricePerLiter : null
      });
      if (u) row.getCell('u_dt').numFmt = DATE_FMT;
      if (p) row.getCell('p_dt').numFmt = DATE_FMT;
      ['u_liters', 'p_liters'].forEach(k => { row.getCell(k).numFmt = LITER_FMT; });
      ['u_amt', 'p_amt', 'u_price', 'p_price'].forEach(k => { row.getCell(k).numFmt = MONEY_FMT; });
      curRow++;
    }

    const endRow = curRow - 1;
    const sum = (arr, fn) => arr.reduce((s, e) => s + fn(e), 0);
    const uLiters = +sum(uEntries, e => e.liters).toFixed(2);
    const uAmt    = +sum(uEntries, e => e.totalAmount).toFixed(2);
    const pLiters = +sum(pEntries, e => e.liters).toFixed(2);
    const pAmt    = +sum(pEntries, e => e.totalAmount).toFixed(2);
    const dayLabel = parseDateUTC(day).toLocaleDateString('en-PH', {
      year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
    });

    const totalRow = sheet.addRow({
      u_dt: `TOTAL — ${dayLabel}`,
      u_tm: '',
      u_liters: uEntries.length ? { formula: `SUM(C${startRow}:C${endRow})`, result: uLiters } : null,
      u_amt:    uEntries.length ? { formula: `SUM(D${startRow}:D${endRow})`, result: uAmt } : null,
      u_price:  uEntries.length && uLiters > 0 ? { formula: `IFERROR(D${curRow}/C${curRow},0)`, result: +(uAmt / uLiters).toFixed(2) } : null,
      p_dt: `TOTAL — ${dayLabel}`,
      p_tm: '',
      p_liters: pEntries.length ? { formula: `SUM(H${startRow}:H${endRow})`, result: pLiters } : null,
      p_amt:    pEntries.length ? { formula: `SUM(I${startRow}:I${endRow})`, result: pAmt } : null,
      p_price:  pEntries.length && pLiters > 0 ? { formula: `IFERROR(I${curRow}/H${curRow},0)`, result: +(pAmt / pLiters).toFixed(2) } : null
    });
    ['u_liters', 'p_liters'].forEach(k => { totalRow.getCell(k).numFmt = LITER_FMT; });
    ['u_amt', 'p_amt', 'u_price', 'p_price'].forEach(k => { totalRow.getCell(k).numFmt = MONEY_FMT; });
    totalRow.eachCell({ includeEmpty: true }, cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
      cell.font = { bold: true };
      cell.border = { top: { style: 'thin' }, bottom: { style: 'thin' } };
    });
    curRow++;
  });
}

// Sheet 2: Daily Summary (auto-totaled columns + Grand Total)
function buildDailySummarySheet(workbook, sales) {
  const sheet = workbook.addWorksheet('Daily Summary');
  sheet.columns = [
    { header: 'Date',                key: 'dt',     width: 14 },
    { header: 'Regular/U91 Liters',  key: 'u_lit',  width: 18 },
    { header: 'Regular/U91 Revenue', key: 'u_rev',  width: 20 },
    { header: 'Premium Liters',      key: 'p_lit',  width: 16 },
    { header: 'Premium Revenue',     key: 'p_rev',  width: 18 },
    { header: 'Total Liters',        key: 't_lit',  width: 16 },
    { header: 'Total Revenue',       key: 't_rev',  width: 18 }
  ];
  styleHeaderRow(sheet);

  const allDays = [...new Set(sales.map(s => s.date))].sort();
  let rowIdx = 2;

  allDays.forEach(day => {
    const uEntries = sales.filter(s => s.gasType === 'unleaded91' && s.date === day);
    const pEntries = sales.filter(s => s.gasType === 'premium95' && s.date === day);
    const uL = +uEntries.reduce((s, e) => s + e.liters, 0).toFixed(2);
    const uR = +uEntries.reduce((s, e) => s + e.totalAmount, 0).toFixed(2);
    const pL = +pEntries.reduce((s, e) => s + e.liters, 0).toFixed(2);
    const pR = +pEntries.reduce((s, e) => s + e.totalAmount, 0).toFixed(2);

    const row = sheet.addRow({
      dt: parseDateUTC(day),
      u_lit: uL,
      u_rev: uR,
      p_lit: pL,
      p_rev: pR,
      t_lit: { formula: `B${rowIdx}+D${rowIdx}`, result: +(uL + pL).toFixed(2) },
      t_rev: { formula: `C${rowIdx}+E${rowIdx}`, result: +(uR + pR).toFixed(2) }
    });
    row.getCell('dt').numFmt = DATE_FMT;
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { row.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { row.getCell(k).numFmt = MONEY_FMT; });
    rowIdx++;
  });

  const lastDataRow = rowIdx - 1;
  if (allDays.length > 0) {
    const gRow = sheet.addRow({
      dt: 'GRAND TOTAL',
      u_lit: { formula: `SUM(B2:B${lastDataRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      u_rev: { formula: `SUM(C2:C${lastDataRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      p_lit: { formula: `SUM(D2:D${lastDataRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      p_rev: { formula: `SUM(E2:E${lastDataRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      t_lit: { formula: `SUM(F2:F${lastDataRow})`, result: +sales.reduce((a, b) => a + b.liters, 0).toFixed(2) },
      t_rev: { formula: `SUM(G2:G${lastDataRow})`, result: +sales.reduce((a, b) => a + b.totalAmount, 0).toFixed(2) }
    });
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { gRow.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { gRow.getCell(k).numFmt = MONEY_FMT; });
    styleGrandTotalRow(gRow);
  }
  return lastDataRow;
}

// Sheet 3: Weekly Summary (Mon-Sun, SUMIFS from Daily Summary)
function buildWeeklySummarySheet(workbook, sales, dailyLastRow) {
  const sheet = workbook.addWorksheet('Weekly Summary');
  sheet.columns = [
    { header: 'Week (Mon–Sun)',      key: 'wk',     width: 14 },
    { header: 'Week Start',          key: 'w_st',   width: 13 },
    { header: 'Week End',            key: 'w_en',   width: 13 },
    { header: 'Regular/U91 Liters',  key: 'u_lit',  width: 18 },
    { header: 'Regular/U91 Revenue', key: 'u_rev',  width: 20 },
    { header: 'Premium Liters',      key: 'p_lit',  width: 16 },
    { header: 'Premium Revenue',     key: 'p_rev',  width: 18 },
    { header: 'Total Liters',        key: 't_lit',  width: 16 },
    { header: 'Total Revenue',       key: 't_rev',  width: 18 }
  ];
  styleHeaderRow(sheet);

  const weekMap = new Map();
  sales.forEach(s => {
    const wr = getWeekRange(s.date);
    if (!weekMap.has(wr.start)) weekMap.set(wr.start, wr);
  });
  const weeks = [...weekMap.values()].sort((a, b) => a.start.localeCompare(b.start));

  let rowIdx = 2;
  weeks.forEach(w => {
    const inWeek = sales.filter(s => s.date >= w.start && s.date <= w.end);
    const uL = +inWeek.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2);
    const uR = +inWeek.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2);
    const pL = +inWeek.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2);
    const pR = +inWeek.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2);

    const dsRangeA = `'Daily Summary'!$A$2:$A$${dailyLastRow}`;
    const row = sheet.addRow({
      wk: w.isoWeek,
      w_st: parseDateUTC(w.start),
      w_en: parseDateUTC(w.end),
      u_lit: { formula: `SUMIFS('Daily Summary'!$B$2:$B$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: uL },
      u_rev: { formula: `SUMIFS('Daily Summary'!$C$2:$C$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: uR },
      p_lit: { formula: `SUMIFS('Daily Summary'!$D$2:$D$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: pL },
      p_rev: { formula: `SUMIFS('Daily Summary'!$E$2:$E$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: pR },
      t_lit: { formula: `D${rowIdx}+F${rowIdx}`, result: +(uL + pL).toFixed(2) },
      t_rev: { formula: `E${rowIdx}+G${rowIdx}`, result: +(uR + pR).toFixed(2) }
    });
    row.getCell('w_st').numFmt = DATE_FMT;
    row.getCell('w_en').numFmt = DATE_FMT;
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { row.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { row.getCell(k).numFmt = MONEY_FMT; });
    rowIdx++;
  });

  if (weeks.length > 0) {
    const lastRow = rowIdx - 1;
    const gRow = sheet.addRow({
      wk: 'GRAND TOTAL',
      w_st: '', w_en: '',
      u_lit: { formula: `SUM(D2:D${lastRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      u_rev: { formula: `SUM(E2:E${lastRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      p_lit: { formula: `SUM(F2:F${lastRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      p_rev: { formula: `SUM(G2:G${lastRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      t_lit: { formula: `SUM(H2:H${lastRow})`, result: +sales.reduce((a, b) => a + b.liters, 0).toFixed(2) },
      t_rev: { formula: `SUM(I2:I${lastRow})`, result: +sales.reduce((a, b) => a + b.totalAmount, 0).toFixed(2) }
    });
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { gRow.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { gRow.getCell(k).numFmt = MONEY_FMT; });
    styleGrandTotalRow(gRow);
  }
}

// Sheet 4: Monthly Summary (SUMIFS from Daily Summary)
function buildMonthlySummarySheet(workbook, sales, dailyLastRow) {
  const sheet = workbook.addWorksheet('Monthly Summary');
  sheet.columns = [
    { header: 'Month',               key: 'mo',     width: 18 },
    { header: 'Month Start',         key: 'm_st',   width: 13 },
    { header: 'Month End',           key: 'm_en',   width: 13 },
    { header: 'Regular/U91 Liters',  key: 'u_lit',  width: 18 },
    { header: 'Regular/U91 Revenue', key: 'u_rev',  width: 20 },
    { header: 'Premium Liters',      key: 'p_lit',  width: 16 },
    { header: 'Premium Revenue',     key: 'p_rev',  width: 18 },
    { header: 'Total Liters',        key: 't_lit',  width: 16 },
    { header: 'Total Revenue',       key: 't_rev',  width: 18 }
  ];
  styleHeaderRow(sheet);

  const months = [...new Set(sales.map(s => s.date.slice(0, 7)))].sort();
  let rowIdx = 2;

  months.forEach(mo => {
    const mr = getMonthRange(mo);
    const inMonth = sales.filter(s => s.date.startsWith(mo));
    const uL = +inMonth.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2);
    const uR = +inMonth.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2);
    const pL = +inMonth.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2);
    const pR = +inMonth.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2);

    const dsRangeA = `'Daily Summary'!$A$2:$A$${dailyLastRow}`;
    const row = sheet.addRow({
      mo: formatMonthPH(mo),
      m_st: parseDateUTC(mr.start),
      m_en: parseDateUTC(mr.end),
      u_lit: { formula: `SUMIFS('Daily Summary'!$B$2:$B$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: uL },
      u_rev: { formula: `SUMIFS('Daily Summary'!$C$2:$C$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: uR },
      p_lit: { formula: `SUMIFS('Daily Summary'!$D$2:$D$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: pL },
      p_rev: { formula: `SUMIFS('Daily Summary'!$E$2:$E$${dailyLastRow},${dsRangeA},">="&B${rowIdx},${dsRangeA},"<="&C${rowIdx})`, result: pR },
      t_lit: { formula: `D${rowIdx}+F${rowIdx}`, result: +(uL + pL).toFixed(2) },
      t_rev: { formula: `E${rowIdx}+G${rowIdx}`, result: +(uR + pR).toFixed(2) }
    });
    row.getCell('m_st').numFmt = DATE_FMT;
    row.getCell('m_en').numFmt = DATE_FMT;
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { row.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { row.getCell(k).numFmt = MONEY_FMT; });
    rowIdx++;
  });

  const lastRow = rowIdx - 1;
  if (months.length > 0) {
    const gRow = sheet.addRow({
      mo: 'GRAND TOTAL',
      m_st: '', m_en: '',
      u_lit: { formula: `SUM(D2:D${lastRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      u_rev: { formula: `SUM(E2:E${lastRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      p_lit: { formula: `SUM(F2:F${lastRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      p_rev: { formula: `SUM(G2:G${lastRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      t_lit: { formula: `SUM(H2:H${lastRow})`, result: +sales.reduce((a, b) => a + b.liters, 0).toFixed(2) },
      t_rev: { formula: `SUM(I2:I${lastRow})`, result: +sales.reduce((a, b) => a + b.totalAmount, 0).toFixed(2) }
    });
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { gRow.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { gRow.getCell(k).numFmt = MONEY_FMT; });
    styleGrandTotalRow(gRow);
  }
  return lastRow;
}

// Sheet 5: Annual Summary (SUMIFS from Monthly Summary)
function buildAnnualSummarySheet(workbook, sales, monthlyLastRow) {
  const sheet = workbook.addWorksheet('Annual Summary');
  sheet.columns = [
    { header: 'Year',                key: 'yr',     width: 12 },
    { header: 'Year Start',          key: 'y_st',   width: 13 },
    { header: 'Year End',            key: 'y_en',   width: 13 },
    { header: 'Regular/U91 Liters',  key: 'u_lit',  width: 18 },
    { header: 'Regular/U91 Revenue', key: 'u_rev',  width: 20 },
    { header: 'Premium Liters',      key: 'p_lit',  width: 16 },
    { header: 'Premium Revenue',     key: 'p_rev',  width: 18 },
    { header: 'Total Liters',        key: 't_lit',  width: 16 },
    { header: 'Total Revenue',       key: 't_rev',  width: 18 }
  ];
  styleHeaderRow(sheet);

  const years = [...new Set(sales.map(s => s.date.slice(0, 4)))].sort();
  let rowIdx = 2;

  years.forEach(yr => {
    const yrRange = getYearRange(yr);
    const inYear = sales.filter(s => s.date.startsWith(yr));
    const uL = +inYear.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2);
    const uR = +inYear.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2);
    const pL = +inYear.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2);
    const pR = +inYear.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2);

    const msStartCol = `'Monthly Summary'!$B$2:$B$${monthlyLastRow}`;
    const row = sheet.addRow({
      yr,
      y_st: parseDateUTC(yrRange.start),
      y_en: parseDateUTC(yrRange.end),
      u_lit: { formula: `SUMIFS('Monthly Summary'!$D$2:$D$${monthlyLastRow},${msStartCol},">="&B${rowIdx},${msStartCol},"<="&C${rowIdx})`, result: uL },
      u_rev: { formula: `SUMIFS('Monthly Summary'!$E$2:$E$${monthlyLastRow},${msStartCol},">="&B${rowIdx},${msStartCol},"<="&C${rowIdx})`, result: uR },
      p_lit: { formula: `SUMIFS('Monthly Summary'!$F$2:$F$${monthlyLastRow},${msStartCol},">="&B${rowIdx},${msStartCol},"<="&C${rowIdx})`, result: pL },
      p_rev: { formula: `SUMIFS('Monthly Summary'!$G$2:$G$${monthlyLastRow},${msStartCol},">="&B${rowIdx},${msStartCol},"<="&C${rowIdx})`, result: pR },
      t_lit: { formula: `D${rowIdx}+F${rowIdx}`, result: +(uL + pL).toFixed(2) },
      t_rev: { formula: `E${rowIdx}+G${rowIdx}`, result: +(uR + pR).toFixed(2) }
    });
    row.getCell('y_st').numFmt = DATE_FMT;
    row.getCell('y_en').numFmt = DATE_FMT;
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { row.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { row.getCell(k).numFmt = MONEY_FMT; });
    rowIdx++;
  });

  if (years.length > 0) {
    const lastRow = rowIdx - 1;
    const gRow = sheet.addRow({
      yr: 'GRAND TOTAL',
      y_st: '', y_en: '',
      u_lit: { formula: `SUM(D2:D${lastRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      u_rev: { formula: `SUM(E2:E${lastRow})`, result: +sales.filter(s => s.gasType === 'unleaded91').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      p_lit: { formula: `SUM(F2:F${lastRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.liters, 0).toFixed(2) },
      p_rev: { formula: `SUM(G2:G${lastRow})`, result: +sales.filter(s => s.gasType === 'premium95').reduce((a, b) => a + b.totalAmount, 0).toFixed(2) },
      t_lit: { formula: `SUM(H2:H${lastRow})`, result: +sales.reduce((a, b) => a + b.liters, 0).toFixed(2) },
      t_rev: { formula: `SUM(I2:I${lastRow})`, result: +sales.reduce((a, b) => a + b.totalAmount, 0).toFixed(2) }
    });
    ['u_lit', 'p_lit', 't_lit'].forEach(k => { gRow.getCell(k).numFmt = LITER_FMT; });
    ['u_rev', 'p_rev', 't_rev'].forEach(k => { gRow.getCell(k).numFmt = MONEY_FMT; });
    styleGrandTotalRow(gRow);
  }
}

// Sheet 6: 1 kL Tank Refills & Price Change Log
function buildTankHistorySheet(workbook, tankHistory) {
  const sheet = workbook.addWorksheet('Refills & Price Log');
  sheet.columns = [
    { header: 'Date',         key: 'dt',     width: 14 },
    { header: 'Time',         key: 'tm',     width: 12 },
    { header: 'Fuel Type',    key: 'fuel',   width: 15 },
    { header: 'Action',       key: 'action', width: 15 },
    { header: 'Previous',     key: 'prev',   width: 13 },
    { header: 'New',          key: 'next',   width: 13 },
    { header: 'Change (Δ)',   key: 'delta',  width: 13 },
    { header: 'Supplier/DR#', key: 'ref',    width: 16 },
    { header: 'Notes',        key: 'notes',  width: 28 }
  ];
  styleHeaderRow(sheet);

  const sorted = [...tankHistory].sort((a, b) => {
    const dc = (a.date || '').localeCompare(b.date || '');
    return dc !== 0 ? dc : (a.time || '').localeCompare(b.time || '');
  });

  sorted.forEach(h => {
    const row = sheet.addRow({
      dt: h.date ? parseDateUTC(h.date) : null,
      tm: formatTime12h(h.time),
      fuel: h.gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95',
      action: h.action === 'restock' ? 'Tank Refill' : 'Price Change',
      prev: h.previousValue ?? 0,
      next: h.newValue ?? 0,
      delta: h.delta ?? 0,
      ref: h.supplierRef || '',
      notes: h.note || ''
    });
    if (h.date) row.getCell('dt').numFmt = DATE_FMT;
    ['prev', 'next', 'delta'].forEach(k => { row.getCell(k).numFmt = MONEY_FMT; });
  });

  if (sorted.length > 0) {
    const lastRow = sorted.length + 1;
    const uRefill = +sorted.filter(h => h.action === 'restock' && h.gasType === 'unleaded91').reduce((a, b) => a + b.delta, 0).toFixed(2);
    const pRefill = +sorted.filter(h => h.action === 'restock' && h.gasType === 'premium95').reduce((a, b) => a + b.delta, 0).toFixed(2);

    sheet.addRow({});
    const r1 = sheet.addRow({
      dt: 'Total U91 Refilled (L)',
      delta: { formula: `SUMIFS(G2:G${lastRow},C2:C${lastRow},"Unleaded 91",D2:D${lastRow},"Tank Refill")`, result: uRefill }
    });
    r1.getCell('delta').numFmt = LITER_FMT;
    r1.font = { bold: true };

    const r2 = sheet.addRow({
      dt: 'Total P95 Refilled (L)',
      delta: { formula: `SUMIFS(G2:G${lastRow},C2:C${lastRow},"Premium 95",D2:D${lastRow},"Tank Refill")`, result: pRefill }
    });
    r2.getCell('delta').numFmt = LITER_FMT;
    r2.font = { bold: true };
  }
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
