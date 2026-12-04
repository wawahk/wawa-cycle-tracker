const $ = (s) => document.querySelector(s);
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fromKey = (s) => { const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d,12); };
const thaiDate = (d, options={day:'numeric',month:'short',year:'numeric'}) => new Intl.DateTimeFormat('th-TH',options).format(d);
const today = new Date();
const SYMPTOMS=[['ปวดท้อง','icon-belly'],['ปวดหัว','icon-head'],['อ่อนเพลีย','icon-fatigue'],['สิว','icon-acne'],['นอนหลับ','icon-sleep']];
const MOODS=[['ดีมาก','icon-great'],['ดี','icon-good'],['ปกติ','icon-normal'],['เครียด','icon-stress'],['เศร้า','icon-sad']];
const FLOW_LEVELS=[['กะปริบกะปรอย',1],['น้อย',2],['ปานกลาง',3],['มาก',4]];
let data=loadData(), selectedDate=dayKey(today), shownMonth=new Date(today.getFullYear(),today.getMonth(),1);
const bottomNav=document.querySelector('.bottom-nav');bottomNav.dataset.view='todayView';
function loadData(){const defaults={cycleLength:28,periodLength:5,reminderDays:1,reminderTime:'09:00',hideDetails:false};try{const raw=localStorage.getItem('cycle-buddy-data');if(raw&&!localStorage.getItem('cycle-buddy-data-backup'))localStorage.setItem('cycle-buddy-data-backup',raw);const saved=JSON.parse(raw)||{},logs=saved.logs||{},settings={...defaults,...(saved.settings||{})};let migrated=false;for(const key of Object.keys(logs).sort()){const l=logs[key];if(!l||typeof l!=='object')continue;if(l.flow&&!l.period){l.period=true;migrated=true}if((l.period||l.flow)&&!l.startDate){const previous=dayKey(new Date(fromKey(key).getTime()-86400000)),p=logs[previous];if(!(p&&(p.period||p.flow))){l.startDate=key;migrated=true}}}if(migrated)localStorage.setItem('cycle-buddy-data',JSON.stringify({logs,settings}));return {logs,settings}}catch{return {logs:{},settings:defaults}}}
function persist(){localStorage.setItem('cycle-buddy-data',JSON.stringify(data));}
function dayLog(key=selectedDate){return data.logs[key]||{period:false,flow:'',symptoms:[],moods:[],note:'',startDate:'',endDate:''}}
function dateText(key){return thaiDate(fromKey(key),{weekday:'long',day:'numeric',month:'long',year:'numeric'})}
function renderChoices(){for(const [target,items,field] of [['#symptomChoices',SYMPTOMS,'symptoms'],['#moodChoices',MOODS,'moods']]){$(target).innerHTML=items.map(([label,icon])=>`<button type="button" class="choice ${dayLog()[field]?.includes(label)?'selected':''}" data-group="${field}" data-value="${label}"><span class="emoji ${icon}" aria-hidden="true"></span><span class="choice-label">${label}</span></button>`).join('')}}
function renderFlowChoices(){const current=dayLog().flow||'';$('#flowChoices').innerHTML=FLOW_LEVELS.map(([label,count])=>`<button type="button" class="flow-choice ${current===label?'selected':''}" data-flow="${label}" aria-label="ปริมาณประจำเดือน ${label}" aria-pressed="${current===label}"><span class="flow-drops" aria-hidden="true">${'<img class="flow-drop" src="assets/icons/flow-drop-pink.png" alt="">'.repeat(count)}</span><span>${label}</span></button>`).join('')}
function cycleStarts(){const candidates=[...new Set(Object.values(data.logs).map(v=>v?.startDate).filter(Boolean))].sort(),starts=[];for(const candidate of candidates){const previous=starts.at(-1);if(!previous||Math.round((fromKey(candidate)-fromKey(previous))/86400000)>=15)starts.push(candidate)}return starts}
function cycleStats(){const starts=cycleStarts(),diffs=starts.slice(1).map((s,i)=>Math.round((fromKey(s)-fromKey(starts[i]))/86400000)).filter(days=>days>=15&&days<=60),avg=diffs.length?Math.round(diffs.reduce((a,b)=>a+b,0)/diffs.length):Math.max(15,Math.min(60,Number(data.settings.cycleLength)||28));
 const durations=starts.map((s,i)=>{const next=starts[i+1]||'9999-12-31',ends=Object.values(data.logs).map(v=>v?.endDate).filter(e=>e&&e>=s&&e<next).sort();return ends.length?Math.round((fromKey(ends[0])-fromKey(s))/86400000)+1:null}).filter(days=>days>=1&&days<=15);
 const period=Math.max(1,Math.min(15,durations.length?Math.round(durations.reduce((a,b)=>a+b,0)/durations.length):Number(data.settings.periodLength)||5));return {starts,avg,period,durations};}
