import {day,clock,seconds,createDraft,transition,elapsed,commit,select,edit,studyItems} from './model.js'
import {collectLessons,validSlot,schedule,lengthOf,plusDays,weekdays,validSchedule,ended,dueLessons,resolveLesson,nearbyLessons,reconcile,overlaps} from './lessons.js'
import {open,save,read} from './storage.js'
import {picker,studyPicker,suggestions} from './picker.js'
import {addToList,rememberNames} from './library.js'
import {view,libraryRows,itemDialog,balance,amountDialog,startDialog,resumeDialog,saveEmoji,scheduleDialog,animateToday,attendance,matchDialog} from './view.js'
import {panel,download,preview,validate} from './transfer.js'
import {startUpdates,updateLabels,checkUpdate} from './updates.js'
let candidate=null
const app=document.querySelector('#app')
const dialog=document.body.appendChild(document.createElement('dialog'))
const ui={page:'practice',added:new Set(),fold:new Set(),date:day()}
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
let snoozed=false
function lessonPrompt(html,handle){
  dialog.innerHTML=html
  dialog.setAttribute('aria-labelledby','lesson-title')
  dialog.onclick=e=>{
    const control=e.target.closest('button')
    if(control&&dialog.open)handle(control.dataset)
  }
  dialog.showModal()
}
function promptDue(){
  if(snoozed||db.draft||dialog.open||document.hidden)return
  const slot=dueLessons(db)[0]
  if(!slot)return
  snoozed=true
  lessonPrompt(attendance(db,slot),({action})=>{
    if(action==='later')return dialog.close()
    if(action==='move-class'||action==='move-back'){
      const field=dialog.querySelector('.move-date')
      field.hidden=!field.hidden
      dialog.querySelector('.attendance-actions').hidden=!field.hidden
      dialog.querySelector('[role=alert]').textContent=''
      if(!field.hidden)field.scrollIntoView({block:'nearest'})
      return
    }
    if(action==='attend'&&overlaps(db,slot)&&!confirm('此课与已有计时重叠，仍要再计入 '+lengthOf(slot)+' 分钟吗？'))return
    const move=action==='move-confirm'
    const error=resolveLesson(db,slot,move?'move':action,dialog.querySelector('[name=move]').value)
    if(error)return dialog.querySelector('[role=alert]').textContent=error
    if(action==='attend'&&ui.page==='history')ui.date=slot.date
    finishDialog(move?'已调整这节课的日期':action==='attend'?'已记录老师授课':'这节课不再记录')
    snoozed=false
    setTimeout(promptDue,0)
  })
}
function catchUp(){
  if(db.draft||dialog.open||document.hidden)return false
  const changed=collectLessons(db)
  if(changed)persist()
  if(!snoozed&&dueLessons(db).length)setTimeout(promptDue,0)
  return changed
}
function finishReview(d,editing,saved){
  const completed=saved&&!editing&&d.source==='timer'
  ui.date=d.date
  ui.page=completed||editing||ui.page==='history'?'history':'practice'
  persist(saved?'已保存练习':'')
  catchUp()
  // A practice spanning midnight belongs to its start date.
  render(true,completed&&d.date===day())
}
function saveManualLesson(d,editing){
  // Validate and reconcile on a private copy. Commit both decisions together.
  const copy=structuredClone(db)
  const draft=copy.draft
  copy.draft=null
  collectLessons(copy)
  const slots=nearbyLessons(copy,d.date)
  copy.draft=draft
  const error=commit(copy)
  if(error)return notify(error)
  function finish(choice,shift){
    reconcile(copy,d.date,choice,shift)
    db=copy
    finishReview(d,editing,true)
  }
  if(!slots.length)return finish()
  lessonPrompt(matchDialog(d.date,slots,copy.settings.weeklyLesson),({action,id})=>{
    if(action==='cancel-match')return dialog.close()
    const choice=slots[id]
    if(choice?.kind==='record'&&!confirm('确认用本次记录替换 '+choice.date+' 的课表记录？旧场次及其中的笔记和分项将被删除。'))return
    const shift=dialog.querySelector('[name=shift]')?.checked
    dialog.close()
    finish(choice,shift)
  })
}
let practiceDate, savedSeconds
function render(top=false,animate=false) {
  fitNames.disconnect()
  // Cache saved time for this render so timer ticks only add the live session.
  if(ui.page==='practice'&&db.draft?.state!=='review'){
    practiceDate=day()
    savedSeconds=db.sessions.reduce((sum,s)=>s.date===practiceDate?sum+s.total:sum,0)
  }
  app.innerHTML=view(db,ui,panel())
  for(const node of app.querySelectorAll('.clip'))fitNames.observe(node)
  updateLabels()
  tick()
  if(animate)animateToday()
  if(top)window.scrollTo(0,0)
}
function tick(){
  const displays=app.querySelectorAll('.today-minutes')
  if(!displays.length)return
  const now=Date.now()
  if(day(now)!==practiceDate)return render()
  const t=db.draft&&elapsed(db.draft,now)
  // As in history, a practice spanning midnight belongs to its start day.
  const secondsToday=savedSeconds+(db.draft?.date===practiceDate?t.total:0)
  const underMinute=secondsToday>0&&secondsToday<60
  const minutes=underMinute?'不足 1':String(Math.floor(secondsToday/60))
  for(const display of displays){
    if(display.textContent===minutes)continue
    display.textContent=minutes
    display.classList.toggle('under-minute',underMinute)
  }
  if(!t)return
  const el=document.querySelector('#clock')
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
  if(e.target.id==='library-query'){
    ui.query=value
    document.querySelector('#library-rows').innerHTML=libraryRows(db,value)
    return
  }
  if(db.draft?.state!=='review'||!name)return
  if(name==='total'||name==='totalSec'){
    db.draft.total=timeValue(app,'total')
    const d=db.draft
    if(d.lessonSlot&&d.details.length===1&&d.details[0].id==='lesson'){
      const x=d.details[0],amount=seconds(d.total)
      x.amount=d.total
      x.source=amount?'estimate':'unknown'
      const label=document.querySelector('.amount[data-id=lesson] span')
      if(label)label.textContent=amount?'约 '+Math.floor(amount/60)+':'+clock(amount).slice(-2):'待修正'
    }
    document.querySelector('#balance').innerHTML=balance(db.draft)
  }else db.draft[name]=value
  persist()
}
const toggle=(set,id)=>set.has(id)?set.delete(id):set.add(id)
function readPlan(form){
  const fields=form.elements
  const start=fields.start.value,end=fields.end.value
  if(!validSlot({start,end}))return null
  const next=fields.next.value
  if(!next||next<day()||ended({date:next,end}))return null
  const plan=schedule(next,start,end,Number(fields.weeks.value))
  if(!validSchedule(plan))return null
  plan.skip=fields.skip.checked
  return plan
}
function showItemForm(id,category,title=''){
  dialog.innerHTML=itemDialog(db,id,category)
  dialog.onclick=defaultClick
  const form=dialog.querySelector('form')
  if(!id)form.elements.title.value=title
  form.oninput=()=>suggestions(form,db)
  form.oninput()
  if(!dialog.open)dialog.showModal()
  else form.elements.title.focus()
}
function beginDraft(action,id,now){
  db.draft=action==='edit'?edit(db.sessions.find(s=>s.id===id),now):createDraft(now,action==='manual'?id||day():null)
  db.draft.shown=action==='edit'?db.draft.details.map(x=>x.id):[...ui.added]
  ui.added.clear()
}
app.onclick=e=>{
  // A row owns the empty space, icon and name. Explicit controls win so
  // that checking a box or folding a category never switches the timer.
  const control=e.target.closest('button')||e.target.closest('.track')?.querySelector('[data-action=switch]')
  if(!control)return
  const {action:a,id}=control.dataset
  const now=Date.now(),d=db.draft
  if(['pause','resume','switch','end'].includes(a)&&now<d?.since)
    return notify('设备时间早于上次计时，请检查系统时间')
  let top=false,change=true
  if(['sessions','details','backup','restore'].includes(a)){
    if(d)return notify('请先完成当前练习并保存')
    if(a==='restore')document.querySelector('#import').click()
    else download(db,a)
    return
  }
  if(a==='update')return checkUpdate(dialog,()=>!db.draft&&!ui.added.size)
  if(a==='pending'){snoozed=false;return promptDue()}
  if(a==='schedule'){
    if(d)return notify('请先完成当前练习，再调整课表')
    catchUp()
    dialog.innerHTML=scheduleDialog(db.settings.weeklyLesson)
    dialog.setAttribute('aria-labelledby','schedule-title')
    dialog.onclick=defaultClick
    const form=dialog.querySelector('form')
    form.oninput=()=>{
      const plan=readPlan(form)
      form.querySelector('#lesson-preview').textContent=plan?
        (plan.skip?'跳过 ':'')+plan.next+' '+weekdays[plan.weekday]+' · '+lengthOf(plan)+' 分钟\n下一节 '+plusDays(plan.next,7*plan.weeks):'请选择下次上课日期和当日时段'
      form.querySelector('.danger').textContent=''
    }
    form.oninput()
    dialog.showModal()
    return
  }
  if(a==='undo-class'){
    if(d)return notify('请先完成当前练习')
    const record=db.sessions.find(s=>s.id===id&&s.lessonSlot)
    if(!record||!confirm('撤销 '+record.date+' 这场课程及其笔记？其他课程和课表设置不变。'))return
    db.sessions=db.sessions.filter(x=>x!==record)
    persist('已撤销这次课')
    return render()
  }
  if(a==='manage'){
    ui.manage=true
    ui.query=''
    return render(true)
  }
  if(a==='nav'){
    catchUp()
    ui.manage=false
    ui.page=id
    if(id==='history')ui.date=day()
    return render(true,id==='history')
  }
  if(a==='expand'){toggle(ui.fold,id);return render()}
  if(a==='switch'&&!d){
    const anchor=control.closest('.track').getBoundingClientRect().top
    dialog.innerHTML=startDialog(db,id)
    dialog.setAttribute('aria-labelledby','start-title')
    dialog.onclick=event=>{
      if(!event.target.closest('[data-action=start-item]'))return defaultClick(event)
      if(!dialog.open||db.draft)return
      // Start only at confirmation. Time spent deciding never enters the draft.
      beginDraft('start',id,Date.now())
      db.draft.active=id
      select(db.draft,id)
      finishDialog()
      const rect=app.querySelector('.counting').getBoundingClientRect()
      const min=matchMedia('(max-width:799px)').matches?app.querySelector('.console').offsetHeight+6:10
      const max=app.querySelector('nav').getBoundingClientRect().top-rect.height-6
      window.scrollBy(0,rect.top-Math.max(min,Math.min(anchor,max)))
    }
    return dialog.showModal()
  }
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
  if(a==='choose-study'){
    return studyPicker(dialog,db,ui,message=>{persist(message);render()},title=>showItemForm('','study',title))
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
    return showItemForm(id,ui.page==='mine'?'piece':'basic')
  }
  if(a==='archive'){
    const item=db.items.find(x=>x.id===id)
    if(d?.details.some(x=>x.id===id))return notify('请在本场结束后归档这个项目')
    item.archived=!item.archived
    ui.added.delete(id)
    ui.fold.delete(item.category)
  }else if(a==='check'){
    if(d?.state!=='review')return
    if(d.details.some(x=>x.id===id)){
      const x=select(d,id)
      if(x.amount&&!confirm('取消勾选并清除这项的分配时间？'))return
      d.details=d.details.filter(x=>x.id!==id)
    }else select(d,id)
  }else if(['start','manual','edit'].includes(a)){
    if(d){ui.page='practice';render(true);return notify('请先结束当前练习')}
    beginDraft(a,id,now)
    ui.fold.clear()
    top=true
  }else if(a==='save'||a==='discard'){
    if(d?.state!=='review')return
    const editing=db.sessions.some(s=>s.id===d.id)
    if(a==='save'){
      const original=db.sessions.find(s=>s.id===d.id)
      if(!d.lessonSlot&&d.details.some(x=>x.id==='lesson')&&
        !(original?.date===d.date&&original.details.some(x=>x.id==='lesson')))return saveManualLesson(d,editing)
      const error=commit(db)
      if(error)return notify(error)
    }else{
      if(!confirm(editing?'放弃本次修改？原记录会保留。':'放弃本次练习？'))return
      db.draft=null
    }
    return finishReview(d,editing,a==='save')
  }else if(transition(d,a,now,id||null)){
    top=a==='end'
    if(top)ui.fold.clear()
  }else change=false
  if(change){
    persist()
    if(!db.draft)catchUp()
    render(top)
  }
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
  if(action==='disable-class'){
    db.settings.weeklyLesson.enabled=false
    db.settings.weeklyLesson.skip=false
    return finishDialog('已关闭固定课表，已有课程不变')
  }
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
  if(form.hasAttribute('data-schedule')){
    const plan=readPlan(form)
    if(!plan){
      form.querySelector('.danger').textContent='下课时间要晚于上课时间，请选尚未结束的同一天时段。'
      return
    }
    db.settings.weeklyLesson=plan
    return finishDialog('课表已保存')
  }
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
  if(!name||[...studyItems,...db.items].some(x=>x.id!==id&&x.category===category&&x.name===name)){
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
    if(category==='piece'||category==='study')addToList(db,ui,[item.id],category)
  }
  ui.query=''
  ui.fold.delete(category)
  dialog.close()
  persist()
  render()
}
try {
  db=await open()
  try{
    const upgraded=sessionStorage.getItem('practice-update')
    if(upgraded){
      sessionStorage.removeItem('practice-update')
      ui.page='mine'
      notify(upgraded===document.documentElement.dataset.build?'已更新到 '+document.documentElement.dataset.release:'请重新检查更新')
    }
  }catch{}
  app.removeAttribute('aria-busy')
  catchUp()
  render()
  startUpdates()
  setInterval(tick,250)
  const resume=()=>{
    if(!document.hidden){
      if(catchUp())render()
      tick()
    }
  }
  setInterval(resume,30000)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&!dialog.open)snoozed=false
    resume()
  })
} catch(e) {app.textContent='无法读取本机数据，请允许浏览器使用本地存储后刷新。';console.error(e)}
