from pathlib import Path
from shutil import copyfile
from xml.etree import ElementTree as ET

main = Path('android/app/src/main')
src = Path('build-assets')
java = main/'java/com/wawa/cyclebuddy/recovery'
for name in ('MainActivity.java','PeriodRule.java','PeriodReminderReceiver.java','PetalRemindersPlugin.java','PetalBackupPlugin.java'):
    copyfile(src/name, java/name)
drawable=main/'res/drawable'
drawable.mkdir(exist_ok=True)
copyfile(src/'petal_reminder_icon.xml',drawable/'petal_reminder_icon.xml')
manifest=main/'AndroidManifest.xml'
android='http://schemas.android.com/apk/res/android'
ET.register_namespace('android',android)
a='{'+android+'}'
tree=ET.parse(manifest)
root=tree.getroot()
for name in ('android.permission.RECEIVE_BOOT_COMPLETED','android.permission.POST_NOTIFICATIONS'):
    if not any(el.get(a+'name')==name for el in root.findall('uses-permission')):
        root.insert(0,ET.Element('uses-permission',{a+'name':name}))
app=root.find('application')
name='com.wawa.cyclebuddy.recovery.PeriodReminderReceiver'
assert app is not None and not any(e.get(a+'name')==name for e in app.findall('receiver'))
receiver=ET.SubElement(app,'receiver',{a+'name':name,a+'exported':'false'})
filters=ET.SubElement(receiver,'intent-filter')
for action in ('BOOT_COMPLETED','MY_PACKAGE_REPLACED','TIME_SET','TIMEZONE_CHANGED'):
    ET.SubElement(filters,'action',{a+'name':'android.intent.action.'+action})
tree.write(manifest,encoding='utf-8',xml_declaration=True)
