// ============================================================
// Shared Utilities — formatting, date helpers, toast system
// ============================================================

/** Format number to 2 decimal places with PH locale grouping */
export const fmt2 = (n) =>
  n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Format number as Philippine Peso */
export const formatPeso = (n) => `₱${fmt2(n)}`;

/** Today as YYYY-MM-DD in Philippine timezone */
export function todayStr() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
}

/** Fuel-type prefix for DOM IDs */
export const prefixOf = (gasType) => gasType === 'unleaded91' ? 'u91' : 'p95';

/** Human-readable fuel label */
export const fuelLabel = (gasType) =>
  gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95';

/** Escape HTML to prevent XSS */
export function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

/**
 * Build a Date at UTC midnight from "YYYY-MM-DD" so ExcelJS won't shift it.
 */
export function parseDateUTC(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Format "YYYY-MM-DD" → "Nov 25, 2026" */
export function formatDatePH(dateStr) {
  return parseDateUTC(dateStr).toLocaleDateString('en-PH', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC'
  });
}

/** Format "YYYY-MM" → "November 2026" */
export function formatMonthPH(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-PH', {
    year: 'numeric', month: 'long', timeZone: 'UTC'
  });
}

/** Get first and last date strings for a given month "YYYY-MM" */
export function getMonthRange(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate(); // day 0 of next month = last day of this month
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end:   `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  };
}

/** Get first and last date strings for a given year */
export function getYearRange(year) {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

/** Get current year-month "YYYY-MM" */
export function currentMonthStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Navigate a date string by n days */
export function shiftDate(dateStr, days) {
  const d = parseDateUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Navigate a month string by n months */
export function shiftMonth(monthStr, months) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// ---- Toast Notification System ----

let toastContainer = null;

function ensureContainer() {
  if (!toastContainer) {
    toastContainer = document.getElementById('toast-container');
    if (!toastContainer) {
      toastContainer = document.createElement('div');
      toastContainer.id = 'toast-container';
      document.body.appendChild(toastContainer);
    }
  }
  return toastContainer;
}

/**
 * Show a toast notification.
 * @param {string} message
 * @param {'success'|'error'|'warning'} type
 * @param {number} durationMs - auto-dismiss time (default 3000)
 */
export function toast(message, type = 'success', durationMs = 3000) {
  const container = ensureContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button class="toast-close" aria-label="Close">×</button>
  `;
  container.appendChild(el);

  const dismiss = () => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.2s, transform 0.2s';
    setTimeout(() => el.remove(), 200);
  };

  el.querySelector('.toast-close').addEventListener('click', dismiss);
  setTimeout(dismiss, durationMs);
}
