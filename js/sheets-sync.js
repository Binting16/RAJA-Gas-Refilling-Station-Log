// ============================================================
// Google Sheets Sync — sends Sales & Tank History to Code.gs
// ============================================================

import { getState, getSettings } from './state.js';
import { toast } from './utils.js';

export function initSheetsSync() {
  const syncBtn = document.getElementById('export-sheets-btn');
  if (syncBtn) {
    syncBtn.addEventListener('click', syncAllToSheets);
  }
}

export async function syncAllToSheets() {
  const settings = getSettings();
  const url = (settings.sheetsWebAppUrl || '').trim();

  if (!url) {
    toast('Set your Google Apps Script URL in ⚙️ Settings first.', 'warning', 4000);
    return;
  }

  const { sales, tankHistory } = getState();
  if (sales.length === 0 && tankHistory.length === 0) {
    toast('No sales or tank history to sync yet.', 'warning');
    return;
  }

  try {
    // Use text/plain to avoid CORS preflight with Google Apps Script Web Apps
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ sales, tankHistory })
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.status === 'ok') {
      toast(`✓ Synced to Google Sheets (+${data.salesAdded} sales, +${data.historyAdded} logs)`, 'success', 4000);
    } else {
      throw new Error(data.message || 'Unknown error');
    }
  } catch (err) {
    console.error('Google Sheets sync failed:', err);
    toast('Google Sheets sync failed. Check URL & deployment access.', 'error', 5000);
  }
}
