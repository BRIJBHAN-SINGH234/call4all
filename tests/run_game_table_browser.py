"""Exercise billing, a private game, and result lookup with local, fake services."""
import shutil
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from chrome_driver import browser_test

ROOT = Path(__file__).resolve().parents[1]
MOCK = """
const data=new Map(), store={getProperties:()=>Object.fromEntries(data),
  getProperty:k=>data.get(k),setProperty:(k,v)=>data.set(k,v),deleteProperty:k=>data.delete(k)};
const PropertiesService={getScriptProperties:()=>store}, Utilities={getUuid:()=>crypto.randomUUID()};
const ScriptApp={getProjectTriggers:()=>[{getHandlerFunction:()=> 'deleteExpiredGames'}]};
const LockService={getScriptLock:()=>({waitLock(){},releaseLock(){}})};
billingArchiveAuthorized_=token=>token==='test-only-token';
gameBill_=(_,id)=>GithubFixture.records().find(x=>x.type==='bill'&&x.id===id);
const original=GithubFixture.fetch;
const endpoint='https://script.google.com/macros/s/mock/exec';
GithubFixture.fetch=async (url,opts)=>{
  if(url===endpoint)return Response.json(gameRequest_(JSON.parse(opts.body)));
  const result=await original(url,opts);
  if(url==='data/billing-config.json')return Response.json({...await result.json(),archiveUrl:endpoint});
  return result;
};
"""
TEST = """
const promo=await frame('offer','food-offer.html');
promo.style.width='360px';
const doc=promo.contentDocument;
assert(doc.documentElement.scrollWidth<=360,'mobile offer width');
const amount=doc.querySelector('#paidBill');
for(const [paid,rate,refund,cost,trip] of [[700,100,'₹699','₹1',true],[500,40,'₹200','₹300',false],[699.99,20,'₹140','₹559.99',false]]){
  amount.value=paid;
  doc.querySelector('input[value="'+rate+'"][name=spin]').click();
  amount.dispatchEvent(new Event('input',{bubbles:true}));
  assert(doc.querySelector('#refund').textContent===refund && doc.querySelector('#cost').textContent===cost,'cashback '+paid);
  assert(doc.querySelector('#eligibility').textContent.includes('included')===trip,'trip '+paid);
}
await GithubFixture.setup();
const a=(await frame('alice')).contentWindow, el=id=>a.document.getElementById(id);
await login(a,'9000000001','password-a');
assert(el('gameAction').hidden,'draft');
a.frameElement.style.width='360px';
assert(el('guestGame').offsetWidth,'guest action visible');
const before=GithubFixture.records().length;
el('guestGame').click();
assert(el('gamePayment').hidden && el('createGuest').offsetWidth,'no payment prompt');
el('createGuest').click();
await wait(()=>!el('gameDetails').hidden,'guest issue');
const guestUrl=new URL(el('gameLink').value);
assert(el('gameResult').textContent.includes('Score only') && el('redeemGame').hidden,'no guest reward');
assert(GithubFixture.records().length===before,'no billing records');
el('gameDialog').close();
const guest=(await frame('guest','restaurant-quiz.html'+guestUrl.hash)).contentWindow;
await wait(()=>guest.document.getElementById('startButton').textContent.includes('Start challenge'),'guest link verified');
assert(guest.document.getElementById('gameTerms').textContent.includes('No cashback'),'guest terms');
a.document.querySelector('[data-id="f1"][data-variant="Full"]').click();
el('generateBill').click();
await wait(()=>!el('gameAction').hidden,'saved bill');
assert(el('gameAction').offsetWidth && !el('gameAction').disabled,'paid button visible on mobile');
el('gameAction').click();
assert(el('generateGame').disabled,'payment required');
el('gamePaid').click();el('generateGame').click();
await wait(()=>!el('gameDetails').hidden || el('gameStatus').textContent.includes('required'),'game issue');
const url=new URL(el('gameLink').value),id=new URLSearchParams(url.hash.slice(1)).get('id');
assert(id && !url.search && !url.href.includes('test-only'),'private link');
el('gameDialog').close();
const player=(await frame('play','restaurant-quiz.html'+url.hash)).contentWindow;
const g=id=>player.document.getElementById(id);
await wait(()=>g('startButton').textContent.includes('Start challenge'),'link verified');
g('startButton').click();
for(let i=0;i<5;i++){
  player.testWinRound();
  if(i<4){
    await wait(()=>g('roundLabel').textContent.includes('Game '+(i+1)+' / 5 complete') && g('playArea')?.querySelector('button')?.textContent.includes('shuru'),'end round '+i);
    g('playArea').querySelector('button').click();
  }
}
await wait(()=>g('resultOffer')?.querySelector('button'),'result');
g('resultOffer').querySelector('button').click();
g('spinButton').click();
await wait(()=>g('reward').textContent.includes('cashback on'),'coupon');
el('findGame').click();el('gameSearch').value=id;el('lookupGame').click();
await wait(()=>el('gameResult').textContent.includes('% spin'),'admin lookup');
assert(el('gameResult').textContent.includes('Rounds 5/5'),'round count');
a.confirm=()=>true;el('redeemGame').click();
await wait(()=>el('gameResult').textContent.includes('Refunded'),'redeem');
document.body.dataset.tests='PASS: guest link, no billing records, mobile paid button, mobile calculator, payment gate, link, five simulated wins, spin, lookup, refund status';
}catch(e){document.body.dataset.tests='FAIL: '+e.message+' '+e.stack}
})();</script>
"""

class Fixture(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        if self.path=='/__game':
            source=(ROOT/'tests/billing-workspace-ui.html').read_text().split('try{\nconst af=')[0]
            source=source.replace("f.elements.password.value=password;", "f.elements.password.value=password;f.elements.csv_token.value='test-only-token';")
            backend=(ROOT/'scripts/billing-sheet-reader.gs').read_text()
            source=source.replace('<body><script>', '<body><script src="/assets/js/billing-csv.js"></script><script src="/tests/billing-csv-fixture.js"></script><script>'+backend+MOCK+'</script><script>')+'try{'+TEST
        elif self.path in ['/billing-workspace.html','/restaurant-quiz.html']:
            source=(ROOT/self.path[1:]).read_text().replace('<head>',"""<head><script>
            window.fetch=(...args)=>parent.GithubFixture.fetch(...args);

            </script>""")
            if self.path=='/restaurant-quiz.html':
                source=source.replace('  checkLink();','  window.testWinRound=finish; checkLink();')
        elif self.path=='/food-offer.html':
            source=(ROOT/'food-offer.html').read_text().replace('<script src=', '<script type="text/plain" src=')
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(source.encode())

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),lambda *a,**kw:Fixture(*a,directory=str(ROOT),**kw)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with tempfile.TemporaryDirectory() as temp:
            message,_=browser_test(shutil.which('google-chrome') or shutil.which('chromium'),temp,
                                   f'http://127.0.0.1:{server.server_port}/__game',timeout=32)
            print(message)
            server.shutdown()
            if not message.startswith('PASS:'):
                raise SystemExit(1)
