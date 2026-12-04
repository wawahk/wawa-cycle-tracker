const CACHE='cycle-buddy-v35';
const ICONS=['symptom-belly','symptom-head','symptom-fatigue','symptom-acne','symptom-sleep','mood-great','mood-good','mood-normal','mood-stress','mood-sad'].map(name=>`./assets/icons/${name}.svg`);
const MASTERS=['today','calendar','notes','stats'].map(name=>`./assets/masters/${name}.svg`);
const NAVS=['today','calendar','notes','stats'].map(name=>`./assets/masters/${name}-nav.jpg`);
const FILES=['./','./index.html','./pink-bear-master.css?v=1','./local-notifications.bundle.js','./app.js?v=2','./manifest.webmanifest','./assets/masters/pastel-cycle-board.webp','./assets/teddy.svg','./assets/master-screen.svg','./assets/icons/flow-drop-pink.png',...MASTERS,...NAVS,...ICONS];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
