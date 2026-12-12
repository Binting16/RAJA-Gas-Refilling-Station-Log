// ============================================================
// Settings Modal — Fuel Prices, 1 kL Tank Refills, Audit History
// ============================================================

import { subscribe, getTank, getSettings } from './state.js';
import {
  updateTankRate,
  updateTankLevel,
  addTankEvent,
  saveSettings
} from './db.js';
import {
  fmt2, formatPeso, formatDatePH, formatTime12h,
  fuelLabel, prefixOf, todayStr, nowTimeShort, nowTimeStr,
  escapeHtml, toast
} from './utils.js';
import { syncAllToSheets } from './sheets-sync.js';

export function initSettings() {
  const modal = document.getElementById('settings-modal');
  const openBtn = document.getElementById('open-settings-btn');
  const closeBtn = document.getElementById('close-settings-btn');

  openBtn.addEventListener('click', openSettingsModal);
  closeBtn.addEventListener('click', closeSettingsModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeSettingsModal();
  });

  // Wire price & refill controls for both fuel types
  wireFuelSettings('unleaded91', 'u91');
  wireFuelSettings('premium95', 'p95');

  // Wire Google Sheets URL save & sync
  document.getElementById('save-sheets-url-btn').addEventListener('click', async () => {
    const url = document.getElementById('settings-sheets-url').value.trim();
    const autoSync = document.getElementById('settings-sheets-autosync').checked;
    try {
      await saveSettings({ sheetsWebAppUrl: url, autoSyncSheets: autoSync });
      toast('Google Sheets settings saved.', 'success');
    } catch (e) {
      console.error(e);
      toast('Failed to save settings.', 'error');
    }
  });

  document.getElementById('settings-sync-now-btn').addEventListener('click', async () => {
    await syncAllToSheets();
  });

  // Live subscriptions
  subscribe('tanks', renderSettingsTankBadges);
  subscribe('tankHistory', renderTankHistoryTable);
  subscribe('settings', (s) => {
    const urlEl = document.getElementById('settings-sheets-url');
    const autoEl = document.getElementById('settings-sheets-autosync');
    if (urlEl && document.activeElement !== urlEl) urlEl.value = s.sheetsWebAppUrl || '';
    if (autoEl) autoEl.checked = !!s.autoSyncSheets;
  });
}

export function openSettingsModal() {
  const today = todayStr();
  const now = nowTimeShort();
  ['u91', 'p95'].forEach(prefix => {
    document.getElementById(`${prefix}-refill-date`).value = today;
    document.getElementById(`${prefix}-refill-time`).value = now;
  });
  document.getElementById('settings-modal').classList.add('open');
}

export function closeSettingsModal() {
  document.getElementById('settings-modal').classList.remove('open');
}

function renderSettingsTankBadges(tanks) {
  ['unleaded91', 'premium95'].forEach(type => {
    const t = tanks[type] || { level: 0, capacity: 1000, rate: null };
    const prefix = prefixOf(type);
    const rateBadge = document.getElementById(`${prefix}-settings-cur-rate`);
    const volBadge  = document.getElementById(`${prefix}-settings-cur-vol`);
    if (rateBadge) {
      rateBadge.textContent = t.rate !== null && t.rate !== undefined
        ? `Current: ₱${fmt2(t.rate)}/L`
        : 'Not set';
    }
    if (volBadge) {
      volBadge.textContent = `${fmt2(t.level)} / ${fmt2(t.capacity || 1000)} L`;
    }
  });
}

