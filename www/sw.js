const CACHE='petal-cycle-v111-approved-nav';
const ICONS=['symptom-belly','symptom-head','symptom-fatigue','symptom-acne','symptom-sleep','mood-great','mood-good','mood-normal','mood-stress','mood-sad'].map(name=>`./assets/icons/${name}.svg`);
const MASTERS=['today','calendar','notes','stats'].map(name=>`./assets/masters/${name}.svg`);
const NAVS=['today','calendar','notes','stats'].map(name=>`./assets/masters/${name}-nav.jpg`);
const FILES=['./','./index.html','./pink-bear-master.css?v=2','./pink-bear-panels.css?v=106','./pink-bear-history-stats.css?v=106','./local-notifications.bundle.js','./app.js?v=111','./petal-approved-v111.css?v=111','./petal-notes-v111.css?v=111','./petal-cycle.css?v=110',...['today','calendar','notes','stats','note-0','note-1','note-2','note-3'].map(name=>`./assets/petal-111/${name}.webp`),'./manifest.webmanifest','./assets/masters/pastel-cycle-board.webp','./assets/petal-launcher-192.png','./assets/petal-launcher-512.png','./assets/master-screen.svg','./assets/icons/flow-drop-pink.png',...['today','calendar','notes','stats','history-card'].map(name=>`./assets/master-105/${name}.webp`),...ICONS];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
