/* GitHub CSV storage. No repository token is shipped in source or CSV. */
(()=>{
'use strict';
const HEADERS=['record_type','id','bill_id','item_id','actor_id','actor_name','created_at','data_json'];
const USERS=['id','mobile','password_hash','password_salt','name','status','created_at','created_by'];
const enc=new TextEncoder(),dec=new TextDecoder(),copy=x=>JSON.parse(JSON.stringify(x));
function csvRead(source){const rows=[];let row=[],cell='',quoted=false;source=source.replace(/^\uFEFF/,'');for(let i=0;i<source.length;i++){const c=source[i];if(quoted){if(c==='"'&&source[i+1]==='"'){cell+='"';i++}else if(c==='"')quoted=false;else cell+=c}else if(c==='"')quoted=true;else if(c===','){row.push(cell);cell=''}else if(c==='\n'){row.push(cell.replace(/\r$/,''));if(row.some(Boolean))rows.push(row);row=[];cell=''}else cell+=c}if(quoted)throw Error('CSV incomplete hai; data replace nahi kiya gaya.');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}const headers=rows.shift()||[];return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])))}
function csvWrite(headers,rows){const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';return headers.join(',')+'\n'+rows.map(r=>headers.map(h=>quote(r[h])).join(',')).join('\n')+(rows.length?'\n':'')}
function base64(s){let raw='';for(const b of enc.encode(s))raw+=String.fromCharCode(b);return btoa(raw)}
function unbase64(s){return dec.decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
async function hash(password,salt){const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:120000,hash:'SHA-256'},key,256))}
function create(config,API){
 const repo=config.repository||'BRIJBHAN-SINGH234/call4all',branch=config.branch||'main',path=config.recordsPath||'data/billing-records.csv',root='https://api.github.com/repos/'+repo,SESSION='c4b_csv_credentials';
 const archiveUrl=config.archiveUrl||'';
 let offset=0,queue=Promise.resolve();
 async function archiveRequest(credential,payload){
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(archiveUrl))fail('Google Sheet billing archive configure karein.',503);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  let body;
  try{
   const response=await fetch(archiveUrl,{method:'POST',body:JSON.stringify({...payload,githubToken:credential}),
    credentials:'omit',signal:controller.signal});
   if(response.ok)body=await response.json();
  }catch{}finally{clearTimeout(timer)}
  if(!body?.ok)fail(body?.error||'Google Sheet billing history load nahi hui. Dobara try karein.',
   body?.code==='not_found'?404:503);
  return body;
 }
 async function archivedHistory(credential,q,yesterday){
  const filters=Object.fromEntries(['from','to','kind','creator','status','q'].map(name=>[name,q.get(name)||'']));
  if(!filters.to||filters.to>=yesterday)filters.to=dayFormat.format((cutoff(yesterday)-1)*1000);
  const rows=[];
  let offset=0;
  do{
   const result=await archiveRequest(credential,{action:'list',...filters,limit:100,offset});
   rows.push(...result.items);
   offset=result.next_offset;
  }while(offset!==null);
  return rows;
 }
 const now=()=>Math.floor(Date.now()/1000+offset),fail=(msg,status=400,code='invalid')=>{throw new API.APIError(msg,status,code)};
 const txt=(v,name,max=160,required=false)=>{if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(name+' sahi bharein.');return v.trim()};
 const num=(v,name,min=0,max=1e9)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail(name+' valid whole number hona chahiye.');return v};
 const credentials=()=>{try{return JSON.parse(localStorage.getItem(SESSION)||sessionStorage.getItem(SESSION))}catch{return null}};
 const access=()=>credentials()?.access||sessionStorage.getItem('c4b_csv_access')||localStorage.getItem('c4a_admin_token')||'';
 async function gh(url,token,options={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);let r;try{r=await fetch(url,{...options,signal:controller.signal,cache:'no-store',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}})}catch{fail('GitHub connection nahi hui. Draft safe hai; dobara sync karein.',0,'offline')}finally{clearTimeout(timer)}const date=Date.parse(r.headers.get('Date'));if(Number.isFinite(date))offset=(date-Date.now())/1000;if(!r.ok){let body={};try{body=await r.json()}catch{}const message=r.status===403||r.status===429?'GitHub access/rate limit: token permissions check karein ya thodi der baad retry karein.':r.status===401?'GitHub token invalid/expired hai. Dobara connect karein.':body.message||'GitHub save failed.';fail(message,r.status,'github')}return r}
 async function file(name,token){const r=await gh(root+'/contents/'+name+'?ref='+encodeURIComponent(branch),token,{headers:{Accept:'application/vnd.github.object+json'}});const body=await r.json();let content;if(body.encoding==='base64')content=unbase64(body.content);else content=await(await gh(root+'/git/blobs/'+encodeURIComponent(body.sha),token,{headers:{Accept:'application/vnd.github.raw+json'}})).text();return{sha:body.sha,rows:csvRead(content)}}
 async function put(name,rows,headers,sha,token){await gh(root+'/contents/'+name,token,{method:'PUT',body:JSON.stringify({branch,sha,message:'Update shared billing CSV [skip ci]',content:base64(csvWrite(headers,rows))})})}
 function pub(u){return{id:u.id,mobile:u.mobile,name:u.name,role:u.role||'staff',status:String(u.status).toLowerCase()}}
 function admin(actor){if(actor.role!=='admin')fail('Sirf admin yeh action kar sakta hai.',403,'forbidden')}
 async function verify(token){if(!token)fail('Is device par GitHub save access connect karein.',401,'auth');const [r,u]=await Promise.all([gh(root,token).then(r=>r.json()),gh('https://api.github.com/user',token).then(r=>r.json())]);if(!(r.permissions?.push||r.permissions?.admin||r.permissions?.maintain))fail('Is repository ka write access chahiye.',403,'forbidden');return{id:'github-'+u.id,mobile:'gh:'+u.login,name:u.login,role:'admin',status:'active'}}
 async function actor(token){const c=credentials();if(!c||c.token!==token||c.expires<=now())fail('Session expire ho gayi. Login karein.',401,'auth');c.expires=now()+31536000;localStorage.setItem(SESSION,JSON.stringify(c));if(c.user.role==='admin')return c.user;const users=await file('data/billing-users.csv',c.access),u=users.rows.find(u=>u.id===c.user.id&&u.status.toLowerCase()==='active');if(!u)fail('Billing user blocked/deleted hai.',401,'auth');return pub(u)}
 async function login(body,isAdmin){const token=body.github_token||body.csv_token||access();let user;if(isAdmin)user=await verify(token);else{if(!token)fail('Admin se is billing device par GitHub save access connect karwayein.',401,'auth');const users=await file('data/billing-users.csv',token),u=users.rows.find(u=>u.mobile.replace(/\D/g,'').slice(-10)===String(body.mobile).replace(/\D/g,'').slice(-10)&&u.status.toLowerCase()==='active');if(!u||await hash(String(body.password),u.password_salt)!==u.password_hash)fail('Mobile ya password galat hai, ya user blocked hai.',401,'auth');user=pub(u)}const s={token:API.uid(),user,expires_at:new Date((now()+31536000)*1000).toISOString()};localStorage.setItem(SESSION,JSON.stringify({...s,access:token,expires:now()+31536000}));return s}
 function decode(rows){const s={bill:[],inventory:[],movement:[],comment:[],audit:[],request:[]};for(const r of rows){if(!s[r.record_type])fail('Unknown CSV record type; save roka gaya.');try{const value=JSON.parse(r.data_json);if(!value||typeof value!=='object'||typeof value.id!=='string'||value.id!==r.id)throw Error();s[r.record_type].push(value)}catch{fail('Billing CSV record invalid hai. Admin se data check karwayein.')}}return s}
 function encode(s){return Object.entries(s).flatMap(([type,rows])=>rows.map(r=>({record_type:type,id:r.id,bill_id:r.bill_id||'',item_id:r.item_id||'',actor_id:r.actor_id||r.creator_id||'',actor_name:r.actor_name||r.creator_name||'',created_at:r.created_at||'',data_json:JSON.stringify(r)})))}
 const inv=r=>({...r,variants:[{key:'Single',price_cents:r.single_price,units:1},{key:'Packet',price_cents:r.packet_price,units:r.units_per_packet}]});
 function bill(s,id){const b=s.bill.find(b=>b.id===id);if(!b)fail('Bill nahi mila.',404);return{...copy(b),locked:b.status==='cancelled'||!!b.generated_at&&now()>=b.generated_at+3600,edit_until:b.generated_at?b.generated_at+3600:null,comments:s.comment.filter(c=>c.bill_id===id),audit:s.audit.filter(c=>c.bill_id===id)}}
 async function food(token){const f=await file('data/food-menu.csv',token);return f.rows.filter(r=>r.status.toLowerCase()==='active').map(r=>{const half=Math.round(Number(r.half_price||0)*100),full=Math.round(Number(r.full_price||0)*100);return{id:r.id,name:r.name,category:r.category,variants:[...(half?[{key:'Half',price_cents:half}]:[]),...(full?[{key:half?'Full':'Regular',price_cents:full}]:[])]}})}
 function clean(s,body,kind,foods,existing){if(!Array.isArray(body.lines||[])||(body.lines||[]).length>300)fail('Invalid bill items.');const seen=new Set(),lines=(body.lines||[]).map(l=>{const id=txt(l.item_id,'Item',100,true),variant=txt(l.variant,'Variant',30,true),qty=num(l.qty,'Quantity',1,1000000),key=id+'|'+variant;if(seen.has(key))fail('Duplicate bill item.');seen.add(key);const old=existing?.status==='generated'&&existing.lines.find(l=>l.item_id===id&&l.variant===variant);if(old)return{...old,qty};
  if(kind==='food'&&variant==='Custom'&&id.startsWith('custom-')){
    const name=txt(l.name,'Custom item name',120,true),price_cents=num(l.price_cents,'Custom item price',0,1000000);
    return{item_id:id,name,variant,qty,price_cents,units:0};
  }
  const item=(kind==='food'?foods:s.inventory.filter(i=>i.active).map(inv)).find(i=>i.id===id),v=item?.variants.find(v=>v.key===variant);if(!v)fail('Item / serving available nahi hai.');return{item_id:id,name:item.name,variant,qty,price_cents:v.price_cents,units:v.units||0}});const subtotal=lines.reduce((sum,l)=>sum+l.qty*l.price_cents,0);num(subtotal,'Bill subtotal',0,1e12);const discount=num(body.discount_cents||0,'Discount',0,subtotal),tax_bps=kind==='food'?(existing?.status==='generated'?num(existing.tax_bps||0,'Tax',0,10000):500):num(body.tax_bps||0,'Tax',0,10000),tax=Math.floor(((subtotal-discount)*tax_bps+5000)/10000);return{table:kind==='beverage'?'':txt(body.table||'','Table',50),kot_no:kind==='beverage'?'':txt(body.kot_no||'','KOT No.',50),customer:kind==='beverage'?'':txt(body.customer||'','Customer',120),phone:kind==='beverage'?'':txt(body.phone||'','Phone',30),lines,subtotal_cents:subtotal,discount_cents:discount,tax_bps,tax_cents:tax,total_cents:subtotal-discount+tax}}
 function audit(s,b,action,a){s.audit.push({id:API.uid(),bill_id:b.id,action,actor_id:a.id,actor_name:a.name,created_at:now()})}
 function move(s,item,delta,kind,a,note='',bill_id=null){if(!delta)return;if(item.stock+delta<0)fail(item.name+': sirf '+item.stock+' singles stock mein hain.',409,'stock');item.stock+=delta;item.version++;s.movement.push({id:API.uid(),item_id:item.id,item_name:item.name,delta,balance:item.stock,kind,bill_id,actor_id:a.id,actor_name:a.name,note,created_at:now(),units_per_packet:item.units_per_packet})}
 function adjustBillStock(s,beforeBill,before,after,actor,action){
  const counts=lines=>lines.reduce((units,line)=>units.set(line.item_id,(units.get(line.item_id)||0)+line.units*line.qty),new Map());
  const old=counts(before),next=counts(after);
  for(const id of new Set([...old.keys(),...next.keys()])){
   const item=s.inventory.find(i=>i.id===id);
   if(!item)fail('Inventory record missing.',409);
   move(s,item,(old.get(id)||0)-(next.get(id)||0),action,actor,'Bill '+beforeBill.bill_no,beforeBill.id);
  }
 }
 function cutoff(value,end=false){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('Date YYYY-MM-DD format mein chahiye.');const t=Date.parse(value+'T00:00:00+05:30')/1000;if(!Number.isFinite(t))fail('Invalid date.');return t+(end?86400:0)}
 function page(rows,q,defaultLimit=50){const offset=num(Number(q.get('offset')||0),'Offset'),limit=Math.min(100,num(Number(q.get('limit')||defaultLimit),'Limit',1));return{items:rows.slice(offset,offset+limit),total:rows.length,next_offset:offset+limit<rows.length?offset+limit:null}}
 async function saveUser(a,id,body,token){admin(a);for(let retry=0;retry<5;retry++){const f=await file('data/billing-users.csv',token),old=f.rows.find(u=>u.id===id);if(id&&!old)fail('User nahi mila.',404);const mobile=String(body.mobile||'').replace(/\D/g,'').slice(-10),name=txt(body.name,'Name',80,true),status=String(body.status||'active').toLowerCase();if(mobile.length!==10||!['active','blocked'].includes(status))fail('Mobile/status valid bharein.');if(f.rows.some(u=>u.id!==id&&u.mobile===mobile))fail('Mobile already registered hai.',409);let salt=old?.password_salt,passwordHash=old?.password_hash;if(body.password){txt(body.password,'Password',200,true);if(body.password.length<6)fail('Password kam se kam 6 characters ka ho.');salt=hex(crypto.getRandomValues(new Uint8Array(16)));passwordHash=await hash(body.password,salt)}else if(!old)fail('Password required hai.');const user={id:id||API.uid(),mobile,password_salt:salt,password_hash:passwordHash,name,status:status==='active'?'Active':'Blocked',created_at:old?.created_at||new Date(now()*1000).toISOString(),created_by:old?.created_by||a.name};try{await put('data/billing-users.csv',old?f.rows.map(u=>u.id===id?user:u):[...f.rows,user],USERS,f.sha,token);return pub(user)}catch(e){if(e.status!==409||retry===4)throw e}}}
 function removeDrafts(s,ids){
  s.bill=s.bill.filter(b=>!ids.has(b.id));
  s.comment=s.comment.filter(c=>!ids.has(c.bill_id));
  s.audit=s.audit.filter(a=>!ids.has(a.bill_id));
  s.request=s.request.filter(r=>!ids.has(r.response?.id));
 }
 const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
 function expiredDraft(b){
  return b.status==='draft'&&b.created_at<cutoff(dayFormat.format(now()*1000));
 }
 async function request(route,{token='',method='GET',data={},key='',raw=false}={}){
  if(route==='/health')return{ok:true,service:'call4all-billing',storage:'github-csv',server_now:now()};
  if(route==='/login'||route==='/admin/login')return login(data,route==='/admin/login');
  const url=new URL(route,'https://billing.local'),p=url.pathname,q=url.searchParams;
  const credential=access(),authorization=actor(token);
  if(p==='/game' && method==='POST'){await authorization;return archiveRequest(credential,{...data,action:'game'})}
  if(p==='/me')return{user:await authorization,server_now:now()};
  if(p==='/admin/users'||p.startsWith('/admin/users/')){const a=await authorization;admin(a);if(method==='GET')return{items:(await file('data/billing-users.csv',credential)).rows.map(pub)};return saveUser(a,p.split('/')[3],data,credential)}
  const needsFood=p==='/menu'||(method!=='GET'&&data.kind!=='beverage'&&data.lines?.length&&(p==='/bills'||/^\/bills\/[^/]+(?:\/generate)?$/.test(p)));
  const [a,foods,firstFile]=await Promise.all([
   authorization,needsFood?food(credential):[],credential?file(path,credential):null
  ]);
  const mutation=method!=='GET';if(mutation&&!key)fail('Request identity required hai.');
  const signature=JSON.stringify({route,method,data});
  for(let retry=0;retry<6;retry++){
   const f=retry===0?firstFile:await file(path,credential),s=decode(f.rows);let result;
   if(mutation){let previous=s.request.find(r=>r.actor_id===a.id&&r.id===key);if(previous){if(previous.archived)previous=(await archiveRequest(credential,{action:'request',id:key,actorId:a.id})).request;if(previous.signature!==signature)fail('Request key alag data ke saath reuse nahi kar sakte.',409);return{...previous.response,server_now:now()}}}
   if(p==='/bills/expire-drafts'&&method==='POST'){
    const ids=new Set(s.bill.filter(expiredDraft).map(b=>b.id));
    if(!ids.size)return{deleted:0,server_now:now()};
    removeDrafts(s,ids);
    result={deleted:ids.size};
   }
   else if(p==='/menu')result={food:foods,beverage:s.inventory.filter(i=>i.active).map(inv)};
   else if(p==='/stock'){const date=q.get('as_of'),t=date?cutoff(date,true):null;result={items:s.inventory.map(i=>({...inv(i),as_of_stock:t?s.movement.filter(m=>m.item_id===i.id&&m.created_at<t).reduce((sum,m)=>sum+m.delta,0):i.stock})),as_of:date,timezone:'Asia/Kolkata'}}
   else if(p==='/stock/ledger')result=page(s.movement.filter(m=>!q.get('item')||m.item_id===q.get('item')).slice().reverse(),q,100);
   else if(p==='/bills'&&method==='GET'){
    const search=(q.get('q')||'').toLowerCase(),from=q.get('from')?cutoff(q.get('from')):0,to=q.get('to')?cutoff(q.get('to'),true):Infinity;
    const status=q.get('status'),dateField=['generated','cancelled','issued'].includes(status)?'generated_at':'created_at';
    const rows=s.bill.filter(b=>!expiredDraft(b)&&(!q.get('kind')||b.kind===q.get('kind'))&&
     (!status||(status==='issued'?['generated','cancelled'].includes(b.status):b.status===status))&&
     (!q.get('creator')||b.creator_id===q.get('creator'))&&b[dateField]>=from&&b[dateField]<to&&
     (!search||[b.bill_no,b.table,b.kot_no,b.customer,b.creator_name].some(v=>String(v||'').toLowerCase().includes(search)))).reverse();
    const yesterday=dayFormat.format((now()-86400)*1000);
    const includeArchive=archiveUrl&&['generated','cancelled','issued'].includes(status)&&from<cutoff(yesterday);
    const liveIds=new Set(s.bill.map(b=>b.id));
    const archived=includeArchive?(await archivedHistory(credential,q,yesterday)).filter(b=>!liveIds.has(b.id)):[];
    const merged=archived.length?[...rows,...archived].sort((a,b)=>
     (b.generated_at||b.created_at)-(a.generated_at||a.created_at)||String(b.id).localeCompare(String(a.id))):rows;
    result=page(merged,q);
    result.items=result.items.map(b=>b.archived?b:bill(s,b.id));
    result.collection_cents=merged.reduce((sum,b)=>sum+(b.status==='generated'?Number(b.total_cents||0):0),0);
   }
   else if(p==='/bills'&&method==='POST'){if(!['food','beverage'].includes(data.kind))fail('Bill type choose karein.');const id=API.uid(),t=now(),seq=Math.max(s.bill.reduce((max,b)=>Math.max(max,b.seq||0),0),s.request.reduce((max,r)=>Math.max(max,r.seq||r.response?.seq||0),0))+1,b={id,seq,bill_no:(data.kind==='food'?'C4F':'C4B')+'-'+new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t*1000)).replace(/\D/g,'')+'-'+String(seq).padStart(6,'0'),kind:data.kind,status:'draft',...clean(s,data,data.kind,foods),created_at:t,updated_at:t,generated_at:null,creator_id:a.id,creator_name:a.name,updater_id:a.id,updater_name:a.name,version:1};if(data.generate===true){
    if(!b.lines.length)fail('Pehle items add karein.');if(b.kind==='food'&&!b.kot_no)fail('KOT No. zaroori hai.');
    if(b.kind==='beverage')adjustBillStock(s,b,[],b.lines,a,'bill_sale');
    b.status='generated';b.generated_at=t;
   }
   s.bill.push(b);audit(s,b,b.status==='generated'?'generated':'draft_created',a);result=bill(s,id)}
   else if(/^\/bills\/[^/]+(?:\/(?:generate|comments|discard|cancel))?$/.test(p)){
    const [, ,id,action]=p.split('/'),b=s.bill.find(b=>b.id===id);
    if(!b&&!action&&method==='GET'&&archiveUrl){
     const archived=await archiveRequest(credential,{action:'detail',id});
     return {...archived.bill,server_now:now()};
    }
    if(!b||expiredDraft(b))fail('Bill nahi mila.',404);
    if(method==='GET'&&!action)result=bill(s,id);
    else if(action==='discard'&&method==='POST'){
     if(b.status!=='draft')fail('Sirf pending bill delete kar sakte hain.',409,'conflict');
     if(data.version!==b.version)fail('Bill update ho chuka hai. Latest bill load karke dobara delete karein.',409,'conflict');
     removeDrafts(s,new Set([id]));
     result={deleted:true,seq:b.seq};
    }
    else if(action==='cancel'&&method==='POST'){
     if(b.status!=='cancelled'){
      if(b.status!=='generated'||data.version!==b.version)fail('Latest generated bill load karke dobara cancel karein.',409,'conflict');
      if(b.kind==='beverage')adjustBillStock(s,b,b.lines,[],a,'bill_cancel');
      Object.assign(b,{status:'cancelled',updated_at:now(),updater_id:a.id,updater_name:a.name,version:b.version+1});
      audit(s,b,'cancelled',a);
     }
     result=bill(s,id);
    }
    else if(action==='comments'&&method==='POST'){s.comment.push({id:API.uid(),bill_id:id,body:txt(data.body,'Comment',2000,true),actor_id:a.id,actor_name:a.name,created_at:now()});result=bill(s,id)}
    else if((method==='PUT'&&!action)||(method==='POST'&&action==='generate')){
     const generate=action==='generate';if(generate&&b.status==='generated')result=bill(s,id);else{
      if(b.status==='cancelled')fail('Cancelled bill edit nahi ho sakta.',423,'locked');
      if(bill(s,id).locked)fail('1 ghanta poora. Ab sirf comments add kar sakte hain.',423,'locked');if(data.version!==b.version)fail('Bill kisi aur ne update kiya hai. Latest bill load karein.',409,'conflict');if(data.kind&&data.kind!==b.kind)fail('Bill type change nahi kar sakte.');const cleanData=clean(s,data,b.kind,foods,b);if(generate&&!cleanData.lines.length)fail('Pehle items add karein.');if(generate&&b.kind==='food'&&!cleanData.kot_no)fail('KOT No. zaroori hai.');if(b.kind==='beverage'&&(generate||b.status==='generated'))adjustBillStock(s,b,b.status==='generated'?b.lines:[],cleanData.lines,a,b.status==='generated'?'bill_edit':'bill_sale');Object.assign(b,cleanData,{status:generate?'generated':b.status,generated_at:generate?now():b.generated_at,updated_at:now(),updater_id:a.id,updater_name:a.name,version:b.version+1});audit(s,b,generate?'generated':b.status==='generated'?'bill_edited':'draft_saved',a);result=bill(s,id)}
    }else fail('Method not supported.',405)
   }
   else if(p==='/inventory'||p.startsWith('/inventory/')){admin(a);const id=p.split('/')[2],restock=p.endsWith('/restock'),old=s.inventory.find(i=>i.id===id);if(id&&!old)fail('Item nahi mila.',404);
    if(restock&&method==='POST'){if(data.units_per_packet!==undefined&&data.units_per_packet!==old.units_per_packet)fail('Packet size change ho gaya. Refresh karein.',409,'conflict');const units=num(data.packets||0,'Packets',0,1000000)*old.units_per_packet+num(data.singles||0,'Singles',0,1000000);if(!units)fail('Stock quantity bharein.');move(s,old,units,'restock',a,txt(data.note||'','Note',500));result=inv(old)}
    else if((!id&&method==='POST')||(id&&method==='PUT')){if(old&&old.version!==data.version)fail('Item update ho chuka hai. Refresh karein.',409,'conflict');if(typeof data.active!=='boolean')fail('Invalid status.');const item={id:id||API.uid(),name:txt(data.name,'Name',120,true),category:txt(data.category,'Category',80,true),units_per_packet:num(data.units_per_packet,'Packet size',1,1000000),packet_price:num(data.packet_price,'Packet price'),single_price:num(data.single_price,'Single price'),active:data.active,stock:old?.stock||0,version:(old?.version||0)+1};if(old)Object.assign(old,item);else{s.inventory.push(item);move(s,item,num(data.opening_packets||0,'Opening packets',0,1000000)*item.units_per_packet+num(data.opening_singles||0,'Opening singles',0,1000000),'opening',a,'Opening stock')}result=inv(old||item)}else fail('Method not supported.',405)
   }
   else if(p==='/export/bills'||p==='/export/stock-ledger'){admin(a);const rows=p.endsWith('/bills')?s.bill.map(b=>({...b,lines:JSON.stringify(b.lines),comments:JSON.stringify(s.comment.filter(c=>c.bill_id===b.id))})):s.movement;const headers=rows.length?Object.keys(rows[0]):['id'];const safeRows=rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='string'&&/^[=+\-@\t\r]/.test(v)?"'"+v:v])));return csvWrite(headers,safeRows)}
   else fail('Endpoint nahi mila.',404);
   if(!mutation)return{...copy(result),server_now:now()};
   s.request.push({id:key,actor_id:a.id,signature,response:copy(result),created_at:now()});
   // Bill, stock and ledger share one conditional file write: all succeed or none do.
   try{await put(path,encode(s),HEADERS,f.sha,credential);return{...copy(result),server_now:now()}}catch(e){if(e.status!==409||retry===5)throw e;await new Promise(r=>setTimeout(r,100+Math.random()*250))}
  }
 }
 return{request:(route,options={})=>{const work=()=>request(route,options);if(!options.method||options.method==='GET')return work();const result=queue.then(work,work);queue=result.catch(()=>{});return result},now:()=>now()*1000};
}
window.BillingCSV={create,csvRead,csvWrite};
})();
