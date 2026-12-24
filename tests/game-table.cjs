// Run with node tests/game-table.cjs. No network or live data.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {randomUUID} = require('node:crypto');
const source = require('node:fs').readFileSync(__dirname+'/../scripts/billing-sheet-reader.gs','utf8');
const records = new Map();
const store = {
  setProperty:(k,v)=>records.set(k,v), getProperty:k=>records.get(k),
  getProperties:()=>Object.fromEntries(records), deleteProperty:k=>records.delete(k)
};
let now = Date.now();
const day = 86400000;
const bill = {id:'test',bill_no:'TEST-1',kind:'food',version:2,status:'generated',total_cents:70000,generated_at:Math.floor(now/1000)};
const service = {
  Date:{now:()=>now}, Utilities:{getUuid:randomUUID},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  PropertiesService:{getScriptProperties:()=>store},
  ScriptApp:{getProjectTriggers:()=>[{getHandlerFunction:()=> 'deleteExpiredGames'}]}
};
vm.runInNewContext(source,service);
service.billingArchiveAuthorized_ = token=>token==='staff';
service.gameBill_ = (_,id)=>id===bill.id ? bill : null;
const call = service.gameRequest_;
const issue = {op:'issue',billId:'test',paid:true,version:2,amount:70000,githubToken:'staff'};
for (const bad of [{paid:false},{version:1},{githubToken:''},{amount:70001}])
  assert.ok(call({...issue,...bad}).error);
for(const bad of [{status:'draft'},{status:'cancelled'},{kind:'beverage'}]) {
  const original = {...bill};
  Object.assign(bill,bad);
  assert.ok(call(issue).error);
  Object.assign(bill,original);
}
const first=call(issue);
assert.equal(first.trip,false);
assert.equal(call(issue).id,first.id);
bill.id=issue.billId='second';
bill.total_cents=issue.amount=70001;
const game=call(issue);
assert.equal(game.trip,true);
const {id,secret}=game;
assert.ok(call({op:'open',id}).error);
assert.ok(call({op:'lookup',id,secret}).error);
assert.equal(call({op:'open',id,secret}).secret,undefined);
const round={op:'round',id,secret,won:true};
assert.ok(call({...round,type:'maze',index:3}).error);
now+=day;
for(const [index,type] of ['memory','maze','focus','tracking','target'].entries()){
  const input={...round,type,index,won:index%2===0,percent:100};
  const response=call(input);
  assert.equal(response.results.length,index+1);
  assert.equal(response.percent,index===4?20:0);
  assert.deepEqual(call(input),response);
}
const lookup={op:'lookup',id,githubToken:'staff'};
const result=call(lookup);
assert.equal(result.results.filter(r=>r.won).length,3);
assert.equal(result.expires,now+5*day);
const redeem={...lookup,op:'redeem',coupon:result.coupon};
assert.ok(call({...redeem,coupon:'invalid'}).error);
bill.status='cancelled';
assert.ok(call(redeem).error);
bill.status='generated';
assert.ok(call(redeem).redeemed);
assert.ok(call(redeem).error);
now+=4*day;
service.deleteExpiredGames();
assert.equal(records.size,1);
now+=day;
assert.ok(call(lookup).error);
assert.ok(call({op:'open',id,secret}).error);
service.deleteExpiredGames();
assert.equal(records.size,0);
assert.ok(call(issue).error);
console.log('PASS: payment, status, eligibility, private access, duplicate issue, rounds, score, redemption and expiry');
