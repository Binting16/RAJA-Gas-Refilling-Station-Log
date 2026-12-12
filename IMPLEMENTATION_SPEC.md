# RAJA Gas Refilling Station — Implementation Specification (v2.0)

> [!IMPORTANT]
> This is a **standalone spec** for any developer/model to implement without needing the original conversation.
> Current deployed version: **v14** (modular Vanilla HTML/CSS/JS with Firebase Firestore + LocalStorage fallback) at `https://binting16.github.io/RAJA-Gas-Refilling-Station-Log/`.
> **v2.0** upgrades the logging UX, moves Refills & Price Settings into a dedicated Settings area, removes manual volume correction, adds Date & Time logging, adds Weekly reporting, and overhauls Excel & Google Sheets exports with automatic Daily → Weekly → Monthly → Annual totaling.

---

## 1. Project Overview

**RAJA Gas Refilling Station Log** is a point-of-sale and inventory logging web app for a Philippine gas refilling station selling two fuel types from **1,000 L (1 kL) tanks**:
- **Unleaded 91** (Regular / Unleaded)
- **Premium 95** (Premium)

The app is designed for **non-technical / less computer-literate users** on both **phone and PC**, while maintaining **BIR-ready (Bureau of Internal Revenue, Philippines)** sales, pricing, and tank inventory records.

### Summary of v2.0 Changes

| Area | v14 (Current) | v2.0 (Target) |
|------|---------------|---------------|
| **Logging Timestamp** | Date only (`YYYY-MM-DD`) | **Date + Time** (`YYYY-MM-DD` + `HH:mm:ss` PH time, `Asia/Manila`) |
| **Pump Dashboard** | Has Set Rate, Add Liters, Correct Volume inline | **Clean read-only LCD** (Volume L, % bar, Rate ₱/L, Low-Tank alert). Prevents accidental edits. |
| **Refills & Price Settings** | Inline on pump cards | Moved to **⚙️ Settings** panel/modal. Every **price change** and **1 kL tank refill** is logged with date & time. |
| **Correct Volume** | Present on pump cards | **Removed completely.** Tank volume is strictly `Refills - Sales` (+ edit/delete adjustments). |
| **In-App Reports** | Daily, Monthly, Annual | **Daily, Weekly, Monthly, Annual** (separate Regular/Unleaded & Premium + combined totals). |
| **Excel Export (`.xlsx`)** | Single `Daily Ledger` sheet with static numbers | **Multi-sheet workbook with live Excel formulas** (`Daily Ledger`, `Daily Summary`, `Weekly Summary`, `Monthly Summary`, `Annual Summary`, `Refills & Price Log`) that auto-total from daily to annual. |
| **Google Sheets (`Code.gs`)** | Planned stub only | Full Apps Script syncing `Sales` & `Tank History` + formula-driven `Daily`, `Weekly`, `Monthly`, `Annual` summary tabs that auto-total. |

---

## 2. Architecture & File Structure

### 2.1 Tech Stack
- **Frontend:** Vanilla HTML/CSS/JS (ES Modules, no build step)
- **Database:** Firebase Firestore (with automatic `localStorage` fallback when unconfigured/offline)
- **Excel Export:** ExcelJS (`4.4.0` CDN) with formula support
- **Google Sheets Backup:** Google Apps Script (`Code.gs` Web App)
- **Hosting:** GitHub Pages (`main` branch auto-deploy)

### 2.2 File Structure

