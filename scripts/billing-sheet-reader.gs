// Add this file to a separate Apps Script project. The deployment account must
// have access to the billing spreadsheet.
const billingArchiveSheetId = '1Jo-BPSHuDgG-l73ZZBvHvXxOjmAfHswOijYq3vTQiUE';
const billingArchiveRepo = 'BRIJBHAN-SINGH234/call4all';

function doGet() {
  const status = {archiveVersion: 0, guestGames: true, cleanupReady: false};
  try {
    const tab = SpreadsheetApp.openById(billingArchiveSheetId).getSheetByName('Archived billing records');
    status.archiveVersion = tab?.getLastRow() > 0 ? 1 : 0;
  } catch (_) {}
  try { status.cleanupReady = gameCleanupReady_(); } catch (_) {}
  return billingArchiveResponse_(status);
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body?.action === "game") return billingArchiveResponse_(gameRequest_(body));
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
    const query = String(body.query || body.q || '').trim().toLowerCase();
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
          (!query || [bill.bill_no, bill.table, bill.kot_no, bill.customer, bill.creator_name]
            .some(value => String(value || '').toLowerCase().includes(query)));
      })
      .sort((a, b) => (b.generated_at || b.created_at) - (a.generated_at || a.created_at) ||
        String(b.id).localeCompare(String(a.id)));
    const items = bills.slice(offset, offset + limit).map(bill => ({
      id: bill.id, bill_no: bill.bill_no, kind: bill.kind, status: bill.status,
      table: bill.table, kot_no: bill.kot_no, customer: bill.customer, creator_name: bill.creator_name,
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

// Game records never enter the billing CSV or spreadsheet.
const gameLifetime = 5 * 86400000;
const gamePrefix = 'game:';
const gameTypes = ['maze', 'memory', 'target', 'focus', 'tracking'];

function gameCleanupReady_() {
  return ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'deleteExpiredGames');
}

function installGameCleanup() {
  if (!gameCleanupReady_()) {
    ScriptApp.newTrigger('deleteExpiredGames').timeBased().everyMinutes(1).create();
  }
}

function deleteExpiredGames() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const store = PropertiesService.getScriptProperties();
    for (const [key, value] of Object.entries(store.getProperties())) {
      if (key.startsWith(gamePrefix) && JSON.parse(value).expires <= Date.now()) store.deleteProperty(key);
    }
  } finally { lock.releaseLock(); }
}

function gameBill_(token, id) {
  const file = UrlFetchApp.fetch('https://api.github.com/repos/' + billingArchiveRepo +
    '/contents/data/billing-records.csv?ref=main', {
    headers: {Authorization:'Bearer ' + token, Accept:'application/vnd.github.raw+json'},
    followRedirects:false
  });
  let row = Utilities.parseCsv(file.getContentText()).find(r => r[0] === 'bill' && r[1] === id);
  if (!row) {
    const sheet = SpreadsheetApp.openById(billingArchiveSheetId).getSheetByName('Archived billing records');
    row = sheet?.getDataRange().getDisplayValues().find(r => r[0] === 'bill' && r[1] === id);
  }
  return row ? JSON.parse(row[7]) : null;
}

