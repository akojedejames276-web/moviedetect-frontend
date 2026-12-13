const cacheName='moviedetect-shell-v88';
const assets=[
  '/','/offline.html','/startup.js','/app.js','/style.css','/info.js','/install-prompt.js','/media.js',
  '/media-index.json','/viewer-sync.js','/icon.svg','/icon.svg?v=71','/icon-192.png?v=71','/icon-512.png?v=71','/manifest.webmanifest'
];
const offlinePages=new Set(['/','/detect','/watch','/movies','/tv-shows','/genres','/about','/help','/features','/privacy','/terms','/playback-agreement','/copyright']);
const optionalAssets=['/api/offline-matcher.js','/api/catalog'];
const cacheable=new Set([...assets.filter(path=>path!=='/'),...optionalAssets]);

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(async cache=>{
    await cache.addAll(assets);
    await Promise.allSettled(optionalAssets.map(path=>cache.add(new Request(path,{signal:AbortSignal.timeout(3500)}))));
  }));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys
    .filter(key=>key.startsWith('moviedetect-shell-')&&key!==cacheName)
    .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
async function publicAsset(request,isArtwork){
  const cache=await caches.open(cacheName);
  try{
    const response=await fetch(request);
    if(response.ok&&!/\b(?:private|no-store)\b/i.test(response.headers.get("Cache-Control")||"")){
      try{
        await cache.put(request,response.clone());
        if(isArtwork){
          const artwork=(await cache.keys()).filter(key=>new URL(key.url).pathname.startsWith('/art/'));
          if(artwork.length>90)await Promise.all(artwork.slice(0,artwork.length-90).map(key=>cache.delete(key)));
        }
      }catch {}
    }
    return response;
  }catch{
    return (await cache.match(request))||Response.error();
  }
}
self.addEventListener('fetch',event=>{
  const {request}=event;
  const url=new URL(request.url);
  if(url.pathname==='/admin'||url.pathname.startsWith('/admin/'))return;
  if(url.pathname.startsWith('/__/auth/')||url.pathname==='/__/firebase/init.json')return;
  if(request.method!=='GET'||url.origin!==self.location.origin||request.headers.has('Range'))return;
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(async()=>{
      const cache=await caches.open(cacheName);
      return cache.match(offlinePages.has(url.pathname)?'/':'/offline.html');
    }));
    return;
  }
  const isArtwork=url.pathname.startsWith('/art/');
  if(cacheable.has(url.pathname+url.search)||isArtwork)event.respondWith(publicAsset(request,isArtwork));
});

self.addEventListener('push',event=>{
  if(!event.data)return;
  let notice;
  try{notice=event.data.json();}catch{return;}
  if(typeof notice?.body!=='string')return;
  const path=notice.path==='/admin/'?'/admin/':'/profile#reminders';
  event.waitUntil(self.registration.showNotification('MovieDetectAI',{
    body:notice.body,tag:notice.tag,icon:'/icon-192.png',data:{path}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const path=event.notification.data?.path==='/admin/'?'/admin/':'/profile#reminders';
  event.waitUntil(self.clients.openWindow(path));
});