function predictedStart(){const starts=cycleStarts();if(!starts.length)return null;const cycle=Math.max(15,Math.min(60,Number(data.settings.cycleLength)||28));return dayKey(new Date(fromKey(starts.at(-1)).getTime()+cycle*86400000))}
function periodRange(start){if(!start)return null;const first=fromKey(start),end=fromKey(start);end.setDate(end.getDate()+Math.max(1,Math.min(15,Number(data.settings.periodLength)||5))-1);return {start:first,end,key:dayKey(end)}}
function estimatedWindowText(start){const range=periodRange(start);if(!range)return '';const sameMonth=range.start.getFullYear()===range.end.getFullYear()&&range.start.getMonth()===range.end.getMonth();return sameMonth?`${range.start.getDate()}–${thaiDate(range.end,{day:'numeric',month:'short'})}`:`${thaiDate(range.start,{day:'numeric',month:'short'})}–${thaiDate(range.end,{day:'numeric',month:'short'})}`}
function inferredStartDate(key){const current=dayLog(key);if(current.startDate)return current.startDate;let cursor=fromKey(key);cursor.setDate(cursor.getDate()-1);let previous=dayKey(cursor),earliest=key;while(data.logs[previous]?.period||data.logs[previous]?.flow){const prev=data.logs[previous];if(prev.startDate)return prev.startDate;earliest=previous;cursor=fromKey(previous);cursor.setDate(cursor.getDate()-1);previous=dayKey(cursor)}return earliest}
function cycleMessage(key,log){const starts=cycleStarts(),prior=starts.filter(s=>s<=key),start=log.startDate||prior.at(-1)||(log.period?inferredStartDate(key):null);if(start&&key>=start){const range=periodRange(start),nextCycle=starts.find(s=>s>start),explicitEnd=Object.values(data.logs).map(v=>v?.endDate).filter(e=>e&&e>=start&&(!nextCycle||e<nextCycle)).sort()[0],end=explicitEnd||range?.key,active=(log.period||log.flow||log.startDate||!!end)&&(explicitEnd?key<=end:key<=end);if(active){const day=Math.max(1,Math.floor((fromKey(key)-fromKey(start))/86400000)+1);return `วันที่ ${day}`}}const next=predictedStart();if(!next)return 'บันทึกวันแรก';const days=Math.round((fromKey(next)-fromKey(key))/86400000);return days===0?'คาดว่าวันนี้':days>0?`อีก ${days} วัน`:`เลยกำหนด\n${Math.abs(days)} วัน`}
function renderToday(){const d=fromKey(selectedDate),log=dayLog();$('#todayDate').textContent=thaiDate(d,{day:'numeric',month:'long'});$('#periodToggle').checked=markActual(selectedDate);$('#flowSelect').value=log.flow||'';$('#startDate').value=log.startDate||cycleStarts().filter(s=>s<=selectedDate).at(-1)||'';$('#endDate').value=hasEndOn(selectedDate)?selectedDate:log.endDate||'';$('#noteText').value=log.note||'';renderChoices();
 renderFlowChoices();$('#cycleDay').textContent=cycleMessage(selectedDate,log);$('#periodStatus').textContent='';$('#prediction').textContent='';const last=cycleStarts().filter(s=>s<=selectedDate).at(-1);$('#endPeriodToday').hidden=!(last&&!actualPeriodEnd(last,cycleStarts().find(s=>s>last))&&selectedDate>=last);}
