/**
 * RAJA Gas Refilling Station — Google Apps Script (Code.gs)
 *
 * SETUP INSTRUCTIONS:
 * 1. Create a new Google Sheet (e.g., "RAJA Gas Station BIR Ledger").
 * 2. Open Extensions → Apps Script.
 * 3. Paste this entire file into Code.gs and save.
 * 4. Run `setupSheets()` once from the editor to create all 6 tabs & auto-totaling formulas.
 * 5. Click Deploy → New deployment → Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Copy the Web App URL and paste it into the app's ⚙️ Settings → Google Sheets URL.
 */

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureTabsExist_(ss);

    let salesAdded = 0;
    let historyAdded = 0;

    if (Array.isArray(payload.sales) && payload.sales.length > 0) {
      salesAdded = upsertRows_(ss.getSheetByName('Sales'), payload.sales.map(function (s) {
        return [
          s.id || '',
          s.date || '',
          s.time || '',
          s.gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95',
          Number(s.liters || 0),
          Number(s.pricePerLiter || 0),
          Number(s.totalAmount || 0),
          s.customerName || '',
          s.notes || '',
          new Date().toISOString()
        ];
      }));
    }

    if (Array.isArray(payload.tankHistory) && payload.tankHistory.length > 0) {
      historyAdded = upsertRows_(ss.getSheetByName('Refills & Price Log'), payload.tankHistory.map(function (h) {
        return [
          h.id || '',
          h.date || '',
          h.time || '',
          h.gasType === 'unleaded91' ? 'Unleaded 91' : 'Premium 95',
          h.action === 'restock' ? 'Tank Refill' : 'Price Change',
          Number(h.previousValue || 0),
          Number(h.newValue || 0),
          Number(h.delta || 0),
          h.supplierRef || '',
          h.note || '',
          new Date().toISOString()
        ];
      }));
    }

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'ok', salesAdded: salesAdded, historyAdded: historyAdded }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/** Run this once manually in Apps Script editor to initialize all tabs & formulas */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureTabsExist_(ss);
}

