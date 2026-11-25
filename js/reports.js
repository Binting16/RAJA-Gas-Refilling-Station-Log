// ============================================================
// Reports — Daily / Monthly / Annual views
// ============================================================

import { getSalesByDateRange } from './db.js';
import { subscribe } from './state.js';
import {
  fmt2, formatPeso, formatDatePH, formatMonthPH,
  todayStr, currentMonthStr, shiftDate, shiftMonth,
  getMonthRange, getYearRange, fuelLabel
} from './utils.js';

let currentView = 'daily';   // 'daily' | 'monthly' | 'annual'
let currentDate  = todayStr();         // "YYYY-MM-DD"
let currentMonth = currentMonthStr();  // "YYYY-MM"
let currentYear  = new Date().getFullYear();

export function initReports() {
  // Tab buttons
  document.querySelectorAll('.report-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      currentView = btn.dataset.view;
      document.querySelectorAll('.report-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      updateNavUI();
      loadReport();
    });
  });

  // Navigation buttons
  document.getElementById('report-prev').addEventListener('click', () => navigate(-1));
  document.getElementById('report-next').addEventListener('click', () => navigate(1));

  // Date/month input changes
  document.getElementById('report-date-input').addEventListener('change', (e) => {
    currentDate = e.target.value;
    loadReport();
  });
  document.getElementById('report-month-input').addEventListener('change', (e) => {
    currentMonth = e.target.value;
    loadReport();
  });
  document.getElementById('report-year-select').addEventListener('change', (e) => {
    currentYear = parseInt(e.target.value);
    loadReport();
  });

  // Populate year dropdown
  populateYears();
  updateNavUI();
  loadReport();

  // Auto-refresh reports whenever sales data changes
  subscribe('sales', () => {
    loadReport();
  });
}

function populateYears() {
  const sel = document.getElementById('report-year-select');
  const thisYear = new Date().getFullYear();
  sel.innerHTML = '';
  for (let y = thisYear; y >= thisYear - 5; y--) {
    sel.innerHTML += `<option value="${y}" ${y === currentYear ? 'selected' : ''}>${y}</option>`;
  }
}

function updateNavUI() {
  const dateInput  = document.getElementById('report-date-input');
  const monthInput = document.getElementById('report-month-input');
  const yearSelect = document.getElementById('report-year-select');

  dateInput.style.display  = currentView === 'daily' ? '' : 'none';
  monthInput.style.display = currentView === 'monthly' ? '' : 'none';
  yearSelect.style.display = currentView === 'annual' ? '' : 'none';

  dateInput.value  = currentDate;
  monthInput.value = currentMonth;
  yearSelect.value = currentYear;
}

function navigate(dir) {
  if (currentView === 'daily') {
    currentDate = shiftDate(currentDate, dir);
    document.getElementById('report-date-input').value = currentDate;
  } else if (currentView === 'monthly') {
    currentMonth = shiftMonth(currentMonth, dir);
    document.getElementById('report-month-input').value = currentMonth;
  } else {
    currentYear += dir;
    populateYears();
  }
  loadReport();
}

async function loadReport() {
  let start, end;
  if (currentView === 'daily') {
    start = currentDate;
    end   = currentDate;
  } else if (currentView === 'monthly') {
    const range = getMonthRange(currentMonth);
    start = range.start;
    end   = range.end;
  } else {
    const range = getYearRange(currentYear);
    start = range.start;
    end   = range.end;
  }

  try {
    const sales = await getSalesByDateRange(start, end);
    renderReport(sales, start, end);
  } catch (e) {
    console.error('Failed to load report:', e);
    document.getElementById('report-content').innerHTML =
      '<p style="color:var(--danger);text-align:center;">Failed to load report data. Check connection.</p>';
  }
}

function renderReport(sales, start, end) {
  // Summary cards
  const u91 = sales.filter(s => s.gasType === 'unleaded91');
  const p95 = sales.filter(s => s.gasType === 'premium95');

  const u91Liters  = u91.reduce((s, p) => s + p.liters, 0);
  const u91Revenue = u91.reduce((s, p) => s + p.totalAmount, 0);
  const p95Liters  = p95.reduce((s, p) => s + p.liters, 0);
  const p95Revenue = p95.reduce((s, p) => s + p.totalAmount, 0);

  document.getElementById('rpt-u91-revenue').textContent = formatPeso(u91Revenue);
  document.getElementById('rpt-u91-liters').textContent  = `${fmt2(u91Liters)} L`;
  document.getElementById('rpt-p95-revenue').textContent = formatPeso(p95Revenue);
  document.getElementById('rpt-p95-liters').textContent  = `${fmt2(p95Liters)} L`;
  document.getElementById('rpt-total-revenue').textContent = formatPeso(u91Revenue + p95Revenue);
  document.getElementById('rpt-total-liters').textContent  = `${fmt2(u91Liters + p95Liters)} L`;

  // Detail table
  const content = document.getElementById('report-content');

  if (sales.length === 0) {
    content.innerHTML = '<p style="text-align:center;color:var(--muted);padding:24px 0;">No transactions found for this period.</p>';
    return;
  }

  if (currentView === 'daily') {
    content.innerHTML = renderDailyDetail(sales);
  } else if (currentView === 'monthly') {
    content.innerHTML = renderMonthlyDetail(sales);
  } else {
    content.innerHTML = renderAnnualDetail(sales);
  }
}

