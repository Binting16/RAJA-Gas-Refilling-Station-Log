// ============================================================
// Reactive State Manager — syncs with Firestore in real-time
// ============================================================

import { subscribeSales, subscribeTankState } from './db.js';

// ---- Internal state ----
const state = {
  tanks: {
    unleaded91: { capacity: 1000, level: 0, rate: null },
    premium95:  { capacity: 1000, level: 0, rate: null }
  },
  sales: []
};

// ---- Subscribers ----
const listeners = {
  tanks: [],
  sales: []
};

/**
 * Subscribe to state changes for a given key.
 * @param {'tanks'|'sales'} key
 * @param {function} callback — receives the new value
 * @returns {function} unsubscribe
 */
export function subscribe(key, callback) {
  listeners[key].push(callback);
  // Fire immediately with current state
  callback(state[key]);
  return () => {
    listeners[key] = listeners[key].filter(cb => cb !== callback);
  };
}

function notify(key) {
  listeners[key].forEach(cb => cb(state[key]));
}

/**
 * Get current snapshot of state (read-only copy).
 */
export function getState() {
  return {
    tanks: { ...state.tanks },
    sales: [...state.sales]
  };
}

/**
 * Get current tank data for a specific gas type.
 * @param {string} gasType
 */
export function getTank(gasType) {
  return { ...state.tanks[gasType] };
}

/**
 * Initialize real-time Firestore listeners.
 * Call once at app boot.
 */
export function initRealtimeSync() {
  // Subscribe to tank state
  subscribeTankState((tanks) => {
    state.tanks = tanks;
    notify('tanks');
  });

  // Subscribe to all sales
  subscribeSales((sales) => {
    state.sales = sales;
    notify('sales');
  });
}
