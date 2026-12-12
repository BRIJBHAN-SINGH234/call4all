/** @OnlyCurrentDoc */

// Install in the Apps Script project bound to the billing spreadsheet.
const billingArchiveColumns_ = ['record_type', 'id', 'bill_id', 'item_id', 'actor_id',
  'actor_name', 'created_at', 'data_json'];
const billingArchiveSpreadsheet_ = '1Jo-BPSHuDgG-l73ZZBvHvXxOjmAfHswOijYq3vTQiUE';
const billingGithub_ = 'https://api.github.com/repos/BRIJBHAN-SINGH234/call4all';
const billingRecords_ = '/contents/data/billing-records.csv';

function importOlderBills() {
  runBillingArchive_(false);
}

function archiveAndPruneBillingCsv() {
  runBillingArchive_(true);
}

function installDailyBillingArchive() {
  const properties = PropertiesService.getScriptProperties();
  if (!properties.getProperty('BILLING_GITHUB_WRITE_TOKEN')) {
    throw new Error('Set BILLING_GITHUB_WRITE_TOKEN in Script Properties.');
  }
  verifyPublishedBillingArchive_();
  const previous = ScriptApp.getProjectTriggers()
    .filter(trigger => trigger.getHandlerFunction() === 'archiveAndPruneBillingCsv');
  ScriptApp.newTrigger('archiveAndPruneBillingCsv').timeBased()
    .inTimezone('Asia/Kolkata').atHour(4).everyDays(1).create();
  previous.forEach(trigger => ScriptApp.deleteTrigger(trigger));
}

