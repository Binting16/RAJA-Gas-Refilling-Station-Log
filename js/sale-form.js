// ============================================================
// Sale Form — Log a Purchase (Cash Only, Date + Time, Undo)
// ============================================================

import { getTank, subscribe } from './state.js';
import { addSale, deleteSale, updateTankLevel } from './db.js';
import {
  fmt2, prefixOf, fuelLabel, todayStr, nowTimeShort, nowTimeStr,
  buildTimestampPH, toast
} from './utils.js';
import { openSettingsModal } from './settings.js';

export function initSaleForm() {
  setDateTimeNow();

  document.getElementById('sale-now-btn').addEventListener('click', () => {
    setDateTimeNow();
    toast('Date & time set to now.', 'success', 1500);
  });

  wireColumn('unleaded91', 'u91');
  wireColumn('premium95', 'p95');

  subscribe('tanks', () => {
    refreshHints('unleaded91');
    refreshHints('premium95');
  });
}

function setDateTimeNow() {
  document.getElementById('date').value = todayStr();
  document.getElementById('sale-time').value = nowTimeShort();
}

function wireColumn(gasType, prefix) {
  const litersInput = document.getElementById(`${prefix}-liters`);
  const amountInput = document.getElementById(`${prefix}-amtpaid`);
  const submitBtn   = document.getElementById(`${prefix}-submit`);

  litersInput.addEventListener('input', () => syncFromLiters(gasType));
  amountInput.addEventListener('input', () => syncFromAmount(gasType));

  document.querySelectorAll(`#${prefix}-quick-amounts .quick-amt-btn`).forEach(btn => {
    btn.addEventListener('click', () => {
      amountInput.value = btn.dataset.amount;
      syncFromAmount(gasType);
    });
  });

  submitBtn.addEventListener('click', () => logPurchase(gasType));
}

function getEffectiveLiters(gasType) {
  const prefix = prefixOf(gasType);
  const tank = getTank(gasType);
  const litersRaw = parseFloat(document.getElementById(`${prefix}-liters`).value);
  if (!isNaN(litersRaw) && litersRaw > 0) return litersRaw;
  const amountRaw = parseFloat(document.getElementById(`${prefix}-amtpaid`).value);
  if (tank.rate && !isNaN(amountRaw) && amountRaw > 0) return amountRaw / tank.rate;
  return NaN;
}

function syncFromLiters(gasType) {
  const prefix = prefixOf(gasType);
  const tank = getTank(gasType);
  const litersInput = document.getElementById(`${prefix}-liters`);
  const litersHint  = document.getElementById(`${prefix}-liters-hint`);
  const amountHint  = document.getElementById(`${prefix}-amount-hint`);
  const liters = parseFloat(litersInput.value);

  litersHint.textContent = '';
  if (litersInput.value === '') {
    amountHint.textContent = '';
  } else if (tank.rate !== null && !isNaN(liters) && liters >= 0) {
    amountHint.textContent = `≈ ₱${fmt2(liters * tank.rate)}`;
  } else {
    amountHint.textContent = '';
  }
  updatePreview(gasType);
}

function syncFromAmount(gasType) {
  const prefix = prefixOf(gasType);
  const tank = getTank(gasType);
  const amountInput = document.getElementById(`${prefix}-amtpaid`);
  const litersHint  = document.getElementById(`${prefix}-liters-hint`);
  const amountHint  = document.getElementById(`${prefix}-amount-hint`);
  const amount = parseFloat(amountInput.value);

  amountHint.textContent = '';
  if (amountInput.value === '') {
    litersHint.textContent = '';
  } else if (tank.rate !== null && tank.rate > 0 && !isNaN(amount) && amount >= 0) {
    litersHint.textContent = `≈ ${fmt2(amount / tank.rate)} L`;
  } else {
    litersHint.textContent = '';
  }
  updatePreview(gasType);
}

