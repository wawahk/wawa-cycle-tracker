const $=selector=>document.querySelector(selector);
const $$=selector=>[...document.querySelectorAll(selector)];
const DATA_KEY='cycle-buddy-data';
const BACKUP_KEY='cycle-buddy-data-backup';
const RECOVERY_KEY='cycle-buddy-data-recovery';
const DEFAULTS={cycleLength:28,periodLength:5,reminderDays:1,reminderTime:'09:00',hideDetails:false};
const SYMPTOMS=['ปวดท้อง','ปวดหัว','อ่อนเพลีย','สิว','นอนหลับ'];
const MOODS=['ดีมาก','ดี','ปกติ','เครียด','เศร้า'];
const FLOW_LEVELS=[['กะปริบกะปรอย',1],['น้อย',2],['ปานกลาง',3],['มาก',4]];
const noonNow=()=>{const d=new Date();d.setHours(12,0,0,0);return d};
const today=noonNow();
const dayKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fromKey=key=>{const [y,m,d]=String(key).split('-').map(Number);return new Date(y,m-1,d,12)};
const addDays=(key,n)=>{const d=fromKey(key);d.setDate(d.getDate()+n);return dayKey(d)};
const daysBetween=(a,b)=>Math.round((fromKey(b)-fromKey(a))/86400000);
const formatDate=(key,options={day:'numeric',month:'short',year:'numeric'})=>new Intl.DateTimeFormat('th-TH',options).format(fromKey(key));
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(value,min,max,fallback)=>{const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback};

let data=loadData();
let selectedDate=dayKey(today);
let shownMonth=new Date(today.getFullYear(),today.getMonth(),1,12);
let dailyDraft=null;

