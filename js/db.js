// ============================================================
// Database Layer — Firestore with LocalStorage Fallback
// ============================================================
// Automatically connects to Firestore when configured in config.js.
// Falls back to LocalStorage when unconfigured or offline, so the app
// works completely out-of-the-box for instant testing and demo.
// ============================================================

import { db, isConfigured } from './config.js';

// Local storage keys
const LS_SALES   = 'raja_gas_sales';
const LS_TANKS   = 'raja_gas_tank_state';
const LS_HISTORY = 'raja_gas_tank_history';

// Local storage helpers
function getLocalSales() {
  try { return JSON.parse(localStorage.getItem(LS_SALES)) || []; } catch { return []; }
}
function setLocalSales(sales) {
  localStorage.setItem(LS_SALES, JSON.stringify(sales));
}
function getLocalTanks() {
  try {
    return JSON.parse(localStorage.getItem(LS_TANKS)) || {
      unleaded91: { level: 1000, capacity: 1000, rate: null },
      premium95:  { level: 1000, capacity: 1000, rate: null }
    };
  } catch {
    return {
      unleaded91: { level: 1000, capacity: 1000, rate: null },
      premium95:  { level: 1000, capacity: 1000, rate: null }
    };
  }
}
function setLocalTanks(tanks) {
  localStorage.setItem(LS_TANKS, JSON.stringify(tanks));
}
function getLocalHistory() {
  try { return JSON.parse(localStorage.getItem(LS_HISTORY)) || []; } catch { return []; }
}
function addLocalHistory(entry) {
  const history = getLocalHistory();
  history.unshift({ id: 'hist_' + Date.now(), ...entry, createdAt: new Date().toISOString() });
  localStorage.setItem(LS_HISTORY, JSON.stringify(history.slice(0, 100)));
}

// Local event listeners for fallback
const localSalesListeners = [];
const localTankListeners  = [];

function notifyLocalSales() {
  const sales = getLocalSales();
  localSalesListeners.forEach(cb => cb(sales));
}
function notifyLocalTanks() {
  const tanks = getLocalTanks();
  localTankListeners.forEach(cb => cb(tanks));
}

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

  // LocalStorage fallback
  const sales = getLocalSales();
  const id = 'sale_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
  const newSale = { id, ...data, createdAt: new Date().toISOString() };
  sales.push(newSale);
  // Sort by date asc
  sales.sort((a, b) => a.date.localeCompare(b.date));
  setLocalSales(sales);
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
    sales.sort((a, b) => a.date.localeCompare(b.date));
    setLocalSales(sales);
    notifyLocalSales();
  }
}

export async function deleteSale(docId) {
  if (isConfigured && db) {
    const { doc, deleteDoc } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    await deleteDoc(doc(db, 'sales', docId));
    return;
  }

  let sales = getLocalSales();
  sales = sales.filter(s => s.id !== docId);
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
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }

  const sales = getLocalSales();
  return sales.filter(s => {
    const dateMatch = s.date >= startDate && s.date <= endDate;
    const gasMatch  = !gasType || s.gasType === gasType;
    return dateMatch && gasMatch;
  });
}

export function subscribeSales(callback) {
  if (isConfigured && db) {
    let unsubscribe = () => {};
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js").then(({ collection, query, orderBy, onSnapshot }) => {
      const q = query(collection(db, 'sales'), orderBy('date', 'asc'));
      unsubscribe = onSnapshot(q, (snap) => {
        const sales = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        callback(sales);
      }, (err) => {
        console.error('Sales listener error:', err);
      });
    });
    return () => unsubscribe();
  }

  localSalesListeners.push(callback);
  callback(getLocalSales());
  return () => {
    const idx = localSalesListeners.indexOf(callback);
    if (idx !== -1) localSalesListeners.splice(idx, 1);
  };
}

// ============================================================
// TANK STATE
// ============================================================

export async function getTankState(gasType) {
  if (isConfigured && db) {
    const { doc, getDoc, setDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    const snap = await getDoc(doc(db, 'tankState', gasType));
    if (snap.exists()) return snap.data();
    const defaults = { level: 1000, capacity: 1000, rate: null, updatedAt: serverTimestamp() };
    await setDoc(doc(db, 'tankState', gasType), defaults);
    return defaults;
  }

  const tanks = getLocalTanks();
  return tanks[gasType] || { level: 1000, capacity: 1000, rate: null };
}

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
    const tankData = {
      unleaded91: { level: 1000, capacity: 1000, rate: null },
      premium95:  { level: 1000, capacity: 1000, rate: null }
    };

    let unsubs = [];
    import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js").then(({ doc, onSnapshot }) => {
      unsubs = ['unleaded91', 'premium95'].map(gasType =>
        onSnapshot(doc(db, 'tankState', gasType), (snap) => {
          if (snap.exists()) {
            tankData[gasType] = { ...tankData[gasType], ...snap.data() };
          }
          callback({ ...tankData });
        }, (err) => {
          console.error(`Tank state listener error (${gasType}):`, err);
        })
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
// TANK HISTORY (audit log)
// ============================================================

export async function addTankEvent(data) {
  if (isConfigured && db) {
    const { collection, addDoc, serverTimestamp } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    const docRef = await addDoc(collection(db, 'tankHistory'), {
      ...data,
      createdAt: serverTimestamp()
    });
    return docRef.id;
  }

  addLocalHistory(data);
  return 'local_event';
}

export async function getTankHistory(gasType, limitCount = 50) {
  if (isConfigured && db) {
    const { collection, getDocs, query, where, orderBy } = await import("https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js");
    let constraints = [orderBy('createdAt', 'desc')];
    if (gasType) constraints.push(where('gasType', '==', gasType));

    const q = query(collection(db, 'tankHistory'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map(d => ({ id: d.id, ...d.data() })).slice(0, limitCount);
  }

  const hist = getLocalHistory();
  if (gasType) return hist.filter(h => h.gasType === gasType).slice(0, limitCount);
  return hist.slice(0, limitCount);
}