function wireFuelSettings(gasType, prefix) {
  // Update Price
  document.getElementById(`${prefix}-set-rate-btn`).addEventListener('click', async () => {
    const input = document.getElementById(`${prefix}-set-rate-input`);
    const noteInput = document.getElementById(`${prefix}-set-rate-note`);
    const newRate = parseFloat(input.value);

    if (isNaN(newRate) || newRate <= 0) {
      toast('Enter a valid price in ₱/L.', 'error');
      return;
    }

    const tank = getTank(gasType);
    const oldRate = tank.rate;

    if (oldRate !== null && Math.abs(oldRate - newRate) < 0.001) {
      toast(`${fuelLabel(gasType)} is already ₱${fmt2(newRate)}/L.`, 'warning');
      return;
    }

    try {
      await updateTankRate(gasType, newRate);
      await addTankEvent({
        date: todayStr(),
        time: nowTimeStr(),
        gasType,
        action: 'rate_change',
        previousValue: oldRate ?? 0,
        newValue: newRate,
        delta: oldRate !== null ? parseFloat((newRate - oldRate).toFixed(2)) : newRate,
        note: noteInput.value.trim() || (oldRate !== null
          ? `Price changed: ₱${fmt2(oldRate)} → ₱${fmt2(newRate)}/L`
          : `Initial price set to ₱${fmt2(newRate)}/L`)
      });

      input.value = '';
      noteInput.value = '';
      toast(`✓ ${fuelLabel(gasType)} price set to ₱${fmt2(newRate)}/L (logged)`, 'success');
    } catch (e) {
      console.error(e);
      toast('Failed to update price.', 'error');
    }
  });

  // Quick "Fill to 1,000 L" button
  document.getElementById(`${prefix}-fill-full-btn`).addEventListener('click', () => {
    const tank = getTank(gasType);
    const capacity = tank.capacity || 1000;
    const needed = Math.max(0, capacity - tank.level);
    if (needed <= 0) {
      toast(`${fuelLabel(gasType)} tank is already full (1,000 L).`, 'warning');
      return;
    }
    document.getElementById(`${prefix}-refill-liters`).value = needed.toFixed(2);
  });

  // Log 1 kL Tank Refill
  document.getElementById(`${prefix}-refill-btn`).addEventListener('click', async () => {
    const litersEl = document.getElementById(`${prefix}-refill-liters`);
    const dateEl   = document.getElementById(`${prefix}-refill-date`);
    const timeEl   = document.getElementById(`${prefix}-refill-time`);
    const refEl    = document.getElementById(`${prefix}-refill-dr`);
    const noteEl   = document.getElementById(`${prefix}-refill-note`);

    const liters = parseFloat(litersEl.value);
    if (isNaN(liters) || liters <= 0) {
      toast('Enter valid refill liters.', 'error');
      return;
    }

    const tank = getTank(gasType);
    const capacity = tank.capacity || 1000;
    const before = tank.level;
    const newLevel = Math.min(capacity, parseFloat((before + liters).toFixed(2)));
    const actuallyAdded = parseFloat((newLevel - before).toFixed(2));

    if (actuallyAdded <= 0) {
      toast(`${fuelLabel(gasType)} tank is already at ${fmt2(capacity)} L capacity.`, 'warning');
      return;
    }

    const refillDate = dateEl.value || todayStr();
    const rawTime = timeEl.value || nowTimeShort();
    const refillTime = rawTime.length === 5 ? `${rawTime}:00` : rawTime;

    try {
      await updateTankLevel(gasType, newLevel);
      await addTankEvent({
        date: refillDate,
        time: refillTime,
        gasType,
        action: 'restock',
        previousValue: before,
        newValue: newLevel,
        delta: actuallyAdded,
        supplierRef: refEl.value.trim(),
        note: noteEl.value.trim() || `1 kL tank refill (+${fmt2(actuallyAdded)} L)`
      });

      litersEl.value = '';
      refEl.value = '';
      noteEl.value = '';
      dateEl.value = todayStr();
      timeEl.value = nowTimeShort();

      if (actuallyAdded < liters) {
        toast(`Tank capped at ${fmt2(capacity)} L — logged +${fmt2(actuallyAdded)} L`, 'warning');
      } else {
        toast(`✓ Refill logged: +${fmt2(actuallyAdded)} L ${fuelLabel(gasType)}`, 'success');
      }
    } catch (e) {
      console.error(e);
      toast('Failed to log refill.', 'error');
    }
  });
}

function renderTankHistoryTable(history) {
  const tbody = document.getElementById('tank-history-body');
  if (!tbody) return;

  if (!history || history.length === 0) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="6">No refills or price changes logged yet.</td></tr>';
    return;
  }

  tbody.innerHTML = history.slice(0, 50).map(h => {
    const isRestock = h.action === 'restock';
    const badge = isRestock
      ? '<span class="badge-restock">Refill</span>'
      : '<span class="badge-rate">Price Change</span>';
    const unit = isRestock ? 'L' : '₱/L';
    const prevStr = isRestock ? `${fmt2(h.previousValue)} L` : formatPeso(h.previousValue);
    const newStr  = isRestock ? `${fmt2(h.newValue)} L`      : formatPeso(h.newValue);
    const sign    = h.delta > 0 ? '+' : '';
    const deltaStr = isRestock
      ? `${sign}${fmt2(h.delta)} L`
      : `${sign}₱${fmt2(h.delta)}`;
    const notesParts = [h.supplierRef ? `DR: ${h.supplierRef}` : '', h.note || ''].filter(Boolean);

    return `<tr>
      <td>${h.date ? formatDatePH(h.date) : '—'}<br><small style="color:var(--muted)">${formatTime12h(h.time)}</small></td>
      <td>${fuelLabel(h.gasType)}</td>
      <td>${badge}</td>
      <td>${prevStr} → <strong>${newStr}</strong> <small style="color:var(--muted)">(${deltaStr})</small></td>
      <td>${escapeHtml(notesParts.join(' · '))}</td>
    </tr>`;
  }).join('');
}