function updatePreview(gasType) {
  const prefix = prefixOf(gasType);
  const tank = getTank(gasType);
  const preview = document.getElementById(`${prefix}-preview`);
  const liters = getEffectiveLiters(gasType);

  if (tank.rate === null || tank.rate === undefined) {
    preview.innerHTML = `Rate not set for <strong>${fuelLabel(gasType)}</strong> — <button type="button" class="inline-link-btn" data-open-settings>Open ⚙️ Settings</button>`;
    preview.querySelector('[data-open-settings]').addEventListener('click', openSettingsModal);
    return;
  }
  if (isNaN(liters) || liters <= 0) {
    preview.innerHTML = `Selling at <strong>₱${fmt2(tank.rate)}/L</strong> — ${fmt2(tank.level)} L in stock`;
    return;
  }
  if (liters > tank.level) {
    preview.innerHTML = `<span class="warn">Only ${fmt2(tank.level)} L left in stock</span>`;
    return;
  }
  preview.innerHTML = `${fmt2(liters)} L × ₱${fmt2(tank.rate)}/L = <strong>₱${fmt2(liters * tank.rate)}</strong>`;
}

function refreshHints(gasType) {
  const prefix = prefixOf(gasType);
  const litersInput = document.getElementById(`${prefix}-liters`);
  const amountInput = document.getElementById(`${prefix}-amtpaid`);
  if (litersInput.value !== '') {
    syncFromLiters(gasType);
  } else if (amountInput.value !== '') {
    syncFromAmount(gasType);
  } else {
    document.getElementById(`${prefix}-liters-hint`).textContent = '';
    document.getElementById(`${prefix}-amount-hint`).textContent = '';
    updatePreview(gasType);
  }
}

async function logPurchase(gasType) {
  const prefix = prefixOf(gasType);
  const tank = getTank(gasType);
  const dateInput    = document.getElementById('date');
  const timeInput    = document.getElementById('sale-time');
  const litersInput  = document.getElementById(`${prefix}-liters`);
  const amountInput  = document.getElementById(`${prefix}-amtpaid`);
  const nameInput    = document.getElementById(`${prefix}-customer`);
  const notesInput   = document.getElementById(`${prefix}-notes`);

  if (tank.rate === null || tank.rate === undefined) {
    toast(`Set a rate for ${fuelLabel(gasType)} in ⚙️ Settings first.`, 'error');
    openSettingsModal();
    return;
  }

  const liters = getEffectiveLiters(gasType);
  if (isNaN(liters) || liters <= 0) {
    toast('Enter the liters sold or the amount paid.', 'error');
    return;
  }
  if (liters > tank.level) {
    toast(`Not enough ${fuelLabel(gasType)} in tank (only ${fmt2(tank.level)} L left).`, 'error');
    return;
  }

  const saleDate = dateInput.value || todayStr();
  const rawTime  = timeInput.value;
  // If user didn't touch time, use exact current seconds
  const saleTime = rawTime ? (rawTime.length === 5 ? `${rawTime}:${nowTimeStr().slice(6, 8)}` : rawTime) : nowTimeStr();
  const timestamp = buildTimestampPH(saleDate, saleTime);
  const roundedLiters = parseFloat(liters.toFixed(2));
  const totalAmount   = parseFloat((liters * tank.rate).toFixed(2));
  const newTankLevel  = Math.max(0, parseFloat((tank.level - roundedLiters).toFixed(2)));

  try {
    const docId = await addSale({
      date: saleDate,
      time: saleTime,
      timestamp,
      gasType,
      liters: roundedLiters,
      pricePerLiter: tank.rate,
      totalAmount,
      customerName: nameInput ? nameInput.value.trim() : '',
      notes: notesInput.value.trim()
    });
    await updateTankLevel(gasType, newTankLevel);

    litersInput.value = '';
    amountInput.value = '';
    if (nameInput) nameInput.value = '';
    notesInput.value = '';
    document.getElementById(`${prefix}-liters-hint`).textContent = '';
    document.getElementById(`${prefix}-amount-hint`).textContent = '';
    setDateTimeNow();

    toast(`✓ Logged ₱${fmt2(totalAmount)} (${fuelLabel(gasType)})`, 'success', 5000, {
      label: 'Undo',
      onClick: async () => {
        try {
          const curTank = getTank(gasType);
          const restored = Math.min(curTank.capacity || 1000, curTank.level + roundedLiters);
          await updateTankLevel(gasType, restored);
          await deleteSale(docId);
          toast('Sale undone.', 'warning', 2500);
        } catch (err) {
          console.error(err);
          toast('Could not undo sale.', 'error');
        }
      }
    });
  } catch (e) {
    console.error(e);
    toast('Failed to log sale. Check your connection.', 'error');
  }
}
