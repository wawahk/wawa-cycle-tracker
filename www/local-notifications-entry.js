import { LocalNotifications } from '@capacitor/local-notifications';
window.PinkBearLocalNotifications = LocalNotifications;

import { Capacitor, registerPlugin } from '@capacitor/core';
if (Capacitor.getPlatform()==='android') window.PetalRollingReminders=registerPlugin('PetalReminders');
