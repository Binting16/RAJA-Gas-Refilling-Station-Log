# RAJA Gas Refilling Station Log ⛽

A robust, modular, and cloud-synced point-of-sale and inventory log system for **RAJA Gas Refilling Station** (Unleaded 91 & Premium 95). Designed for ease of use, touch-friendly mobile operation, and compliance with Philippine BIR (Bureau of Internal Revenue) inventory and record-keeping requirements.

**Live Deployment:** [https://binting16.github.io/](https://binting16.github.io/)

---

## Features

- **Robust Database Layer:**
  - **Firebase Firestore:** Real-time multi-device cloud synchronization across phone and PC.
  - **Zero-Setup Local Mode:** Works immediately in local storage mode if Firebase credentials are not yet entered.
- **BIR-Ready Record Keeping & Reporting:**
  - **Daily View:** Per-day ledger of transactions with previous/next navigation.
  - **Monthly View:** Daily breakdown table with totals and grand total.
  - **Annual View:** Month-by-month breakdown table for annual tax and inventory filings.
  - **Flexible CSV & Excel Export:** Pick any start date and end date, filter by fuel type or export all.
  - **Audit Trail:** Automatic logging of restocks, rate changes, and corrections (`tankHistory`).
- **Intuitive & Accessible UI:**
  - Large touch targets (min 44px) for smartphones and tablets.
  - Live calculations: type Liters to preview PHP amount or type PHP to preview Liters without overwriting.
  - Quick-amount buttons (`₱100`, `₱200`, `₱500`, `₱1,000`) for quick mobile entry.
  - Low tank warning banner with visual indicator when volume drops below 20%.
  - Toast notification system with clear success/warning/error feedback.
  - Print-ready stylesheet (`@media print`) for clean paper record printing.

---

## Modular File Structure

```text
RAJA-Gas-Refilling-Station-Log/
├── index.html                  # HTML layout and semantic shell
├── css/
│   ├── variables.css           # Design tokens, color scheme, typography
│   ├── base.css                # Global styles and toast notification container
│   ├── pump-dashboard.css      # LCD display panels and pump controls
│   ├── forms.css               # Purchase form, quick-amount buttons, buttons
│   ├── tables.css              # Log tables, table scrolling, and totals
│   ├── reports.css             # Daily / Monthly / Annual report layouts & tabs
│   └── print.css               # Print-friendly stylesheet for BIR physical records
├── js/
│   ├── config.js               # Firebase configuration & mode detector
│   ├── db.js                   # Unified data access layer (Firestore + LocalStorage)
│   ├── state.js                # Reactive state manager with pub/sub
│   ├── utils.js                # PH Peso/date formatting, helpers, toast notifications
│   ├── pump.js                 # Pump dashboard LCD rendering & tank restock/rates
│   ├── sale-form.js            # Purchase logging, live calculation hints & validation
│   ├── log-table.js            # Transaction tables with inline edit & delete
│   ├── reports.js              # Daily, monthly, and annual summary reports
│   ├── export.js               # Date-range filtered CSV and ExcelJS exporter
│   └── app.js                  # Application bootstrapper
├── .github/workflows/
│   └── static.yml              # GitHub Pages automatic deployment
└── README.md                   # Documentation and setup guide
```

---

## Quick Setup: Connecting Firebase Firestore (Cloud Sync)

1. Open the [Firebase Console](https://console.firebase.google.com/) and click **Create a project**.
2. Go to **Firestore Database** and click **Create database** (start in production mode).
3. Set your Firestore rules under the **Rules** tab:
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} {
         allow read, write: if true;
       }
     }
   }
   ```
4. Click the gear icon next to Project Overview -> **Project settings**.
5. Under **Your apps**, click the **Web icon (`</>`)**, register the app, and copy the `firebaseConfig` object.
6. Open `js/config.js` and paste your credentials into `firebaseConfig`:
   ```javascript
   const firebaseConfig = {
     apiKey: "YOUR_API_KEY",
     authDomain: "YOUR_PROJECT.firebaseapp.com",
     projectId: "YOUR_PROJECT_ID",
     storageBucket: "YOUR_PROJECT.appspot.com",
     messagingSenderId: "...",
     appId: "..."
   };
   ```
7. Commit and push to GitHub. GitHub Pages will automatically deploy your updated application!
