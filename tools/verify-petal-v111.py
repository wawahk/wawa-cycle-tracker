from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from datetime import datetime
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
import json,re
www=Path(os.environ.get('PETAL_WEB_ROOT',str(Path(__file__).resolve().parents[1] / 'www')))
class Handler(SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
 def do_GET(self):
  if self.path=='/local-notifications.bundle.js':
   self.send_response(200);self.send_header('Content-Type','application/javascript');self.end_headers();return
  return super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=www));Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}'
shots=Path('/tmp/petal-v111-qa');shots.mkdir(exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
 for w,h in [(393,935),(320,761),(393,850)]:
  ctx=browser.new_context(viewport={'width':w,'height':h},timezone_id='Asia/Hong_Kong',is_mobile=True,has_touch=True)
  page=ctx.new_page(); errors=[];page.on('pageerror',lambda err:errors.append(str(err)));page.on('dialog',lambda d:d.accept())
  page.clock.install(time=datetime.fromisoformat('2026-12-05T10:00:00+08:00'))
  page.goto(url);page.locator('.view.active').wait_for(); page.locator('button[data-view="calendarView"]').tap(); 
  assert page.locator('#calendarGrid button').count()==31
  page.locator('#prevMonth').tap(); assert page.locator('#calendarGrid button').count()==30
  page.locator('#nextMonth').tap();page.locator('#calendarGrid button[data-date="2026-12-05"]').tap()
  assert page.locator('#periodDialog').evaluate('(n)=>n.open')
  page.locator('#periodDialog .close').tap()
  page.locator('button[data-view="notesView"]').tap();assert page.locator('.pb-history-empty').is_visible()
  page.locator('#notesAdd').tap();page.locator('#periodDialog .close').tap()
  page.locator('button[data-view="statsView"]').tap();assert page.locator('.pb-chart-empty').is_visible()
  page.locator('#settingsBtn').tap();assert page.locator('#settingsDialog').evaluate('(n)=>n.open')
  page.locator('#settingsSave').tap()
  page.locator('button[data-view="todayView"]').tap()
  assert page.locator('#petalDayRail button').count()==7
  for view in ['todayView','calendarView','notesView','statsView']:
   page.locator(f'button[data-view="{view}"]').tap()
   page.evaluate("document.fonts.ready")
   page.screenshot(path=str(shots/f'{w}x{h}-{view}-empty.png'))
  page.locator('button[data-view="todayView"]').tap()
  page.locator('#startPeriodToday').tap()
  page.locator('button.flow-choice[data-flow="ปานกลาง"]').tap()
  page.locator('#dailyDetailsOpen').tap();page.locator('#symptomChoices button').first.tap();page.locator('#moodChoices button').first.tap()
  page.locator('#noteText').fill('ทดสอบบันทึกจริง ไม่มีข้อมูลตัวอย่างปน')
  page.locator('#dailySave').tap()
  page.reload()
  page.locator('button[data-view="notesView"]').tap()
  assert 'ทดสอบบันทึกจริง' in page.locator('#historyList').inner_text()
  page.locator('.pb-history-open').first.tap();assert page.locator('#periodDialog').evaluate('(n)=>n.open')
  page.locator('#selectedDailyNotes').tap();assert 'ทดสอบบันทึกจริง' in page.locator('#noteText').input_value()
  page.locator('#dailyDialog .close').tap()
  for start,end,msg in [('2026-09-12','2026-09-16','บันทึก 1'),('2026-10-10','2026-10-14','บันทึก 2'),('2026-11-08','2026-11-12','บันทึก 3'),('2026-11-27','2026-12-01','บันทึก 4')]:
   page.locator('#notesAdd').tap();page.locator('#startDate').fill(start);page.locator('#endDate').fill(end)
   page.locator('#flowSelect').select_option('มาก');page.locator('#periodDone').tap()
   assert not page.locator('#periodDialog').evaluate('(n)=>n.open')
  for view in ['todayView','calendarView','notesView','statsView']:
   nav=page.locator(f'button[data-view="{view}"]'); nav.tap()
   assert page.locator(f'#{view}').is_visible()
   assert nav.get_attribute('aria-current')=='page'
   img=page.locator(f'#{view} .master-art').evaluate('el=>getComputedStyle(el).backgroundImage')
   assert 'petal-111/' in img
   page.screenshot(path=str(shots/f'{w}x{h}-{view}-data.png'))
  assert page.locator('#cycleChart svg').is_visible()
  assert page.locator('#cycleChart').get_attribute('aria-label').startswith('ความยาวรอบเดือนที่บันทึกจริง')
  assert abs(page.locator('.app-shell').evaluate('(el)=>el.offsetWidth/el.offsetHeight')-1224/2912)<0.002
  assert not errors,errors
  ctx.close()
  print(f'PASS {w}x{h}: tabs/hit targets, month/date, blank launch, settings, date rail, start, flow, symptom/mood/notes save/reload, real 4-point chart and native ratio')
 browser.close()
