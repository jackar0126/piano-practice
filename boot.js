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
async function check(){
  if(local==='dev')return true
  let latest
  try{
    const res=await fetch('./build.txt',{cache:'no-store',signal:AbortSignal.timeout(3500)})
    if(!res.ok)throw Error()
    latest=(await res.text()).trim()
    if(!/^[0-9a-f]{16}$/.test(latest))throw Error()
  }catch{
    if(entry)throw Error('无法核对本机版本，请重新双击启动入口。')
    document.documentElement.dataset.offline='true'
    return true
  }
  if(entry||local!==latest||sw?.controller&&await currentWorker()!==latest){
    target.textContent='正在更新练琴记录…'
    if(sw){
      const registration=await sw.register('./sw.js',{updateViaCache:'none'})
      if(await currentWorker()!==latest)await registration.update()
      const end=performance.now()+10000
      while(await currentWorker()!==latest){
        if(performance.now()>end)throw Error('新版暂未就绪，请重新打开。')
        await sleep(80)
      }
    }
    if(entry||local!==latest){
      location.replace('./')
      return false
    }
  }
  return true
}
try{
  if(await check())await import('./app.js')
}catch(error){
  console.error(error)
  target.innerHTML='暂时无法打开最新版，请检查网络连接后重试。 <a href="./open.html">重试</a>'
}
