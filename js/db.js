// ============================================================
// Database Layer — Firestore with LocalStorage Fallback
// ============================================================
// Automatically connects to Firestore when configured in config.js.
// Falls back to LocalStorage when unconfigured or offline, so the app
// works completely out-of-the-box for instant testing and demo.
// ============================================================

import { db, isConfigured } from './config.js';
import { todayStr, nowTimeStr } from './utils.js';

// Local storage keys
const LS_SALES    = 'raja_gas_sales';
const LS_TANKS    = 'raja_gas_tank_state';
const LS_HISTORY  = 'raja_gas_tank_history';
const LS_SETTINGS = 'raja_gas_settings';

const DEFAULT_TANKS = () => ({
  unleaded91: { level: 1000, capacity: 1000, rate: null },
  premium95:  { level: 1000, capacity: 1000, rate: null }
});

const DEFAULT_SETTINGS = () => ({
  sheetsWebAppUrl: '',
  autoSyncSheets: false,
  lowTankThresholdPct: 0.20
});

// ---- Local storage helpers ----
function getLocalSales() {
  try { return JSON.parse(localStorage.getItem(LS_SALES)) || []; } catch { return []; }
}
function setLocalSales(sales) {
  localStorage.setItem(LS_SALES, JSON.stringify(sales));
}
function getLocalTanks() {
  try { return JSON.parse(localStorage.getItem(LS_TANKS)) || DEFAULT_TANKS(); }
  catch { return DEFAULT_TANKS(); }
}
function setLocalTanks(tanks) {
  localStorage.setItem(LS_TANKS, JSON.stringify(tanks));
}
function getLocalHistory() {
  try { return JSON.parse(localStorage.getItem(LS_HISTORY)) || []; } catch { return []; }
}
function setLocalHistory(history) {
  localStorage.setItem(LS_HISTORY, JSON.stringify(history));
}
function getLocalSettings() {
  try { return { ...DEFAULT_SETTINGS(), ...(JSON.parse(localStorage.getItem(LS_SETTINGS)) || {}) }; }
  catch { return DEFAULT_SETTINGS(); }
}
function setLocalSettings(settings) {
  localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
}

// Local event listeners
const localSalesListeners    = [];
const localTankListeners     = [];
const localHistoryListeners  = [];
const localSettingsListeners = [];

function sortSalesChronological(sales) {
  return [...sales].sort((a, b) => {
    const dc = (a.date || '').localeCompare(b.date || '');
    if (dc !== 0) return dc;
    return (a.time || '').localeCompare(b.time || '');
  });
}

function sortHistoryNewest(history) {
  return [...history].sort((a, b) => {
    const dc = (b.date || '').localeCompare(a.date || '');
    if (dc !== 0) return dc;
    return (b.time || '').localeCompare(a.time || '');
  });
}

function notifyLocalSales()    { const s = getLocalSales();    localSalesListeners.forEach(cb => cb(s)); }
function notifyLocalTanks()    { const t = getLocalTanks();    localTankListeners.forEach(cb => cb(t)); }
function notifyLocalHistory()  { const h = getLocalHistory();  localHistoryListeners.forEach(cb => cb(h)); }
function notifyLocalSettings() { const s = getLocalSettings(); localSettingsListeners.forEach(cb => cb(s)); }

// ============================================================
// SALES
// ============================================================

