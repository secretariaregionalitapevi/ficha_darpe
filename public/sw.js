'use strict';
const CACHE='ficha-darpe-static-v22',BASE='/ficha_darpe/';
const ASSETS=['offline.html','styles.css','workspace.css','reference.css','app.js','date-input.js','ministry.js','app-feedback.js','app-feedback.css','pwa.js','icon-192.png','icon-512.png','favicon.png','assets/logo-ccb.png','styles/fontawesome.min.css','styles/solid.min.css','webfonts/fa-solid-900.woff2'].map(name=>BASE+name);
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('ficha-darpe-')&&key!==CACHE).map(key=>caches.delete(key)))));});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||!url.pathname.startsWith(BASE)||url.pathname.startsWith(BASE+'api/'))return;
 if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match(BASE+'offline.html')));return;}
 if(ASSETS.includes(url.pathname))event.respondWith(fetch(event.request).catch(()=>caches.match(url.pathname)));
});
