import {btn,esc} from './view.js'

const sw=navigator.serviceWorker
const {release,build}=document.documentElement.dataset
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
let ready='',checking=false,offline='正在准备…',lastCheck=0

export function updateLabels(){
  const status=document.querySelector('#offline')
  if(status)status.textContent=offline
  const label=document.querySelector('#check-label')
  if(!label)return
  document.querySelector('#local-version').textContent=(navigator.onLine?'':'离线 · ')+release+' · '+build.slice(0,6)
  label.textContent=ready?'新版已就绪':checking?'正在检查…':'检查更新'
  label.classList.toggle('ready',!!ready)
}
function setOffline(text){
  offline=text
  updateLabels()
}
// Read the version that will actually serve the next navigation, not just the
// network response or the existence of an offline cache.
async function controllerBuild(){
  const worker=sw?.controller
  if(!worker)return ''
  const channel=new MessageChannel()
  const reply=new Promise(resolve=>channel.port1.onmessage=e=>resolve(e.data))
  try{
    worker.postMessage('build',[channel.port2])
    const value=await Promise.race([reply,wait(800).then(()=>'')])
    if(worker!==sw.controller||!(/^[a-f0-9]{16}$/).test(value))return ''
    ready=value===build?'':value
    updateLabels()
    return value
  }catch{return ''}
  finally{channel.port1.close()}
}
async function refreshCache(){
  lastCheck=Date.now()
  if(!sw)return setOffline('当前环境不支持离线使用')
  if(sw.controller){
    setOffline('离线已就绪')
    void controllerBuild()
  }
  try{
    const registration=await sw.register('./sw.js',{updateViaCache:'none'})
    if(registration.active){
      setOffline('离线已就绪')
      if(navigator.onLine&&!registration.installing&&!checking)await registration.update()
      return
    }
    const worker=registration.installing
    if(worker)worker.addEventListener('statechange',()=>{
      if(worker.state==='redundant'&&!registration.active)setOffline('缓存失败，请联网重试')
    })
    await sw.ready
    setOffline('离线已就绪')
  }catch{
    if(!sw.controller)setOffline('离线未就绪，请联网重试')
  }
}
export function startUpdates(){
  sw?.addEventListener('controllerchange',controllerBuild)
  window.addEventListener('online',refreshCache)
  window.addEventListener('offline',updateLabels)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!checking&&Date.now()-lastCheck>60000)void refreshCache()
  })
  void refreshCache()
}

// The user may close the dialog while an update finishes in the background.
// Never replace another dialog or refresh a running practice.
export function checkUpdate(dialog,canReload){
  const box=document.createElement('div')
  box.className='form update-panel'
  dialog.replaceChildren(box)
  dialog.setAttribute('aria-labelledby','update-title')
  const visible=()=>dialog.open&&box.isConnected
  function show(title,message,action='',button=''){
    if(!visible())return
    box.innerHTML=`<div role="status"><h2 id="update-title">${esc(title)}</h2>
      <small>当前版本 ${release} · ${build.slice(0,6)}</small>
      <p>${esc(message)}</p></div>
      <div class="controls">${btn('close',action?'稍后':'关闭','secondary')}
      ${action?btn(action,button,'primary'):''}</div>`
  }
  function offer(){
    if(canReload())show('新版已就绪','已下载完整更新，重新打开页面即可使用。练琴记录会保留。','apply-update','立即更新')
    else show('新版已就绪','请先完成并保存本次练习，再点版本号更新。当前计时和清单会保留。')
  }
  async function check(){
    if(ready)return offer()
    if(checking){
      show('正在检查更新','正在等待上次检查完成…')
      while(visible()&&checking)await wait(300)
      if(!visible())return
      if(ready)return offer()
    }
    if(!navigator.onLine)return show('当前离线','联网后再试。仍可使用当前版本练琴。','retry','重试')
    if(!sw)return show('无法启用离线更新','请在 Safari 或原主屏幕入口联网打开。')
    checking=true
    updateLabels()
    const controller=new AbortController()
    const timeout=setTimeout(()=>controller.abort(),12000)
    let downloading=false
    try{
      show('正在检查更新','正在连接网站，核对最新版本…')
      const response=await fetch('./build.txt?check='+Date.now(),{cache:'no-store',signal:controller.signal})
      if(!response.ok)throw Error('网站返回 '+response.status+'，请稍后重试。')
      const latest=(await response.text()).trim()
      clearTimeout(timeout)
      if(!/^[a-f0-9]{16}$/.test(latest))throw Error('没有读到有效的版本信息，请稍后重试。')
      await controllerBuild()
      if(ready)return offer()
      if(latest===build&&sw.controller)return show('已是最新版本','已联网核对，当前版本与网站一致。')
      downloading=true
      show('正在下载更新','正在准备离线文件。可以关闭此窗口，下载会在页面打开时继续。')
      const install=async()=>{
        const registration=await sw.register('./sw.js',{updateViaCache:'none'})
        if(!registration.installing&&!registration.waiting&&await controllerBuild()!==latest)
          await registration.update()
        const installing=registration.installing
        const until=Date.now()+30000
        while(Date.now()<until){
          if(await controllerBuild()===latest)return
          if(installing?.state==='redundant')throw Error('部分文件没有下载成功，请检查网络和可用空间后重试。')
          await wait(350)
        }
        throw Error('新版还没准备好，可能仍在下载或网站尚未同步。请稍后重试。')
      }
      await Promise.race([install(),wait(32000).then(()=>{throw Error('下载超时，请稍后重试。')})])
      if(ready)offer()
      else show('已是最新版本','离线文件已准备好。')
    }catch(error){
      if(ready)return offer()
      const reason=error.name==='AbortError'?'连接超时，请切换网络后重试。':
        error instanceof TypeError?'暂时无法连接更新服务，请检查网络后重试。':error.message
      show(downloading?'更新尚未完成':'未能检查更新',reason+' 现有记录不受影响。','retry','重试')
    }finally{
      clearTimeout(timeout)
      checking=false
      updateLabels()
    }
  }
  dialog.onclick=e=>{
    const action=e.target.closest('button')?.dataset.action
    if(action==='close')return dialog.close()
    if(action==='retry')return void check()
    if(action==='apply-update'&&ready&&canReload()){
      try{sessionStorage.setItem('practice-update',ready)}catch{}
      location.reload()
    }
  }
  dialog.showModal()
  void check()
}