function renderDailyDetail(sales) {
  let html = `<div class="table-scroll"><table class="report-detail-table">
    <thead><tr>
      <th>Fuel</th><th>Liters</th><th>₱/L</th><th>Total</th><th>Customer</th><th>Notes</th>
    </tr></thead><tbody>`;

  sales.forEach(s => {
    html += `<tr>
      <td>${fuelLabel(s.gasType)}</td>
      <td>${fmt2(s.liters)}</td>
      <td>${formatPeso(s.pricePerLiter)}</td>
      <td>${formatPeso(s.totalAmount)}</td>
      <td>${s.customerName || ''}</td>
      <td>${s.notes || ''}</td>
    </tr>`;
  });

  html += '</tbody></table></div>';
  return html;
}

function renderMonthlyDetail(sales) {
  // Group by day
  const byDay = {};
  sales.forEach(s => {
    if (!byDay[s.date]) byDay[s.date] = [];
    byDay[s.date].push(s);
  });
  const days = Object.keys(byDay).sort();

  let html = `<div class="table-scroll"><table class="report-detail-table">
    <thead><tr>
      <th>Date</th><th>U91 Liters</th><th>U91 Revenue</th><th>P95 Liters</th><th>P95 Revenue</th><th>Day Total</th>
    </tr></thead><tbody>`;

  let grandU91L = 0, grandU91R = 0, grandP95L = 0, grandP95R = 0;

  days.forEach(day => {
    const entries = byDay[day];
    const u91 = entries.filter(s => s.gasType === 'unleaded91');
    const p95 = entries.filter(s => s.gasType === 'premium95');
    const u91L = u91.reduce((s, p) => s + p.liters, 0);
    const u91R = u91.reduce((s, p) => s + p.totalAmount, 0);
    const p95L = p95.reduce((s, p) => s + p.liters, 0);
    const p95R = p95.reduce((s, p) => s + p.totalAmount, 0);
    grandU91L += u91L; grandU91R += u91R;
    grandP95L += p95L; grandP95R += p95R;

    html += `<tr>
      <td>${formatDatePH(day)}</td>
      <td>${fmt2(u91L)}</td><td>${formatPeso(u91R)}</td>
      <td>${fmt2(p95L)}</td><td>${formatPeso(p95R)}</td>
      <td><strong>${formatPeso(u91R + p95R)}</strong></td>
    </tr>`;
  });

  html += `<tr class="grand-total">
    <td>TOTAL</td>
    <td>${fmt2(grandU91L)}</td><td>${formatPeso(grandU91R)}</td>
    <td>${fmt2(grandP95L)}</td><td>${formatPeso(grandP95R)}</td>
    <td><strong>${formatPeso(grandU91R + grandP95R)}</strong></td>
  </tr>`;

  html += '</tbody></table></div>';
  return html;
}

function renderAnnualDetail(sales) {
  // Group by month
  const byMonth = {};
  sales.forEach(s => {
    const m = s.date.slice(0, 7); // "YYYY-MM"
    if (!byMonth[m]) byMonth[m] = [];
    byMonth[m].push(s);
  });
  const months = Object.keys(byMonth).sort();

  let html = `<div class="table-scroll"><table class="report-detail-table">
    <thead><tr>
      <th>Month</th><th>U91 Liters</th><th>U91 Revenue</th><th>P95 Liters</th><th>P95 Revenue</th><th>Month Total</th>
    </tr></thead><tbody>`;

  let grandU91L = 0, grandU91R = 0, grandP95L = 0, grandP95R = 0;

  months.forEach(month => {
    const entries = byMonth[month];
    const u91 = entries.filter(s => s.gasType === 'unleaded91');
    const p95 = entries.filter(s => s.gasType === 'premium95');
    const u91L = u91.reduce((s, p) => s + p.liters, 0);
    const u91R = u91.reduce((s, p) => s + p.totalAmount, 0);
    const p95L = p95.reduce((s, p) => s + p.liters, 0);
    const p95R = p95.reduce((s, p) => s + p.totalAmount, 0);
    grandU91L += u91L; grandU91R += u91R;
    grandP95L += p95L; grandP95R += p95R;

    html += `<tr>
      <td>${formatMonthPH(month)}</td>
      <td>${fmt2(u91L)}</td><td>${formatPeso(u91R)}</td>
      <td>${fmt2(p95L)}</td><td>${formatPeso(p95R)}</td>
      <td><strong>${formatPeso(u91R + p95R)}</strong></td>
    </tr>`;
  });

  html += `<tr class="grand-total">
    <td>TOTAL</td>
    <td>${fmt2(grandU91L)}</td><td>${formatPeso(grandU91R)}</td>
    <td>${fmt2(grandP95L)}</td><td>${formatPeso(grandP95R)}</td>
    <td><strong>${formatPeso(grandU91R + grandP95R)}</strong></td>
  </tr>`;

  html += '</tbody></table></div>';
  return html;
}

// Expose loadReport for external refresh
export { loadReport as refreshReports };