```text
RAJA-Gas-Refilling-Station-Log/
├── index.html                  # Shell: header, pump LCDs, sale form, reports, export, settings modal, logs
├── css/
│   ├── variables.css           # Design tokens (colors, spacing, fonts)
│   ├── base.css                # Reset, layout, toast container, modal base
│   ├── pump-dashboard.css      # Read-only LCD panels, tank fill bar, low-tank warning
│   ├── forms.css               # Date/time inputs, quick-amount buttons, submit buttons
│   ├── settings.css            # NEW: Settings modal/panel for Price & 1kL Refill + history
│   ├── tables.css              # Scrollable log tables, price-delta badges
│   ├── reports.css             # Daily / Weekly / Monthly / Annual tabs & summary grids
│   └── print.css               # @media print styles for BIR paper filing
├── js/
│   ├── config.js               # Firebase config + Google Apps Script URL config
│   ├── db.js                   # Firestore + LocalStorage abstraction layer
│   ├── state.js                # Reactive state + real-time listeners
│   ├── utils.js                # PH timezone date/time helpers, week helpers, formatters, toast
│   ├── pump.js                 # Read-only LCD rendering + low-tank warning
│   ├── settings.js             # NEW: Price setting, 1kL tank refill logging, settings modal & history
│   ├── sale-form.js            # Purchase logging with Date & Time, live hints, quick amounts
│   ├── log-table.js            # Sale log tables (with Time column), inline edit, delete
│   ├── reports.js              # Daily, Weekly, Monthly, Annual report views
│   ├── export.js               # Date-range CSV + multi-sheet formula-driven Excel export
│   ├── sheets-sync.js          # NEW: Google Sheets sync client (manual + optional auto-sync)
│   └── app.js                  # Bootstrap all modules
├── gas/
│   └── Code.gs                 # NEW: Google Apps Script for multi-tab auto-totaling Google Sheet
├── IMPLEMENTATION_SPEC.md      # This specification (tracked in git)
└── README.md
```

---

## 3. Data Model (Firestore + LocalStorage)

### 3.1 Collection: `sales`

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `id` | `string` | Auto-generated ID | `"abc123xyz"` |
| `date` | `string` | Local PH date `YYYY-MM-DD` (indexed for range queries) | `"2026-12-12"` |
| `time` | `string` | Local PH time `HH:mm:ss` (24h; displayed as 12h AM/PM in UI) | `"20:15:30"` |
| `timestamp` | `string` | ISO-8601 PH timestamp `YYYY-MM-DDTHH:mm:ss+08:00` | `"2026-12-12T20:15:30+08:00"` |
| `gasType` | `string` | `"unleaded91"` \| `"premium95"` | `"unleaded91"` |
| `liters` | `number` | Liters sold (2 decimals) | `15.50` |
| `pricePerLiter` | `number` | Rate at time of sale (₱/L) | `65.75` |
| `totalAmount` | `number` | Computed `liters * pricePerLiter` (2 decimals) | `1019.13` |
| `customerName` | `string` | Optional customer name | `"Juan dela Cruz"` |
| `notes` | `string` | Optional notes | `"GCash"` |
| `createdAt` | `timestamp` | Server timestamp | (auto) |
| `updatedAt` | `timestamp` | Server timestamp | (auto) |

> [!NOTE]
> **Backward compatibility:** Existing v14 sales documents without `time` or `timestamp` must still render cleanly (displaying `"—"` for time and sorting by `date` + `createdAt`).

### 3.2 Collection: `tankState`

Documents: `unleaded91` and `premium95`.

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `level` | `number` | Current volume in liters (`0` to `1000`) | `742.50` |
| `capacity` | `number` | Tank capacity (`1000` = 1 kL) | `1000` |
| `rate` | `number \| null` | Current selling rate (₱/L) | `65.75` |
| `updatedAt` | `timestamp` | Last update timestamp | (auto) |

### 3.3 Collection: `tankHistory` (Refills & Price Change Audit Log)

Tracks **every 1 kL tank refill** and **every price change**. (`correction` action is deprecated/removed from UI in v2.0.)

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `id` | `string` | Auto-generated ID | `"hist_001"` |
| `date` | `string` | Local PH date `YYYY-MM-DD` | `"2026-12-12"` |
| `time` | `string` | Local PH time `HH:mm:ss` | `"08:30:00"` |
| `gasType` | `string` | `"unleaded91"` \| `"premium95"` | `"unleaded91"` |
| `action` | `string` | `"restock"` \| `"rate_change"` | `"restock"` |
| `previousValue` | `number` | Old tank level (L) or old price (₱/L) | `200.00` |
| `newValue` | `number` | New tank level (L) or new price (₱/L) | `1000.00` |
| `delta` | `number` | Liters added or price change (`newValue - previousValue`) | `800.00` |
| `supplierRef` | `string` | Optional Delivery Receipt / Invoice # (for refills) | `"DR-4419"` |
| `note` | `string` | Optional reason/remarks | `"1kL tank refill"` |
| `createdAt` | `timestamp` | Server timestamp | (auto) |

