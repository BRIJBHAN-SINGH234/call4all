// Add this file to a separate Apps Script project. The deployment account must
// have access to the billing spreadsheet.
const billingArchiveSheetId = '1Jo-BPSHuDgG-l73ZZBvHvXxOjmAfHswOijYq3vTQiUE';
const billingArchiveRepo = 'BRIJBHAN-SINGH234/call4all';

function doGet() {
  try {
    const tab = SpreadsheetApp.openById(billingArchiveSheetId).getSheetByName('Archived billing records');
    return billingArchiveResponse_({archiveVersion: tab?.getLastRow() > 0 ? 1 : 0});
  } catch (_) {
    return billingArchiveResponse_({archiveVersion: 0});
  }
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (!body || !['list', 'detail', 'request'].includes(body.action)) {
      return billingArchiveResponse_({ok: false, error: 'Invalid archive request.'});
    }
    if (!billingArchiveAuthorized_(body.githubToken)) {
      return billingArchiveResponse_({ok: false, error: 'Billing repository write access required.'});
    }

    const tab = SpreadsheetApp.openById(billingArchiveSheetId)
      .getSheetByName('Archived billing records');
    if (!tab || !tab.getLastRow()) {
      return billingArchiveResponse_({ok: false, error: 'Billing archive tab unavailable.'});
    }
    const rows = tab.getRange(1, 1, tab.getLastRow(), 8).getDisplayValues();
    const columns = ['record_type', 'id', 'bill_id', 'item_id', 'actor_id',
      'actor_name', 'created_at', 'data_json'];
    if (JSON.stringify(rows.shift()) !== JSON.stringify(columns)) {
      throw new Error('Billing archive headers differ.');
    }

    if (body.action === 'request') {
      const row = rows.find(row => row[0] === 'request' && row[1] === body.id && row[4] === body.actorId);
      if (!row) return billingArchiveResponse_({ok: false, error: 'Archived request not found.'});
      return billingArchiveResponse_({ok: true, request: JSON.parse(row[7])});
    }
    if (body.action === 'detail') {
      const row = rows.find(row => row[0] === 'bill' && row[1] === body.id);
      if (!row) return billingArchiveResponse_({ok: false, code: 'not_found', error: 'Archived bill not found.'});
      const bill = JSON.parse(row[7]);
      const related = rows.filter(row => row[2] === bill.id);
      return billingArchiveResponse_({ok: true, bill: {
        ...bill,
        locked: true, archived: true,
        comments: related.filter(row => row[0] === 'comment').map(row => JSON.parse(row[7])),
        audit: related.filter(row => row[0] === 'audit').map(row => JSON.parse(row[7]))
      }});
    }

    const day = /^\d{4}-\d{2}-\d{2}$/;
    const from = body.from || '';
    const to = body.to || '';
    if ((from && !day.test(from)) || (to && !day.test(to)) || (from && to && from > to)) {
      return billingArchiveResponse_({ok: false, error: 'Invalid archive date range.'});
    }
    const query = String(body.query || '').trim().toLowerCase();
    const offset = Number.isSafeInteger(body.offset) && body.offset >= 0 ? body.offset : 0;
    const limit = Number.isSafeInteger(body.limit) && body.limit > 0 ? Math.min(body.limit, 100) : 50;
    const bills = rows.filter(row => row[0] === 'bill').map(row => JSON.parse(row[7]))
      .filter(bill => {
        const date = Utilities.formatDate(new Date((bill.generated_at || bill.created_at) * 1000),
          'Asia/Kolkata', 'yyyy-MM-dd');
        return (!from || date >= from) && (!to || date <= to) &&
          (!body.kind || bill.kind === body.kind) &&
          (!body.creator || bill.creator_id === body.creator) &&
          (!body.status || body.status === 'issued' || bill.status === body.status) &&
          (!query || [bill.bill_no, bill.table, bill.customer, bill.creator_name]
            .some(value => String(value || '').toLowerCase().includes(query)));
      })
      .sort((a, b) => (b.generated_at || b.created_at) - (a.generated_at || a.created_at) ||
        String(b.id).localeCompare(String(a.id)));
    const items = bills.slice(offset, offset + limit).map(bill => ({
      id: bill.id, bill_no: bill.bill_no, kind: bill.kind, status: bill.status,
      table: bill.table, customer: bill.customer, creator_name: bill.creator_name,
      created_at: bill.created_at, generated_at: bill.generated_at,
      total_cents: bill.total_cents, locked: true, archived: true
    }));
    return billingArchiveResponse_({ok: true, items,
      next_offset: offset + items.length < bills.length ? offset + items.length : null,
      total: bills.length,
      collection_cents: bills.reduce((sum, bill) => sum +
        (bill.status === 'generated' ? Number(bill.total_cents || 0) : 0), 0)
    });
  } catch (_) {
    return billingArchiveResponse_({ok: false, error: 'Billing archive request could not be completed.'});
  }
}

function billingArchiveAuthorized_(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_]{20,255}$/.test(token)) return false;
  const response = UrlFetchApp.fetch('https://api.github.com/repos/' + billingArchiveRepo, {
    headers: {Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json'},
    muteHttpExceptions: true,
    followRedirects: false
  });
  return response.getResponseCode() === 200 &&
    JSON.parse(response.getContentText()).permissions?.push === true;
}

function billingArchiveResponse_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