export async function addSale(data) {
  if (isConfigured && db) {
    const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    const docRef = await addDoc(collection(db, 'sales'), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return docRef.id;
  }

  const sales = getLocalSales();
  const id = 'sale_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  sales.push({ id, ...data, createdAt: new Date().toISOString() });
  setLocalSales(sortSalesChronological(sales));
  notifyLocalSales();
  return id;
}

export async function updateSale(docId, fields) {
  if (isConfigured && db) {
    const { doc, updateDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    await updateDoc(doc(db, 'sales', docId), {
      ...fields,
      updatedAt: serverTimestamp()
    });
    return;
  }

  const sales = getLocalSales();
  const idx = sales.findIndex(s => s.id === docId);
  if (idx !== -1) {
    sales[idx] = { ...sales[idx], ...fields, updatedAt: new Date().toISOString() };
    setLocalSales(sortSalesChronological(sales));
    notifyLocalSales();
  }
}

export async function deleteSale(docId) {
  if (isConfigured && db) {
    const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    await deleteDoc(doc(db, 'sales', docId));
    return;
  }

  const sales = getLocalSales().filter(s => s.id !== docId);
  setLocalSales(sales);
  notifyLocalSales();
}

export async function getSalesByDateRange(startDate, endDate, gasType) {
  if (isConfigured && db) {
    const { collection, getDocs, query, where, orderBy } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    const constraints = [
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      orderBy('date', 'asc')
    ];
    if (gasType) constraints.push(where('gasType', '==', gasType));

    const q = query(collection(db, 'sales'), ...constraints);
    const snap = await getDocs(q);
    return sortSalesChronological(snap.docs.map(d => ({ id: d.id, ...d.data() })));
  }

  const sales = getLocalSales();
  return sortSalesChronological(sales.filter(s => {
    const dateMatch = s.date >= startDate && s.date <= endDate;
    const gasMatch  = !gasType || s.gasType === gasType;
    return dateMatch && gasMatch;
  }));
}

export function subscribeSales(callback) {
  if (isConfigured && db) {
    let unsubscribe = () => {};
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js").then(({ collection, query, orderBy, onSnapshot }) => {
      const q = query(collection(db, 'sales'), orderBy('date', 'asc'));
      unsubscribe = onSnapshot(q, (snap) => {
        const sales = sortSalesChronological(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        callback(sales);
      }, (err) => console.error('Sales listener error:', err));
    });
    return () => unsubscribe();
  }

  localSalesListeners.push(callback);
  callback(sortSalesChronological(getLocalSales()));
  return () => {
    const idx = localSalesListeners.indexOf(callback);
    if (idx !== -1) localSalesListeners.splice(idx, 1);
  };
}

// ============================================================
// TANK STATE
// ============================================================

export async function updateTankLevel(gasType, newLevel) {
  if (isConfigured && db) {
    const { doc, setDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    await setDoc(doc(db, 'tankState', gasType), {
      level: newLevel,
      updatedAt: serverTimestamp()
    }, { merge: true });
    return;
  }

  const tanks = getLocalTanks();
  if (!tanks[gasType]) tanks[gasType] = { level: 1000, capacity: 1000, rate: null };
  tanks[gasType].level = newLevel;
  setLocalTanks(tanks);
  notifyLocalTanks();
}

export async function updateTankRate(gasType, newRate) {
  if (isConfigured && db) {
    const { doc, setDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    await setDoc(doc(db, 'tankState', gasType), {
      rate: newRate,
      updatedAt: serverTimestamp()
    }, { merge: true });
    return;
  }

  const tanks = getLocalTanks();
  if (!tanks[gasType]) tanks[gasType] = { level: 1000, capacity: 1000, rate: null };
  tanks[gasType].rate = newRate;
  setLocalTanks(tanks);
  notifyLocalTanks();
}

export function subscribeTankState(callback) {
  if (isConfigured && db) {
    const tankData = DEFAULT_TANKS();
    let unsubs = [];
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js").then(({ doc, onSnapshot }) => {
      unsubs = ['unleaded91', 'premium95'].map(gasType =>
        onSnapshot(doc(db, 'tankState', gasType), (snap) => {
          if (snap.exists()) {
            tankData[gasType] = { ...tankData[gasType], ...snap.data() };
          }
          callback({ ...tankData });
        }, (err) => console.error(`Tank state listener error (${gasType}):`, err))
      );
    });
    return () => unsubs.forEach(u => u());
  }

  localTankListeners.push(callback);
  callback(getLocalTanks());
  return () => {
    const idx = localTankListeners.indexOf(callback);
    if (idx !== -1) localTankListeners.splice(idx, 1);
  };
}

// ============================================================
// TANK HISTORY (1 kL Refills & Price Changes)
// ============================================================

export async function addTankEvent(data) {
  const payload = {
    date: data.date || todayStr(),
    time: data.time || nowTimeStr(),
    supplierRef: data.supplierRef || '',
    note: data.note || '',
    ...data
  };

  if (isConfigured && db) {
    const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    const docRef = await addDoc(collection(db, 'tankHistory'), {
      ...payload,
      createdAt: serverTimestamp()
    });
    return docRef.id;
  }

  const history = getLocalHistory();
  const id = 'hist_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  history.unshift({ id, ...payload, createdAt: new Date().toISOString() });
  setLocalHistory(sortHistoryNewest(history).slice(0, 500));
  notifyLocalHistory();
  return id;
}

export async function getTankHistoryByDateRange(startDate, endDate, gasType) {
  if (isConfigured && db) {
    const { collection, getDocs, query, orderBy } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    const q = query(collection(db, 'tankHistory'), orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    const all = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return all.filter(h => {
      const d = h.date || '';
      const dateMatch = (!startDate || d >= startDate) && (!endDate || d <= endDate);
      const gasMatch  = !gasType || h.gasType === gasType;
      return dateMatch && gasMatch;
    });
  }

  const hist = getLocalHistory();
  return hist.filter(h => {
    const d = h.date || '';
    const dateMatch = (!startDate || d >= startDate) && (!endDate || d <= endDate);
    const gasMatch  = !gasType || h.gasType === gasType;
    return dateMatch && gasMatch;
  });
}

export function subscribeTankHistory(callback) {
  if (isConfigured && db) {
    let unsubscribe = () => {};
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js").then(({ collection, query, orderBy, onSnapshot }) => {
      const q = query(collection(db, 'tankHistory'), orderBy('createdAt', 'desc'));
      unsubscribe = onSnapshot(q, (snap) => {
        const items = sortHistoryNewest(snap.docs.map(d => ({ id: d.id, ...d.data() })));
        callback(items);
      }, (err) => console.error('Tank history listener error:', err));
    });
    return () => unsubscribe();
  }

  localHistoryListeners.push(callback);
  callback(sortHistoryNewest(getLocalHistory()));
  return () => {
    const idx = localHistoryListeners.indexOf(callback);
    if (idx !== -1) localHistoryListeners.splice(idx, 1);
  };
}

// ============================================================
// SETTINGS
// ============================================================

export async function saveSettings(fields) {
  if (isConfigured && db) {
    const { doc, setDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    await setDoc(doc(db, 'settings', 'app'), {
      ...fields,
      updatedAt: serverTimestamp()
    }, { merge: true });
    return;
  }

  const next = { ...getLocalSettings(), ...fields };
  setLocalSettings(next);
  notifyLocalSettings();
}

export function subscribeSettings(callback) {
  if (isConfigured && db) {
    let unsubscribe = () => {};
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js").then(({ doc, onSnapshot }) => {
      unsubscribe = onSnapshot(doc(db, 'settings', 'app'), (snap) => {
        const data = snap.exists() ? { ...DEFAULT_SETTINGS(), ...snap.data() } : DEFAULT_SETTINGS();
        callback(data);
      }, (err) => console.error('Settings listener error:', err));
    });
    return () => unsubscribe();
  }

  localSettingsListeners.push(callback);
  callback(getLocalSettings());
  return () => {
    const idx = localSettingsListeners.indexOf(callback);
    if (idx !== -1) localSettingsListeners.splice(idx, 1);
  };
}
