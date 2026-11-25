// ============================================================
// Firebase Configuration
// ============================================================
// INSTRUCTIONS:
// 1. Go to https://console.firebase.google.com/
// 2. Create a new project (e.g., "raja-gas-station")
// 3. Enable Firestore Database (production mode)
// 4. Register a Web app → copy config below
// 5. Set Firestore rules to allow read/write (see IMPLEMENTATION_SPEC.md §3.1)
// 6. Add your GitHub Pages domain to authorized domains
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "REPLACE_ME",
  authDomain: "REPLACE_ME.firebaseapp.com",
  projectId: "REPLACE_ME",
  storageBucket: "REPLACE_ME.appspot.com",
  messagingSenderId: "REPLACE_ME",
  appId: "REPLACE_ME"
};

export const isConfigured = firebaseConfig.apiKey !== "REPLACE_ME" && !firebaseConfig.apiKey.includes("REPLACE");

let dbInstance = null;
if (isConfigured) {
  try {
    const app = initializeApp(firebaseConfig);
    dbInstance = getFirestore(app);
  } catch (err) {
    console.warn("Firebase initialization failed, falling back to local storage:", err);
  }
}

export const db = dbInstance;
