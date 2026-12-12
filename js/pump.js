// ============================================================
// Pump Dashboard — Clean Read-Only LCDs & Tank Gauge
// ============================================================

import { subscribe, getSettings } from './state.js';
import { fmt2, prefixOf } from './utils.js';

export function initPumpDashboard() {
  subscribe('tanks', renderDashboard);
}

function renderDashboard(tanks) {
  const settings = getSettings();
  const lowThreshold = settings.lowTankThresholdPct ?? 0.20;

  ['unleaded91', 'premium95'].forEach(type => {
    const t = tanks[type] || { level: 0, capacity: 1000, rate: null };
    const prefix = prefixOf(type);
    const capacity = t.capacity || 1000;
    const pct = Math.max(0, Math.min(100, (t.level / capacity) * 100));

    document.getElementById(`${prefix}-volume`).textContent = fmt2(t.level);
    document.getElementById(`${prefix}-rate`).textContent =
      t.rate !== null && t.rate !== undefined ? fmt2(t.rate) : '--.--';
    document.getElementById(`${prefix}-cap-note`).textContent =
      `Capacity: ${fmt2(capacity)} L`;
    document.getElementById(`${prefix}-pct-note`).textContent =
      `${pct.toFixed(0)}% full`;

    const barFill = document.getElementById(`${prefix}-tank-bar`);
    if (barFill) barFill.style.width = `${pct}%`;

    const banner = document.getElementById(`${prefix}-low-banner`);
    const pumpCard = document.getElementById(`${prefix}-pump`);
    if (t.level / capacity <= lowThreshold) {
      banner.textContent = t.level <= 0
        ? '⚠️ Tank empty — log a 1 kL refill in ⚙️ Settings'
        : `⚠️ Low tank — ${fmt2(t.level)} L left (${Math.round(pct)}%)`;
      banner.classList.add('visible');
      pumpCard.classList.add('low-warning');
    } else {
      banner.classList.remove('visible');
      pumpCard.classList.remove('low-warning');
    }
  });
}