function gameRequest_(body) {
  const guestIssue = body.op === 'guest';
  const staff = guestIssue || ['issue','lookup','redeem'].includes(body.op);
  if (staff && !billingArchiveAuthorized_(body.githubToken)) return {error:'Billing access required.'};
  if (!staff && !['open','round','spin'].includes(body.op)) return {error:'Invalid game action.'};
  const store = PropertiesService.getScriptProperties();
  const id = String(body.id || '').toUpperCase();
  const issue = guestIssue || body.op === 'issue';
  if (guestIssue && (typeof body.requestId !== 'string' || !/^[a-f0-9]{32}$/.test(body.requestId))) {
    return {error:'Guest request invalid. Reopen Game Table.'};
  }
  const invalid = {error:'Game ID ya link invalid hai ya expire ho gaya.'};
  if (!issue && !/^[A-F0-9]{12}$/.test(id)) return invalid;
  const previous = issue ? null : JSON.parse(store.getProperty(gamePrefix + id) || 'null');
  if (!issue && (!previous || previous.expires <= Date.now() || (!staff && previous.secret !== body.secret))) return invalid;
  let bill;
  if (issue && !gameCleanupReady_()) {
    return {error:'Admin must run installGameCleanup first.'};
  }
  if (staff && !guestIssue && !previous?.guest) {
    bill = gameBill_(body.githubToken, issue ? body.billId : previous.bill);
    if (!bill || bill.kind !== 'food' || bill.status !== 'generated' || !(bill.total_cents > 0)) {
      return {error:'Valid generated food bill required. Cancelled bills are ineligible.'};
    }
    if (issue && (body.paid !== true || body.amount !== bill.total_cents || body.version !== bill.version)) {
      return {error:'Latest bill kholein aur full payment confirm karein.'};
    }
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const now = Date.now();
    let game = issue ? Object.entries(store.getProperties()).filter(([key]) => key.startsWith(gamePrefix))
      .map(([,v]) => JSON.parse(v)).find(g => guestIssue ? g.guest && g.requestId === body.requestId : g.bill === bill.id) :
      JSON.parse(store.getProperty(gamePrefix + id) || 'null');
    if (game && game.expires <= now) {
      store.deleteProperty(gamePrefix + game.id);
      return invalid;
    }
    if (!game && issue) {
      if (!guestIssue && (!bill.generated_at || bill.generated_at * 1000 + gameLifetime <= now)) return invalid;
      const uid = () => Utilities.getUuid().replace(/-/g,'');
      const terms = guestIssue ? {guest:true, requestId:body.requestId} :
        {cashback:true, bill:bill.id, amount:bill.total_cents};
      game = {...terms, id:uid().slice(0,12).toUpperCase(), secret:uid(),
        created:now, expires:now + gameLifetime, results:[]};
      if (store.getProperty(gamePrefix + game.id)) return {error:'Please retry.'};
      store.setProperty(gamePrefix + game.id, JSON.stringify(game));
    }
    if (!game || (!staff && game.secret !== body.secret)) return invalid;
    if (game.guest && ['spin','redeem'].includes(body.op)) return {error:'Guest games have no rewards.'};
    if (staff && !game.guest && game.amount !== bill.total_cents) return {error:'Paid bill amount changed. Check with admin.'};
    if (body.op === 'round' && !game.coupon) {
      if (body.index === game.results.length && gameTypes.includes(body.type) &&
          !game.results.some(r => r.type === body.type) && typeof body.won === 'boolean') {
        game.results.push({type:body.type,won:body.won});
        if (game.results.length === gameTypes.length) {
          game.completed = now;
          game.expires = now + gameLifetime;
          if (!game.guest && !game.cashback) game.coupon = 'C4F-' + Utilities.getUuid().slice(0,8).toUpperCase();
        }
        store.setProperty(gamePrefix + game.id, JSON.stringify(game));
      } else if (!(body.index < game.results.length)) return {error:'Round invalid. Reload game.'};
    }
    if (body.op === 'spin' && !game.coupon) {
      if (!game.cashback || game.results.length !== gameTypes.length || !game.results.every(r => r.won)) {
        return {error:'Win all five games to spin.'};
      }
      // Only the first spin draws a result. Retries return the saved outcome.
      game.percent = 20 * (1 + Math.floor(Math.random() * 5));
      game.refund = Math.max(0, Math.min(game.amount - 100, Math.round(game.amount * game.percent / 100)));
      game.coupon = 'C4F-' + Utilities.getUuid().slice(0,8).toUpperCase();
      store.setProperty(gamePrefix + game.id, JSON.stringify(game));
    }
    if (body.op === 'redeem') {
      if (game.cashback && body.refund !== game.refund) return {error:'Verify the cashback amount first.'};
      if (!game.coupon || game.coupon !== body.coupon || game.redeemed) return {error:'Coupon invalid or already used.'};
      game.redeemed = now;
      store.setProperty(gamePrefix + game.id, JSON.stringify(game));
    }
    return {ok:true, id:game.id, results:game.results, expires:game.expires, coupon:game.coupon,
      guest:!!game.guest, cashback:!!game.cashback, refund:game.refund, amount:game.amount,
      percent:game.percent || (game.coupon ? 20 : 0), redeemed:game.redeemed,
      trip:game.cashback ? game.amount >= 70000 : game.amount > 70000,
      ...(staff ? {secret:game.secret, ...(!game.guest ? {billNo:bill.bill_no, paidAt:game.created} : {})} : {})};
  } finally { lock.releaseLock(); }
}