function validData(value){return value&&typeof value==='object'&&value.logs&&typeof value.logs==='object'&&value.settings&&typeof value.settings==='object'}
function loadData(){
 let saved=null,primary='';
 try{
  primary=localStorage.getItem(DATA_KEY)||'';
  if(primary)saved=JSON.parse(primary);
  if(validData(saved)){
   if(!localStorage.getItem(BACKUP_KEY))localStorage.setItem(BACKUP_KEY,primary);
   localStorage.setItem(RECOVERY_KEY,primary);
  }
 }catch{}
 if(!validData(saved)){
  for(const key of [RECOVERY_KEY,BACKUP_KEY]){try{const candidate=JSON.parse(localStorage.getItem(key)||'null');if(validData(candidate)){saved=candidate;try{localStorage.setItem(DATA_KEY,JSON.stringify(candidate))}catch{};break}}catch{}}
 }
 if(!validData(saved))return {logs:{},settings:{...DEFAULTS}};
 const logs=saved.logs,settings={...DEFAULTS,...saved.settings};
 for(const key of Object.keys(logs).sort()){
  const log=logs[key];if(!log||typeof log!=='object')continue;
  if(log.flow)log.period=true;
  if((log.period||log.flow)&&!log.startDate){
   const previous=logs[addDays(key,-1)];
   log.startDate=previous?.startDate||((previous?.period||previous?.flow)?'':key);
  }
  if(!Array.isArray(log.symptoms))log.symptoms=[];
  if(!Array.isArray(log.moods))log.moods=[];
 }
 return {logs,settings};
}
function persist(){
 const raw=JSON.stringify(data);
 try{const current=localStorage.getItem(DATA_KEY);if(current&&current!==raw){try{if(validData(JSON.parse(current)))localStorage.setItem(BACKUP_KEY,current)}catch{}}
  localStorage.setItem(DATA_KEY,raw);localStorage.setItem(RECOVERY_KEY,raw);
 }catch(error){console.error('Petal Cycle data save failed',error);toast('บันทึกข้อมูลไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บในเครื่อง')}
}
function emptyLog(){return {period:false,flow:'',symptoms:[],moods:[],note:'',startDate:'',endDate:''}}
function dayLog(key=selectedDate){return data.logs[key]||emptyLog()}
function ensureLog(key){if(!data.logs[key])data.logs[key]=emptyLog();const log=data.logs[key];if(!Array.isArray(log.symptoms))log.symptoms=[];if(!Array.isArray(log.moods))log.moods=[];return log}
function currentCycleLength(){return clamp(data.settings.cycleLength,15,60,28)}
function configuredPeriodLength(){return clamp(data.settings.periodLength,1,15,5)}
function cycleStarts(){
 const candidates=[...new Set(Object.values(data.logs).map(log=>log?.startDate).filter(key=>/^\d{4}-\d{2}-\d{2}$/.test(key||'')))].sort();
 const starts=[];for(const key of candidates){if(!starts.length||daysBetween(starts.at(-1),key)>=15)starts.push(key)}return starts;
}
function cycleIntervals(){
 const starts=cycleStarts();return starts.slice(1).map((date,i)=>({start:starts[i],date,days:daysBetween(starts[i],date)})).filter(item=>item.days>=15&&item.days<=60);
}
function effectiveCycleLength(){const measured=cycleIntervals().slice(-3).map(item=>item.days);return measured.length?Math.round(measured.reduce((a,b)=>a+b,0)/measured.length):currentCycleLength()}
function predictedStart(){const starts=cycleStarts();return starts.length?addDays(starts.at(-1),effectiveCycleLength()):null}
function predictedStarts(count=10){const first=predictedStart();if(!first)return [];const cycle=effectiveCycleLength(),out=[];for(let i=0;i<count;i++)out.push(addDays(first,i*cycle));return out}
function cycleEnd(start){
 const next=cycleStarts().find(date=>date>start);
 const ends=Object.values(data.logs).map(log=>log?.endDate).filter(date=>date&&date>=start&&(!next||date<next)).sort();return ends[0]||null;
}
function periodEstimateEnd(start){return addDays(start,configuredPeriodLength()-1)}
function rangeText(start){
 if(!start)return '';
 const end=periodEstimateEnd(start),a=fromKey(start),b=fromKey(end),sameMonth=a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth();
 if(sameMonth)return `${a.getDate()}–${formatDate(end,{day:'numeric',month:'short'})}`;
 return `${formatDate(start,{day:'numeric',month:'short'})}–${formatDate(end,{day:'numeric',month:'short'})}`;
}
function actualRangeText(start,end){
 if(!end)return `${formatDate(start,{day:'numeric',month:'short',year:'numeric'})} · ยังไม่บันทึกวันหมด`;
 const a=fromKey(start),b=fromKey(end),sameYear=a.getFullYear()===b.getFullYear(),sameMonth=sameYear&&a.getMonth()===b.getMonth();
 if(sameMonth)return `${a.getDate()}–${formatDate(end,{day:'numeric',month:'short'})} ${b.getFullYear()+543}`;
 if(sameYear)return `${formatDate(start,{day:'numeric',month:'short'})}–${formatDate(end,{day:'numeric',month:'short'})} ${b.getFullYear()+543}`;
 return `${formatDate(start,{day:'numeric',month:'short',year:'numeric'})}–${formatDate(end,{day:'numeric',month:'short',year:'numeric'})}`;
}
function actualEndForStart(start){return cycleEnd(start)}
function actualDuration(start){const end=actualEndForStart(start);if(!end)return null;const days=daysBetween(start,end)+1;return days>=1&&days<=15?days:null}
function isActualDay(key){
 const log=data.logs[key];if(log?.startDate===key||log?.period||log?.flow)return true;
 for(const start of cycleStarts()){const end=actualEndForStart(start);if(end&&key>=start&&key<=end)return true}
 return false;
}
function dateMarks(key){
 let actual=isActualDay(key),forecast=false,fertile=false;
 const starts=cycleStarts();
 for(const start of starts){
  const end=actualEndForStart(start);
  if(!end&&key>=start&&key<=periodEstimateEnd(start)&&!actual)forecast=true;
 }
 for(const start of predictedStarts()){
  if(key>=start&&key<=periodEstimateEnd(start)&&!actual)forecast=true;
  const ovulation=addDays(start,-14),fertileStart=addDays(ovulation,-5);
  if(key>=fertileStart&&key<=ovulation&&!actual)fertile=true;
 }
 if(actual)forecast=false;
 return {actual,forecast,fertile,today:key===dayKey(today)};
}
function dayMessage(key){
 const starts=cycleStarts(),start=starts.filter(item=>item<=key).at(-1);
 if(start){
  const end=actualEndForStart(start),day=daysBetween(start,key)+1;
  if(end&&key<=end)return `วันที่ ${day}`;
  if(!end&&key>=start){if(key<=dayKey(today)||key<=periodEstimateEnd(start))return `วันที่ ${day}`}
 }
 const next=predictedStart();if(!next)return 'ยังไม่มีข้อมูล';
 const remaining=daysBetween(key,next);
 if(remaining===0)return 'คาดว่าวันนี้';
 return remaining>0?`อีก ${remaining} วัน`:`เลยกำหนด\n${Math.abs(remaining)} วัน`;
}
function daySummary(key){
 const marks=dateMarks(key),start=cycleStarts().filter(item=>item<=key).at(-1),end=start?actualEndForStart(start):null;
 if(marks.actual){const log=data.logs[key]||{};return `${log.flow?`ประจำเดือนจริง · ${log.flow}`:'ประจำเดือนจริง'}`}
 if(marks.forecast)return 'คาดว่ามีประจำเดือน';
 if(marks.fertile)return 'ช่วงเจริญพันธุ์โดยประมาณ';
 const next=predictedStart();if(next){const left=daysBetween(key,next);return left>=0?`คาดว่ารอบถัดไป ${rangeText(next)}`:`เลยกำหนด ${Math.abs(left)} วัน`}
 return 'ยังไม่มีบันทึกประจำเดือน';
}
function hasStartOn(key){return Object.values(data.logs).some(log=>log?.startDate===key)}
function hasEndOn(key){return Object.values(data.logs).some(log=>log?.endDate===key)}

