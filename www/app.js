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
const validDateKey=key=>/^\d{4}-\d{2}-\d{2}$/.test(key||'')&&dayKey(fromKey(key))===key;
const addDays=(key,n)=>{const d=fromKey(key);d.setDate(d.getDate()+n);return dayKey(d)};
const daysBetween=(a,b)=>Math.round((fromKey(b)-fromKey(a))/86400000);
const formatDate=(key,options={day:'numeric',month:'short',year:'numeric'})=>new Intl.DateTimeFormat('th-TH',options).format(fromKey(key));
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(value,min,max,fallback)=>{const n=Number(value);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback};

let data=loadData();
let selectedDate=dayKey(today);
let shownMonth=new Date(today.getFullYear(),today.getMonth(),1,12);
let dailyDraft=null;
let androidReminder={enabled:false,date:''};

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
 return migrateSavedData(saved);
}
function migrateSavedData(saved){
 const logs=saved.logs,settings={...DEFAULTS,...saved.settings};
 for(const key of Object.keys(logs).sort()){
  const log=logs[key];if(!log||typeof log!=='object')continue;
  if(log.flow&&!log.periodExcluded)log.period=true;
  if(!log.periodExcluded&&(log.period||log.flow)&&!log.startDate){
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
  localStorage.setItem(DATA_KEY,raw);
  try{localStorage.setItem(RECOVERY_KEY,raw)}catch{}
  return true;
 }catch(error){console.error('Petal Cycle data save failed',error);toast('บันทึกข้อมูลไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บในเครื่อง');return false}
}
function emptyLog(){return {period:false,flow:'',symptoms:[],moods:[],note:'',startDate:'',endDate:''}}
function dayLog(key=selectedDate){return data.logs[key]||emptyLog()}
function ensureLog(key){if(!data.logs[key])data.logs[key]=emptyLog();const log=data.logs[key];if(!Array.isArray(log.symptoms))log.symptoms=[];if(!Array.isArray(log.moods))log.moods=[];return log}
function currentCycleLength(){return clamp(data.settings.cycleLength,15,60,28)}
function configuredPeriodLength(){return clamp(data.settings.periodLength,1,15,5)}
function cycleStarts(){
 const candidates=[...new Set(Object.values(data.logs).map(log=>log?.startDate).filter(key=>/^\d{4}-\d{2}-\d{2}$/.test(key||'')))].sort();
 return candidates.filter(validDateKey);
}
function cycleIntervals(){
 const starts=cycleStarts();return starts.slice(1).map((date,i)=>({start:starts[i],date,days:daysBetween(starts[i],date)})).filter(item=>item.days>0);
}
function effectiveCycleLength(){return Math.round(currentCycleLength())}
function predictedStart(){const starts=cycleStarts();return starts.length?addDays(starts.at(-1),effectiveCycleLength()):null}
// Project the cycle directly for the requested calendar date instead of
// materializing a limited list of future occurrences.
function projectionAt(key){
 const first=predictedStart(),cycle=Math.round(effectiveCycleLength());
 if(!first||!Number.isFinite(cycle)||cycle<1)return null;
 const elapsed=daysBetween(first,key);
 if(!Number.isFinite(elapsed))return null;
 const untilNearestFertileStart=Math.max(0,Math.ceil((elapsed+14)/cycle))*cycle-elapsed;
 return {
  inPeriod:elapsed>=0&&elapsed%cycle<configuredPeriodLength(),
  fertile:untilNearestFertileStart>=14&&untilNearestFertileStart<=19,
  next:()=>addDays(first,Math.max(0,Math.ceil(elapsed/cycle))*cycle)
 };
}
function cycleEnd(start){
 const next=recordedStartKeys().find(date=>date>start);
 const ends=Object.values(data.logs).map(log=>log?.endDate).filter(date=>validDateKey(date)&&date>=start&&(!next||date<next)).sort();return ends[0]||null;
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
function actualDuration(start){const end=actualEndForStart(start);if(!end)return null;const days=daysBetween(start,end)+1;return days>=1?days:null}
function isActualDay(key){
 for(const start of cycleStarts()){const end=actualEndForStart(start);if(end&&key>=start&&key<=end)return true;if(!end&&key>=start&&(!cycleStarts().find(item=>item>start)||key<cycleStarts().find(item=>item>start))){const observed=Object.entries(data.logs).filter(([date,log])=>log?.startDate===start&&(log.period||log.flow)&&validDateKey(date)).map(([date])=>date).sort().at(-1)||start;if(key<=observed)return true}}
 return false;
}
function dateMarks(key){
 let actual=isActualDay(key),forecast=false,fertile=false;
 const starts=cycleStarts();
 for(const start of starts){
  const end=actualEndForStart(start);
  if(!end&&key>=start&&key<=periodEstimateEnd(start)&&!actual)forecast=true;
 }
 if(!actual){
  const projection=projectionAt(key);
  forecast=Boolean(forecast||projection?.inPeriod);
  fertile=Boolean(projection?.fertile);
 }else forecast=false;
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
 if(marks.actual){const log=data.logs[key]||{};if(hasStartOn(key)&&hasEndOn(key))return 'วันเริ่มและวันสุดท้ายของรอบ';if(hasStartOn(key))return 'วันเริ่มประจำเดือน';if(hasEndOn(key))return 'วันสุดท้ายของรอบ';return `${log.flow?`ประจำเดือนจริง · ${log.flow}`:'ประจำเดือนจริง'}`}
 if(marks.forecast)return 'คาดว่ามีประจำเดือน';
 if(marks.fertile)return 'ช่วงเจริญพันธุ์โดยประมาณ';
 const next=key>dayKey(today)?projectionAt(key)?.next():predictedStart();if(next){const left=daysBetween(key,next);return left>=0?`คาดว่ารอบถัดไป ${rangeText(next)}`:`เลยกำหนด ${Math.abs(left)} วัน`}
 return 'ยังไม่มีบันทึกประจำเดือน';
}
function hasStartOn(key){return Object.values(data.logs).some(log=>log?.startDate===key)}
function hasEndOn(key){return Object.values(data.logs).some(log=>log?.endDate===key)}

function renderFlowChoices(){
 const selected=dayLog(dayKey(today)).flow||'';
 $('#flowChoices').innerHTML=['มาก','ปานกลาง','น้อย'].map(label=>`<button type="button" class="flow-choice ${selected===label?'selected':''}" data-flow="${label}" aria-label="ปริมาณประจำเดือน ${label}" aria-pressed="${selected===label}"></button>`).join('');
}
/* Optical centering from the released Noto glyph ink bounds, independent of
   native Android font ascenders, text size settings, or CSS baseline. */
const PETAL_DAY_GLYPHS=[["M535 357Q535 242 510.5 160.0Q486 78 431.5 34.0Q377 -10 285 -10Q156 -10 96.0 87.5Q36 185 36 357Q36 473 60.0 555.0Q84 637 139.0 681.0Q194 725 285 725Q413 725 474.0 628.0Q535 531 535 357ZM186 357Q186 235 207.0 173.5Q228 112 285 112Q341 112 363.0 173.0Q385 234 385 357Q385 479 363.0 541.0Q341 603 285 603Q228 603 207.0 541.0Q186 479 186 357Z",36,-10,535,725],["M413 0H262V413Q262 439 263.5 481.0Q265 523 266 555Q261 549 244.5 533.5Q228 518 214 506L132 440L59 531L289 714H413Z",59,0,413,714],["M539 0H40V105L219 286Q273 342 306.0 379.5Q339 417 354.0 447.5Q369 478 369 513Q369 556 345.5 577.0Q322 598 282 598Q241 598 202.0 579.0Q163 560 120 525L38 622Q69 649 103.5 672.0Q138 695 183.5 709.5Q229 724 293 724Q363 724 413.5 698.5Q464 673 491.5 629.5Q519 586 519 531Q519 472 495.5 423.0Q472 374 427.5 326.0Q383 278 320 220L228 134V127H539Z",38,0,539,724],["M511 554Q511 480 466.5 436.0Q422 392 357 376V373Q443 363 487.5 321.0Q532 279 532 208Q532 146 501.5 96.5Q471 47 407.5 18.5Q344 -10 244 -10Q128 -10 38 29V157Q84 134 134.5 122.0Q185 110 228 110Q309 110 341.5 138.0Q374 166 374 217Q374 247 359.0 267.5Q344 288 306.5 298.5Q269 309 202 309H148V425H203Q269 425 303.5 437.5Q338 450 350.5 471.5Q363 493 363 521Q363 559 339.5 580.5Q316 602 261 602Q210 602 172.5 584.5Q135 567 109 550L39 654Q81 684 137.5 704.0Q194 724 272 724Q382 724 446.5 679.5Q511 635 511 554Z",38,-10,532,724],["M555 148H469V0H322V148H17V253L330 714H469V265H555ZM322 386Q322 409 323.0 442.0Q324 475 325.5 503.5Q327 532 328 541H324Q315 521 305.0 502.0Q295 483 281 463L150 265H322Z",17,0,555,714],["M300 456Q365 456 416.0 431.0Q467 406 496.5 358.0Q526 310 526 239Q526 123 454.0 56.5Q382 -10 241 -10Q185 -10 135.5 0.0Q86 10 49 29V159Q86 140 138.0 126.5Q190 113 236 113Q303 113 338.5 140.5Q374 168 374 226Q374 334 231 334Q203 334 173.0 328.5Q143 323 123 318L63 350L90 714H477V586H222L209 446Q226 449 245.5 452.5Q265 456 300 456Z",49,-10,526,714],["M35 303Q35 365 44.0 425.0Q53 485 75.5 538.5Q98 592 138.5 633.5Q179 675 241.5 698.5Q304 722 393 722Q414 722 442.0 720.5Q470 719 489 715V594Q470 599 447.5 601.5Q425 604 403 604Q314 604 265.5 576.0Q217 548 197.0 497.5Q177 447 174 381H180Q200 416 237.5 440.0Q275 464 335 464Q429 464 484.0 405.0Q539 346 539 238Q539 122 473.5 56.0Q408 -10 296 -10Q223 -10 164.0 23.5Q105 57 70.0 126.5Q35 196 35 303ZM293 111Q337 111 365.0 141.5Q393 172 393 236Q393 288 369.0 318.0Q345 348 296 348Q263 348 238.0 333.5Q213 319 199.0 296.0Q185 273 185 249Q185 216 197.0 184.5Q209 153 233.5 132.0Q258 111 293 111Z",35,-10,539,722],["M111 0 379 587H27V714H539V619L269 0Z",27,0,539,714],["M286 723Q348 723 399.5 704.0Q451 685 482.5 647.0Q514 609 514 551Q514 487 477.5 445.5Q441 404 386 377Q424 357 458.5 330.5Q493 304 514.5 268.5Q536 233 536 185Q536 126 504.5 82.0Q473 38 416.5 14.0Q360 -10 286 -10Q166 -10 100.5 41.0Q35 92 35 181Q35 255 75.0 300.0Q115 345 172 373Q124 403 90.5 445.5Q57 488 57 552Q57 609 89.0 647.0Q121 685 173.5 704.0Q226 723 286 723ZM285 613Q248 613 223.5 594.0Q199 575 199 540Q199 503 225.0 480.0Q251 457 286 440Q320 456 346.0 478.5Q372 501 372 540Q372 575 347.5 594.0Q323 613 285 613ZM175 190Q175 151 202.5 126.0Q230 101 284 101Q340 101 368.0 125.0Q396 149 396 189Q396 216 380.0 236.5Q364 257 340.5 273.5Q317 290 292 304L279 311Q233 289 204.0 260.0Q175 231 175 190Z",35,-10,536,723],["M536 409Q536 348 527.0 287.5Q518 227 495.5 173.5Q473 120 432.5 78.5Q392 37 329.5 13.5Q267 -10 178 -10Q157 -10 129.0 -8.5Q101 -7 82 -3V118Q102 114 124.0 111.0Q146 108 168 108Q257 108 305.5 136.5Q354 165 374.0 215.0Q394 265 397 331H391Q370 296 335.5 272.0Q301 248 233 248Q142 248 87.0 307.0Q32 366 32 474Q32 590 97.5 656.0Q163 722 275 722Q348 722 407.0 688.5Q466 655 501.0 585.5Q536 516 536 409ZM278 601Q234 601 206.0 571.0Q178 541 178 476Q178 424 202.0 394.0Q226 364 275 364Q309 364 333.5 379.0Q358 394 372.0 416.5Q386 439 386 463Q386 496 374.0 528.0Q362 560 338.0 580.5Q314 601 278 601Z",32,-10,536,722]];
const PETAL_FLIP_GLYPHS=[["M280 -10Q189 -10 135.0 36.0Q81 82 57.5 165.0Q34 248 34 359Q34 470 57.5 552.0Q81 634 135.0 679.0Q189 724 281 724Q368 724 421.5 679.0Q475 634 500.0 551.5Q525 469 525 358Q525 247 500.0 164.5Q475 82 421.0 36.0Q367 -10 280 -10ZM280 55Q336 55 353.0 135.0Q370 215 370 358Q370 501 353.0 580.0Q336 659 281 659Q225 659 207.0 580.0Q189 501 189 358Q189 215 207.0 135.0Q225 55 280 55Z",34,-10,525,724],["M97 0V53H179Q205 53 217.0 67.0Q229 81 229 118V619Q191 573 160.5 544.0Q130 515 100 515Q76 515 59.0 535.0Q42 555 42 589Q72 597 109.5 613.0Q147 629 196 666L266 718H378V118Q378 87 388.0 70.0Q398 53 429 53H510V0Z",42,0,510,718],["M35 0V103L183 254Q245 317 278.0 365.0Q311 413 324.0 457.0Q337 501 337 553Q337 610 316.0 636.5Q295 663 259 663Q208 663 187.5 619.5Q167 576 167 490Q110 490 74.5 512.5Q39 535 39 589Q39 625 63.5 656.0Q88 687 137.0 705.5Q186 724 259 724Q371 724 429.5 679.5Q488 635 488 558Q488 523 475.5 490.0Q463 457 434.0 418.0Q405 379 355.0 327.5Q305 276 230 205L130 110H363Q427 110 446 179L454 210H513L508 0Z",35,0,513,724],["M243 -10Q168 -10 120.5 7.0Q73 24 50.5 51.5Q28 79 28 110Q28 148 53.5 168.0Q79 188 113 188Q113 124 147.0 92.0Q181 60 236 60Q269 60 297.0 73.0Q325 86 342.0 118.0Q359 150 359 207Q359 264 319.0 301.0Q279 338 204 338H142V400H208Q273 400 304.0 440.5Q335 481 335 547Q335 601 314.0 632.0Q293 663 252 663Q216 663 197.5 640.5Q179 618 172.5 582.5Q166 547 166 508Q104 508 70.0 529.5Q36 551 36 597Q36 650 92.0 687.0Q148 724 257 724Q364 724 426.0 681.5Q488 639 488 561Q488 494 444.0 448.5Q400 403 335 381Q375 374 416.0 354.5Q457 335 485.0 299.5Q513 264 513 206Q513 145 490.5 103.5Q468 62 429.5 37.0Q391 12 343.0 1.0Q295 -10 243 -10Z",28,-10,513,724],["M180 0V53H208Q242 53 266.0 65.5Q290 78 290 125V186H13V247L297 714H436V252H540V186H436V125Q436 78 460.0 65.5Q484 53 518 53H531V0ZM83 252H290V427Q290 471 291.5 522.0Q293 573 297 619Q292 607 281.5 587.0Q271 567 258.5 544.5Q246 522 235.0 503.0Q224 484 218 475Z",13,0,540,714],["M245 -10Q170 -10 125.0 7.5Q80 25 60.0 52.5Q40 80 40 111Q40 146 62.0 163.0Q84 180 120 180Q120 152 130.5 124.0Q141 96 165.0 78.0Q189 60 230 60Q263 60 291.0 74.5Q319 89 336.0 124.0Q353 159 353 220Q353 295 317.5 331.5Q282 368 217 368Q179 368 154.0 362.5Q129 357 106 350L60 368L92 714H470L475 532H418L410 566Q406 584 397.0 594.0Q388 604 364 604H156L140 419Q156 425 187.5 429.5Q219 434 250 434Q366 434 436.0 380.5Q506 327 506 220Q506 155 482.5 111.0Q459 67 420.5 40.5Q382 14 336.0 2.0Q290 -10 245 -10Z",40,-10,506,714],["M293 -10Q219 -10 163.0 26.5Q107 63 76.0 138.5Q45 214 45 330Q45 413 62.5 484.5Q80 556 115.0 609.5Q150 663 204.0 693.5Q258 724 330 724Q395 724 433.5 708.5Q472 693 489.5 668.0Q507 643 507 614Q507 583 480.0 559.5Q453 536 387 536Q387 566 381.5 596.0Q376 626 362.0 645.5Q348 665 321 665Q262 665 227.0 596.5Q192 528 186 401Q206 415 239.5 426.5Q273 438 324 438Q415 438 469.5 383.5Q524 329 524 231Q524 124 465.5 57.0Q407 -10 293 -10ZM296 56Q334 56 356.5 95.5Q379 135 379 221Q379 302 354.5 339.5Q330 377 287 377Q260 377 229.5 361.5Q199 346 186 329Q187 185 218.5 120.5Q250 56 296 56Z",45,-10,524,724],["M125 0 391 605H168Q116 605 110 554L104 504H44L49 714H526V665L250 0Z",44,0,526,714],["M273 -10Q190 -10 136.0 16.0Q82 42 56.0 85.5Q30 129 30 182Q30 247 70.5 287.5Q111 328 177 361Q117 396 85.0 440.0Q53 484 53 542Q53 589 75.0 630.5Q97 672 148.0 698.0Q199 724 285 724Q391 724 444.5 674.5Q498 625 498 549Q498 489 461.5 454.0Q425 419 363 387Q453 344 491.0 297.0Q529 250 529 189Q529 95 461.5 42.5Q394 -10 273 -10ZM302 421Q339 442 355.5 472.0Q372 502 372 551Q372 580 361.5 606.0Q351 632 330.5 649.0Q310 666 279 666Q238 666 216.0 634.0Q194 602 194 554Q194 502 222.0 473.5Q250 445 302 421ZM278 47Q329 47 359.5 82.0Q390 117 390 172Q390 221 355.5 253.5Q321 286 244 321Q210 299 187.5 265.0Q165 231 165 178Q165 120 196.0 83.5Q227 47 278 47Z",30,-10,529,724],["M227 -10Q167 -10 131.0 6.5Q95 23 79.0 49.0Q63 75 63 103Q63 125 75.0 140.0Q87 155 112 160Q126 115 154.0 84.0Q182 53 232 53Q362 53 373 343Q351 314 316.0 294.5Q281 275 231 275Q145 275 90.0 328.0Q35 381 35 482Q35 554 62.5 608.5Q90 663 141.5 693.5Q193 724 264 724Q337 724 393.0 689.0Q449 654 481.5 580.0Q514 506 514 388Q514 306 498.0 233.5Q482 161 447.5 106.5Q413 52 358.5 21.0Q304 -10 227 -10ZM274 347Q309 347 334.0 365.5Q359 384 373 414Q372 542 344.0 599.5Q316 657 270 657Q227 657 203.5 614.5Q180 572 180 488Q180 347 274 347Z",35,-10,514,724]];
function petalDigits(value,flip=false){
 const source=flip?PETAL_FLIP_GLYPHS:PETAL_DAY_GLYPHS;
 const glyphs=[...String(value)].map(c=>source[Number(c)]),gap=54;
 let left=-(glyphs.reduce((sum,g)=>sum+g[3]-g[1],0)+gap*(glyphs.length-1))/2;
 const paths=glyphs.map(([path,x,y,X,Y])=>{
  const dx=left-x,dy=(y+Y)/2;left+=X-x+gap;
  return `<path d="${path}" transform="translate(${dx} ${dy}) scale(1 -1)"/>`;
 }).join('');
 return `<svg viewBox="-650 -450 1300 900" aria-hidden="true" focusable="false" fill="currentColor">${paths}</svg>`;
}
function renderToday(){
 const key=dayKey(today),latest=cycleStarts().filter(start=>start<=key).at(-1),end=latest?actualEndForStart(latest):null,next=predictedStart();
 const actualDay=latest?daysBetween(latest,key)+1:null,left=next?daysBetween(key,next):null;
 $('#todayDate').textContent=formatDate(key,{day:'numeric',month:'long'});
 const active=Boolean(latest&&(end?key<end:(actualDay<=configuredPeriodLength()||isActualDay(key))));
 const endedToday=Boolean(end===key), board=active?actualDay:left===null?null:Math.max(0,left);
 const boardLabel=active?'เริ่มมี':left===null?'รอบถัดไป':left<0?'เลยกำหนด (วัน)':'เหลืออีก';
 const value=board===null?'—':String(left!==null&&left<0&&!active?Math.abs(left):board);
 $('#petalBoardCaption').textContent=boardLabel;
 $('#petalDateNumber').dataset.length=value.length;
 $('#petalDateNumber').setAttribute('aria-label',active?'วันที่ '+value+' ของรอบเดือน':board===null?'ยังไม่มีข้อมูลรอบถัดไป':left<0?'เลยกำหนด '+value+' วัน':'อีก '+value+' วัน ถึงรอบถัดไป');
 $('#petalDateNumber').innerHTML=value==='—'?'<span class="petal-board-dash">—</span>':'<span class="pb-visually-hidden">'+value+'</span>'+[...value].map(d=>'<span class="petal-today-digit">'+petalDigits(d,true)+'</span>').join('');
 $('#petalDayRail').innerHTML=Array.from({length:7},(_,index)=>{
   const day=addDays(key,index-3),label=formatDate(day,{weekday:'long',day:'numeric',month:'long'});
   return `<button type="button" data-petal-date="${day}" aria-label="${escapeHtml(label)}"${day===key?' aria-current="date"':''}>${fromKey(day).getDate()}</button>`;
 }).join('');
 const shortDate=day=>day?formatDate(day,{day:'numeric',month:'short'}):'—';
 $('#petalStartDate').textContent=shortDate(latest);
 $('#petalEndDate').textContent=shortDate(end);
 $('#cycleDay').textContent='วันนี้ '+formatDate(key,{day:'numeric',month:'long'});
 $('#prediction').classList.toggle('petal-today-active-status',active);
 $('#prediction').classList.toggle('petal-today-forecast-status',!active&&!endedToday&&left!==null&&left>0);
 const predictions=active?['กำลังมี','ประจำเดือน']
  :endedToday?['สิ้นสุดรอบวันนี้','รอบหน้า '+shortDate(next)]
  :left===null?['ยังไม่มีบันทึก','แตะวันเริ่มรอบ']
  :left<0?['เลยวันคาดการณ์','ตรวจวันเริ่มรอบ']
  :left===0?['คาดว่าวันนี้','ถึงรอบถัดไป']
  :['คาดว่า','รอบถัดไป',shortDate(next)];
 $('#prediction').innerHTML=predictions.map(line=>'<span>'+escapeHtml(line)+'</span>').join('');
 const startedToday=hasStartOn(key),canEnd=Boolean(latest&&!end&&key>=latest);
 $('#startPeriodState').textContent=startedToday?'✓':'';
 $('#endPeriodState').textContent=end&&key===end?'✓':'';
 $('#startPeriodToday').setAttribute('aria-label','เลือกหรือแก้ไขวันเริ่มรอบ');
 $('#endPeriodToday').setAttribute('aria-label','เลือกหรือแก้ไขวันสิ้นสุดรอบ');
 $('#startPeriodToday').classList.toggle('is-complete',startedToday);
 $('#endPeriodToday').classList.toggle('is-complete',Boolean(end&&key===end));
 renderFlowChoices();
}
function renderCalendar(){
 const year=shownMonth.getFullYear(),month=shownMonth.getMonth();
 $('#monthLabel').innerHTML=`<span>${escapeHtml(new Intl.DateTimeFormat('th-TH',{month:'long'}).format(shownMonth))}</span><span>${year+543}</span>`;
 const starts=cycleStarts(),round=starts.findLastIndex(start=>fromKey(start).getFullYear()===year&&fromKey(start).getMonth()===month);
 $('#petalCalendarRound').innerHTML=`<span>รอบที่</span><span>${round<0?'—':round+1}</span>`;
 const offset=new Date(year,month,1,12).getDay(),days=new Date(year,month+1,0,12).getDate();let cells='';
 for(let i=0;i<offset;i++)cells+='<span class="calendar-empty" aria-hidden="true"></span>';
 for(let day=1;day<=days;day++){
  const key=dayKey(new Date(year,month,day,12)),marks=dateMarks(key),classes=['calendar-day',marks.actual?'actual':'',hasStartOn(key)?'period-start':'',hasEndOn(key)?'period-end':'',marks.forecast?'estimate':'',marks.fertile?'fertile':'',marks.today?'today':'',key===selectedDate?'selected':''].filter(Boolean).join(' ');
  const aria=[formatDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'}),marks.actual?'ประจำเดือนจริง':'',hasStartOn(key)?'วันเริ่ม':'',hasEndOn(key)?'วันหมด':'',marks.forecast?'คาดการณ์ประจำเดือน':'',marks.fertile?'ช่วงเจริญพันธุ์':''].filter(Boolean).join(' · ');
  cells+=`<button type="button" class="${classes}" data-date="${key}" role="gridcell" aria-label="${escapeHtml(aria)}" aria-selected="${key===selectedDate}"${marks.today?' aria-current="date"':''}><span class="pb-visually-hidden">${day}</span><span class="petal-calendar-numeral" aria-hidden="true">${petalDigits(day)}</span>${hasStartOn(key)||hasEndOn(key)?'<span class="period-edge-label">'+(hasStartOn(key)&&hasEndOn(key)?'เริ่ม/หมด':hasStartOn(key)?'เริ่ม':'หมด')+'</span>':''}</button>`;
 }
 const used=offset+days,rows=Math.max(4,Math.ceil(used/7));
 for(let i=used;i<rows*7;i++)cells+='<span class="calendar-empty" aria-hidden="true"></span>';
 const grid=$('#calendarGrid');grid.style.setProperty('--petal-calendar-rows',rows);grid.innerHTML=cells;
 renderCalendarReminder();renderSelectedPanel();
}
function renderSelectedPanel(){
 if(!selectedDate){ $('#selectedDayPanel').replaceChildren();return; }
 const key=selectedDate,marks=dateMarks(key),status=daySummary(key),hasPeriod=marks.actual||marks.forecast;
 $('#selectedDayPanel').innerHTML=`<div class="selected-day-copy"><strong>${escapeHtml(formatDate(key,{weekday:'short',day:'numeric',month:'short',year:'numeric'}))}</strong><span>${escapeHtml(status)}</span></div><button type="button" id="editSelected" aria-label="บันทึกวันประจำเดือน">${hasPeriod?'แก้ไขวัน':'บันทึกวัน'}</button>`;
}
function periodChoices(){
 const start=$('#startDate').value===selectedDate,end=$('#endDate').value===selectedDate;
 const row=(kind,label,active)=>`<div class="period-decision"><span>${label}</span><div class="decision-buttons"><button type="button" data-period-choice="${kind}" data-answer="yes" class="${active?'chosen':''}" aria-pressed="${active}">ใช่</button><button type="button" data-period-choice="${kind}" data-answer="no" class="${!active?'chosen':''}" aria-pressed="${!active}">ไม่</button></div></div>`;
 return row('start','ประจำเดือนเริ่มวันนี้?',start)+row('end','ประจำเดือนหมดวันนี้?',end);
}
function periodFormStatus(message=''){
 const status=$('#periodFormStatus');status.textContent=message;status.hidden=!message;
}
function openPeriodDialog(key=selectedDate,noteKey=key,mode='calendar'){
 const dialog=$('#periodDialog');
 if(!validDateKey(key))key=dayKey(today);
 dialog.dataset.noteKey=noteKey||key;dialog.dataset.mode=mode;
 periodFormStatus();selectedDate=key;
 $('#periodDialogDate').textContent=formatDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 renderReminderDialog(key);
 $('#flowSelect').value=dayLog(key).flow||'';
 const candidate=cycleStarts().filter(start=>start<=key).at(-1);
 const candidateEnd=candidate?actualEndForStart(candidate):null;
 const editingStart=mode==='new'?'':candidate&&(key===candidate||mode==='edit'||!candidateEnd||key<=candidateEnd)?candidate:'';
 $('#periodRemove').hidden=!editingStart;$('#periodNew').hidden=!editingStart;
 dialog.dataset.editingStart=editingStart;
 dialog.dataset.explicitStartNo='';
 $('#startDate').value=editingStart;
 $('#endDate').value=editingStart?actualEndForStart(editingStart)||'':'';
 dialog.dataset.originalEnd=$('#endDate').value;
 $('#periodDecisionDialog').innerHTML=periodChoices();
 dialog.showModal();
}
function replaceRecordedEnd(start,end,anchor){
 // Do not absorb the next recorded start, even if it is too close to
 // count toward averages. An entry can be corrected on any date.
 const next=recordedStartKeys().find(item=>item>start);
 for(const [date,log] of Object.entries(data.logs)){
  if(log?.endDate&&log.endDate>=start&&(!next||log.endDate<next))log.endDate='';
  if(log?.startDate===start&&date>end){log.startDate='';log.period=false;log.periodExcluded=true;}
 }
 anchor.endDate=end;anchor.startDate=start;anchor.period=true;delete anchor.periodExcluded;
}
function recordedStartKeys(){
 return [...new Set(Object.values(data.logs).map(log=>log?.startDate).filter(key=>/^\d{4}-\d{2}-\d{2}$/.test(key||'')))].sort();
}
function editPeriodChoice(kind,yes){
 const key=selectedDate,dialog=$('#periodDialog'),start=$('#startDate'),end=$('#endDate');
 // Change the form only: Save is the single commit point. Closing
 // the dialog must leave the stored calendar and any existing notes alone.
 periodFormStatus();
 if(kind==='start'){
  dialog.dataset.explicitStartNo=yes?'':'yes';
  if(yes){start.value=key}
  else if(start.value===key){
   start.value='';
   if(dialog.dataset.editingStart===key){
    if(end.value===dialog.dataset.originalEnd)end.value='';
    $('#flowSelect').value='';
   }
  }
 }else if(yes){
  const startKey=start.value||recordedStartKeys().filter(item=>item<=key&&!(dialog.dataset.editingStart===item&&dialog.dataset.explicitStartNo==='yes')).at(-1);
  if(!startKey||startKey>key){periodFormStatus('กรุณาเลือกวันเริ่มประจำเดือนก่อน');return}
  start.value=startKey;
  end.value=key;
 }else if(end.value===key){end.value=''}
 $('#periodDecisionDialog').innerHTML=periodChoices();
}
function detachPeriodStart(oldKey,replacement=''){
 for(const [key,log] of Object.entries(data.logs)){
  if(!log||log.startDate!==oldKey)continue;
  if(key===oldKey){
   // A period flag is removable without deleting the note, symptom or mood.
   log.startDate='';log.endDate='';log.period=false;log.flow='';
  }else{
   log.startDate=replacement&&key>=replacement?replacement:'';
   if(!log.startDate){log.period=false;log.periodExcluded=true;}else delete log.periodExcluded;
  }
 }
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
 const start=cycleStarts().filter(item=>item<=key).at(-1),end=start?actualEndForStart(start):null;
 if(!start||(end&&key>end)){openPeriodDialog(key,key,'new');$('#flowSelect').value=flow;periodFormStatus('กรุณาระบุวันเริ่มรอบก่อนบันทึกปริมาณ');return}
 const previous=data;data=JSON.parse(JSON.stringify(data));
 const log=ensureLog(key);log.flow=flow;log.period=true;log.startDate=start;delete log.periodExcluded;
 if(!persist()){data=previous;return}refresh();syncPeriodReminder();toast('บันทึกปริมาณประจำเดือน: '+flow);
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
  const noteEntry=related.find(([,log])=>Boolean(log.note?.trim()||log.symptoms?.length));
  const note=noteEntry?(noteEntry[1].note?.trim()||noteEntry[1].symptoms.join(' · ')):'ยังไม่มีบันทึก';
  const noteMore=[...note].length>27;
  const short=key=>formatDate(key,{day:'numeric',month:'short'});
  const mixedYear=end&&fromKey(start).getFullYear()!==fromKey(end).getFullYear();
  const range=mixedYear?actualRangeText(start,end):(`${short(start)} – ${end?short(end):'ยังไม่ระบุ'}`);
  const drops=flow==='มาก'?3:flow==='ปานกลาง'?2:(flow==='น้อย'||flow==='กะปริบกะปรอย')?1:0;
  const badge=days===undefined?'—':String(days)+' วัน';
  const spoken=days===undefined?'ยังไม่มีความยาวรอบที่บันทึกจริง':('รอบ '+days+' วัน จากรอบก่อน');
  const label='เริ่ม '+startLabel+' สิ้นสุด '+endLabel+' '+spoken+' · ปริมาณ '+flow+' · '+note+' · แตะเพื่อแก้ไข';
  rows.push(`<article class="pb-history-row" data-tint="${index%4}">
    <button type="button" class="pb-history-open" data-edit="${escapeHtml(start)}" data-note-date="${escapeHtml(noteEntry?.[0]||start)}" aria-label="${escapeHtml(label)}">
      <span class="pb-history-dates"><span class="petal-history-range">${escapeHtml(range)}</span><span class="petal-history-drops" aria-hidden="true">${Array.from({length:3},(_,i)=>`<i class="${i<drops?"filled":""}"></i>`).join("")}</span><span class="petal-history-flow">ปริมาณ: ${escapeHtml(flow)}</span><span class="petal-history-note"><i aria-hidden="true"></i><span>${noteMore?'แตะเพื่ออ่านบันทึกเต็ม':'บันทึก: '+escapeHtml(note)}</span></span></span>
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
      <span class="pb-history-dates"><span><b>${escapeHtml(date)}</b></span><span class="pb-history-note-text">${[...summary].length>32?'แตะเพื่ออ่านบันทึกเต็ม':escapeHtml(summary)}</span></span>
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
 const avgCycle=measuredCycle?average(intervals.map(i=>i.days)):null;
 const avgPeriod=measuredPeriod?average(durations):null;
 $('#petalConfiguredStats').textContent='คาดการณ์ตามที่ตั้ง: รอบ '+currentCycleLength()+' วัน · มีประจำเดือน '+configuredPeriodLength()+' วัน';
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
 $('#cycleLength').value=data.settings.cycleLength;$('#periodLength').value=data.settings.periodLength;$('#reminderDays').value=data.settings.reminderDays;$('#reminderTime').value=data.settings.reminderTime||'09:00';$('#hideDetails').checked=Boolean(data.settings.hideDetails);$('#settingsDialog').showModal();syncPeriodReminder();
}
function changeMonth(delta){
 // A date selection belongs to its real date, not the same day-number in a different month.
 shownMonth=new Date(shownMonth.getFullYear(),shownMonth.getMonth()+delta,1,12);
 selectedDate=null;renderCalendar();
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
 const decision=event.target.closest('[data-period-choice]');if(decision){editPeriodChoice(decision.dataset.periodChoice,decision.dataset.answer==='yes');return}
 const flow=event.target.closest('.flow-choice');if(flow){recordFlow(dayKey(today),flow.dataset.flow);return}
 const detail=event.target.closest('.detail-choice');if(detail&&dailyDraft){const group=detail.dataset.detailGroup,list=dailyDraft[group]||[];dailyDraft[group]=list.includes(detail.dataset.value)?list.filter(item=>item!==detail.dataset.value):[...list,detail.dataset.value];renderDailyChoices();return}
 const calendarDay=event.target.closest('.calendar-day[data-date]');if(calendarDay){selectedDate=calendarDay.dataset.date;renderCalendar();openPeriodDialog(selectedDate);return}
 const rail=event.target.closest('[data-petal-date]');if(rail){openPeriodDialog(rail.dataset.petalDate);return}
 const editSelected=event.target.closest('#editSelected');if(editSelected){openPeriodDialog(selectedDate);return}
 const edit=event.target.closest('[data-edit]');if(edit){openPeriodDialog(edit.dataset.edit,edit.dataset.noteDate);return}
 const dailyEdit=event.target.closest('[data-daily-edit]');if(dailyEdit){openDailyDialog(dailyEdit.dataset.dailyEdit);return}
 const remove=event.target.closest('[data-delete]');if(remove){removeCycle(remove.dataset.delete);return}
 const dailyRemove=event.target.closest('[data-daily-delete]');if(dailyRemove){if(confirm('ลบบันทึกวันนี้หรือไม่?')){const log=data.logs[dailyRemove.dataset.dailyDelete];if(log){log.note='';log.symptoms=[];log.moods=[];if(!log.period&&!log.flow&&!log.startDate&&!log.endDate)delete data.logs[dailyRemove.dataset.dailyDelete]}persist();refresh();toast('ลบบันทึกแล้ว')}return}
 const close=event.target.closest('.close');if(close){close.closest('dialog').close();return}
});

$('#startPeriodToday').addEventListener('click',()=>openPeriodDialog(dayKey(today),dayKey(today),'edit'));
$('#endPeriodToday').addEventListener('click',()=>openPeriodDialog(dayKey(today),dayKey(today),'edit'));
$('#dailyDetailsOpen').addEventListener('click',()=>openDailyDialog(dayKey(today)));
$('#prevMonth').addEventListener('click',()=>changeMonth(-1));$('#nextMonth').addEventListener('click',()=>changeMonth(1));
$('#notesAdd').addEventListener('click',()=>openPeriodDialog(dayKey(today),dayKey(today),'new'));
$('#settingsBtn').addEventListener('click',openSettings);
$('#statsHistoryButton').addEventListener('click',()=>setView('notesView'));
$('#selectedDailyNotes').addEventListener('click',()=>{const key=$('#periodDialog').dataset.noteKey||selectedDate;$('#periodDialog').close();openDailyDialog(key)});
$('#periodNew').addEventListener('click',()=>{const dialog=$('#periodDialog');dialog.close();openPeriodDialog(selectedDate||dayKey(today),selectedDate||dayKey(today),'new')});
$('#periodRemove').addEventListener('click',()=>{const key=$('#periodDialog').dataset.editingStart;if(key&&removeCycle(key))$('#periodDialog').close()});
$('#dailyRemove').addEventListener('click',()=>{if(!confirm('ลบบันทึกอาการ อารมณ์ และข้อความของวันนี้หรือไม่?'))return;const log=data.logs[selectedDate];if(log){log.note='';log.symptoms=[];log.moods=[];if(!log.period&&!log.flow&&!log.startDate&&!log.endDate)delete data.logs[selectedDate]}persist();$('#dailyDialog').close();dailyDraft=null;refresh();toast('ลบบันทึกแล้ว')});
$('#startDate').addEventListener('input',()=>{
 periodFormStatus();
 if($('#startDate').value===selectedDate)$('#periodDialog').dataset.explicitStartNo='';
 $('#periodDecisionDialog').innerHTML=periodChoices();
});
$('#endDate').addEventListener('input',()=>{periodFormStatus();$('#periodDecisionDialog').innerHTML=periodChoices()});
$('#endOnSelected').addEventListener('click',()=>editPeriodChoice('end',true));
$('#periodDone').addEventListener('click',()=>{
 const dialog=$('#periodDialog');if(!dialog.open)return;
 periodFormStatus();
 const start=$('#startDate').value,end=$('#endDate').value,flow=$('#flowSelect').value;
 const key=selectedDate,editingStart=dialog.dataset.editingStart||'',originalEnd=dialog.dataset.originalEnd||'';
 const removedStart=Boolean(editingStart&&editingStart!==start);
 if(start&&!validDateKey(start)||end&&!validDateKey(end)){periodFormStatus('กรุณาเลือกวันที่ให้ถูกต้อง');return}
 if(start>dayKey(today)||end>dayKey(today)){periodFormStatus('บันทึกได้เฉพาะวันที่เกิดขึ้นจริง ไม่ใช่วันในอนาคต');return}
 const startCandidates=recordedStartKeys().filter(k=>!(removedStart&&k===editingStart));
 if(start&&end&&end<start){periodFormStatus('วันหมดต้องไม่อยู่ก่อนวันเริ่ม');return}
 const anchorStart=end?(start||startCandidates.filter(k=>k<=end).at(-1)):'';
 if(end&&!anchorStart){periodFormStatus('กรุณาเลือกวันเริ่มประจำเดือนก่อน');return}
 if(start&&startCandidates.includes(start)&&start!==editingStart){periodFormStatus('วันที่นี้เป็นรอบที่บันทึกไว้แล้ว กรุณาเปิดรอบเดิมเพื่อแก้ไข');return}
 if(start){const prior=startCandidates.filter(k=>k<start).at(-1),following=startCandidates.find(k=>k>start);const priorEnd=prior?actualEndForStart(prior):null;if(priorEnd&&start<=priorEnd||following&&(!end||end>=following)){periodFormStatus('ช่วงวันที่ซ้อนกับรอบที่บันทึกไว้ กรุณาเลือกวันที่ใหม่');return}}
 if(!start&&!end&&!editingStart){periodFormStatus('กรุณาเลือกวันเริ่มประจำเดือน');return}
 if(flow&&dialog.dataset.explicitStartNo==='yes'&&!start){
  const prior=startCandidates.filter(k=>k<key).at(-1),priorEnd=prior?actualEndForStart(prior):null;
  if(!prior||(priorEnd?key>priorEnd:daysBetween(prior,key)>=configuredPeriodLength())){
   periodFormStatus('วันนี้อยู่นอกรอบที่บันทึกไว้ โปรดเลือกปริมาณเป็นยังไม่ระบุ');return;
  }
 }
 const outsideEditedRange=Boolean(start&&(key<start||end&&key>end));
 if(outsideEditedRange&&flow&&flow!==(dayLog(key).flow||'')){periodFormStatus('วันที่เลือกอยู่นอกช่วงที่แก้ไข โปรดบันทึกปริมาณในวันที่อยู่ในรอบ');return}
 const previous=data;
 data=JSON.parse(JSON.stringify(previous));
 if(removedStart)detachPeriodStart(editingStart,start);
 if(originalEnd&&originalEnd!==end){
  for(const log of Object.values(data.logs))if(log?.endDate===originalEnd)log.endDate='';
 }
 if(start){const anchor=ensureLog(start);anchor.startDate=start;anchor.period=true;delete anchor.periodExcluded}
 if(end)replaceRecordedEnd(anchorStart,end,ensureLog(anchorStart));
 if(flow&&!outsideEditedRange){
  const cycle=recordedStartKeys().filter(k=>k<=key).at(-1);
  const cycleEnd=cycle?actualEndForStart(cycle):null;
  if(!cycle||(cycleEnd&&key>cycleEnd)){data=previous;periodFormStatus('วันที่เลือกไม่อยู่ในรอบที่ระบุ กรุณาตรวจวันเริ่ม/วันหมดหรือล้างปริมาณ');return}
  const log=ensureLog(key);log.flow=flow;log.period=true;log.startDate=cycle;delete log.periodExcluded;
 }
 if(!persist()){data=previous;periodFormStatus('บันทึกไม่สำเร็จ กรุณาตรวจพื้นที่จัดเก็บ แล้วกดบันทึกอีกครั้ง');return}
 dialog.close();
 refresh();syncPeriodReminder();toast('บันทึกรอบเดือนแล้ว');
});
$('#dailySave').addEventListener('click',()=>{
 if(!dailyDraft)return;dailyDraft.note=$('#noteText').value.trim();if(dailyDraft.note||dailyDraft.symptoms.length||dailyDraft.moods.length||dailyDraft.period||dailyDraft.startDate||dailyDraft.flow||dailyDraft.endDate)data.logs[selectedDate]=dailyDraft;else delete data.logs[selectedDate];
 persist();$('#dailyDialog').close();dailyDraft=null;refresh();toast('บันทึกวันนี้แล้ว');
});
$('#settingsSave').addEventListener('click',async()=>{
 const previous=data.settings;
 data.settings={cycleLength:clamp($('#cycleLength').value,15,60,28),periodLength:clamp($('#periodLength').value,1,15,5),reminderDays:Math.trunc(clamp($('#reminderDays').value,0,10,1)),reminderTime:$('#reminderTime').value||'09:00',hideDetails:$('#hideDetails').checked};
 if(!persist()){data.settings=previous;return}
 $('#settingsDialog').close();refresh();
 toast(await syncPeriodReminder({requestPermission:true}));
});
$('#exportBtn').addEventListener('click',async()=>{
 const button=$('#exportBtn');if(button.disabled)return;button.disabled=true;
 try{
  const filename=`petal-cycle-backup-${dayKey(today)}.json`;
  const json=JSON.stringify(data,null,2);
  const backup=window.Capacitor?.Plugins?.PetalBackup;
  if(!backup?.exportJson){toast('ไม่พบตัวบันทึกไฟล์ กรุณาใช้แอป Android รุ่นใหม่');return}
  const result=await backup.exportJson({json,filename});
  toast(result?.saved===true?'บันทึกไฟล์สำรองแล้ว':'ยังไม่ได้บันทึกไฟล์สำรอง');
 }catch{toast('บันทึกไฟล์สำรองไม่สำเร็จ กรุณาลองอีกครั้ง')}finally{button.disabled=false}
});
function recoveryObject(value){return value!==null&&typeof value==='object'&&!Array.isArray(value)}
function validateRecoveryBackup(parsed){
 if(!recoveryObject(parsed)||!recoveryObject(parsed.logs)||!recoveryObject(parsed.settings))throw new Error('invalid backup');
 for(const [key,log] of Object.entries(parsed.logs)){
  if(!validDateKey(key)||!recoveryObject(log))throw new Error('invalid record');
  for(const field of ['startDate','endDate'])if(log[field]!==undefined&&log[field]!==''&&!validDateKey(log[field]))throw new Error('invalid date');
  for(const field of ['note','flow'])if(log[field]!==undefined&&typeof log[field]!=='string')throw new Error('invalid text');
  for(const field of ['symptoms','moods'])if(log[field]!==undefined&&(!Array.isArray(log[field])||log[field].some(x=>typeof x!=='string')))throw new Error('invalid list');
  for(const field of ['period','periodExcluded'])if(log[field]!==undefined&&typeof log[field]!=='boolean')throw new Error('invalid flag');
 }
 for(const [field,min,max] of [['cycleLength',15,60],['periodLength',1,15],['reminderDays',0,10]]){
  if(parsed.settings[field]!==undefined&&(!Number.isInteger(parsed.settings[field])||parsed.settings[field]<min||parsed.settings[field]>max))throw new Error('invalid setting');
 }
 if(parsed.settings.reminderTime!==undefined&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(parsed.settings.reminderTime))throw new Error('invalid reminder');
 if(parsed.settings.hideDetails!==undefined&&typeof parsed.settings.hideDetails!=='boolean')throw new Error('invalid privacy setting');
 return parsed;
}
function recoveryFileText(file){
 if(typeof file.text==='function')return file.text();
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('read failed'));reader.readAsText(file,'UTF-8')});
}
$('#importFile').addEventListener('change',async event=>{
 const input=event.target;const file=input.files?.[0];if(!file)return;
 try{
  if(file.size>10*1024*1024)throw new Error('too large');
  const parsed=validateRecoveryBackup(JSON.parse((await recoveryFileText(file)).replace(/^\uFEFF/,'')));
  const originalCount=Object.keys(parsed.logs).length;
  if(!confirm('นำเข้าข้อมูลสำรอง '+originalCount+' วันที่บันทึก (แทนข้อมูลในแอปนี้เท่านั้น) หรือไม่?'))return;
  const previous=data;data=migrateSavedData(parsed);
  if(!persist()){data=previous;return}
  const verified=JSON.parse(localStorage.getItem(DATA_KEY)||'null');
  if(JSON.stringify(verified)!==JSON.stringify(data)){data=previous;persist();throw new Error('readback failed')}
  refresh();syncPeriodReminder();$('#settingsDialog').close();toast('นำเข้าสำเร็จ '+originalCount+' วันที่บันทึก');
 }catch{toast('ไม่สามารถนำเข้าข้อมูลสำรองได้ ข้อมูลเดิมไม่ถูกลบ')}finally{input.value=''}
});

const LEGACY_PERIOD_REMINDER_ID=26112601;
let reminderQueue=Promise.resolve();
const reminderLeadDays=()=>Math.trunc(clamp(data.settings.reminderDays,0,10,1));
const reminderClock=()=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(data.settings.reminderTime)?data.settings.reminderTime:'09:00';
const ownedLegacyReminder=id=>id===LEGACY_PERIOD_REMINDER_ID||(Number.isInteger(id)&&id>=100010101&&id<=199991231);
function periodReminderPlanForDate(date,days=reminderLeadDays(),time=reminderClock()){
 if(!days)return null;
 const next=addDays(date,days);
 if(projectionAt(next)?.next()!==next)return null;
 const at=fromKey(date),[hour,minute]=time.split(':').map(Number);
 at.setHours(hour,minute,0,0);
 return {next,days,time,date,at};
}
function hasContinuousReminder(plan){
 return androidReminder.enabled&&Boolean(androidReminder.date)&&plan.date>=androidReminder.date;
}
const calendarWarmReminderSVG="<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 28 25\" fill=\"none\" stroke-linejoin=\"round\" stroke-linecap=\"round\"><path d=\"M13.2 2.2h7.6v4.1h-7.6z\" fill=\"#d9b9e9\" stroke=\"#854b71\" stroke-width=\"1.5\"/><path d=\"M12.8 6.25c-2.9.6-5.2 3.9-5.2 6.7v4.2c0 3.4 3 5.8 5.9 5.8h7c3.5 0 6.1-2.85 6.1-5.8v-4.2c0-3.1-2.3-6.1-5.55-6.7Z\" fill=\"#eda9ca\" stroke=\"#854568\" stroke-width=\"1.7\"/><path d=\"M16.9 18.8c-2.45-1.66-4.25-2.74-4.25-4.36 0-2.45 3-3.05 4.25-.88 1.42-2.17 4.2-1.57 4.2.88 0 1.62-1.8 2.7-4.2 4.36Z\" fill=\"#fff2e2\" stroke=\"#965376\" stroke-width=\".85\"/><path d=\"M12.1 8.5c-.4-1.1-1.5-2.7-3.35-2.1-.7.22-.55 1.77.3 2.45.9.7 2.05.2 3.05-.35Zm0 0c.7-1.5 1.5-2.05 2.7-1.8.63.12.6 1.3.1 1.9-.6.65-1.7.4-2.8-.1Z\" fill=\"#fff0db\" stroke=\"#a56688\" stroke-width=\".95\"/></svg>";
// Same approved bag silhouette, hollow until Android confirms it is scheduled.
const calendarWarmReminderOutlineSVG=calendarWarmReminderSVG.replace(/fill="#[0-9a-f]{6}"/gi,'fill="none"');
function reminderStatusFor(plan,now=new Date()){
 if(hasContinuousReminder(plan))return plan.date===androidReminder.date
  ?'ตั้งแจ้งเตือนครั้งถัดไปแล้ว':'เปิดแจ้งเตือนต่อเนื่อง · จะตั้งวันเตือนนี้อัตโนมัติ';
 if(plan.at<=now)return 'เลยเวลาที่ตั้งเตือนของวันนี้แล้ว';
 return 'วันเตือนตามที่ตั้งไว้ ยังไม่ได้ยืนยันการแจ้งเตือน';
}
function renderCalendarReminder(){
 const grid=$('#calendarGrid');
 if(!grid)return;
 const days=reminderLeadDays(),time=reminderClock(),now=new Date(),todayKey=dayKey(now);
 for(const cell of grid.querySelectorAll('[data-date]')){
  if(cell.hasAttribute('data-reminder-label')){
   cell.setAttribute('aria-label',cell.dataset.reminderLabel);
   delete cell.dataset.reminderLabel;
   cell.querySelector('.petal-calendar-bell')?.remove();
  }
  if(!days||cell.dataset.date<todayKey)continue;
  const plan=periodReminderPlanForDate(cell.dataset.date,days,time);
  if(!plan)continue;
  const status=reminderStatusFor(plan,now);
  cell.dataset.reminderLabel=cell.getAttribute('aria-label')||'';
  cell.setAttribute('aria-label',cell.dataset.reminderLabel+' · '+status+' · ก่อน '+days+' วัน');
  const icon=document.createElement('span');
  icon.className='petal-calendar-bell';
  icon.dataset.confirmed=String(hasContinuousReminder(plan));
  icon.setAttribute('aria-hidden','true');
  icon.title=status;
  icon.innerHTML=icon.dataset.confirmed==='true'?calendarWarmReminderSVG:calendarWarmReminderOutlineSVG;
  cell.append(icon);
 }
}
function renderReminderDialog(key){
 const el=$('#calendarReminderDetails'),now=new Date(),plan=key>=dayKey(now)?periodReminderPlanForDate(key):null;
 el.hidden=!plan;
 el.textContent=plan?`${reminderStatusFor(plan,now)} · ล่วงหน้า ${plan.days} วัน ประมาณ ${plan.time} น.`:'';
}
function syncPeriodReminder(options={}){
 const status=$('#reminderStatus');
 const show=message=>{
  status.textContent=message;
  renderCalendarReminder();
  if($('#periodDialog').open)renderReminderDialog(selectedDate);
  return message;
 };
 const task=reminderQueue.then(()=>applyPeriodReminder(options)).then(show).catch(error=>{
  androidReminder={enabled:false,date:''};
  console.error('Period reminder scheduling failed',error);
  return show('ยังตั้งแจ้งเตือนไม่สำเร็จ กรุณาตรวจสิทธิ์แจ้งเตือนแล้วลองบันทึกอีกครั้ง');
 });
 reminderQueue=task;return task;
}
async function applyPeriodReminder({requestPermission=false}={}){
 const legacy=window.PinkBearLocalNotifications,rolling=window.PetalRollingReminders;
 const days=reminderLeadDays(),first=predictedStart();
 androidReminder={enabled:false,date:''};
 if(legacy){
  const pending=(await legacy.getPending()).notifications||[];
  const obsolete=pending.filter(it=>ownedLegacyReminder(it.id)).map(({id})=>({id}));
  if(obsolete.length)await legacy.cancel({notifications:obsolete});
 }
 if(!days){await rolling?.clear();return 'ปิดแจ้งเตือนรอบเดือนแล้ว'}
 if(!first){await rolling?.clear();return 'บันทึกวันเริ่มประจำเดือนก่อน แอปจึงจะคำนวณวันแจ้งเตือนได้'}
 if(!legacy||!rolling)return 'การแจ้งเตือนทำงานในแอป Android เท่านั้น';
 let permission=await legacy.checkPermissions();
 if(permission.display!=='granted'&&requestPermission)permission=await legacy.requestPermissions();
 const time=reminderClock(),[hour,minute]=time.split(':').map(Number);
 const result=await rolling.configure({first,cycle:effectiveCycleLength(),lead:days,hour,minute,hide:Boolean(data.settings.hideDetails)});
 if(!/^\d{4}-\d{2}-\d{2}$/.test(result?.date||''))throw Error('Android did not confirm the next alarm date');
 if(periodReminderPlanForDate(result.date,days,time)===null)throw Error('Android reported a different cycle date');
 if(permission.display!=='granted'||!result.enabled)return 'ยังไม่ได้เปิดสิทธิ์แจ้งเตือน ให้เปิดสำหรับ Petal Cycle ในการตั้งค่ามือถือ';
 androidReminder={enabled:true,date:result.date};
 return `เปิดแจ้งเตือนต่อเนื่องแล้ว · ครั้งถัดไป ${formatDate(result.date,{day:'numeric',month:'long'})} ประมาณ ${time} น.`;
}

function handleViewport(){
 const viewport=window.visualViewport;if(!viewport)return;const keyboard=Math.max(0,window.innerHeight-viewport.height-viewport.offsetTop),open=keyboard>120&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName||'');
 document.body.classList.toggle('keyboard-open',open);document.body.style.setProperty('--keyboard-height',`${open?keyboard:0}px`);
}
if(window.visualViewport){window.visualViewport.addEventListener('resize',handleViewport);window.visualViewport.addEventListener('scroll',handleViewport)}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncPeriodReminder()});
refresh();syncPeriodReminder();