function markActual(key){const l=data.logs[key];if(l?.period||l?.startDate===key)return true;return Object.values(data.logs).some(v=>v.startDate&&v.endDate&&key>=v.startDate&&key<=v.endDate)}
function cycleWindowEnd(start,starts=cycleStarts()){const next=starts.find(s=>s>start),ends=Object.values(data.logs).map(v=>v?.endDate).filter(e=>e&&e>=start&&(!next||e<next)).sort();return ends[0]||periodRange(start)?.key||start}
function isEstimatedPeriodDay(key){const starts=cycleStarts(),cycle=Math.max(15,Math.min(60,Number(data.settings.cycleLength)||28)),period=Math.max(1,Math.min(15,Number(data.settings.periodLength)||5));for(const start of starts){if(key>=start&&key<=cycleWindowEnd(start,starts))return true}const next=predictedStart();if(!next||key<next)return false;const delta=Math.round((fromKey(key)-fromKey(next))/86400000),days=Math.min(period,15,cycle-1);return delta%cycle<days}
function renderCalendar(){const year=shownMonth.getFullYear(),month=shownMonth.getMonth();const label=new Intl.DateTimeFormat('th-TH',{month:'long',year:'numeric'}).format(shownMonth);$('#monthLabel').textContent=label;$('#homeMonthLabel').textContent=label;const offset=new Date(year,month,1).getDay(),count=new Date(year,month+1,0).getDate();let html='';for(let i=0;i<offset;i++)html+='<span></span>';for(let n=1;n<=count;n++){const key=dayKey(new Date(year,month,n,12));const cls=['calendar-day',markActual(key)?'actual':'',isEstimatedPeriodDay(key)?'estimate':'',key===selectedDate?'selected':'',key===dayKey(today)?'today':''].filter(Boolean).join(' ');html+=`<button class="${cls}" data-date="${key}">${n}</button>`}$('#calendarGrid').innerHTML=html;$('#homeCalendarGrid').innerHTML=html;renderSelectedPanel()}
function hasStartOn(key){return Object.values(data.logs).some(log=>log?.startDate===key)}
function hasEndOn(key){return Object.values(data.logs).some(log=>log?.endDate===key)}
function periodChoices(){
 const start=hasStartOn(selectedDate),end=hasEndOn(selectedDate);
 const row=(kind,label,active)=>`<div class="period-decision"><span>${label}</span><div class="decision-buttons"><button type="button" data-period-choice="${kind}" data-answer="yes" aria-pressed="${active}" class="${active?'chosen':''}">ใช่</button><button type="button" data-period-choice="${kind}" data-answer="no" aria-pressed="${!active}" class="${!active?'chosen':''}">ไม่</button></div></div>`;
 return row('start','เริ่มมีประจำเดือนวันนี้?',start)+row('end','ประจำเดือนหมดวันนี้?',end);
}
function savePeriodChoice(kind,yes){
 const key=selectedDate;
 if(kind==='start'){
  if(yes){
   const log=dayLog(key);log.startDate=key;log.period=true;data.logs[key]=log;
  }else if(hasStartOn(key)){
   const next=cycleStarts().find(start=>start>key);
   for(const log of Object.values(data.logs)){
    if(log?.startDate===key)log.startDate='';
    if(log?.endDate&&log.endDate>=key&&(!next||log.endDate<next))log.endDate='';
   }
   const log=data.logs[key];
   if(log){log.period=false;log.flow='';}
  }
 }else{
  if(yes){
   const start=cycleStarts().filter(s=>s<=key).at(-1);
   if(!start){toast('กรุณาเลือกวันที่เริ่มประจำเดือนก่อน');return false}
   const anchor=data.logs[start]||dayLog(start);
   replaceRecordedEnd(start,key,anchor);
   anchor.startDate=start;anchor.period=true;data.logs[start]=anchor;
  }else{
   for(const log of Object.values(data.logs))if(log?.endDate===key)log.endDate='';
  }
 }
 persist();refresh();syncPeriodReminder({requestPermission:true});
 if($('#periodDialog').open){$('#periodDialogDate').textContent=dateText(selectedDate);$('#periodDecisionDialog').innerHTML=periodChoices()}
 toast(yes?(kind==='start'?'บันทึกวันเริ่มแล้ว':'บันทึกวันหมดแล้ว'):(kind==='start'?'ยกเลิกวันเริ่มแล้ว':'ยกเลิกวันหมดแล้ว'));
 return true;
}
function renderSelectedPanel(){const l=dayLog(selectedDate),next=predictedStart(),estimated=isEstimatedPeriodDay(selectedDate);let status=markActual(selectedDate)?'บันทึกว่ามีประจำเดือน':estimated&&next?`คาดว่ามีประจำเดือน (${estimatedWindowText(next)})`:'ยังไม่มีบันทึกประจำเดือน';if(next&&selectedDate===next)status=`วันคาดการณ์เริ่มประจำเดือน · ${estimatedWindowText(next)}`;const upcoming=next?`รอบถัดไปคาดว่า ${estimatedWindowText(next)}`:'บันทึกวันเริ่มรอบเพื่อคำนวณรอบถัดไป';$('#selectedDayPanel').innerHTML=`<strong>${thaiDate(fromKey(selectedDate),{day:'numeric',month:'long',year:'numeric'})}</strong><div class="day-summary">${status}${l.flow?` · ${l.flow}`:''}</div>${periodChoices()}<div class="day-forecast">${upcoming}</div><button class="secondary-btn" id="editSelected">เปิดบันทึกวันนี้</button>`}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function renderHistory(){const keys=Object.keys(data.logs).filter(k=>{const l=data.logs[k];return l.period||l.startDate||l.note||l.symptoms?.length||l.moods?.length}).sort().reverse();$('#historyList').innerHTML=keys.length?keys.map(k=>{const l=data.logs[k];const summary=[l.flow,l.symptoms?.join(' · '),l.moods?.join(' · '),l.note].filter(Boolean).map(escapeHtml).join(' · ')||'บันทึกวันเริ่มรอบ';return `<article class="history-item"><div><strong>${thaiDate(fromKey(k),{day:'numeric',month:'long',year:'numeric'})}${l.period?' · มีประจำเดือน':''}</strong><small>${summary}</small></div><div class="history-actions"><button data-edit="${escapeHtml(k)}">แก้ไข</button><button class="danger" data-delete="${escapeHtml(k)}">ลบ</button></div></article>`}).join(''):'<div class="empty">ยังไม่มีบันทึกย้อนหลัง<br>บันทึกอาการหรือวันเริ่มรอบได้จากหน้า “วันนี้”</div>'}
function actualPeriodEnd(start, next){
 const ends=Object.values(data.logs).map(log=>log?.endDate).filter(end=>end&&end>=start&&(!next||end<next)).sort();
 return ends[0]||null;
}
function periodHistoryLabel(start,end){
 const first=fromKey(start);
 if(!end)return thaiDate(first,{day:'numeric',month:'short',year:'numeric'});
 const last=fromKey(end),sameYear=first.getFullYear()===last.getFullYear(),sameMonth=sameYear&&first.getMonth()===last.getMonth();
 if(sameMonth)return `${first.getDate()}–${thaiDate(last,{day:'numeric',month:'short',year:'numeric'})}`;
 if(sameYear)return `${thaiDate(first,{day:'numeric',month:'short'})}–${thaiDate(last,{day:'numeric',month:'short',year:'numeric'})}`;
 return `${thaiDate(first,{day:'numeric',month:'short',year:'numeric'})}–${thaiDate(last,{day:'numeric',month:'short',year:'numeric'})}`;
}
function renderStats(){
 const {starts,avg,period,durations}=cycleStats();
 const measuredCycleCount=Math.max(0,starts.length-1);
 // Until two actual cycle starts exist, show the configured cycle length as
 // the estimate. The summary card must agree with the prediction shown below.
 $('#avgCycle').textContent=starts.length?avg:'—';
 $('#avgCycleUnit').textContent=measuredCycleCount?'วัน · บันทึกจริง':starts.length?'วัน · ตั้งค่าไว้':'วัน';
 $('#avgPeriod').textContent=starts.length?period:'—';
 $('#avgPeriodUnit').textContent=starts.length?(durations.length?'วัน · บันทึกจริง':'วัน · ตั้งค่าไว้'):'วัน';
 const latest=measuredCycleCount?Math.round((fromKey(starts.at(-1))-fromKey(starts.at(-2)))/86400000):starts.length?avg:null;
 $('#latestCycle').textContent=latest??'—';
 $('#latestCycleUnit').textContent=measuredCycleCount?'วัน · บันทึกจริง':starts.length?'วัน · คาดการณ์':'วัน';
 const rows=starts.slice().reverse();
 $('#cycleHistory').innerHTML=rows.length?rows.map((start,i)=>{
  const end=actualPeriodEnd(start,rows[i-1]);
  const duration=end?Math.round((fromKey(end)-fromKey(start))/86400000)+1:null;
  const label=periodHistoryLabel(start,end);
  return `<div class="cycle-row"><span>${label}</span><strong>${duration?`${duration} วัน`:'ยังไม่ระบุวันหมด'}</strong></div>`;
 }).join(''):'<div class="empty">เมื่อบันทึกวันเริ่มรอบแล้ว ประวัติจะปรากฏที่นี่</div>';
 const intervals=starts.slice(1).map((s,i)=>({date:s,days:Math.round((fromKey(s)-fromKey(starts[i]))/86400000)})).filter(x=>x.days>=15&&x.days<=60);
 if(!intervals.length){
  $('#cycleChart').innerHTML=starts.length
   ?`<div class="cycle-wait"><strong>รอบถัดไปคาดว่า ${estimatedWindowText(predictedStart())}</strong><br>ตามค่าที่ตั้งไว้ ${Math.max(15,Math.min(60,Number(data.settings.cycleLength)||28))} วัน / ประจำเดือน ${Math.max(1,Math.min(15,Number(data.settings.periodLength)||5))} วัน<br><small>กราฟรอบจริงจะแสดงเมื่อบันทึกวันเริ่มรอบถัดไป</small></div>`
   :'<div class="cycle-wait">เมื่อบันทึกวันเริ่มรอบแล้ว กราฟจะแสดงที่นี่</div>';
 }else if(intervals.length===1){
  $('#cycleChart').innerHTML=`<div class="cycle-single"><span>รอบที่บันทึกได้</span><strong>${intervals[0].days} วัน</strong><div class="cycle-single-bar" aria-hidden="true"></div><small>จากวันเริ่มรอบแรกถึงวันเริ่มรอบถัดไป</small></div>`;
 }else{
  const values=intervals.map(x=>x.days),min=Math.min(...values)-4,max=Math.max(...values)+4;
  const points=values.map((v,i)=>`${20+i*260/(values.length-1)},${90-(v-min)/(max-min||1)*75}`).join(' ');
  const dots=values.map((v,i)=>`<circle cx="${20+i*260/(values.length-1)}" cy="${90-(v-min)/(max-min||1)*75}" r="4" fill="#e64c7c"/>`).join('');
  $('#cycleChart').innerHTML=`<svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-label="ความยาวรอบย้อนหลัง: ${values.join(', ')} วัน"><polyline points="${points}" fill="none" stroke="#e64c7c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg>`;
 }
}
function refresh(){renderToday();renderCalendar();renderHistory();renderStats()}
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2200)}
function goTodayFor(key){selectedDate=key;const selected=fromKey(key);shownMonth=new Date(selected.getFullYear(),selected.getMonth(),1);document.querySelector('[data-view="todayView"]').click()}
document.addEventListener('click',e=>{const decision=e.target.closest('[data-period-choice]');if(decision){savePeriodChoice(decision.dataset.periodChoice,decision.dataset.answer==='yes');return}const flow=e.target.closest('.flow-choice');if(flow){const l=dayLog();l.flow=flow.dataset.flow;l.period=true;l.startDate=l.startDate||inferredStartDate(selectedDate);data.logs[selectedDate]=l;persist();$('#periodToggle').checked=true;$('#flowSelect').value=l.flow;renderToday();renderCalendar();renderHistory();renderStats();syncPeriodReminder();toast(`บันทึกปริมาณ: ${l.flow}`);return}const choice=e.target.closest('.choice');if(choice){const l=dayLog(),arr=l[choice.dataset.group]||[],v=choice.dataset.value;l[choice.dataset.group]=arr.includes(v)?arr.filter(x=>x!==v):[...arr,v];data.logs[selectedDate]=l;persist();choice.classList.toggle('selected');return}const nav=e.target.closest('.nav-item');if(nav){const targetView=nav.dataset.view;bottomNav.dataset.view=targetView;$('#bottomNavArtwork').src=`assets/masters/${targetView.replace('View','')}-nav.jpg`;document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x===nav));document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x.id===targetView));if(targetView==='todayView')renderToday();else if(targetView==='calendarView')renderCalendar();else if(targetView==='notesView')renderHistory();else if(targetView==='statsView')renderStats();return}if(e.target.id==='editSelected')goTodayFor(selectedDate);const edit=e.target.closest('[data-edit]');if(edit)goTodayFor(edit.dataset.edit);const remove=e.target.closest('[data-delete]');if(remove&&confirm('ลบบันทึกวันนี้ออกจากเครื่องหรือไม่?')){delete data.logs[remove.dataset.delete];persist();refresh();toast('ลบบันทึกแล้ว')}const cal=e.target.closest('.calendar-day[data-date]');if(cal){selectedDate=cal.dataset.date;renderToday();renderCalendar();return}const month=e.target.closest('.mini-prev,.mini-next');if(month){shownMonth=new Date(shownMonth.getFullYear(),shownMonth.getMonth()+(month.classList.contains('mini-next')?1:-1),1);renderCalendar()}});
$('#saveBtn').addEventListener('click',()=>{const l=dayLog();l.flow=$('#flowSelect').value;l.startDate=$('#startDate').value;l.endDate=$('#endDate').value;l.period=$('#periodToggle').checked||!!l.flow||!!l.startDate;if(l.period&&!l.startDate)l.startDate=inferredStartDate(selectedDate);l.note=$('#noteText').value.trim();if(l.endDate&&!l.startDate){toast('กรุณาเลือกวันเริ่มรอบก่อน');return}if(l.startDate&&l.endDate&&l.endDate<l.startDate){toast('วันสุดท้ายต้องไม่อยู่ก่อนวันเริ่มรอบ');return}if(l.endDate)replaceRecordedEnd(l.startDate,l.endDate,l);if(!l.period&&!l.flow&&!l.startDate&&!l.endDate&&!l.note&&!(l.symptoms?.length)&&!(l.moods?.length))delete data.logs[selectedDate];else data.logs[selectedDate]=l;persist();refresh();syncPeriodReminder({requestPermission:true});toast('บันทึกเรียบร้อยแล้ว ♡')});
$('#notesAdd').onclick=()=>{goTodayFor(dayKey(today));setTimeout(()=>$('#noteText').focus(),0)};
const noteField=$('#noteText');noteField.addEventListener('focus',()=>document.body.classList.add('note-editing'));noteField.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==noteField)document.body.classList.remove('note-editing')},180));if(window.visualViewport)window.visualViewport.addEventListener('resize',()=>{if(document.activeElement===noteField)document.body.classList.add('note-editing')});
$('#prevMonth').onclick=()=>{shownMonth=new Date(shownMonth.getFullYear(),shownMonth.getMonth()-1,1);renderCalendar()};$('#nextMonth').onclick=()=>{shownMonth=new Date(shownMonth.getFullYear(),shownMonth.getMonth()+1,1);renderCalendar()};
$('#settingsBtn').onclick=()=>{$('#cycleLength').value=data.settings.cycleLength;$('#periodLength').value=data.settings.periodLength;$('#reminderDays').value=data.settings.reminderDays;$('#reminderTime').value=data.settings.reminderTime||'09:00';$('#hideDetails').checked=data.settings.hideDetails;$('#settingsDialog').showModal()};
document.querySelectorAll('.close').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
const openPeriod=()=>{$('#periodDialogDate').textContent=dateText(selectedDate);$('#periodDecisionDialog').innerHTML=periodChoices();$('#periodToggle').checked=markActual(selectedDate);$('#flowSelect').value=dayLog().flow||'';$('#startDate').value=dayLog().startDate||cycleStarts().filter(s=>s<=selectedDate).at(-1)||'';$('#endDate').value=hasEndOn(selectedDate)?selectedDate:dayLog().endDate||'';$('#periodDialog').showModal()};
$('#flowSelect').onchange=()=>{if(!$('#flowSelect').value)return;$('#periodToggle').checked=true;const l=dayLog();if(!$('#startDate').value)$('#startDate').value=l.startDate||inferredStartDate(selectedDate)};
$('#periodOpen').onclick=openPeriod;$('#periodOpenSecondary').onclick=openPeriod;
function replaceRecordedEnd(start, end, current){
 const next=cycleStarts().find(s=>s>start);
 for(const log of Object.values(data.logs)){
  if(log.endDate&&log.endDate>=start&&(!next||log.endDate<next))log.endDate='';
 }
 current.endDate=end;
}
function setEndOnSelected(){
 const start=$('#startDate').value||cycleStarts().filter(s=>s<=selectedDate).at(-1);
 if(!start||selectedDate<start){toast('กรุณาบันทึกวันเริ่มก่อน');return false}
 $('#startDate').value=start;$('#endDate').value=selectedDate;$('#periodToggle').checked=true;return true;
}
$('#endOnSelected').onclick=setEndOnSelected;
$('#endPeriodToday').onclick=()=>{openPeriod();if(setEndOnSelected())$('#periodDone').click()};
$('#periodOpen').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openPeriod()}};
$('#periodDone').onclick=()=>{const l=dayLog();l.flow=$('#flowSelect').value;l.startDate=$('#startDate').value;l.endDate=$('#endDate').value;l.period=$('#periodToggle').checked||!!l.flow||!!l.startDate;if(l.period&&!l.startDate)l.startDate=inferredStartDate(selectedDate);if(l.endDate&&(!l.startDate||l.endDate<l.startDate)){toast(l.startDate?'วันสุดท้ายต้องไม่อยู่ก่อนวันเริ่มรอบ':'กรุณาเลือกวันเริ่มรอบก่อน');return}if(l.endDate)replaceRecordedEnd(l.startDate,l.endDate,l);if(!l.period&&!l.flow&&!l.startDate&&!l.endDate&&!l.note&&!(l.symptoms?.length)&&!(l.moods?.length))delete data.logs[selectedDate];else data.logs[selectedDate]=l;persist();$('#periodDialog').close();refresh();syncPeriodReminder({requestPermission:true});toast('บันทึกรอบเดือนแล้ว')};
$('#settingsSave').onclick=(e)=>{e.preventDefault();data.settings={cycleLength:clamp($('#cycleLength').value,15,60,28),periodLength:clamp($('#periodLength').value,1,15,5),reminderDays:clamp($('#reminderDays').value,0,10,1),reminderTime:$('#reminderTime').value||'09:00',hideDetails:$('#hideDetails').checked};persist();$('#settingsDialog').close();refresh();syncPeriodReminder({requestPermission:true});toast('บันทึกการตั้งค่าแล้ว')};function clamp(v,min,max,fallback){const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback}
$('#exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`cycle-buddy-backup-${dayKey(today)}.json`;a.click();URL.revokeObjectURL(a.href)};
$('#importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const parsed=JSON.parse(await file.text());if(!parsed.logs||!parsed.settings)throw Error();if(confirm('นำเข้าข้อมูลนี้แทนข้อมูลปัจจุบันหรือไม่?')){data=parsed;persist();refresh();syncPeriodReminder();$('#settingsDialog').close();toast('นำเข้าข้อมูลแล้ว')}}catch{toast('ไฟล์นี้ไม่ใช่ข้อมูลสำรองที่รองรับ')}e.target.value=''};
const PERIOD_REMINDER_ID=26112601;
async function syncPeriodReminder({requestPermission=false}={}){
 const plugin=window.PinkBearLocalNotifications;
 if(!plugin){if(requestPermission)toast('การแจ้งเตือนจะทำงานในแอป Pink Bear บนโทรศัพท์');return}
 try{
  const pending=await plugin.getPending();
  if(pending.notifications.some(n=>n.id===PERIOD_REMINDER_ID))await plugin.cancel({notifications:[{id:PERIOD_REMINDER_ID}]});
  const next=predictedStart(),days=Number(data.settings.reminderDays)||0;
  if(!next||days<=0)return;
  const fireAt=fromKey(next);fireAt.setDate(fireAt.getDate()-days);
  const [hour,minute]=(data.settings.reminderTime||'09:00').split(':').map(Number);fireAt.setHours(hour||0,minute||0,0,0);
  const now=new Date();
  if(fireAt<=now){if(dayKey(fireAt)===dayKey(now)&&next>=dayKey(now))fireAt.setTime(now.getTime()+60000);else return}
  let permission=await plugin.checkPermissions();
  if(permission.display!=='granted'){
   if(!requestPermission)return;
   permission=await plugin.requestPermissions();
   if(permission.display!=='granted'){toast('ยังไม่ได้อนุญาตการแจ้งเตือน กรุณาเปิดสิทธิ์ให้แอป Pink Bear');return}
  }
  const dateLabel=thaiDate(fromKey(next),{day:'numeric',month:'long'});
  await plugin.schedule({notifications:[{id:PERIOD_REMINDER_ID,title:'Pink Bear · เตือนรอบเดือน',body:`ใกล้ถึงวันที่คาดว่าประจำเดือนจะมา ${dateLabel}`,schedule:{at:fireAt},isExactNotification:false,autoCancel:true}]});
 }catch(error){console.error('Cycle reminder scheduling failed',error);if(requestPermission)toast('ตั้งการแจ้งเตือนไม่สำเร็จ กรุณาตรวจสิทธิ์แจ้งเตือนของแอป')}
}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
refresh();syncPeriodReminder();

