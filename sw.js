const prefix='practice:'+self.registration.scope+':'
const version=prefix+'3185fedd3a4cb7a5'
const assets=['index.html','style.css','boot.js','app.js','updates.js','model.js','lessons.js','library.js','picker.js','storage.js','icons.js','view.js','transfer.js','brand.svg','meadow.svg','manifest.webmanifest','piano-192.png','piano-512.png','piano-maskable.png']
const build=version.slice(prefix.length)
self.addEventListener('message',event=>{
  if(event.data==='build')event.ports[0]?.postMessage(version.slice(prefix.length))
})
// Keep the previous worker in control until every file is available. Retry only
// missing files, without downloading successful responses a second time.
async function install(){
  const cache=await caches.open(version)
  async function copy(path){
    const url=new URL(path,self.registration.scope)
    for(let attempt=0;attempt<2;attempt++){
      const controller=new AbortController()
      const timeout=setTimeout(()=>controller.abort(),12000)
      try{
        const response=await fetch(url+'?v='+build,{cache:'no-store',signal:controller.signal})
        if(!response.ok)throw Error(path)
        if(path==='index.html'){
          const text=await response.clone().text()
          if(!text.includes('data-build="'+build+'"'))throw Error('Inconsistent deployment')
          await cache.put('./',response.clone())
        }
        await cache.put(url,response)
        return
      }catch(error){
        if(attempt)throw error
        await new Promise(resolve=>setTimeout(resolve,500))
      }finally{clearTimeout(timeout)}
    }
  }
  await Promise.all(assets.map(copy))
  await self.skipWaiting()
}
self.addEventListener('install',event=>event.waitUntil(install()))
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==version)await caches.delete(key)
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!req.url.startsWith(self.registration.scope))return
  if(new URL(req.url).pathname.endsWith('/build.txt'))return
  event.respondWith(caches.open(version).then(async cache=>
    (await cache.match(req,{ignoreSearch:true}))||fetch(req)))
})
