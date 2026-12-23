import {day,validDate} from './model.js'

export const weekdays=['周日','周一','周二','周三','周四','周五','周六']
const local=(date,time='12:00')=>new Date(date+'T'+time+':00')
export function plusDays(date,n){
  const value=local(date)
  value.setDate(value.getDate()+n)
  return day(value)
}
const toMinutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
export const lengthOf=slot=>toMinutes(slot.end)-toMinutes(slot.start)
export function validSlot(slot){
  return !!slot&&[slot.start,slot.end].every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))&&slot.start<slot.end
}
export const weekday=date=>local(date).getDay()
export const ended=(slot,now=Date.now())=>local(slot.date,slot.end)<=now
export const validLesson=x=>validSlot(x)&&typeof x.date==='string'&&validDate(x.date)
export function validSchedule(plan){
  return validSlot(plan)&&typeof plan.enabled==='boolean'&&typeof plan.skip==='boolean'&&
    [1,2].includes(plan.weeks??1)&&typeof plan.next==='string'&&validDate(plan.next)&&
    weekday(plan.next)===plan.weekday&&plan.next>='1970-01-01'&&plan.next<'9999-01-01'
}
export function schedule(next,start,end,weeks){
  return {weekday:weekday(next),start,end,next,weeks,enabled:true,skip:false}
}
export const recurrence=p=>p.weeks===2?'每两周':'每周'
export const planLabel=p=>p?.enabled?recurrence(p)+' · '+weekdays[p.weekday]+' '+p.start+'–'+p.end:'未开启'
const period=p=>(p.weeks||1)*7
const advance=p=>{p.next=plusDays(p.next,period(p));p.skip=false}
const scheduled=p=>({date:p.next,start:p.start,end:p.end})
const isClass=s=>s.lessonSlot||s.details.some(x=>x.id==='lesson')
const near=(a,b)=>Math.abs(Date.parse(a)-Date.parse(b))<=7*86400000

export function dueLessons(db,now=Date.now()){
  return (db.settings.pendingLessons||[]).filter(x=>ended(x,now))
}
export function overlaps(db,slot){
  const start=+local(slot.date,slot.start),end=+local(slot.date,slot.end)
  return db.sessions.some(s=>s.segments.some(x=>!x.paused&&x.start<end&&x.end>start))
}
// A finished slot enters a queue, never the stats. Advance by local calendar
// dates, so a skipped or rescheduled occurrence cannot shift the fortnight.
export function collectLessons(db,now=Date.now()){
  if(db.draft)return false
  const settings=db.settings,p=settings.weeklyLesson
  const queue=settings.pendingLessons||[]
  if(!queue.length&&(!p?.enabled||!ended(scheduled(p),now)))return false
  const dates=new Set(db.sessions.filter(isClass).map(s=>s.date))
  const pending=queue.filter(x=>!dates.has(x.date))
  let changed=pending.length!==queue.length
  for(const item of pending)dates.add(item.date)
  if(p?.enabled&&validSchedule(p)){
    while(ended(scheduled(p),now)){
      if(!p.skip&&!dates.has(p.next))pending.push(scheduled(p))
      advance(p)
      changed=true
    }
  }
  if(changed)settings.pendingLessons=pending.sort((a,b)=>a.date.localeCompare(b.date))
  return changed
}
export function resolveLesson(db,slot,decision,date=slot.date){
  const pending=db.settings.pendingLessons
  if(!pending?.includes(slot))return '课程状态已变化，请重试'
  if(decision==='move'){
    if(!validDate(date)||date===slot.date)return '请选择其他日期'
    if(db.sessions.some(s=>s.date===date&&isClass(s))||pending.some(x=>x.date===date)||
        db.settings.weeklyLesson?.enabled&&db.settings.weeklyLesson.next===date)
      return '这天已有课程，请核对后再选择'
    slot.date=date
    pending.sort((a,b)=>a.date.localeCompare(b.date))
    return
  }
  if(decision==='attend'){
    const {date,start,end}=slot,total=lengthOf(slot)*60
    db.sessions.push({id:crypto.randomUUID(),date,created:+local(date,start),start:null,end:null,source:'manual',
      lessonSlot:{start,end},segments:[],total,corrected:false,note:'',task:'',
      details:[{id:'lesson',practiced:true,seconds:total,source:'estimate'}]})
  }
  pending.splice(pending.indexOf(slot),1)
}

// Inspect a proposed save on a copy. Canceling must not remove a past lesson
// or consume a future one. Historical manual records are never auto-deleted.
export function nearbyLessons(db,date){
  const plan=db.settings.weeklyLesson
  const slots=(db.settings.pendingLessons||[]).map(slot=>({...slot,kind:'pending'}))
  for(const s of db.sessions)if(s.lessonSlot)slots.push({...s.lessonSlot,date:s.date,id:s.id,kind:'record'})
  if(plan?.enabled&&!plan.skip)slots.push({...scheduled(plan),kind:'next'})
  const same=slots.filter(x=>x.date===date)
  if(same.length)return same.filter(x=>x.kind==='record')
  return slots.filter(x=>near(date,x.date)).sort((a,b)=>a.date.localeCompare(b.date))
}
export function reconcile(db,date,choice,changePlan){
  const settings=db.settings,p=settings.weeklyLesson
  if(choice?.kind==='record')db.sessions=db.sessions.filter(s=>s.id!==choice.id)
  if(choice?.kind==='pending')settings.pendingLessons=settings.pendingLessons.filter(x=>x.date!==choice.date)
  if(choice?.kind==='next')advance(p)
  if(changePlan&&p?.enabled){
    p.weekday=weekday(date)
    p.next=date
    do{advance(p)}while(ended(scheduled(p)))
  }
  collectLessons(db)
}
