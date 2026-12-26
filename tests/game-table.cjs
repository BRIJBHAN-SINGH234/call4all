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
assert.equal(first.trip,true);
assert.equal(call(issue).id,first.id);
const old = JSON.parse(records.get('game:'+first.id));
delete old.cashback;
records.set('game:'+first.id,JSON.stringify(old));
for(const [index,type] of ['memory','maze','focus','tracking','target'].entries()){
  call({op:'round',id:first.id,secret:first.secret,type,index,won:false});
}
const legacy=call({op:'open',id:first.id,secret:first.secret});
assert.equal(legacy.percent,20);
assert.equal(legacy.trip,false);
bill.id=issue.billId='lost';
bill.total_cents=issue.amount=69999;
const lost=call(issue);
assert.equal(lost.trip,false);
for(const [index,type] of ['memory','maze','focus','tracking','target'].entries()){
  call({op:'round',id:lost.id,secret:lost.secret,type,index,won:index!==2});
}
assert.ok(call({op:'spin',id:lost.id,secret:lost.secret}).error);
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
assert.ok(call({op:'spin',id,secret}).error);
for(let slot=0;slot<5;slot++){
  bill.id=issue.billId='slot'+slot;
  bill.total_cents=issue.amount=70000;
  const t=call(issue);
  for(const [index,type] of ['memory','maze','focus','tracking','target'].entries()){
    call({op:'round',id:t.id,secret:t.secret,type,index,won:true});
  }
  service.Math=Object.create(Math);
  service.Math.random=()=>(slot+0.5)/5;
  const reward=call({op:'spin',id:t.id,secret:t.secret});
  assert.equal(reward.percent,(slot+1)*20);
  assert.equal(reward.refund,Math.min(69900,(slot+1)*14000));
  assert.ok(reward.trip);
}
bill.id=issue.billId='second';
bill.total_cents=issue.amount=70001;
now+=day;
for(const [index,type] of ['memory','maze','focus','tracking','target'].entries()){
  const input={...round,type,index,won:true,percent:100};
  const response=call(input);
  assert.equal(response.results.length,index+1);
  assert.equal(response.percent,0);
  assert.deepEqual(call(input),response);
}
const lookup={op:'lookup',id,githubToken:'staff'};
assert.equal(call(lookup).percent,0);
service.Math=Object.create(Math);
service.Math.random=()=>0.99;
const spin={op:'spin',id,secret};
const winner=call(spin);
assert.equal(winner.percent,100);
assert.equal(winner.refund,69901);
service.Math.random=()=>0.01;
assert.deepEqual(call(spin),winner);
const result=call(lookup);
assert.equal(result.results.filter(r=>r.won).length,5);
assert.equal(result.expires,now+5*day);
const redeem={...lookup,op:'redeem',coupon:result.coupon,refund:result.refund};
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

const guestRequest={op:'guest',githubToken:'staff',requestId:'a'.repeat(32)};
assert.ok(call({...guestRequest,githubToken:''}).error);
assert.ok(call({...guestRequest,requestId:''}).error);
const guest=call(guestRequest);
assert.ok(guest.guest && guest.secret && !guest.trip && !guest.cashback && !guest.billNo);
assert.equal(call(guestRequest).id,guest.id);
assert.notEqual(call({...guestRequest,requestId:'b'.repeat(32)}).id,guest.id);
const guestLink={id:guest.id,secret:guest.secret};
assert.ok(call({op:'open',id:guest.id}).error);
assert.equal(call({...guestLink,op:'open'}).secret,undefined);
for(const [index,type] of ['memory','maze','focus','tracking','target'].entries()){
  const round=call({...guestLink,op:'round',type,index,won:true});
  assert.equal(round.results.length,index+1);
  assert.ok(!round.coupon && !round.refund);
}
assert.ok(call({...guestLink,op:'spin'}).error);
assert.ok(call({...lookup,id:guest.id,op:'redeem'}).error);
assert.equal(call({...lookup,id:guest.id}).results.length,5);
now+=5*day;
service.deleteExpiredGames();
assert.equal(records.size,0);
console.log('PASS: guest issue, retry, private play, score, no rewards and cleanup');
