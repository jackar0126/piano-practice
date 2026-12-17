const prefix='practice:'+self.registration.scope+':'
const version=prefix+'14bff346ffd13b5a'
const assets=['./','index.html','style.css','boot.js','app.js','model.js','library.js','picker.js','storage.js','icons.js','view.js','transfer.js','brand.svg','meadow.svg','manifest.webmanifest','piano-192.png','piano-512.png','piano-maskable.png']
self.addEventListener('message',event=>{
  if(event.data==='build')event.ports[0]?.postMessage(version.slice(prefix.length))
})
self.addEventListener('install',event=>{
  const files=assets.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'}))
  event.waitUntil(caches.open(version).then(cache=>cache.addAll(files)).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key)
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return
  event.respondWith(caches.open(version).then(async cache=>
    (await cache.match(req,{ignoreSearch:true}))||fetch(req)))
})
