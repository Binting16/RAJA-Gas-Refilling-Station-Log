// ============================================================
// Log Table — Sale records with Date & Time, inline edit & delete
// ============================================================

import { subscribe, getTank, getState } from './state.js';
import { updateSale, deleteSale, updateTankLevel } from './db.js';
import {
  fmt2, formatPeso, fuelLabel, escapeHtml,
  todayStr, formatDatePH, formatTime12h, buildTimestampPH, toast
} from './utils.js';

export function initLogTables() {
  subscribe('sales', renderAll);
}

function renderAll(sales) {
  renderLogFor(sales, 'unleaded91', 'u91LogBody', 'u91');
  renderLogFor(sales, 'premium95',  'p95LogBody', 'p95');
  renderToday(sales);
}

function renderToday(sales) {
  const today = todayStr();
  const todaysEntries = (gasType) => sales.filter(p => p.gasType === gasType && p.date === today);

  const u91Entries = todaysEntries('unleaded91');
  const p95Entries = todaysEntries('premium95');

  const u91Revenue = u91Entries.reduce((s, p) => s + p.totalAmount, 0);
  const p95Revenue = p95Entries.reduce((s, p) => s + p.totalAmount, 0);
  const u91Liters  = u91Entries.reduce((s, p) => s + p.liters, 0);
  const p95Liters  = p95Entries.reduce((s, p) => s + p.liters, 0);

  document.getElementById('u91-today').textContent         = formatPeso(u91Revenue);
  document.getElementById('u91-today-liters').textContent  = `${fmt2(u91Liters)} L`;
  document.getElementById('p95-today').textContent         = formatPeso(p95Revenue);
  document.getElementById('p95-today-liters').textContent  = `${fmt2(p95Liters)} L`;
  document.getElementById('total-today').textContent       = formatPeso(u91Revenue + p95Revenue);
  document.getElementById('total-today-liters').textContent = `${fmt2(u91Liters + p95Liters)} L`;
}