function runBillingArchive_(prune) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet || spreadsheet.getId() !== billingArchiveSpreadsheet_) {
    throw new Error('Open the Apps Script project attached to the billing Sheet.');
  }
  const properties = PropertiesService.getScriptProperties();
  const token = properties.getProperty(prune ? 'BILLING_GITHUB_WRITE_TOKEN' : 'BILLING_GITHUB_READ_TOKEN');
  if (prune && !token) throw new Error('Set BILLING_GITHUB_WRITE_TOKEN in Script Properties.');
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    if (prune) verifyPublishedBillingArchive_();
    const yesterday = Utilities.formatDate(new Date(Date.now() - 86400000), 'Asia/Kolkata', 'yyyy-MM-dd');
    for (let attempt = 0; attempt < 4; attempt++) {
      const {sha, csv} = fetchBillingSnapshot_(token);
      const selected = selectOlderBillingRows_(csv, yesterday);
      const ids = new Set(selected.filter(row => row[0] === 'bill').map(row => row[1]));
      const toArchive = selected.slice();
      const retained = [csv[0]];
      for (const row of csv.slice(1)) {
        if (!row.some(Boolean)) continue;
        const [type, id, billId] = row;
        if ((type === 'bill' && ids.has(id)) ||
            (['audit', 'comment'].includes(type) && ids.has(billId))) continue;
        if (prune && type === 'request') {
          const request = JSON.parse(row[7]);
          if (ids.has(request.response?.id)) {
            toArchive.push(row);
            // Keep the request identity and sequence high-water mark for safe retries.
            retained.push([...row.slice(0, 7), JSON.stringify({
              id, actor_id: request.actor_id, created_at: request.created_at,
              archived: true, seq: request.response.seq || 0
            })]);
            continue;
          }
        }
        retained.push(row);
      }
      const added = appendVerifiedBillingRows_(spreadsheet, toArchive);
      if (!prune || !ids.size) {
        console.log('Verified ' + ids.size + ' older bills and ' + toArchive.length +
          ' total archive records. Added ' + added + ' rows. Live CSV was not changed.');
        return;
      }
      const content = retained.map(row => row.map(value => '"' + value.replace(/"/g, '""') + '"').join(',')).join('\n') + '\n';
      const response = billingGithubRequest_(billingRecords_, token, {
        method: 'put', contentType: 'application/json', payload: JSON.stringify({
          branch: 'main', sha, message: 'Archive older billing records [skip ci]',
          content: Utilities.base64Encode(content, Utilities.Charset.UTF_8)
        })
      });
      const status = response.getResponseCode();
      if (status === 200) {
        console.log('Verified ' + toArchive.length + ' archive records and removed ' +
          ids.size + ' older bills from GitHub. Added ' + added + ' Sheet rows.');
        return;
      }
      if (status !== 409) throw new Error('GitHub CSV update returned HTTP ' + status + '.');
      Utilities.sleep(250 * (attempt + 1));
    }
    throw new Error('GitHub billing CSV kept changing. No cleanup commit was made.');
  } finally {
    lock.releaseLock();
  }
}

function verifyPublishedBillingArchive_() {
  const response = UrlFetchApp.fetch('https://call4all.co.in/data/billing-config.json', {
    muteHttpExceptions: true, headers: {'Cache-Control': 'no-cache'}
  });
  const config = response.getResponseCode() === 200 && JSON.parse(response.getContentText());
  if (!config || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(config.archiveUrl || '')) {
    throw new Error('Publish billing history with the Apps Script archive URL before enabling cleanup.');
  }
  const probe = UrlFetchApp.fetch(config.archiveUrl + '?health=1', {muteHttpExceptions: true});
  if (probe.getResponseCode() !== 200 || JSON.parse(probe.getContentText()).archiveVersion !== 1) {
    throw new Error('The published billing archive reader is unavailable.');
  }
}

function billingGithubRequest_(path, token, options = {}) {
  const headers = {Accept: 'application/vnd.github+json', ...options.headers};
  if (token) headers.Authorization = 'Bearer ' + token;
  return UrlFetchApp.fetch(billingGithub_ + path, {
    ...options, headers, muteHttpExceptions: true, followRedirects: false
  });
}

function fetchBillingSnapshot_(token) {
  const response = billingGithubRequest_(billingRecords_ + '?ref=main', token, {
    headers: {Accept: 'application/vnd.github.object+json'}
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('GitHub CSV metadata returned HTTP ' + response.getResponseCode() + '.');
  }
  const {sha} = JSON.parse(response.getContentText());
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('GitHub CSV blob SHA is invalid.');
  const blob = billingGithubRequest_('/git/blobs/' + sha, token, {
    headers: {Accept: 'application/vnd.github.raw+json'}
  });
  if (blob.getResponseCode() !== 200) {
    throw new Error('GitHub CSV blob returned HTTP ' + blob.getResponseCode() + '.');
  }
  const csv = Utilities.parseCsv(blob.getContentText().replace(/^\uFEFF/, ''));
  if (JSON.stringify(csv[0]) !== JSON.stringify(billingArchiveColumns_) ||
      csv.slice(1).some(row => row.some(Boolean) && row.length !== billingArchiveColumns_.length)) {
    throw new Error('Unexpected billing CSV format.');
  }
  return {sha, csv};
}

function appendVerifiedBillingRows_(spreadsheet, rows) {
  const keys = new Set();
  for (const row of rows) {
    const key = row[0] + '/' + row[1];
    if (!row[1] || keys.has(key) || row.some(cell => cell.length >= 50000)) {
      throw new Error('Invalid, duplicate or oversized archive record.');
    }
    keys.add(key);
  }
  const tabName = 'Archived billing records';
  const columns = billingArchiveColumns_;
  const tab = spreadsheet.getSheetByName(tabName) || spreadsheet.insertSheet(tabName);
  if (!tab.getLastRow()) tab.getRange(1, 1, 1, columns.length).setValues([columns]);
  const saved = tab.getRange(1, 1, tab.getLastRow(), columns.length).getDisplayValues();
  if (JSON.stringify(saved.shift()) !== JSON.stringify(columns)) {
    throw new Error('Archive tab headers differ. Import stopped.');
  }

  const savedByKey = new Map();
  saved.forEach(row => {
    if (!row.some(Boolean)) return;
    const key = row[0] + '/' + row[1];
    if (!row[0] || !row[1] || savedByKey.has(key)) {
      throw new Error('Archive tab contains invalid or duplicate keys.');
    }
    savedByKey.set(key, row);
  });

  const pending = [];
  for (const row of rows) {
    const existing = savedByKey.get(row[0] + '/' + row[1]);
    if (!existing) pending.push(row);
    else if (JSON.stringify(existing) !== JSON.stringify(row)) {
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
  return pending.length;
}

function selectOlderBillingRows_(csv, yesterday) {
  const columns = billingArchiveColumns_;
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
  return selected;
}
