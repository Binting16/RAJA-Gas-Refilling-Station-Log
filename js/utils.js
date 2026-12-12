// ============================================================
// Shared Utilities — formatting, PH date/time/week helpers, toast
// ============================================================

/** Format number to 2 decimal places with PH locale grouping */
export const fmt2 = (n) =>
  Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Format number as Philippine Peso */
export const formatPeso = (n) => `₱${fmt2(n)}`;

/** Today as YYYY-MM-DD in Philippine timezone */
export function todayStr() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
}

/** Current time as HH:mm:ss (24h) in Philippine timezone */
export function nowTimeStr() {
  return new Date().toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Manila',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

/** Current time as HH:mm (24h) for <input type="time"> */
export function nowTimeShort() {
  return nowTimeStr().slice(0, 5);
}

/** Format "HH:mm" or "HH:mm:ss" → "8:15 PM" */
export function formatTime12h(timeStr) {
  if (!timeStr) return '—';
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return '—';
  const [h24, m] = parts;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

/** Build ISO-8601 PH timestamp from date + time */
export function buildTimestampPH(dateStr, timeStr) {
  const t = timeStr ? (timeStr.length === 5 ? `${timeStr}:00` : timeStr) : '00:00:00';
  return `${dateStr}T${t}+08:00`;
}

/** Fuel-type prefix for DOM IDs */
export const prefixOf = (gasType) => gasType === 'unleaded91' ? 'u91' : 'p95';

/** Human-readable fuel label */
export const fuelLabel = (gasType) =>
  gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95';

/** Escape HTML to prevent XSS */
export function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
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

/** Get Monday–Sunday range for the week containing dateStr */
export function getWeekRange(dateStr) {
  const d = parseDateUTC(dateStr);
  const day = d.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(d);
  mon.setUTCDate(d.getUTCDate() + diffToMon);
  const sun = new Date(mon);
  sun.setUTCDate(mon.getUTCDate() + 6);

  const start = mon.toISOString().slice(0, 10);
  const end   = sun.toISOString().slice(0, 10);
  return {
    start,
    end,
    label: `${formatDatePH(start)} – ${formatDatePH(end)}`,
    isoWeek: getISOWeekLabel(start)
  };
}

/** Get ISO week label e.g. "2026-W50" */
export function getISOWeekLabel(dateStr) {
  const d = parseDateUTC(dateStr);
  // Thursday in current week decides the year
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const week1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const weekNum = 1 + Math.round(
    ((d - week1) / 86400000 - 3 + ((week1.getUTCDay() + 6) % 7)) / 7
  );
  return `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

/** Get first and last date strings for a given month "YYYY-MM" */
export function getMonthRange(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${y}-${String(m).padStart(2, '0')}-01`,
    end:   `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  };
}

/** Get first and last date strings for a given year */
export function getYearRange(year) {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

/** Get current year-month "YYYY-MM" in PH timezone */
export function currentMonthStr() {
  return todayStr().slice(0, 7);
}

/** Navigate a date string by n days */
export function shiftDate(dateStr, days) {
  const d = parseDateUTC(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Navigate a date string by n weeks */
export function shiftWeek(dateStr, weeks) {
  return shiftDate(dateStr, weeks * 7);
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
 * @param {{ label: string, onClick: function }} [action] - optional action button (e.g., Undo)
 */
export function toast(message, type = 'success', durationMs = 3000, action = null) {
  const container = ensureContainer();
  const el = document.createElement('div');
  el.className = `toast ${type}`;

  const msgSpan = document.createElement('span');
  msgSpan.textContent = message;
  el.appendChild(msgSpan);

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'opacity 0.2s, transform 0.2s';
    setTimeout(() => el.remove(), 200);
  };

  if (action && typeof action.onClick === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast-action';
    actionBtn.textContent = action.label;
    actionBtn.addEventListener('click', () => {
      action.onClick();
      dismiss();
    });
    el.appendChild(actionBtn);
  }

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', dismiss);
  el.appendChild(closeBtn);

  container.appendChild(el);
  setTimeout(dismiss, durationMs);
}