function renderLogFor(allSales, gasType, tbodyId, prefix) {
  const tbody = document.getElementById(tbodyId);
  tbody.innerHTML = '';
  // Entries are in chronological order (oldest -> newest)
  const chronological = allSales.filter(p => p.gasType === gasType);

  if (chronological.length === 0) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="8">No purchases logged yet.</td></tr>';
  }

  // Compute price-change delta chronologically first, then display newest-first
  let lastPrice;
  let allTimeRevenue = 0;
  const enriched = chronological.map(p => {
    allTimeRevenue += p.totalAmount;
    let deltaHtml = '';
    if (lastPrice !== undefined && lastPrice !== p.pricePerLiter) {
      const diff = p.pricePerLiter - lastPrice;
      const cls = diff > 0 ? 'price-up' : 'price-down';
      const arrow = diff > 0 ? '▲' : '▼';
      deltaHtml = `<span class="price-delta ${cls}">${arrow} ${diff > 0 ? '+' : ''}₱${fmt2(diff)} vs last</span>`;
    }
    lastPrice = p.pricePerLiter;
    return { ...p, deltaHtml };
  });

  // Display newest first
  [...enriched].reverse().forEach(p => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${formatDatePH(p.date)}</td>
      <td>${formatTime12h(p.time)}</td>
      <td>${fmt2(p.liters)}</td>
      <td>₱${fmt2(p.pricePerLiter)}${p.deltaHtml}</td>
      <td>${formatPeso(p.totalAmount)}</td>
      <td>${p.customerName ? escapeHtml(p.customerName) : ''}</td>
      <td>${p.notes ? escapeHtml(p.notes) : ''}</td>
      <td class="actions-cell">
        <button type="button" class="small" data-edit="${p.id}">Edit</button>
        <button type="button" class="small danger" data-delete="${p.id}">🗑</button>
      </td>
    `;
    tbody.appendChild(row);
  });

  document.getElementById(`${prefix}-entryCount`).textContent =
    `${chronological.length} entr${chronological.length === 1 ? 'y' : 'ies'}`;
  document.getElementById(`${prefix}-totalRevenue`).textContent =
    `All-time: ${formatPeso(allTimeRevenue)}`;

  tbody.querySelectorAll('[data-edit]').forEach(btn =>
    btn.addEventListener('click', () => startEdit(allSales, btn.dataset.edit, tbody))
  );
  tbody.querySelectorAll('[data-delete]').forEach(btn =>
    btn.addEventListener('click', () => handleDelete(allSales, btn.dataset.delete))
  );
}

function startEdit(allSales, docId, tbody) {
  const p = allSales.find(x => x.id === docId);
  if (!p) return;
  const row = [...tbody.children].find(r => r.querySelector(`[data-edit="${docId}"]`));
  if (!row) return;

  const shortTime = p.time ? p.time.slice(0, 5) : '';

  row.innerHTML = `
    <td><input type="date" value="${p.date}" data-field="date"></td>
    <td><input type="time" value="${shortTime}" data-field="time"></td>
    <td><input type="number" step="0.1" value="${p.liters}" data-field="liters" style="width:70px"></td>
    <td><input type="number" step="0.01" value="${p.pricePerLiter}" data-field="price" style="width:80px"></td>
    <td>—</td>
    <td><input type="text" value="${escapeHtml(p.customerName || '')}" data-field="customer" placeholder="Name"></td>
    <td><input type="text" value="${escapeHtml(p.notes || '')}" data-field="notes" placeholder="Notes"></td>
    <td class="actions-cell">
      <button type="button" class="small" data-save="${docId}">Save</button>
      <button type="button" class="small" data-cancel>Cancel</button>
    </td>
  `;

  row.querySelector(`[data-save="${docId}"]`).addEventListener('click', () =>
    saveEdit(p, row)
  );
  row.querySelector('[data-cancel]').addEventListener('click', () => {
    renderAll(getState().sales);
  });
}

async function saveEdit(original, row) {
  const newDate     = row.querySelector('[data-field="date"]').value;
  const rawTime     = row.querySelector('[data-field="time"]').value;
  const newTime     = rawTime ? (rawTime.length === 5 ? `${rawTime}:00` : rawTime) : (original.time || '');
  const newLiters   = parseFloat(row.querySelector('[data-field="liters"]').value);
  const newPrice    = parseFloat(row.querySelector('[data-field="price"]').value);
  const newCustomer = row.querySelector('[data-field="customer"]').value.trim();
  const newNotes    = row.querySelector('[data-field="notes"]').value.trim();

  if (isNaN(newLiters) || isNaN(newPrice) || newLiters < 0 || newPrice < 0) {
    toast('Enter valid numbers for Liters and Price Per Liter.', 'error');
    return;
  }

  const tank = getTank(original.gasType);
  const available = Math.min(tank.capacity || 1000, tank.level + original.liters);
  if (newLiters > available) {
    toast(`Not enough ${fuelLabel(original.gasType)} for this change (only ${fmt2(available)} L available).`, 'error');
    return;
  }

  try {
    const newTankLevel = parseFloat((available - newLiters).toFixed(2));
    await updateTankLevel(original.gasType, newTankLevel);

    await updateSale(original.id, {
      date: newDate,
      time: newTime,
      timestamp: buildTimestampPH(newDate, newTime),
      liters: parseFloat(newLiters.toFixed(2)),
      pricePerLiter: newPrice,
      totalAmount: parseFloat((newLiters * newPrice).toFixed(2)),
      customerName: newCustomer,
      notes: newNotes
    });

    toast('Sale updated.', 'success');
  } catch (e) {
    console.error(e);
    toast('Failed to save edit. Check connection.', 'error');
  }
}

async function handleDelete(allSales, docId) {
  const p = allSales.find(x => x.id === docId);
  if (!p) return;
  if (!confirm("Delete this entry? This will add its liters back to the tank.")) return;

  try {
    const tank = getTank(p.gasType);
    const newLevel = Math.min(tank.capacity || 1000, parseFloat((tank.level + p.liters).toFixed(2)));
    await updateTankLevel(p.gasType, newLevel);
    await deleteSale(docId);
    toast('Entry deleted.', 'success');
  } catch (e) {
    console.error(e);
    toast('Failed to delete. Check connection.', 'error');
  }
}
