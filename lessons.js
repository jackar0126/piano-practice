import {day,validDate} from './model.js'

export const weekdays=['周日','周一','周二','周三','周四','周五','周六']
const local=(date,time='12:00')=>new Date(date+'T'+time+':00')
function plusDays(date,n){
  const value=local(date)
  value.setDate(value.getDate()+n)
  return day(value)
}
const toMinutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3))
export const lengthOf=slot=>toMinutes(slot.end)-toMinutes(slot.start)
export function validSlot(slot){
  return !!slot&&[slot.start,slot.end].every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))&&slot.start<slot.end
}
export function validSchedule(plan){
  return validSlot(plan)&&typeof plan.enabled==='boolean'&&typeof plan.skip==='boolean'&&
    typeof plan.next==='string'&&validDate(plan.next)&&local(plan.next).getDay()===plan.weekday&&plan.next>='1970-01-01'
}
export function schedule(weekday,start,end,now=Date.now()){
  const today=day(now)
  let next=plusDays(today,(weekday-new Date(now).getDay()+7)%7)
  if(local(next,end)<=now)next=plusDays(next,7)
  return {weekday,start,end,next,enabled:true,skip:false}
}
export const planLabel=p=>p?.enabled?'每'+weekdays[p.weekday]+' '+p.start+'–'+p.end:'未开启'
// Advance a local calendar cursor together with the records in the same save.
// Never infer that a timer or unfinished review was an unattended lesson.
export function collectLessons(db,now=Date.now()){
  const p=db.settings.weeklyLesson
  if(!p?.enabled||db.draft||!validSchedule(p)||local(p.next,p.end)>now)return null
  let added=0,overlap=0
  const dates=new Set(db.sessions.filter(s=>s.lessonSlot||s.details.some(x=>x.id==='lesson')).map(s=>s.date))
  const segments=db.sessions.flatMap(s=>s.segments.filter(x=>!x.paused))
  while(local(p.next,p.end)<=now){
    const date=p.next,start=+local(date,p.start),end=+local(date,p.end)
    p.next=plusDays(date,7)
    if(p.skip){p.skip=false;continue}
    if(dates.has(date))continue
    if(segments.some(x=>x.start<end&&x.end>start)){
      overlap++
      continue
    }
    const total=lengthOf(p)*60
    db.sessions.push({id:crypto.randomUUID(),date,created:start,start:null,end:null,source:'manual',
      lessonSlot:{start:p.start,end:p.end},segments:[],total,corrected:false,note:'',task:'',
      details:[{id:'lesson',practiced:true,seconds:total,source:'estimate'}]})
    added++
  }
  return {added,overlap}
}
