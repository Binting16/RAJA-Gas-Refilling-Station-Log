// ============================================================
// Reactive State Manager — syncs with DB in real-time
// ============================================================

import {
  subscribeSales,
  subscribeTankState,
  subscribeTankHistory,
  subscribeSettings
} from './db.js';

const state = {
  tanks: {
    unleaded91: { capacity: 1000, level: 1000, rate: null },
    premium95:  { capacity: 1000, level: 1000, rate: null }
  },
  sales: [],
  tankHistory: [],
  settings: {
    sheetsWebAppUrl: '',
    autoSyncSheets: false,
    lowTankThresholdPct: 0.20
  }
};

const listeners = {
  tanks: [],
  sales: [],
  tankHistory: [],
  settings: []
};

export function subscribe(key, callback) {
  listeners[key].push(callback);
  callback(state[key]);
  return () => {
    listeners[key] = listeners[key].filter(cb => cb !== callback);
  };
}

function notify(key) {
  listeners[key].forEach(cb => cb(state[key]));
}

export function getState() {
  return {
    tanks: { ...state.tanks },
    sales: [...state.sales],
    tankHistory: [...state.tankHistory],
    settings: { ...state.settings }
  };
}

export function getTank(gasType) {
  return { ...state.tanks[gasType] };
}

export function getSettings() {
  return { ...state.settings };
}

export function initRealtimeSync() {
  subscribeTankState((tanks) => {
    state.tanks = tanks;
    notify('tanks');
  });

  subscribeSales((sales) => {
    state.sales = sales;
    notify('sales');
  });

  subscribeTankHistory((history) => {
    state.tankHistory = history;
    notify('tankHistory');
  });

  subscribeSettings((settings) => {
    state.settings = settings;
    notify('settings');
  });
}