function renderFlowChoices(){
 const selected=dayLog(dayKey(today)).flow||'';
 $('#flowChoices').innerHTML=['มาก','ปานกลาง','น้อย'].map(label=>`<button type="button" class="flow-choice ${selected===label?'selected':''}" data-flow="${label}" aria-label="ปริมาณประจำเดือน ${label}" aria-pressed="${selected===label}"></button>`).join('');
}
function renderToday(){
 const key=dayKey(today),latest=cycleStarts().filter(start=>start<=key).at(-1),end=latest?actualEndForStart(latest):null,next=predictedStart();
 const actualDay=latest?daysBetween(latest,key)+1:null,left=next?daysBetween(key,next):null;
 $('#todayDate').textContent=formatDate(key,{day:'numeric',month:'long'});
 $('#petalDateNumber').textContent=String(today.getDate()).padStart(2,'0');
 $('#petalDayRail').innerHTML=Array.from({length:7},(_,index)=>{
   const day=addDays(key,index-3),label=formatDate(day,{weekday:'long',day:'numeric',month:'long'});
   return `<button type="button" data-petal-date="${day}" aria-label="${escapeHtml(label)}"${day===key?' aria-current="date"':''}>${fromKey(day).getDate()}</button>`;
 }).join('');
 const shortDate=day=>day?formatDate(day,{day:'numeric',month:'short'}):'—';
 $('#petalStartDate').textContent=shortDate(latest);
 $('#petalEndDate').textContent=shortDate(end);
 $('#cycleDay').textContent=latest?(left<=0&&!isActualDay(key)?(left===0?'คาดว่ารอบเริ่มวันนี้':'เลยวันคาดการณ์'):`วันที่ ${actualDay} ของรอบ`):'ยังไม่มีบันทึกรอบเดือน';
 $('#prediction').textContent=left===null?'เริ่มบันทึกเพื่อดูรอบถัดไป':left>0?`อีก ${left} วัน จะมีประจำเดือน`:left===0?'วันนี้คือวันเริ่มที่คาดการณ์ไว้':`เลยวันคาดการณ์ ${Math.abs(left)} วัน`;
 const startedToday=hasStartOn(key),canEnd=Boolean(latest&&!end&&key>=latest);
 $('#startPeriodState').textContent=startedToday?'✓':'';
 $('#endPeriodState').textContent=end&&key===end?'✓':'';
 $('#startPeriodToday').setAttribute('aria-label',startedToday?'ประจำเดือนเริ่มวันนี้แล้ว':'บันทึกว่าวันนี้ประจำเดือนเริ่ม');
 $('#endPeriodToday').setAttribute('aria-label',canEnd?'บันทึกว่าวันนี้เป็นวันหมดประจำเดือน':end?'บันทึกวันหมดแล้ว':'บันทึกวันหมดประจำเดือน');
 $('#startPeriodToday').classList.toggle('is-complete',startedToday);
 $('#endPeriodToday').classList.toggle('is-complete',Boolean(end&&key===end));
 renderFlowChoices();
}
function renderCalendar(){
 const year=shownMonth.getFullYear(),month=shownMonth.getMonth();
 $('#monthLabel').textContent=new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric'}).format(shownMonth);
 const starts=cycleStarts(),round=starts.findLastIndex(start=>fromKey(start).getFullYear()===year&&fromKey(start).getMonth()===month);
 $('#petalCalendarRound').textContent=`รอบที่ ${round<0?'—':round+1}`;
 const offset=new Date(year,month,1,12).getDay(),days=new Date(year,month+1,0,12).getDate();let cells='';
 for(let i=0;i<offset;i++)cells+='<span class="calendar-empty" aria-hidden="true"></span>';
 for(let day=1;day<=days;day++){
  const key=dayKey(new Date(year,month,day,12)),marks=dateMarks(key),classes=['calendar-day',marks.actual?'actual':'',marks.forecast?'estimate':'',marks.fertile?'fertile':'',marks.today?'today':'',key===selectedDate?'selected':''].filter(Boolean).join(' ');
  const aria=[formatDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'}),marks.actual?'ประจำเดือนจริง':'',marks.forecast?'คาดการณ์ประจำเดือน':'',marks.fertile?'ช่วงเจริญพันธุ์':''].filter(Boolean).join(' · ');
  cells+=`<button type="button" class="${classes}" data-date="${key}" role="gridcell" aria-label="${escapeHtml(aria)}" aria-selected="${key===selectedDate}">${day}</button>`;
 }
 const used=offset+days,rows=Math.max(5,Math.ceil(used/7));
 for(let i=used;i<rows*7;i++)cells+='<span class="calendar-empty" aria-hidden="true"></span>';
 const grid=$('#calendarGrid');grid.style.setProperty('--petal-calendar-rows',rows);grid.innerHTML=cells;
 renderSelectedPanel();
}
function renderSelectedPanel(){
 const key=selectedDate,marks=dateMarks(key),status=daySummary(key),hasPeriod=marks.actual||marks.forecast;
 $('#selectedDayPanel').innerHTML=`<div class="selected-day-copy"><strong>${escapeHtml(formatDate(key,{weekday:'short',day:'numeric',month:'short',year:'numeric'}))}</strong><span>${escapeHtml(status)}</span></div><button type="button" id="editSelected" aria-label="บันทึกวันประจำเดือน">${hasPeriod?'แก้ไขวัน':'บันทึกวัน'}</button>`;
}
function periodChoices(){
 const start=hasStartOn(selectedDate),end=hasEndOn(selectedDate);
 const row=(kind,label,active)=>`<div class="period-decision"><span>${label}</span><div class="decision-buttons"><button type="button" data-period-choice="${kind}" data-answer="yes" class="${active?'chosen':''}" aria-pressed="${active}">ใช่</button><button type="button" data-period-choice="${kind}" data-answer="no" class="${!active?'chosen':''}" aria-pressed="${!active}">ไม่</button></div></div>`;
 return row('start','ประจำเดือนเริ่มวันนี้?',start)+row('end','ประจำเดือนหมดวันนี้?',end);
}
function openPeriodDialog(key=selectedDate){
 selectedDate=key;$('#periodDialogDate').textContent=formatDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 $('#periodDecisionDialog').innerHTML=periodChoices();$('#flowSelect').value=dayLog(key).flow||'';
 const editingStart=hasStartOn(key)?key:'';
 $('#periodRemove').hidden=!editingStart;
 $('#periodDialog').dataset.editingStart=editingStart;
 $('#startDate').value=editingStart;
 $('#endDate').value=editingStart?actualEndForStart(editingStart)||(hasEndOn(key)?key:''):(hasEndOn(key)?key:'');
 $('#periodDialog').showModal();
}
function replaceRecordedEnd(start,end,anchor){
 const next=cycleStarts().find(item=>item>start);
 for(const log of Object.values(data.logs))if(log?.endDate&&log.endDate>=start&&(!next||log.endDate<next))log.endDate='';
 anchor.endDate=end;anchor.startDate=start;anchor.period=true;
}
function savePeriodChoice(kind,yes){
 const key=selectedDate;
 if(kind==='start'){
  if(yes){const log=ensureLog(key);log.startDate=key;log.period=true}
  else if(hasStartOn(key)){
   for(const log of Object.values(data.logs))if(log?.startDate===key)log.startDate='';
   const log=data.logs[key];if(log){log.period=false;log.flow=''}
  }
 }else if(yes){
  const start=cycleStarts().filter(item=>item<=key).at(-1);
  if(!start){toast('กรุณาบันทึกวันเริ่มประจำเดือนก่อน');return false}
  replaceRecordedEnd(start,key,ensureLog(start));
 }else for(const log of Object.values(data.logs))if(log?.endDate===key)log.endDate='';
 persist();refresh();syncPeriodReminder({requestPermission:true});
 if($('#periodDialog').open){$('#periodDialogDate').textContent=formatDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'});$('#periodDecisionDialog').innerHTML=periodChoices()}
 toast(yes?(kind==='start'?'บันทึกวันเริ่มแล้ว':'บันทึกวันหมดแล้ว'):(kind==='start'?'ยกเลิกวันเริ่มแล้ว':'ยกเลิกวันหมดแล้ว'));
 return true;
}
function startPeriod(key){
 if(hasStartOn(key)){toast('บันทึกวันเริ่มประจำเดือนวันนี้ไว้แล้ว');return}
 const current=cycleStarts().filter(start=>start<=key).at(-1),end=current?actualEndForStart(current):null;
 if(current&&!end&&key>=current&&key<=periodEstimateEnd(current)){toast(`กำลังบันทึกรอบที่เริ่ม ${formatDate(current,{day:'numeric',month:'short'})} อยู่`);return}
 const log=ensureLog(key);log.startDate=key;log.period=true;persist();refresh();syncPeriodReminder({requestPermission:true});toast('บันทึกวันเริ่มประจำเดือนแล้ว');
}
function endPeriod(key){
 const start=cycleStarts().filter(item=>item<=key).at(-1);
 if(!start){toast('กรุณาบันทึกวันเริ่มประจำเดือนก่อน');return}
 if(key<start){toast('วันหมดต้องไม่อยู่ก่อนวันเริ่ม');return}
 replaceRecordedEnd(start,key,ensureLog(start));persist();refresh();syncPeriodReminder();toast('บันทึกวันหมดประจำเดือนแล้ว');
}
function recordFlow(key,flow){
 let start=cycleStarts().filter(item=>item<=key).at(-1),end=start?actualEndForStart(start):null;
 if(!start||(end&&key>end)){start=key;const anchor=ensureLog(key);anchor.startDate=key;anchor.period=true}
 const log=ensureLog(key);log.flow=flow;log.period=true;log.startDate=log.startDate||start;
 persist();refresh();syncPeriodReminder();toast(`บันทึกปริมาณประจำเดือน: ${flow}`);
}

function renderHistory(){
 const starts=cycleStarts(),reverse=[...starts].reverse(),intervals=new Map(cycleIntervals().map(item=>[item.date,item.days])),rows=[];
 const shownDate=key=>formatDate(key,{day:'numeric',month:'short',year:'numeric'});
 for(const [index,start] of reverse.entries()){
  const end=actualEndForStart(start),days=intervals.get(start),startLabel=shownDate(start),endLabel=end?shownDate(end):'ยังไม่ได้บันทึก';
  const rangeEnd=end||addDays(start,configuredPeriodLength()-1);
  const related=Object.entries(data.logs).filter(([key,log])=>log&&key>=start&&key<=rangeEnd&&(!log.startDate||log.startDate===start));
  const flows=related.map(([,log])=>log.flow).filter(flow=>FLOW_LEVELS.some(([label])=>label===flow));
  const flow=[...FLOW_LEVELS].reverse().find(([label])=>flows.includes(label))?.[0]||'ยังไม่ระบุ';
  const note=related.map(([,log])=>log.note?.trim()||(log.symptoms||[]).join(' · ')).find(Boolean)||'ยังไม่มีบันทึก';
  const short=key=>formatDate(key,{day:'numeric',month:'short'});
  const mixedYear=end&&fromKey(start).getFullYear()!==fromKey(end).getFullYear();
  const range=mixedYear?actualRangeText(start,end):(`${short(start)} – ${end?short(end):'ยังไม่ระบุ'}`);
  const drops=flow==='มาก'?3:flow==='ปานกลาง'?2:(flow==='น้อย'||flow==='กะปริบกะปรอย')?1:0;
  const badge=days===undefined?'—':String(days)+' วัน';
  const spoken=days===undefined?'ยังไม่มีความยาวรอบที่บันทึกจริง':('รอบ '+days+' วัน จากรอบก่อน');
  const label='เริ่ม '+startLabel+' สิ้นสุด '+endLabel+' '+spoken+' · ปริมาณ '+flow+' · '+note+' · แตะเพื่อแก้ไข';
  rows.push(`<article class="pb-history-row" data-tint="${index%4}">
    <button type="button" class="pb-history-open" data-edit="${escapeHtml(start)}" aria-label="${escapeHtml(label)}">
      <span class="pb-history-dates"><span class="petal-history-range">${escapeHtml(range)}</span><span class="petal-history-drops" aria-hidden="true">${Array.from({length:3},(_,i)=>`<i class="${i<drops?"filled":""}"></i>`).join("")}</span><span class="petal-history-flow">ปริมาณ: ${escapeHtml(flow)}</span><span class="petal-history-note"><i aria-hidden="true"></i><span>บันทึก: ${escapeHtml(note)}</span></span></span>
      <span class="pb-history-badge"><span>รอบ</span><strong>${escapeHtml(badge)}</strong></span>
    </button>
  </article>`);
 }
 const cycleKeys=new Set(starts);
 const diaryKeys=Object.keys(data.logs).filter(key=>{
  const log=data.logs[key];
  return /^\d{4}-\d{2}-\d{2}$/.test(key)&&!cycleKeys.has(key)&&(log?.note||log?.symptoms?.length||log?.moods?.length);
 }).sort().reverse();
 for(const key of diaryKeys){
  const log=data.logs[key],summary=[...(log.symptoms||[]),...(log.moods||[]),log.note].filter(Boolean).join(' · '),date=shownDate(key);
  rows.push(`<article class="pb-history-row pb-history-note" data-tint="2">
    <button type="button" class="pb-history-open" data-daily-edit="${escapeHtml(key)}" aria-label="${escapeHtml('บันทึก '+date+' '+summary+' แตะเพื่ออ่านหรือแก้ไข')}">
      <span class="pb-history-dates"><span><b>${escapeHtml(date)}</b></span><span class="pb-history-note-text">${escapeHtml(summary)}</span></span>
      <span class="pb-history-badge" aria-hidden="true"><span>บันทึก</span><strong>✎</strong></span>
    </button>
  </article>`);
 }
 $('#historyList').innerHTML=rows.join('')||'<p class="pb-history-empty">ยังไม่มีประวัติรอบเดือน<br>แตะ “＋ เพิ่มรอบ” เพื่อบันทึก</p>';
}
function renderStats(){
 const starts=cycleStarts(),intervals=cycleIntervals(),durations=starts.map(actualDuration).filter(Number.isFinite);
 const average=items=>Math.round(items.reduce((sum,value)=>sum+value,0)/items.length);
 const measuredCycle=intervals.length>0,measuredPeriod=durations.length>0;
 const avgCycle=starts.length?(measuredCycle?average(intervals.map(i=>i.days)):currentCycleLength()):null;
 const avgPeriod=starts.length?(measuredPeriod?average(durations):configuredPeriodLength()):null;
 const bind=(valueId,unitId,value,label,measured)=>{
  const num=$(valueId),unit=$(unitId),card=num.closest('.stat-card');
  const source=value===null?'ยังไม่มีข้อมูล':measured?'เฉลี่ยจากข้อมูลที่บันทึกจริง':'ค่าที่ตั้งไว้ ยังไม่มีข้อมูลจริงสำหรับเฉลี่ย';
  num.textContent=value===null?'—':String(value);
  unit.textContent=value===null?'':'วัน';
  card.setAttribute('aria-label',label+' '+(value===null?'':value+' วัน ')+'('+source+')');
  card.setAttribute('role','group');
  card.title=source;
 };
 bind('#avgCycle','#avgCycleUnit',avgCycle,'ความยาวรอบเดือน',measuredCycle);
 bind('#avgPeriod','#avgPeriodUnit',avgPeriod,'ระยะมีประจำเดือน',measuredPeriod);
 const latest=intervals.at(-1),heading=$('#latestCycleLabel'),go=$('#statsHistoryButton');
 heading.textContent=latest?latest.days+' วัน · บันทึกจริง':'ยังไม่มีรอบที่วัดได้';
 go.setAttribute('aria-label','ดูประวัติรอบเดือน'+(latest?', รอบที่วัดล่าสุด '+latest.days+' วัน':''));
 const chart=$('#cycleChart'),observed=intervals.slice(-4);
 if(!observed.length){
  const next=predictedStart();
  chart.setAttribute('aria-label','ยังไม่มีความยาวรอบเดือนจากข้อมูลจริง');
  chart.innerHTML=starts.length
   ?`<div class="pb-chart-empty">บันทึกวันเริ่มรอบถัดไป<br>เพื่อดูกราฟความยาวรอบจริง${next?`<small>รอบถัดไปคาดว่า ${escapeHtml(formatDate(next,{day:'numeric',month:'short'}))}</small>`:''}</div>`
   :'<div class="pb-chart-empty">ยังไม่มีข้อมูลรอบเดือน<br>บันทึกวันเริ่ม 2 รอบขึ้นไป<br>เพื่อดูกราฟจากข้อมูลจริง</div>';
  return;
 }
 const values=observed.map(i=>i.days),low=Math.min(...values),high=Math.max(...values);
 const tickStep=Math.max(1,Math.ceil((high-low+2)/4));
 const axisMin=Math.max(0,Math.floor((low-1)/tickStep)*tickStep);
 const axisMax=Math.max(axisMin+4*tickStep,high+1);
 const x1=52,x2=316,y1=34,y2=164;
 const fmt=n=>Number(n).toFixed(2);
 const y=value=>y2-(value-axisMin)/(axisMax-axisMin)*(y2-y1);
 const axis=[0,1,2,3,4].map(i=>axisMin+i*(axisMax-axisMin)/4);
 const points=observed.map((item,index)=>({item,x:index*(x2-x1-36)/Math.max(1,observed.length-1)+x1+18+(observed.length===1?(x2-x1-36)/2:0),y:y(item.days)}));
 const grid=axis.map(value=>`<line x1="${x1}" y1="${fmt(y(value))}" x2="${x2}" y2="${fmt(y(value))}" class="pb-chart-grid"/><text x="${x1-7}" y="${fmt(y(value)+3)}" text-anchor="end" class="pb-chart-axis-label">${Math.round(value)} วัน</text>`).join('');
 const area=points.length>1?`<polygon class="petal-chart-area" points="${fmt(points[0].x)},${y2} ${points.map(p=>fmt(p.x)+','+fmt(p.y)).join(' ')} ${fmt(points.at(-1).x)},${y2}"/>`:'';
 const line=points.length>1?`<polyline class="pb-chart-curve" points="${points.map(p=>fmt(p.x)+','+fmt(p.y)).join(' ')}"/>`:'';
 const hearts=points.map(p=>{
  const mx=fmt(p.x),my=fmt(p.y),ty=Math.max(5,p.y-34),month=formatDate(p.item.date,{month:'short'}),yr=String(fromKey(p.item.date).getFullYear()+543);
  return `<g transform="translate(${mx} ${my})"><path class="pb-chart-heart" d="M0 -4 C-3 -9 -9 -6 -6 -1 C-10 2 -7 7 -2 6 C0 11 5 8 5 4 C11 3 10 -3 5 -4 C5 -9 1 -9 0 -4Z"/><circle r="2.2" fill="#fff1db"/></g>
    <rect class="pb-chart-tag" x="${fmt(p.x-27)}" y="${fmt(ty)}" width="54" height="22" rx="8"/>
    <text class="pb-chart-point-label" x="${mx}" y="${fmt(ty+15)}" text-anchor="middle">${p.item.days} วัน</text>
    <text class="pb-chart-date-label" x="${mx}" y="186" text-anchor="middle">${escapeHtml(month)}<tspan x="${mx}" dy="17">${escapeHtml(yr)}</tspan></text>`;
 }).join('');
 const alt='ความยาวรอบเดือนที่บันทึกจริง '+observed.map(i=>formatDate(i.date,{month:'short',year:'numeric'})+' '+i.days+' วัน').join(', ');
 chart.setAttribute('aria-label',alt);
 chart.innerHTML=`<svg viewBox="0 0 330 213" aria-hidden="true"><g>${grid}</g><path class="pb-chart-axes" d="M${x1} ${y1-9}V${y2}H${x2+5}"/>${area}${line}${hearts}</svg>`;
}
function refresh(){renderToday();renderCalendar();renderHistory();renderStats()}
function toast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2300)}
function setView(target){
 $$('.view').forEach(view=>view.classList.toggle('active',view.id===target));
 $$('.nav-item').forEach(item=>{const active=item.dataset.view===target;item.classList.toggle('active',active);if(active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current')});
 if(target==='todayView'){selectedDate=dayKey(today);shownMonth=new Date(today.getFullYear(),today.getMonth(),1,12);renderToday()}
 if(target==='calendarView')renderCalendar();if(target==='notesView')renderHistory();if(target==='statsView')renderStats();
}
function openDailyDialog(key=dayKey(today)){
 selectedDate=key;dailyDraft=JSON.parse(JSON.stringify(dayLog(key)));$('#dailyRemove').hidden=!(dailyDraft.note||dailyDraft.symptoms.length||dailyDraft.moods.length);$('#dailyDialogDate').textContent=formatDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'});$('#noteText').value=dailyDraft.note||'';renderDailyChoices();$('#dailyDialog').showModal();
}
function renderDailyChoices(){
 for(const [selector,items,field] of [['#symptomChoices',SYMPTOMS,'symptoms'],['#moodChoices',MOODS,'moods']])$(selector).innerHTML=items.map(label=>`<button type="button" class="detail-choice ${dailyDraft?.[field]?.includes(label)?'selected':''}" data-detail-group="${field}" data-value="${label}" aria-pressed="${dailyDraft?.[field]?.includes(label)}">${label}</button>`).join('');
}
function openSettings(){
 $('#cycleLength').value=data.settings.cycleLength;$('#periodLength').value=data.settings.periodLength;$('#reminderDays').value=data.settings.reminderDays;$('#reminderTime').value=data.settings.reminderTime||'09:00';$('#hideDetails').checked=Boolean(data.settings.hideDetails);$('#settingsDialog').showModal();
}
function changeMonth(delta){
 const oldDay=fromKey(selectedDate).getDate(),month=new Date(shownMonth.getFullYear(),shownMonth.getMonth()+delta,1,12),maxDay=new Date(month.getFullYear(),month.getMonth()+1,0,12).getDate();
 shownMonth=month;selectedDate=dayKey(new Date(month.getFullYear(),month.getMonth(),Math.min(oldDay,maxDay),12));renderCalendar();
}
function removeCycle(start){
 if(!confirm('ลบบันทึกรอบเดือนนี้หรือไม่?'))return;
 const starts=cycleStarts(),next=starts.find(item=>item>start);
 for(const [key,log] of Object.entries(data.logs)){
  if(log?.startDate===start){log.startDate='';log.period=false;log.flow='';log.endDate=''}
  if(log?.endDate&&log.endDate>=start&&(!next||log.endDate<next))log.endDate='';
 }
 persist();refresh();syncPeriodReminder();toast('ลบบันทึกรอบเดือนแล้ว');return true;
}
function updateEndDate(key){
 const start=cycleStarts().filter(item=>item<=key).at(-1);
 if(!start){toast('กรุณาบันทึกวันเริ่มประจำเดือนก่อน');return false}
 replaceRecordedEnd(start,key,ensureLog(start));return true;
}

document.addEventListener('click',event=>{
 const nav=event.target.closest('.nav-item');if(nav){setView(nav.dataset.view);return}
 const decision=event.target.closest('[data-period-choice]');if(decision){savePeriodChoice(decision.dataset.periodChoice,decision.dataset.answer==='yes');return}
 const flow=event.target.closest('.flow-choice');if(flow){recordFlow(dayKey(today),flow.dataset.flow);return}
 const detail=event.target.closest('.detail-choice');if(detail&&dailyDraft){const group=detail.dataset.detailGroup,list=dailyDraft[group]||[];dailyDraft[group]=list.includes(detail.dataset.value)?list.filter(item=>item!==detail.dataset.value):[...list,detail.dataset.value];renderDailyChoices();return}
 const calendarDay=event.target.closest('.calendar-day[data-date]');if(calendarDay){selectedDate=calendarDay.dataset.date;renderCalendar();openPeriodDialog(selectedDate);return}
 const rail=event.target.closest('[data-petal-date]');if(rail){openPeriodDialog(rail.dataset.petalDate);return}
 const editSelected=event.target.closest('#editSelected');if(editSelected){openPeriodDialog(selectedDate);return}
 const edit=event.target.closest('[data-edit]');if(edit){openPeriodDialog(edit.dataset.edit);return}
 const dailyEdit=event.target.closest('[data-daily-edit]');if(dailyEdit){openDailyDialog(dailyEdit.dataset.dailyEdit);return}
 const remove=event.target.closest('[data-delete]');if(remove){removeCycle(remove.dataset.delete);return}
 const dailyRemove=event.target.closest('[data-daily-delete]');if(dailyRemove){if(confirm('ลบบันทึกวันนี้หรือไม่?')){const log=data.logs[dailyRemove.dataset.dailyDelete];if(log){log.note='';log.symptoms=[];log.moods=[];if(!log.period&&!log.flow&&!log.startDate&&!log.endDate)delete data.logs[dailyRemove.dataset.dailyDelete]}persist();refresh();toast('ลบบันทึกแล้ว')}return}
 const close=event.target.closest('.close');if(close){close.closest('dialog').close();return}
});

$('#startPeriodToday').addEventListener('click',()=>startPeriod(dayKey(today)));
$('#endPeriodToday').addEventListener('click',()=>{
 const key=dayKey(today),start=cycleStarts().filter(item=>item<=key).at(-1);
 if(start&&!actualEndForStart(start))endPeriod(key);else openPeriodDialog(key);
});
$('#dailyDetailsOpen').addEventListener('click',()=>openDailyDialog(dayKey(today)));
$('#prevMonth').addEventListener('click',()=>changeMonth(-1));$('#nextMonth').addEventListener('click',()=>changeMonth(1));
$('#notesAdd').addEventListener('click',()=>openPeriodDialog(dayKey(today)));
$('#settingsBtn').addEventListener('click',openSettings);
$('#statsHistoryButton').addEventListener('click',()=>setView('notesView'));
$('#selectedDailyNotes').addEventListener('click',()=>{const key=selectedDate;$('#periodDialog').close();openDailyDialog(key)});
$('#periodRemove').addEventListener('click',()=>{const key=$('#periodDialog').dataset.editingStart;if(key&&removeCycle(key))$('#periodDialog').close()});
$('#dailyRemove').addEventListener('click',()=>{if(!confirm('ลบบันทึกอาการ อารมณ์ และข้อความของวันนี้หรือไม่?'))return;const log=data.logs[selectedDate];if(log){log.note='';log.symptoms=[];log.moods=[];if(!log.period&&!log.flow&&!log.startDate&&!log.endDate)delete data.logs[selectedDate]}persist();$('#dailyDialog').close();dailyDraft=null;refresh();toast('ลบบันทึกแล้ว')});
$('#endOnSelected').addEventListener('click',()=>{
 const start=$('#startDate').value||cycleStarts().filter(item=>item<=selectedDate).at(-1);
 if(!start||selectedDate<start){toast('กรุณาเลือกวันเริ่มประจำเดือนก่อน');return}
 $('#startDate').value=start;$('#endDate').value=selectedDate;
});
$('#periodDone').addEventListener('click',()=>{
 const start=$('#startDate').value,end=$('#endDate').value,flow=$('#flowSelect').value;
 if(start&&end&&end<start){toast('วันหมดต้องไม่อยู่ก่อนวันเริ่ม');return}
 const editingStart=$('#periodDialog').dataset.editingStart||'';
 if(editingStart&&editingStart!==start){const old=data.logs[editingStart];if(old){old.startDate='';old.period=false;old.flow='';old.endDate=''}}
 if(start){const anchor=ensureLog(start);anchor.startDate=start;anchor.period=true}
 if(end){const anchorStart=start||cycleStarts().filter(item=>item<=end).at(-1);if(!anchorStart){toast('กรุณาเลือกวันเริ่มประจำเดือนก่อน');return}replaceRecordedEnd(anchorStart,end,ensureLog(anchorStart))}
 if(flow){let cycle=cycleStarts().filter(item=>item<=selectedDate).at(-1),cycleEndValue=cycle?actualEndForStart(cycle):null;if(!cycle||(cycleEndValue&&selectedDate>cycleEndValue)){cycle=selectedDate;ensureLog(cycle).startDate=cycle}const log=ensureLog(selectedDate);log.flow=flow;log.period=true;log.startDate=log.startDate||cycle}
 delete $('#periodDialog').dataset.editingStart;persist();$('#periodDialog').close();refresh();syncPeriodReminder({requestPermission:true});toast('บันทึกรอบเดือนแล้ว');
});
$('#dailySave').addEventListener('click',()=>{
 if(!dailyDraft)return;dailyDraft.note=$('#noteText').value.trim();if(dailyDraft.note||dailyDraft.symptoms.length||dailyDraft.moods.length||dailyDraft.period||dailyDraft.startDate||dailyDraft.flow||dailyDraft.endDate)data.logs[selectedDate]=dailyDraft;else delete data.logs[selectedDate];
 persist();$('#dailyDialog').close();dailyDraft=null;refresh();toast('บันทึกวันนี้แล้ว');
});
$('#settingsSave').addEventListener('click',()=>{
 data.settings={cycleLength:clamp($('#cycleLength').value,15,60,28),periodLength:clamp($('#periodLength').value,1,15,5),reminderDays:clamp($('#reminderDays').value,0,10,1),reminderTime:$('#reminderTime').value||'09:00',hideDetails:$('#hideDetails').checked};
 persist();$('#settingsDialog').close();refresh();syncPeriodReminder({requestPermission:true});toast('บันทึกการตั้งค่าแล้ว');
});
$('#exportBtn').addEventListener('click',()=>{
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=`petal-cycle-backup-${dayKey(today)}.json`;link.click();URL.revokeObjectURL(link.href);toast('ส่งออกข้อมูลสำรองแล้ว');
});
$('#importFile').addEventListener('change',async event=>{
 const file=event.target.files?.[0];if(!file)return;
 try{const parsed=JSON.parse(await file.text());if(!validData(parsed))throw new Error('invalid backup');if(confirm('นำเข้าข้อมูลนี้แทนข้อมูลในเครื่องหรือไม่?')){data={logs:parsed.logs,settings:{...DEFAULTS,...parsed.settings}};persist();refresh();syncPeriodReminder();$('#settingsDialog').close();toast('นำเข้าข้อมูลแล้ว')}}catch{toast('ไฟล์นี้ไม่ใช่ข้อมูลสำรองของ Petal Cycle')}event.target.value='';
});

const PERIOD_REMINDER_ID=26112601;
async function syncPeriodReminder({requestPermission=false}={}){
 const plugin=window.PinkBearLocalNotifications;if(!plugin){if(requestPermission)toast('การแจ้งเตือนทำงานในแอป Petal Cycle บนโทรศัพท์');return}
 try{
  const pending=await plugin.getPending();if(pending.notifications?.some(item=>item.id===PERIOD_REMINDER_ID))await plugin.cancel({notifications:[{id:PERIOD_REMINDER_ID}]});
  const next=predictedStart(),reminderDays=Number(data.settings.reminderDays)||0;if(!next||reminderDays<=0)return;
  const fireAt=fromKey(next);fireAt.setDate(fireAt.getDate()-reminderDays);const [hour,minute]=(data.settings.reminderTime||'09:00').split(':').map(Number);fireAt.setHours(hour||0,minute||0,0,0);
  const now=new Date();if(fireAt<=now){if(dayKey(fireAt)===dayKey(now)&&next>=dayKey(now))fireAt.setTime(now.getTime()+60000);else return}
  let permission=await plugin.checkPermissions();if(permission.display!=='granted'){if(!requestPermission)return;permission=await plugin.requestPermissions();if(permission.display!=='granted'){toast('กรุณาอนุญาตการแจ้งเตือนให้ Petal Cycle');return}}
  const label=formatDate(next,{day:'numeric',month:'long'}),body=data.settings.hideDetails?'ใกล้ถึงวันรอบเดือนที่คาดการณ์ไว้':`คาดว่าประจำเดือนจะมา ${label}`;
  await plugin.schedule({notifications:[{id:PERIOD_REMINDER_ID,title:'Petal Cycle · เตือนรอบเดือน',body,schedule:{at:fireAt},isExactNotification:false,autoCancel:true}]});
 }catch(error){console.error('Period reminder scheduling failed',error);if(requestPermission)toast('ตั้งการแจ้งเตือนไม่สำเร็จ กรุณาตรวจสิทธิ์แจ้งเตือน')}
}

function handleViewport(){
 const viewport=window.visualViewport;if(!viewport)return;const keyboard=Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop),open=keyboard>120&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
 document.body.classList.toggle('keyboard-open',open);document.body.style.setProperty('--keyboard-height',`${open?keyboard:0}px`);
}
if(window.visualViewport){window.visualViewport.addEventListener('resize',handleViewport);window.visualViewport.addEventListener('scroll',handleViewport)}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
refresh();syncPeriodReminder();
