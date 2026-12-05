/* Run with Playwright and a Chromium executable on PATH (or CHROMIUM_BIN). */
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const { createServer }=require('node:http');
const { readFile,mkdir }=require('node:fs/promises');
const { resolve,extname }=require('node:path');
const assert=require('node:assert/strict');
const web=resolve(process.argv[2]||'www'), out=resolve(process.argv[3]||'/tmp/petal-v114-notes');
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf'};
const server=createServer(async(q,r)=>{try{
 const pathname=new URL(q.url,'http://localhost').pathname;
 const file=resolve(web,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(web+'/'))throw Error('invalid path');
 const b=pathname==='/local-notifications.bundle.js'?Buffer.alloc(0):await readFile(file);
 r.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});r.end(b);
}catch{r.writeHead(404);r.end()}});
const mk=(date,endDate,note='',flow='มาก')=>({note,symptoms:[],moods:[],period:true,flow,startDate:date,endDate});
const long='ทดสอบข้อความภาษาไทยแบบยาว '.repeat(10);
const otherCards={logs:{
 '2026-05-16':mk('2026-05-16','2026-05-20'),
 '2026-08-06':mk('2026-08-06','2026-08-10'),
 '2026-09-03':mk('2026-09-03','2026-09-07'),
 '2026-10-01':mk('2026-10-01','2026-10-05'),
 '2026-10-30':mk('2026-10-30','2026-11-05'),
 '2026-11-24':mk('2026-11-24','2026-11-28','ปวดท้องเล็กน้อย','กะปริบกะปรอย'),
 '2026-11-25':{note:long,symptoms:[],moods:[]},
},settings:{cycleLength:28,periodLength:5,reminderDays:1}};
const xiaomi={logs:{
 '2026-11-24':mk('2026-11-24','2026-11-29','ปวดท้อง','มาก'),
 '2026-11-25':{note:'',symptoms:['สิว'],moods:['ปกติ']},
},settings:{cycleLength:28,periodLength:5,reminderDays:1}};
const short=process.env.NOTES_XIAOMI_CASE==='1';
const fixture=short?xiaomi:otherCards;
async function run(){
 await mkdir(out,{recursive:true});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 for(const [width,height,scale] of [[393,935,1],[320,761,1],[393,935,1.5],[320,761,1.5]]){
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,timezoneId:'Asia/Hong_Kong',serviceWorkers:'block'});
  const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-05T02:00:00Z'));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(seed=>localStorage.setItem('cycle-buddy-data',JSON.stringify(seed)),fixture);
  await page.reload({waitUntil:'networkidle'});
  const nav=async name=>page.locator('button[data-view='+name+'View]').tap();
  await page.addStyleTag({content:'html{font-size:'+(scale*100)+'%;-webkit-text-size-adjust:'+(scale*100)+'%;text-size-adjust:'+(scale*100)+'%}'});
  await page.evaluate('document.fonts.ready');
  assert.equal(await page.evaluate(()=>[...document.body.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())),false,'no stray first-render raw text');
  assert(Math.abs(await page.locator('.app-shell').evaluate(n=>n.getBoundingClientRect().top))<1.1,'master top aligned on the representative phone ratios');
  assert.equal(await page.evaluate(()=>document.fonts.check('700 12px PetalThai','ธันวาคม')),true);
  assert.equal(await page.locator('#petalDateNumber svg').count(),2);
  const today=await page.evaluate(()=>{
   const d=document.querySelector('#petalDateNumber').getBoundingClientRect();
   const digits=[...document.querySelectorAll('#petalDateNumber svg')].map(s=>{
    const box=s.getBBox(),matrix=s.getScreenCTM();
    const point=new DOMPoint(box.x+box.width/2,box.y+box.height/2).matrixTransform(matrix);
    const p=s.parentElement.getBoundingClientRect();
    return [Math.abs(point.x-p.x-p.width/2),Math.abs(point.y-p.y-p.height/2)];
   });
   const flow=getComputedStyle(document.querySelector('.flow-choice[data-flow="ปานกลาง"]'),'::after');
   return {digits,padded:d.width>0,nowrap:flow.whiteSpace,middle:flow.content};
  });
  assert(today.digits.every(row=>row.every(v=>v<0.1)),JSON.stringify(today));
  assert.equal(today.nowrap,'nowrap');
  const checkAnchors=async(expected)=>{
   const observed=await page.evaluate((anchors)=>{
    const a=document.querySelector('.app-shell').getBoundingClientRect();
    const mid=r=>[(r.left+r.width/2-a.left)*100/a.width,(r.top+r.height/2-a.top)*100/a.height];
    return anchors.map(([selector])=>mid(document.querySelector(selector).getBoundingClientRect()));
   },expected);
   for(const [i,[selector,x,y]] of expected.entries()){
    assert(Math.abs(observed[i][0]-x)<.65&&Math.abs(observed[i][1]-y)<.65,JSON.stringify({selector,x,y,actual:observed[i]}));
   }
  };
  await checkAnchors([['#cycleDay',74.50,28.80],['#prediction',74.50,37.08],['#petalStartDate',27.35,61.96],['#petalEndDate',72.79,61.96]]);
  await page.screenshot({path:out+'/'+width+'-'+scale+'-today.png'});
  await nav('calendar');
  const centers=()=>page.evaluate(()=>[...document.querySelectorAll('#calendarGrid .calendar-day')].map(day=>{
   const r=day.getBoundingClientRect(),s=day.querySelector('svg'),b=s.getBBox(),m=s.getScreenCTM();
   const a=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(m);
   const marker=getComputedStyle(day,'::before');
   return {x:Math.abs(a.x-r.x-r.width/2),y:Math.abs(a.y-r.y-r.height/2),marker:parseFloat(marker.left),top:parseFloat(marker.top),w:r.width,h:r.height,state:marker.content==='""'};
  }));
  const check=async()=>{
   const boxes=await centers();
   assert(boxes.every(b=>b.x<.1&&b.y<.1),JSON.stringify(boxes));
   for(const b of boxes.filter(v=>v.state)){assert(Math.abs(b.marker-b.w/2)<.1);assert(Math.abs(b.top-b.h/2)<.1)}
   return boxes.length;
  };
  assert.equal(await check(),31);
  await checkAnchors([['#monthLabel',26.85,24.86],['#petalCalendarRound',74.55,25.32]]);
  await page.screenshot({path:out+'/'+width+'-'+scale+'-calendar.png'});
  for(let i=0;i<8;i++)await page.locator('#prevMonth').tap();
  assert.equal(await page.locator('#calendarGrid').evaluate(n=>n.style.getPropertyValue('--petal-calendar-rows')),'5');
  await page.locator('#prevMonth').tap(); await page.locator('#prevMonth').tap();
  assert.equal(await page.locator('#calendarGrid').evaluate(n=>n.style.getPropertyValue('--petal-calendar-rows')),'4');
  assert.equal(await check(),28);
  const weekCounts=new Set(['4']);
  for(let i=0;i<22;i++){await page.locator('#nextMonth').tap();await check();weekCounts.add(await page.locator('#calendarGrid').evaluate(n=>n.style.getPropertyValue('--petal-calendar-rows')))}
  assert.deepEqual([...weekCounts].sort(),['4','5','6']);
  await nav('notes');
  await page.locator('.pb-history-row').first().waitFor();
  assert.equal(await page.locator('[data-daily-edit="2026-11-25"]').count(),1);
  const blue=page.locator('.pb-history-row:nth-child(2)');
  assert.match(await blue.evaluate(e=>getComputedStyle(e).backgroundImage),/note-1[.]webp/);
  if(short){
   assert.equal(await page.locator('.pb-history-row').count(),2);
   assert.match(await blue.innerText(),/25 พ[.]ย[.] 2569/);
   assert.match(await blue.innerText(),/สิว · ปกติ/);
   assert(await blue.locator('.pb-history-note-text').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))>=width*.0335);
  }
  await page.screenshot({path:out+'/'+width+'-'+scale+'-notes.png'});
  const bounds=await page.locator('.pb-history-row').evaluateAll(cards=>cards.map(row=>{
   const r=row.getBoundingClientRect(),t=row.querySelector('.pb-history-dates'),b=t.getBoundingClientRect();
   const last=t.children[t.children.length-1].getBoundingClientRect();
   const first=t.children[0].getBoundingClientRect();
   const delta=Math.abs((b.top+b.bottom-first.top-last.bottom)/2);
   return {height:b.height,contentBottom:last.bottom-r.top,safeBottom:r.height*.89,overWidth:t.scrollWidth-t.clientWidth,delta};
  }));
  assert(bounds.every(b=>b.contentBottom<=b.safeBottom+1&&b.overWidth<=1&&b.delta<=.25),JSON.stringify(bounds));
  await page.locator('[data-daily-edit="2026-11-25"]').tap();assert.equal(await page.locator('#noteText').inputValue(),short?'':long);
  await page.locator('#dailyDialog .close').tap();
  await nav('stats');
  assert(await page.locator(short?'#cycleChart .pb-chart-empty':'#cycleChart svg').isVisible());
  await checkAnchors([['.stat-card:first-child',28.60,34.895],['.stat-card:nth-child(2)',74.25,34.895],['#cycleChart',50.23,63.225]]);
  await page.screenshot({path:out+'/'+width+'-'+scale+'-stats.png'});
  assert.deepEqual(errors,[]);
  console.log('PASS',width,height,'root text',scale,'digit ink/button/flower alignment, fonts, Thai fit, full note, chart, calendar months');
  await ctx.close();
 }
 }finally{await browser.close();server.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1});
