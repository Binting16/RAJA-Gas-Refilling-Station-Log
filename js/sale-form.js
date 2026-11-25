// ============================================================
// Sale Form — Log a Purchase
// ============================================================

import { getTank, subscribe } from './state.js';
import { addSale, updateTankLevel } from './db.js';
import { fmt2, prefixOf, fuelLabel, todayStr, toast } from './utils.js';

export function initSaleForm() {
  const dateInput = document.getElementById('date');
  dateInput.value = todayStr();

  // Wire both fuel type columns
  wireColumn('unleaded91', 'u91');
  wireColumn('premium95', 'p95');

  // Re-render hints when tanks change (rate changes affect hints)
  subscribe('tanks', () => {
    refreshHints('unleaded91');
    refreshHints('premium95');
  });
}

function wireColumn(gasType, prefix) {
  const litersInput = document.getElementById(`${prefix}-liters`);
  const amountInput = document.getElementById(`${prefix}-amtpaid`);
  const submitBtn   = document.getElementById(`${prefix}-submit`);

  // Live hints
  litersInput.addEventListener('input', () => syncFromLiters(gasType));
  amountInput.addEventListener('input', () => syncFromAmount(gasType));

  // Quick amount buttons
  document.querySelectorAll(`#${prefix}-quick-amounts .quick-amt-btn`).forEach(btn => {
    btn.addEventListener('click', () => {
      amountInput.value = btn.dataset.amount;
      syncFromAmount(gasType);
    });
  });

  // Submit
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

  if (tank.rate === null) {
    preview.innerHTML = `Set a rate for <strong>${fuelLabel(gasType)}</strong> above first.`;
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
  const litersInput  = document.getElementById(`${prefix}-liters`);
  const amountInput  = document.getElementById(`${prefix}-amtpaid`);
  const nameInput    = document.getElementById(`${prefix}-customer`);
  const notesInput   = document.getElementById(`${prefix}-notes`);

  if (tank.rate === null) {
    toast(`Set a rate for ${fuelLabel(gasType)} first.`, 'error');
    return;
  }

  const liters = getEffectiveLiters(gasType);
  if (isNaN(liters) || liters <= 0) {
    toast('Enter the liters sold or the amount paid.', 'error');
    return;
  }
  if (liters > tank.level) {
    toast(`Not enough ${fuelLabel(gasType)} in the tank (only ${fmt2(tank.level)} L left).`, 'error');
    return;
  }

  const totalAmount = liters * tank.rate;

  try {
    await addSale({
      date: dateInput.value,
      gasType,
      liters: parseFloat(liters.toFixed(2)),
      pricePerLiter: tank.rate,
      totalAmount: parseFloat(totalAmount.toFixed(2)),
      customerName: nameInput ? nameInput.value.trim() : '',
      notes: notesInput.value.trim()
    });
    await updateTankLevel(gasType, Math.max(0, tank.level - liters));

    // Clear form
    litersInput.value = '';
    amountInput.value = '';
    if (nameInput) nameInput.value = '';
    notesInput.value = '';
    document.getElementById(`${prefix}-liters-hint`).textContent = '';
    document.getElementById(`${prefix}-amount-hint`).textContent = '';
    dateInput.value = todayStr();

    toast(`✓ Sale logged! ₱${fmt2(totalAmount)}`, 'success');
  } catch (e) {
    console.error(e);
    toast('Failed to log sale. Check your connection.', 'error');
  }
}
