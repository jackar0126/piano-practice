import {day,clock,seconds,createDraft,transition,elapsed,commit,select,edit} from './model.js'
import {open,save,read} from './storage.js'
import {picker,suggestions} from './picker.js'
import {addToList,rememberNames} from './library.js'
import {view,itemDialog,balance,amountDialog,resumeDialog,saveEmoji} from './view.js'
import {panel,download,preview,validate} from './transfer.js'
let candidate=null,offline='正在准备…'
function setOffline(status){
  offline=status
  const el=document.querySelector('#offline')
  if(el)el.textContent=status
}
// A new worker installs the whole bundle for the next navigation. Never
// reload this page behind the user's back, especially while timing or typing.
async function refreshCache(){
  const sw=navigator.serviceWorker
  if(!sw)return setOffline('当前环境不支持离线使用')
  if(sw.controller)setOffline('离线已就绪')
  try{
    const registration=await sw.register('./sw.js',{updateViaCache:'none'})
    if(registration.active){
      setOffline('离线已就绪')
      if(navigator.onLine&&!registration.installing)await registration.update()
      return
    }
    const worker=registration.installing
    if(worker)worker.addEventListener('statechange',()=>{
      if(worker.state==='redundant'&&!registration.active)setOffline('缓存失败，请联网刷新')
    })
    await sw.ready
    setOffline('离线已就绪')
  }catch{
    if(!sw.controller)setOffline('离线未就绪，请联网刷新')
  }
}
const app=document.querySelector('#app')
const dialog=document.body.appendChild(document.createElement('dialog'))
const ui={page:'practice',picked:new Set(),added:new Set(),fold:new Set(),date:day()}
let db,timer
function notify(message) {
  const el=document.querySelector('#toast')
  el.textContent=message
  clearTimeout(timer)
  timer=setTimeout(()=>el.textContent='',3500)
}
function persist(message) {
  save(db).then(saved=>{if(saved&&message)notify(message)}).catch(async error=>{
    dialog.close()
    ui.added.clear()
    db=await read()
    ui.picked.clear()
    ui.fold.clear()
    ui.page='practice'
    render()
    notify(error.message)
  })
}
const fitNames=new ResizeObserver(entries=>{
  for(const {target} of entries){
    const overflow=target.firstElementChild.offsetWidth-target.clientWidth
    target.classList.toggle('faded',overflow>0)
    target.style.setProperty('--travel',-Math.max(0,overflow)+'px')
    target.style.setProperty('--speed',Math.max(4,overflow/35)+'s')
  }
})
function render(top=false) {
  fitNames.disconnect()
  app.innerHTML=view(db,ui,panel())
  for(const node of app.querySelectorAll('.clip'))fitNames.observe(node)
  setOffline(offline)
  tick()
  if(top)window.scrollTo(0,0)
}
function tick(){
  const el=document.querySelector('#clock')
  if(!el||!db.draft)return
  const t=elapsed(db.draft,Date.now())
  el.textContent=clock(t.total)
  const part=document.querySelector('#part')
  if(part)part.textContent=clock(t.parts.get(db.draft.active)||0)
  for(const node of app.querySelectorAll('[data-time]')){
    const id=node.dataset.time
    if(t.parts.has(id))node.textContent=clock(t.parts.get(id))
  }
}
function timeValue(container,field){
  const min=container.querySelector('[name='+field+']').value.trim()
  const sec=container.querySelector('[name='+field+'Sec]').value.trim()
  if(!min&&!sec)return ''
  if(!/^\d{0,4}$/.test(min)||!/^\d{0,2}$/.test(sec))return ':'
  return (min||'0')+':'+sec.padStart(2,'0')
}
document.addEventListener('focusin',e=>{
  if(e.target.matches('.time-fields input'))e.target.select()
})
document.addEventListener('beforeinput',e=>{
  if(e.target.matches('.time-fields input')&&e.data&&/\D/.test(e.data))e.preventDefault()
})
app.oninput=e=>{
  const {name,value}=e.target
  if(db.draft?.state!=='review'||!name)return
  if(name==='total'||name==='totalSec'){
    db.draft.total=timeValue(app,'total')
    document.querySelector('#balance').innerHTML=balance(db.draft)
  }else db.draft[name]=value
  persist()
}
const toggle=(set,id)=>set.has(id)?set.delete(id):set.add(id)
app.onclick=e=>{
  // A row owns the empty space, icon and name. Explicit controls win so
  // that checking a box or folding a category never switches the timer.
  const control=e.target.closest('button')||e.target.closest('.track')?.querySelector('.timing')
  if(!control)return
  const {action:a,id}=control.dataset
  const now=Date.now(),d=db.draft
  if(['pause','resume','switch','end'].includes(a)&&now<d?.since)
    return notify('设备时间早于上次计时，请检查系统时间')
  let top=false,change=true,message=''
  if(['sessions','details','backup','restore'].includes(a)){
    if(d)return notify('请先完成当前练习并保存')
    if(a==='restore')document.querySelector('#import').click()
    else download(db,a)
    return
  }
  if(a==='nav'){
    ui.page=id
    if(id==='history')ui.date=day()
    return render(true)
  }
  if(a==='expand'){toggle(ui.fold,id);return render()}
  if(a==='switch'&&d?.state==='paused'){
    dialog.innerHTML=resumeDialog(db,id)
    dialog.setAttribute('aria-labelledby','resume-title')
    dialog.onclick=defaultClick
    dialog.showModal()
    return
  }
  if(a==='date'){ui.date=id;return render()}
  if(a==='month'){
    const [y,m]=ui.date.split('-').map(Number)
    ui.date=day(new Date(y,m-1+Number(id),1))
    return render()
  }
  if(a==='choose'||a==='merge'){
    if(a==='merge'&&d)return notify('请先结束练习并保存，再合并曲目')
    return picker(dialog,db,ui,message=>{persist(message);render()},a==='merge'?id:'')
  }
  if(a==='amount'){
    dialog.innerHTML=amountDialog(db,id)
    dialog.onclick=defaultClick
    dialog.showModal()
    return
  }
  if(a==='add'||a==='rename'){
    dialog.innerHTML=itemDialog(db,id,ui.page==='mine'?'piece':'basic')
    dialog.onclick=defaultClick
    const form=dialog.querySelector('form')
    form.oninput=()=>suggestions(form,db)
    form.oninput()
    dialog.showModal()
    return
  }
  if(a==='archive'){
    const item=db.items.find(x=>x.id===id)
    if(d?.details.some(x=>x.id===id))return notify('请在本场结束后归档这个项目')
    item.archived=!item.archived
    ui.picked.delete(id)
    ui.added.delete(id)
    ui.fold.delete(item.category)
  }else if(a==='check'){
    if(!d){toggle(ui.picked,id);return render()}
    if(d.active===id)return notify('请先停止该项计时')
    if(d.details.some(x=>x.id===id)){
      const x=select(d,id)
      if(d.state!=='review'&&elapsed(d,now).parts.has(id))return notify('已计时的项目可在收琴时取消')
      if(x.amount&&!confirm('取消勾选并清除这项的分配时间？'))return
      d.details=d.details.filter(x=>x.id!==id)
    }else select(d,id)
  }else if(['start','manual','edit'].includes(a)){
    if(d){ui.page='practice';render(true);return notify('请先结束当前练习')}
    db.draft=a==='edit'?edit(db.sessions.find(s=>s.id===id),now):createDraft(now,a==='manual'?id||day():null,ui.page==='practice'?[...ui.picked]:[])
    db.draft.shown=a==='edit'?db.draft.details.map(x=>x.id):[...ui.added]
    ui.added.clear()
    ui.picked.clear()
    ui.fold.clear()
    top=true
  }else if(a==='save'||a==='discard'){
    if(d?.state!=='review')return
    const editing=db.sessions.some(s=>s.id===d.id)
    if(a==='save'){
      const error=commit(db)
      if(error)return notify(error)
      message='已保存练习'
    }else{
      if(!confirm(editing?'放弃本次修改？原记录会保留。':'放弃本次练习？'))return
      db.draft=null
    }
    ui.date=d.date
    ui.page=editing||ui.page==='history'?'history':'practice'
    top=true
  }else if(transition(d,a,now,id||null)){
    top=a==='end'
    if(top)ui.fold.clear()
  }else change=false
  if(change){persist(message);render(top)}
}
app.onchange=async e=>{
  if(e.target.id!=='import')return
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  try{
    const data=validate(JSON.parse(await file.text()))
    if(db.draft)return notify('请先保存当前练习')
    candidate=data
    dialog.innerHTML=preview(data,db)
    dialog.onclick=defaultClick
    dialog.showModal()
  }catch(error){
    candidate=null
    notify((error instanceof SyntaxError?'无法识别备份文件':error.message)+'，本机数据未变')
  }
}
function finishDialog(message){
  dialog.close()
  persist(message)
  render()
}
function defaultClick(e){
  const control=e.target.closest('button')
  const action=control?.dataset.action
  const id=control?.dataset.id
  if(action==='resume-item'){
    if(!dialog.open||db.draft?.state!=='paused')return
    if(!transition(db.draft,'resume',Date.now(),id)){
      dialog.close()
      return notify('设备时间早于上次计时，请检查系统时间')
    }
    return finishDialog()
  }
  if(action==='reuse'){
    addToList(db,ui,[id])
    return finishDialog('已沿用原曲并加入本次清单')
  }
  if(action==='step'){
    const min=dialog.querySelector('[name=amount]')
    min.value=Math.max(0,Math.min(1440,Number(min.value)+Number(id)))
    return
  }
  if(action==='clear'){
    for(const input of dialog.querySelectorAll('.time-fields input'))input.value=''
    dialog.querySelector('form').requestSubmit()
    return
  }
  if(action==='all'){
    const d=db.draft
    if(!seconds(d.total)){
      dialog.querySelector('.danger').textContent='请先返回填写总时长'
      return
    }
    if(d.details.some(x=>x.id!==id&&x.amount)&&!confirm('将清空其他分项的分钟数，保留勾选。继续？'))return
    for(const x of d.details){
      x.amount=x.id===id?d.total:''
      x.source=x.id===id?'estimate':'unknown'
    }
    return finishDialog()
  }
  if(e.target.closest('[data-close]'))dialog.close()
  if(e.target.closest('[data-confirm]')&&candidate&&!db.draft){
    db=candidate
    ui.added.clear()
    candidate=null
    ui.picked.clear()
    ui.fold.clear()
    dialog.close()
    persist('恢复成功')
    render(true)
  }
}
dialog.onclose=()=>{candidate=null;dialog.removeAttribute('aria-labelledby')}
dialog.onsubmit=e=>{
  e.preventDefault()
  const form=e.target,id=form.dataset.id
  if(form.dataset.amountForm){
    const x=select(db.draft,form.dataset.amountForm)
    const value=timeValue(form,'amount')
    if(value&&!seconds(value)){
      form.querySelector('.danger').textContent='秒数请填 0～59，时长须大于 0 且不超过 1440 分钟。'
      return
    }
    if(seconds(value)!==seconds(x.amount)||!value){
      x.amount=value
      x.source=value?'estimate':'unknown'
    }
    return finishDialog()
  }
  if(!suggestions(form,db))return
  const category=form.elements.category.value,name=form.elements.title.value.trim()
  if(!name||db.items.some(x=>x.id!==id&&x.category===category&&x.name===name)){
    form.querySelector('.danger').textContent=name?'同类已有此名称，请检查在练和归档列表':'名称不能为空'
    return
  }
  if(id){
    const item=db.items.find(x=>x.id===id),old=item.name
    item.name=name
    saveEmoji(form,item)
    if(category==='piece')rememberNames(item,[old])
  }else{
    const item={id:crypto.randomUUID(),name,category,archived:false}
    saveEmoji(form,item)
    db.items.push(item)
    if(category==='piece')addToList(db,ui,[item.id])
  }
  ui.fold.delete(category)
  dialog.close()
  persist()
  render()
}
try {
  db=await open()
  app.removeAttribute('aria-busy')
  render()
  void refreshCache()
  window.addEventListener('online',refreshCache)
  setInterval(tick,250)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick()})
} catch(e) {app.textContent='无法读取本机数据，请允许浏览器使用本地存储后刷新。';console.error(e)}