### 3.4 Collection / Local Key: `settings`

Stores user-configurable app settings (e.g., `sheetsWebAppUrl`, `lowTankThresholdPct` default `0.20`).

---

## 4. Detailed Feature & Module Specifications

### 4.1 Pump Dashboards (`js/pump.js`) — Clean Read-Only LCDs
- Remove `Set Rate`, `Add Liters`, and `Correct Volume` inputs/buttons from the pump cards.
- Display for each tank (`Unleaded 91` and `Premium 95`):
  - **VOLUME:** `XXX.XX L` + capacity note (`Capacity: 1,000.00 L`) + visual **tank level progress bar** (`0%–100%`).
  - **RATE ₱/L:** `XX.XX` (or `--.--` if not set).
  - **Low-Tank Warning:** Red glow + pulsing banner when `level / capacity <= 0.20` (≤ 200 L).
- Header/top bar includes a prominent **⚙️ Settings (Prices & Tank Refills)** button.

### 4.2 Settings Panel / Modal (`js/settings.js`) — Refills & Price Changes
Accessible via the **⚙️ Settings** button in the header (also linked from a "Set Rate" prompt if rate is not yet set).

1. **Price Settings (Unleaded 91 & Premium 95):**
   - Shows current rate (`₱XX.XX/L`).
   - Input: `New Rate (₱/L)` + optional `Reason / Note` (e.g., `"Weekly oil price hike"`).
   - Button: **Update Price**.
   - **Behavior:** Updates `tankState.rate` AND automatically writes a `rate_change` entry to `tankHistory` with `date`, `time`, `previousValue`, `newValue`, `delta`, and `note`.
   - Price change is also reflected in the Price & Refill History table and exported to Excel/Google Sheets.

2. **1 kL Tank Refill / Delivery (Unleaded 91 & Premium 95):**
   - Shows current tank level (`XXX.XX / 1,000.00 L`).
   - Input: `Liters Delivered` + quick button **"Fill to 1,000 L"** (auto-calculates `1000 - currentLevel`).
   - Input: `Date` & `Time` (defaults to current PH date/time).
   - Input: `Supplier / DR #` (optional) + `Notes` (optional).
   - Button: **Log Tank Refill**.
   - **Validation:** Block if `liters <= 0` or if `currentLevel + liters > 1000` (offer to cap at `1,000.00 L` or adjust).
   - **Behavior:** Updates `tankState.level` AND writes a `restock` entry to `tankHistory`.

3. **Refill & Price Change History Log (inside Settings or collapsible section below):**
   - Displays chronological list of all `restock` and `rate_change` events with Date & Time, Fuel Type, Action badge, Before → After, Delta, and Ref/Notes.

4. **Google Sheets Backup Configuration:**
   - Input for `Google Apps Script Web App URL` (saved in `settings`).
   - Button: **Test / Sync Now to Google Sheets**.

5. **Removed Feature:**
   - **Correct Volume** is completely removed from HTML, CSS, and JS.

### 4.3 Purchase Logging (`js/sale-form.js`) — Date & Time
- **Date & Time row** at the top of "Log a Purchase":
  - `<input type="date" id="sale-date">` (defaults to PH today `YYYY-MM-DD`).
  - `<input type="time" id="sale-time">` (defaults to current PH time `HH:mm`).
  - Small **"Now"** button next to Date/Time to snap both back to the current PH date & time anytime.
  - On successful sale submission, auto-reset `sale-date` and `sale-time` to current PH `"Now"`.
- Keep dual-column layout (`Unleaded 91` | `Premium 95`), live `Liters ↔ Amount` hints, quick-amount buttons (`₱100`, `₱200`, `₱500`, `₱1,000`), optional `Customer Name`, and `Notes`.
- If rate is not set for a fuel type, show a clear inline link/button `"Set rate in ⚙️ Settings"` that opens Settings directly.