function ensureTabsExist_(ss) {
  // 1. Sales (raw data)
  if (!ss.getSheetByName('Sales')) {
    const sh = ss.insertSheet('Sales');
    sh.appendRow(['ID', 'Date', 'Time', 'Fuel Type', 'Liters', 'Price/L (PHP)', 'Total Amount (PHP)', 'Customer', 'Notes', 'Synced At']);
    formatHeader_(sh, 10);
  }

  // 2. Refills & Price Log (1kL tank refills + rate changes)
  if (!ss.getSheetByName('Refills & Price Log')) {
    const sh = ss.insertSheet('Refills & Price Log');
    sh.appendRow(['ID', 'Date', 'Time', 'Fuel Type', 'Action', 'Previous', 'New', 'Change (Delta)', 'Supplier / DR #', 'Notes', 'Synced At']);
    formatHeader_(sh, 11);
  }

  // 3. Daily Summary (auto-populated from Sales via unique dates + SUMIFS + Grand Total)
  if (!ss.getSheetByName('Daily Summary')) {
    const sh = ss.insertSheet('Daily Summary');
    sh.getRange('A1:G1').setValues([['Date', 'Regular/U91 Liters', 'Regular/U91 Revenue', 'Premium Liters', 'Premium Revenue', 'Total Liters', 'Total Revenue']]);
    sh.getRange('A2').setFormula('=IFERROR(SORT(UNIQUE(FILTER(Sales!B2:B, Sales!B2:B<>""))), "")');
    sh.getRange('B2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!E2:E, Sales!B2:B, A2:A, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('C2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!G2:G, Sales!B2:B, A2:A, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('D2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!E2:E, Sales!B2:B, A2:A, Sales!D2:D, "Premium 95")))');
    sh.getRange('E2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!G2:G, Sales!B2:B, A2:A, Sales!D2:D, "Premium 95")))');
    sh.getRange('F2').setFormula('=ARRAYFORMULA(IF(A2:A="","",B2:B+D2:D))');
    sh.getRange('G2').setFormula('=ARRAYFORMULA(IF(A2:A="","",C2:C+E2:E))');
    // Grand Total Banner in Row 1? Better: put Grand Total in I1:O2 summary box so dynamic rows never collide!
    sh.getRange('I1:J1').setValues([['ALL-TIME TOTAL', 'Value']]);
    sh.getRange('I2:J7').setValues([
      ['Regular/U91 Liters', '=SUM(B2:B)'],
      ['Regular/U91 Revenue', '=SUM(C2:C)'],
      ['Premium Liters', '=SUM(D2:D)'],
      ['Premium Revenue', '=SUM(E2:E)'],
      ['Combined Liters', '=SUM(F2:F)'],
      ['Combined Revenue', '=SUM(G2:G)']
    ]);
    formatHeader_(sh, 7);
    sh.getRange('B2:G').setNumberFormat('#,##0.00');
    sh.getRange('J2:J7').setNumberFormat('#,##0.00');
  }

  // 4. Weekly Summary (Monday-Sunday, auto-totaled from Daily Summary)
  if (!ss.getSheetByName('Weekly Summary')) {
    const sh = ss.insertSheet('Weekly Summary');
    sh.getRange('A1:I1').setValues([['Week (Mon-Sun)', 'Week Start', 'Week End', 'Regular/U91 Liters', 'Regular/U91 Revenue', 'Premium Liters', 'Premium Revenue', 'Total Liters', 'Total Revenue']]);
    sh.getRange('B2').setFormula('=IFERROR(SORT(UNIQUE(ARRAYFORMULA(IF(Sales!B2:B="","", DATEVALUE(Sales!B2:B)-WEEKDAY(DATEVALUE(Sales!B2:B),2)+1)))), "")');
    sh.getRange('A2').setFormula('=ARRAYFORMULA(IF(B2:B="","",YEAR(B2:B)&"-W"&TEXT(ISOWEEKNUM(B2:B),"00")))');
    sh.getRange('C2').setFormula('=ARRAYFORMULA(IF(B2:B="","",B2:B+6))');
    sh.getRange('D2').setFormula('=ARRAYFORMULA(IF(B2:B="","",SUMIFS(Sales!E2:E, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), ">="&B2:B, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), "<="&C2:C, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('E2').setFormula('=ARRAYFORMULA(IF(B2:B="","",SUMIFS(Sales!G2:G, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), ">="&B2:B, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), "<="&C2:C, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('F2').setFormula('=ARRAYFORMULA(IF(B2:B="","",SUMIFS(Sales!E2:E, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), ">="&B2:B, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), "<="&C2:C, Sales!D2:D, "Premium 95")))');
    sh.getRange('G2').setFormula('=ARRAYFORMULA(IF(B2:B="","",SUMIFS(Sales!G2:G, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), ">="&B2:B, ARRAYFORMULA(DATEVALUE(Sales!B2:B)), "<="&C2:C, Sales!D2:D, "Premium 95")))');
    sh.getRange('H2').setFormula('=ARRAYFORMULA(IF(B2:B="","",D2:D+F2:F))');
    sh.getRange('I2').setFormula('=ARRAYFORMULA(IF(B2:B="","",E2:E+G2:G))');
    sh.getRange('K1:L1').setValues([['WEEKLY GRAND TOTAL', 'Value']]);
    sh.getRange('K2:L7').setValues([
      ['Regular/U91 Liters', '=SUM(D2:D)'],
      ['Regular/U91 Revenue', '=SUM(E2:E)'],
      ['Premium Liters', '=SUM(F2:F)'],
      ['Premium Revenue', '=SUM(G2:G)'],
      ['Combined Liters', '=SUM(H2:H)'],
      ['Combined Revenue', '=SUM(I2:I)']
    ]);
    formatHeader_(sh, 9);
    sh.getRange('B2:C').setNumberFormat('yyyy-mm-dd');
    sh.getRange('D2:I').setNumberFormat('#,##0.00');
    sh.getRange('L2:L7').setNumberFormat('#,##0.00');
  }

  // 5. Monthly Summary (auto-totaled from Sales)
  if (!ss.getSheetByName('Monthly Summary')) {
    const sh = ss.insertSheet('Monthly Summary');
    sh.getRange('A1:G1').setValues([['Month (YYYY-MM)', 'Regular/U91 Liters', 'Regular/U91 Revenue', 'Premium Liters', 'Premium Revenue', 'Total Liters', 'Total Revenue']]);
    sh.getRange('A2').setFormula('=IFERROR(SORT(UNIQUE(ARRAYFORMULA(IF(Sales!B2:B="","",LEFT(Sales!B2:B,7))))), "")');
    sh.getRange('B2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!E2:E, ARRAYFORMULA(LEFT(Sales!B2:B,7)), A2:A, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('C2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!G2:G, ARRAYFORMULA(LEFT(Sales!B2:B,7)), A2:A, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('D2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!E2:E, ARRAYFORMULA(LEFT(Sales!B2:B,7)), A2:A, Sales!D2:D, "Premium 95")))');
    sh.getRange('E2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!G2:G, ARRAYFORMULA(LEFT(Sales!B2:B,7)), A2:A, Sales!D2:D, "Premium 95")))');
    sh.getRange('F2').setFormula('=ARRAYFORMULA(IF(A2:A="","",B2:B+D2:D))');
    sh.getRange('G2').setFormula('=ARRAYFORMULA(IF(A2:A="","",C2:C+E2:E))');
    sh.getRange('I1:J1').setValues([['MONTHLY GRAND TOTAL', 'Value']]);
    sh.getRange('I2:J7').setValues([
      ['Regular/U91 Liters', '=SUM(B2:B)'],
      ['Regular/U91 Revenue', '=SUM(C2:C)'],
      ['Premium Liters', '=SUM(D2:D)'],
      ['Premium Revenue', '=SUM(E2:E)'],
      ['Combined Liters', '=SUM(F2:F)'],
      ['Combined Revenue', '=SUM(G2:G)']
    ]);
    formatHeader_(sh, 7);
    sh.getRange('B2:G').setNumberFormat('#,##0.00');
    sh.getRange('J2:J7').setNumberFormat('#,##0.00');
  }

  // 6. Annual Summary (auto-totaled from Sales)
  if (!ss.getSheetByName('Annual Summary')) {
    const sh = ss.insertSheet('Annual Summary');
    sh.getRange('A1:G1').setValues([['Year', 'Regular/U91 Liters', 'Regular/U91 Revenue', 'Premium Liters', 'Premium Revenue', 'Total Liters', 'Total Revenue']]);
    sh.getRange('A2').setFormula('=IFERROR(SORT(UNIQUE(ARRAYFORMULA(IF(Sales!B2:B="","",LEFT(Sales!B2:B,4))))), "")');
    sh.getRange('B2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!E2:E, ARRAYFORMULA(LEFT(Sales!B2:B,4)), A2:A, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('C2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!G2:G, ARRAYFORMULA(LEFT(Sales!B2:B,4)), A2:A, Sales!D2:D, "Unleaded 91")))');
    sh.getRange('D2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!E2:E, ARRAYFORMULA(LEFT(Sales!B2:B,4)), A2:A, Sales!D2:D, "Premium 95")))');
    sh.getRange('E2').setFormula('=ARRAYFORMULA(IF(A2:A="","",SUMIFS(Sales!G2:G, ARRAYFORMULA(LEFT(Sales!B2:B,4)), A2:A, Sales!D2:D, "Premium 95")))');
    sh.getRange('F2').setFormula('=ARRAYFORMULA(IF(A2:A="","",B2:B+D2:D))');
    sh.getRange('G2').setFormula('=ARRAYFORMULA(IF(A2:A="","",C2:C+E2:E))');
    sh.getRange('I1:J1').setValues([['ANNUAL GRAND TOTAL', 'Value']]);
    sh.getRange('I2:J7').setValues([
      ['Regular/U91 Liters', '=SUM(B2:B)'],
      ['Regular/U91 Revenue', '=SUM(C2:C)'],
      ['Premium Liters', '=SUM(D2:D)'],
      ['Premium Revenue', '=SUM(E2:E)'],
      ['Combined Liters', '=SUM(F2:F)'],
      ['Combined Revenue', '=SUM(G2:G)']
    ]);
    formatHeader_(sh, 7);
    sh.getRange('B2:G').setNumberFormat('#,##0.00');
    sh.getRange('J2:J7').setNumberFormat('#,##0.00');
  }
}

function formatHeader_(sheet, numCols) {
  const rng = sheet.getRange(1, 1, 1, numCols);
  rng.setBackground('#1d49b0').setFontColor('#ffffff').setFontWeight('bold');
  sheet.setFrozenRows(1);
}

/** Deduplicate by column A (ID) and append only new rows */
function upsertRows_(sheet, rows) {
  const lastRow = sheet.getLastRow();
  const existingIds = {};
  if (lastRow > 1) {
    const idVals = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < idVals.length; i++) {
      if (idVals[i][0]) existingIds[String(idVals[i][0])] = true;
    }
  }
  const toInsert = rows.filter(function (r) { return r[0] && !existingIds[String(r[0])]; });
  if (toInsert.length > 0) {
    sheet.getRange(lastRow + 1, 1, toInsert.length, toInsert[0].length).setValues(toInsert);
  }
  return toInsert.length;
}
