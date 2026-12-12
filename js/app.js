// ============================================================
// App Bootstrap — initializes all modules (v2.0)
// ============================================================

import { isConfigured } from './config.js';
import { initRealtimeSync } from './state.js';
import { initPumpDashboard } from './pump.js';
import { initSettings } from './settings.js';
import { initSaleForm } from './sale-form.js';
import { initLogTables } from './log-table.js';
import { initReports } from './reports.js';
import { initExport } from './export.js';
import { initSheetsSync } from './sheets-sync.js';
import { toast } from './utils.js';

async function boot() {
  try {
    if (!isConfigured) {
      const banner = document.createElement('div');
      banner.id = 'config-banner';
      banner.style.cssText = 'background:#fff3cd;color:#856404;border:1px solid #ffeeba;padding:8px 16px;border-radius:6px;margin-bottom:16px;font-size:0.8rem;display:flex;justify-content:space-between;align-items:center;';
      banner.innerHTML = `
        <span>⚡ <strong>Offline / Local Mode:</strong> Data is saved on this browser. To sync across phone and PC, configure Firebase in <code>js/config.js</code>.</span>
        <button type="button" style="background:none;border:none;cursor:pointer;font-weight:bold;color:#856404;padding:0 4px;" onclick="this.parentElement.remove()">✕</button>
      `;
      const container = document.querySelector('.container');
      if (container) container.prepend(banner);
    }

    initRealtimeSync();
    initPumpDashboard();
    initSettings();
    initSaleForm();
    initLogTables();
    initReports();
    initExport();
    initSheetsSync();

    console.log('RAJA Gas Station v2.0 initialized.');
  } catch (err) {
    console.error('Failed to initialize app:', err);
    toast('Failed to connect to database. Check your internet.', 'error', 8000);

    const banner = document.createElement('div');
    banner.style.cssText = 'background:#b3261e;color:#fff;padding:12px 20px;text-align:center;font-size:0.9rem;position:fixed;top:0;left:0;right:0;z-index:10000;';
    banner.textContent = '⚠️ Database connection failed. Please check your internet and refresh the page.';
    document.body.prepend(banner);
  }
}

boot();