### 4.4 Sale Log Tables (`js/log-table.js`)
- Add **Time** column (formatted cleanly as e.g. `8:15 PM` or `20:15`) alongside **Date**.
- Sort entries newest-first (by `date` desc, then `time` desc) or allow toggle, while keeping price-change `▲/▼` indicator accurate chronologically.
- Inline Edit allows editing `date`, `time`, `liters`, `pricePerLiter`, `customerName`, `notes` (with tank level delta validation).

### 4.5 Reports (`js/reports.js`) — Daily, Weekly, Monthly, Annual
Add **Weekly** to the report tabs: `[Daily] [Weekly] [Monthly] [Annual]`.

- **Week definition:** Monday to Sunday (ISO week, standard in Philippine business).
- **Daily View:** Single day transactions + U91, P95, Combined totals.
- **Weekly View:** `<input type="week">` or week-start date picker with `◀` / `▶` navigation (e.g., `Dec 07 – Dec 13, 2026`). Shows **7-day breakdown table** (`Date | U91 Liters | U91 Revenue | P95 Liters | P95 Revenue | Day Total`) + Weekly Grand Total row.
- **Monthly View:** Daily breakdown table for the selected month + Monthly Grand Total row.
- **Annual View:** 12-month breakdown table for the selected year + Annual Grand Total row.

### 4.6 Excel Export (`js/export.js`) — Multi-Sheet Auto-Totaling Workbook
When exporting `.xlsx` (for a selected date range, or full year/all-time), generate a **6-sheet ExcelJS workbook** where all summaries use **live Excel formulas** so totals recalculate automatically if edited in Excel:

1. **`Daily Ledger` (Transactions):**
   - Keeps the side-by-side Unleaded 91 & Premium 95 columns, now including **Time** (`Date | Time | Liters | Amount | Price/L | Customer | Notes` for each fuel) + yellow daily subtotal rows using `SUM(...)` formulas.
2. **`Daily Summary`:**
   - 1 row per calendar day in range:
     `Date | Unleaded Liters | Unleaded Revenue | Premium Liters | Premium Revenue | Total Liters | Total Revenue`
   - `Total Liters` = `=B2+D2`, `Total Revenue` = `=C2+E2`.
   - Bottom **GRAND TOTAL** row using `=SUM(...)` for every numeric column.
3. **`Weekly Summary`:**
   - 1 row per week (Mon–Sun) in range:
     `Week | Week Start | Week End | Unleaded Liters | Unleaded Revenue | Premium Liters | Premium Revenue | Total Liters | Total Revenue`
   - Fuel columns use `=SUMIFS('Daily Summary'!..., 'Daily Summary'!$A$2:$A$N, ">="&B2, 'Daily Summary'!$A$2:$A$N, "<="&C2)`.
   - `Total Liters` = `=D2+F2`, `Total Revenue` = `=E2+G2`.
   - Bottom **GRAND TOTAL** row using `=SUM(...)`.
4. **`Monthly Summary`:**
   - 1 row per month (`YYYY-MM`):
     `Month | Month Start | Month End | Unleaded Liters | Unleaded Revenue | Premium Liters | Premium Revenue | Total Liters | Total Revenue`
   - Fuel columns use `=SUMIFS('Daily Summary'!..., ...)` referencing `Daily Summary`!
   - Bottom **GRAND TOTAL** row using `=SUM(...)`.
5. **`Annual Summary`:**
   - 1 row per year (`YYYY`):
     `Year | Year Start | Year End | Unleaded Liters | Unleaded Revenue | Premium Liters | Premium Revenue | Total Liters | Total Revenue`
   - Fuel columns use `=SUMIFS('Monthly Summary'!..., ...)` (or `'Daily Summary'!`)!
   - Bottom **GRAND TOTAL** row using `=SUM(...)`.
6. **`Refills & Price Log`:**
   - Lists all 1 kL tank refills and price changes in the date range:
     `Date | Time | Fuel Type | Action | Previous | New | Change (Δ) | Supplier/DR # | Notes`
   - Summary block at bottom: Total Liters Refilled (Unleaded 91) and Total Liters Refilled (Premium 95) via `=SUMIFS(...)`.

