// ============================================================
// Pump Dashboard — LCD rendering + tank controls
// ============================================================

import { subscribe, getTank } from './state.js';
import { updateTankLevel, updateTankRate, addTankEvent } from './db.js';
import { fmt2, prefixOf, fuelLabel, toast } from './utils.js';

const LOW_THRESHOLD = 0.20; // 20% of capacity

export function initPumpDashboard() {
  // Wire controls for both fuel types
  wireTankControls('unleaded91', 'u91');
  wireTankControls('premium95', 'p95');

  // Subscribe to tank state changes → re-render
  subscribe('tanks', renderDashboard);
}

function renderDashboard(tanks) {
  ['unleaded91', 'premium95'].forEach(type => {
    const t = tanks[type];
    const prefix = prefixOf(type);
    const pumpEl = document.querySelector(`.pump.${type.replace('91', '91').replace('95', '95')}`);

    document.getElementById(`${prefix}-volume`).textContent = fmt2(t.level);
    document.getElementById(`${prefix}-rate`).textContent =
      t.rate !== null ? fmt2(t.rate) : '--.--';
    document.getElementById(`${prefix}-cap-note`).textContent =
      `Capacity: ${fmt2(t.capacity)} L`;

    // Low tank warning
    const pct = t.level / t.capacity;
    const banner = document.getElementById(`${prefix}-low-banner`);
    const pumpCard = document.getElementById(`${prefix}-pump`);
    if (pct <= LOW_THRESHOLD && t.level > 0) {
      banner.textContent = `⚠️ Low — ${fmt2(t.level)}L remaining (${Math.round(pct * 100)}%)`;
      banner.classList.add('visible');
      pumpCard.classList.add('low-warning');
    } else {
      banner.classList.remove('visible');
      pumpCard.classList.remove('low-warning');
    }
  });
}

function wireTankControls(type, prefix) {
  // Set Rate
  document.getElementById(`${prefix}-rate-btn`).addEventListener('click', async () => {
    const input = document.getElementById(`${prefix}-rate-input`);
    const val = parseFloat(input.value);
    if (isNaN(val) || val < 0) {
      toast('Enter a valid rate in ₱/L.', 'error');
      return;
    }

    const tank = getTank(type);
    const oldRate = tank.rate;

    try {
      await updateTankRate(type, val);
      await addTankEvent({
        gasType: type,
        action: 'rate_change',
        previousValue: oldRate ?? 0,
        newValue: val,
        delta: val - (oldRate ?? 0),
        note: `Rate set to ₱${fmt2(val)}/L`
      });
      input.value = '';
      toast(`${fuelLabel(type)} rate set to ₱${fmt2(val)}/L`, 'success');
    } catch (e) {
      console.error(e);
      toast('Failed to update rate. Check connection.', 'error');
    }
  });

  // Add Liters (restock)
  document.getElementById(`${prefix}-add-btn`).addEventListener('click', async () => {
    const input = document.getElementById(`${prefix}-add-input`);
    const val = parseFloat(input.value);
    if (isNaN(val) || val <= 0) {
      toast('Enter a valid amount of liters delivered.', 'error');
      return;
    }

    const tank = getTank(type);
    const before = tank.level;
    const newLevel = Math.min(tank.capacity, tank.level + val);
    const actuallyAdded = newLevel - before;

    try {
      await updateTankLevel(type, newLevel);
      await addTankEvent({
        gasType: type,
        action: 'restock',
        previousValue: before,
        newValue: newLevel,
        delta: actuallyAdded,
        note: `Delivery: +${fmt2(val)}L`
      });
      input.value = '';
      if (actuallyAdded < val) {
        toast(`Tank capped at ${fmt2(tank.capacity)}L — only ${fmt2(actuallyAdded)}L of ${fmt2(val)}L fit.`, 'warning');
      } else {
        toast(`+${fmt2(actuallyAdded)}L added to ${fuelLabel(type)}`, 'success');
      }
    } catch (e) {
      console.error(e);
      toast('Failed to update tank. Check connection.', 'error');
    }
  });

  // Correct Volume
  document.getElementById(`${prefix}-vol-btn`).addEventListener('click', async () => {
    const input = document.getElementById(`${prefix}-vol-input`);
    const val = parseFloat(input.value);
    if (isNaN(val) || val < 0) {
      toast('Enter a valid volume in liters.', 'error');
      return;
    }

    const tank = getTank(type);
    const before = tank.level;
    const newLevel = Math.min(tank.capacity, val);

    try {
      await updateTankLevel(type, newLevel);
      await addTankEvent({
        gasType: type,
        action: 'correction',
        previousValue: before,
        newValue: newLevel,
        delta: newLevel - before,
        note: `Manual correction: ${fmt2(before)}L → ${fmt2(newLevel)}L`
      });
      input.value = '';
      toast(`${fuelLabel(type)} volume corrected to ${fmt2(newLevel)}L`, 'success');
    } catch (e) {
      console.error(e);
      toast('Failed to correct volume. Check connection.', 'error');
    }
  });
}
