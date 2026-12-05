const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {createServer}=require('node:http');const {readFile,mkdir}=require('node:fs/promises');
const {resolve,extname}=require('node:path');const assert=require('node:assert/strict');
const root=resolve(process.argv[2]||'www'), out=resolve(process.argv[3]||'petal-save-release/check');
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.webp':'image/webp','.ttf':'font/ttf'};
const server=createServer(async(q,r)=>{try{const path=new URL(q.url,'http://127.0.0.1').pathname,file=resolve(root,'.'+(path==='/'?'/index.html':path));if(!file.startsWith(root+'/'))throw Error('bad');const b=await readFile(file);r.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});r.end(b)}catch{r.writeHead(404);r.end()}});
const log=(period,flow,startDate,endDate,note='',symptoms=[],moods=[])=>({period,flow,startDate,endDate,note,symptoms,moods});
const original={
 logs:{
  '2026-11-24':log(true,'มาก','2026-11-24','2026-11-29','อาการตัวอย่าง',['ปวดท้อง']),
  '2026-11-25':log(false,'','','','บันทึกตัวอย่าง',['สิว'],['ปกติ']),
  '2026-12-04':log(true,'','2026-12-04','','โน้ตวันที่แก้ไข',['ปวดหัว'],['เครียด']),
 }, settings:{cycleLength:28,periodLength:5,reminderDays:0,reminderTime:'09:00',hideDetails:true}
};
async function main(){
 await mkdir(out,{recursive:true});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 for(const [width,height] of [[393,935],[320,761]]){
  const c=await b.newContext({viewport:{width,height},deviceScaleFactor:1.5,isMobile:true,hasTouch:true,timezoneId:'Asia/Hong_Kong',serviceWorkers:'block'}),p=await c.newPage();p.setDefaultTimeout(5000);
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  const $=s=>p.locator(s), tap=s=>$(s).tap(),nav=s=>tap('[data-view="'+s+'View"]'),cell=k=>'[data-date="'+k+'"]',button=(group,yn)=>'[data-period-choice="'+group+'"][data-answer="'+yn+'"]',storage=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('cycle-buddy-data')));
  const hasActual=k=>$(cell(k)).evaluate(e=>e.classList.contains('actual'));
  const checkChoice=async(g,yn)=>assert.equal(await $(button(g,yn)).getAttribute('aria-pressed'),'true');
  const url='http://127.0.0.1:'+server.address().port;await p.clock.setFixedTime(new Date('2026-12-05T02:00:00Z'));await p.goto(url);
  await p.evaluate(d=>localStorage.setItem('cycle-buddy-data',JSON.stringify(d)),original);await p.reload({waitUntil:'networkidle'});
  await nav('calendar');assert(await hasActual('2026-12-04'));await p.screenshot({path:out+'/'+width+'-calendar-before.png'});await tap(cell('2026-12-04'));await checkChoice('start','yes');await tap(button('start','no'));
  await checkChoice('start','no');
  if(process.env.REPRO){await tap('#periodDone');assert.equal(await hasActual('2026-12-04'),false,'v113 re-creates cleared start from stale date input');await c.close();continue}
  assert.equal(await $('#startDate').inputValue(),'');
  assert.equal((await storage()).logs['2026-12-04'].startDate,'2026-12-04','unconfirmed change must not write');
  await tap('#periodDialog .close');await tap(cell('2026-12-04'));await checkChoice('start','yes');
  await tap(button('start','no'));await p.screenshot({path:out+'/'+width+'-before-save.png'}); await tap('#periodDone');
  assert.equal(await hasActual('2026-12-04'),false);
  let d=await storage();assert.equal(d.logs['2026-12-04'].startDate,'');assert.equal(d.logs['2026-12-04'].period,false);assert.equal(d.logs['2026-12-04'].note,original.logs['2026-12-04'].note);assert.deepEqual(d.logs['2026-12-04'].symptoms,original.logs['2026-12-04'].symptoms);assert.deepEqual(d.logs['2026-11-24'],original.logs['2026-11-24']);
  await p.reload({waitUntil:'networkidle'});await nav('calendar');assert.equal(await hasActual('2026-12-04'),false);await p.screenshot({path:out+'/'+width+'-after-reopen.png'});await tap(cell('2026-12-04'));await checkChoice('start','no');await tap('#periodDialog .close');
  // In a real ongoing period, changing an end to no must also survive save/reopen.
  await tap('#prevMonth');await tap(cell('2026-11-29'));await checkChoice('end','yes');await tap(button('end','no'));await tap('#periodDone');assert.equal((await storage()).logs['2026-11-24'].endDate,'');
  // Explicit dates/yes still work; choosing an end in an active period must not mark it as a new start.
  await tap(cell('2026-11-28'));await tap(button('end','yes'));await tap('#periodDone');
  assert.equal((await storage()).logs['2026-11-24'].endDate,'2026-11-28');
  assert.equal((await storage()).logs['2026-11-28']?.startDate=== '2026-11-28',false);
  await tap('#nextMonth');await tap(cell('2026-12-23'));await tap(button('start','yes'));await tap('#periodDone');assert(await hasActual('2026-12-23'));
  await p.reload({waitUntil:'networkidle'});await nav('calendar');assert(await hasActual('2026-12-23'));
  // A storage denial leaves the dialog open and the in-memory data unchanged.
  await tap(cell('2026-12-23'));await tap(button('start','no'));
  await p.evaluate(()=>{const native=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='cycle-buddy-data')throw new DOMException('test quota','QuotaExceededError');return native.call(this,key,value)}});
  await tap('#periodDone');assert.equal(await $('#periodDialog').evaluate(el=>el.open),true);assert.equal((await storage()).logs['2026-12-23'].startDate,'2026-12-23');assert.deepEqual(errs,[]);
  console.log('PASS',width,'Yes→No→Save→reopen, marker off, notes intact, draft cancel, end yes/no, actual start still works, storage error no false success');await c.close();
 }
 }finally{await b.close();server.close()}
}
main().catch(e=>{console.error(e);process.exit(1)});