**Formatting:**
- Frozen header rows on all sheets, bold colored headers, `#,##0.00` currency/liter formatting, auto-fitted column widths, and Landscape fit-to-1-page-wide print setup.

### 4.7 Google Sheets Integration (`gas/Code.gs` + `js/sheets-sync.js`)
Provide a ready-to-deploy `gas/Code.gs` script that sets up and maintains a **6-tab Google Sheet** matching the Excel workbook:
- **`Sales` (raw data):** Appended/upserted by `doPost(e)` with columns: `ID | Date | Time | Fuel Type | Liters | Price/L | Total Amount | Customer | Notes | Synced At`. Deduplicates by `ID` so re-syncing never creates duplicate rows.
- **`Refills & Price Log`:** Appended/upserted by `doPost(e)` with `tankHistory` events, deduplicated by `ID`.
- **`Daily Summary`, `Weekly Summary`, `Monthly Summary`, `Annual Summary`:** Auto-generated on first setup by `Code.gs` using **Google Sheets formulas** (`QUERY` / `SUMIFS` / `SUM`) referencing the `Sales` tab! Whenever new sales are synced into `Sales`, all 4 summary tabs (Regular/Unleaded, Premium, and Combined Totals) **automatically recalculate from daily to annually**.
- **Client (`js/sheets-sync.js`):**
  - If Google Sheets URL is configured in Settings, optionally auto-sync new sales/refills in the background, plus provide a **"📋 Sync to Google Sheets"** button in Export/Settings.

---

## 5. Additional UX & Export Suggestions (For User Review)

These are recommended enhancements to discuss/confirm before implementation:

1. **Amount-First Input + "Cash Tendered → Change (Sukli)" Helper:**
   - Customers usually buy by peso amount (e.g., *"₱200 Unleaded"*). Making Amount Paid prominent with `[₱50] [₱100] [₱200] [₱500] [₱1,000]` buttons and an optional *"Cash Given → Change"* field saves attendants from using a separate calculator.
2. **Payment Method Pill (`Cash` / `GCash` / `Other`):**
   - 1-tap toggle (defaults to `Cash`) so end-of-day cash drawer reconciliation vs. GCash is effortless.
3. **5-Second "Undo" Toast on Sale Logged:**
   - Shows `✓ Logged ₱100.00 Unleaded 91 [Undo]` so accidental taps can be undone with 1 tap without hunting through the log table.
4. **Optional 4-Digit Settings PIN:**
   - Keeps daily logging open and fast, while protecting **⚙️ Settings** (Price changes & 1 kL Tank Refills) from accidental taps by staff/others.
5. **Tank Inventory Reconciliation Sheet in Excel/Sheets:**
   - `Beginning Tank Level + Refills - Liters Sold = Ending Tank Level` per day/month — very useful for BIR fuel inventory audits.

---

## 6. Phased Implementation Plan (v2.0)

1. **Phase A — Data & Utilities:** Update `utils.js` (PH time, week helpers), `db.js` (support `time`, `timestamp`, `supplierRef`, `settings`), and `config.js` (Sheets URL support).
2. **Phase B — Settings & Clean Pump UI:** Create `js/settings.js` & `css/settings.css` (Price settings, 1 kL Refill logging, Refill & Price History log), make `js/pump.js` read-only with tank % bar, and remove **Correct Volume**.
3. **Phase C — Date & Time Logging:** Update `js/sale-form.js` and `js/log-table.js` with Date + Time inputs, `"Now"` button, and Time column.
4. **Phase D — Weekly Reports & Multi-Sheet Formula Excel:** Add Weekly tab to `js/reports.js`; upgrade `js/export.js` to 6-sheet formula-driven `.xlsx` (Daily Ledger, Daily, Weekly, Monthly, Annual, Refills & Price Log).
5. **Phase E — Google Sheets `Code.gs` & Sync:** Write `gas/Code.gs` and `js/sheets-sync.js`.
6. **Phase F — Verification & Git:** Test all flows in browser, test `.xlsx` formulas, verify `node --check`, and commit to `main`.
