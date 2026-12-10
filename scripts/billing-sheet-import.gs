/** @OnlyCurrentDoc */

// One-time import. Run from the Apps Script project attached to the billing Sheet.
function importOlderBills() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (spreadsheet.getId() !== '1Jo-BPSHuDgG-l73ZZBvHvXxOjmAfHswOijYq3vTQiUE') {
    throw new Error('Open the Apps Script project attached to the billing Sheet.');
  }

  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    const rows = fetchOlderBillingRows_();
    const tabName = 'Archived billing records';
    const columns = ['record_type', 'id', 'bill_id', 'item_id', 'actor_id',
      'actor_name', 'created_at', 'data_json'];
    const tab = spreadsheet.getSheetByName(tabName) || spreadsheet.insertSheet(tabName);
    if (!tab.getLastRow()) tab.getRange(1, 1, 1, columns.length).setValues([columns]);
    const saved = tab.getRange(1, 1, tab.getLastRow(), columns.length).getDisplayValues();
    if (JSON.stringify(saved.shift()) !== JSON.stringify(columns)) {
      throw new Error('Archive tab headers differ. Import stopped.');
    }

    const savedByKey = new Map();
    saved.forEach((row, index) => {
      if (!row.some(Boolean)) return;
      const key = row[0] + '/' + row[1];
      if (!row[0] || !row[1] || savedByKey.has(key)) {
        throw new Error('Archive tab contains invalid or duplicate keys.');
      }
      savedByKey.set(key, {row, number: index + 2});
    });

    const pending = [];
    for (const row of rows) {
      const existing = savedByKey.get(row[0] + '/' + row[1]);
      if (!existing) pending.push(row);
      else if (JSON.stringify(existing.row) !== JSON.stringify(row)) {
        throw new Error('An existing archive record differs from GitHub. Import stopped.');
      }
    }
    if (pending.length) {
      const start = tab.getLastRow() + 1;
      const end = start + pending.length - 1;
      if (end > tab.getMaxRows()) tab.insertRowsAfter(tab.getMaxRows(), end - tab.getMaxRows());
      // Sheets interprets the initial apostrophe as a text escape and keeps the raw value.
      tab.getRange(start, 1, pending.length, columns.length)
        .setNumberFormat('@')
        .setValues(pending.map(row => row.map(value => value ? "'" + value : '')));
      SpreadsheetApp.flush();
      const copied = tab.getRange(start, 1, pending.length, columns.length).getDisplayValues();
      if (JSON.stringify(copied) !== JSON.stringify(pending)) {
        throw new Error('Sheet read-back differs from GitHub. The live CSV was not changed.');
      }
    }
    console.log('Verified ' + rows.filter(row => row[0] === 'bill').length +
      ' older bills and ' + rows.length + ' total archive records. Added ' + pending.length +
      ' rows. Live CSV was not changed.');
  } finally {
    lock.releaseLock();
  }
}

function fetchOlderBillingRows_() {
  const token = PropertiesService.getScriptProperties().getProperty('BILLING_GITHUB_READ_TOKEN');
  const headers = {Accept: 'application/vnd.github.raw+json'};
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = UrlFetchApp.fetch(
    'https://api.github.com/repos/BRIJBHAN-SINGH234/call4all/contents/data/billing-records.csv?ref=main',
    {headers, muteHttpExceptions: true, followRedirects: false}
  );
  if (response.getResponseCode() !== 200) {
    throw new Error('GitHub returned HTTP ' + response.getResponseCode() +
      '. Check the repository read access.');
  }
  const yesterday = Utilities.formatDate(new Date(Date.now() - 86400000), 'Asia/Kolkata', 'yyyy-MM-dd');
  return selectOlderBillingRows_(Utilities.parseCsv(response.getContentText()), yesterday);
}

function selectOlderBillingRows_(csv, yesterday) {
  const columns = ['record_type', 'id', 'bill_id', 'item_id', 'actor_id',
    'actor_name', 'created_at', 'data_json'];
  const headers = csv[0] || [];
  const indexes = columns.map(column => headers.indexOf(column));
  if (indexes.some(index => index < 0)) throw new Error('Unexpected billing CSV headers.');

  const records = csv.slice(1).filter(row => row.some(Boolean))
    .map(row => indexes.map(index => row[index] || ''));
  const billIds = new Set();
  for (const row of records.filter(row => row[0] === 'bill')) {
    const bill = JSON.parse(row[7]);
    const timestamp = bill.generated_at || bill.created_at;
    if (bill.id !== row[1] || !Number.isFinite(timestamp) || timestamp <= 0) {
      throw new Error('Invalid bill in the source CSV.');
    }
    if (['generated', 'cancelled'].includes(bill.status) &&
        Utilities.formatDate(new Date(timestamp * 1000), 'Asia/Kolkata', 'yyyy-MM-dd') < yesterday) {
      billIds.add(bill.id);
    }
  }
  const selected = records.filter(row => row[0] === 'bill' ? billIds.has(row[1]) :
    ['audit', 'comment', 'movement'].includes(row[0]) && billIds.has(row[2]));
  const keys = new Set();
  for (const row of selected) {
    const key = row[0] + '/' + row[1];
    if (!row[1] || keys.has(key) || row.some(cell => cell.length >= 50000)) {
      throw new Error('Invalid, duplicate or oversized archive record.');
    }
    keys.add(key);
  }
  return selected;
}
