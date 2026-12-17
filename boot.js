// open.html and build.txt deliberately stay outside the offline cache. Even
// the first (cache-first) V1 worker will fetch these two files from the server.
const target=document.querySelector('#app')
const entry=location.pathname.endsWith('/open.html')
const local=document.documentElement.dataset.build
const sw=navigator.serviceWorker
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))

async function currentWorker(){
  if(!sw?.controller)return ''
  const channel=new MessageChannel()
  const reply=new Promise(resolve=>{channel.port1.onmessage=e=>resolve(e.data)})
  sw.controller.postMessage('build',[channel.port2])
  const result=await Promise.race([reply,sleep(200)])
  channel.port1.close()
  return result
}
// Only the desktop "open latest" shortcut waits for a verified build.
// The regular home-screen launch never blocks on a remote version check.
async function openLatest(){
  target.textContent='正在检查最新版…'
  let latest
  const res=await fetch('./build.txt',{cache:'no-store',signal:AbortSignal.timeout(3500)})
  if(!res.ok)throw Error('无法读取版本')
  latest=(await res.text()).trim()
  if(!/^[0-9a-f]{16}$/.test(latest))throw Error('无效版本')
  if(sw){
    target.textContent='正在更新练琴记录…'
    const registration=await sw.register('./sw.js',{updateViaCache:'none'})
    if(await currentWorker()!==latest)await registration.update()
    const end=performance.now()+10000
    while(await currentWorker()!==latest){
      if(performance.now()>end)throw Error('新版暂未就绪，请重新打开。')
      await sleep(80)
    }
  }
  location.replace('./')
}
try{
  if(entry&&local!=='dev')await openLatest()
  else await import('./app.js')
}catch(error){
  console.error(error)
  target.innerHTML='暂时无法打开最新版，请检查网络连接后重试。 <a href="./open.html">重试</a>'
}
