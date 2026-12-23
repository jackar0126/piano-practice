export const categories = [
  {id:'basic', name:'基本功'}, {id:'read', name:'视奏节奏乐理'},
  {id:'piece', name:'曲目练习'}, {id:'free', name:'自由弹奏'},
  {id:'study',name:'上课与自学'}
]
export const studyItems=[
  {id:'lesson',category:'study',name:'老师授课'},
  {id:'selfStudy',category:'study',name:'自主学习'}
]
export function migrate(db){
  const read=db.categories.find(c=>c.id==='read')
  if(read?.name==='视奏与音乐基础')read.name=categories[1].name
  if(!db.categories.some(c=>c.id==='study'))db.categories.push({...categories.at(-1)})
  return db
}
export const initial = () => ({version:1, categories:structuredClone(categories), items:[], sessions:[], draft:null, settings:{}})
export const pad = n => String(n).padStart(2,'0')
export function day(t = Date.now()) {
  const d=new Date(t)
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
}
export function clock(s) {
  return pad(Math.floor(s/60))+':'+pad(s%60)
}
export function duration(s) {
  if(s==null) return '未填时长'
  return (s>=3600 ? Math.floor(s/3600)+' 小时 ' : '') +
    (Math.floor(s/60)%60 ? Math.floor(s/60)%60+' 分钟 ' : '') +
    (s%60 || !s ? s%60+' 秒' : '')
}
export function minutes(s) {
  if(s==null)return ''
  return s%60 ? Math.floor(s/60)+':'+pad(s%60) : String(s/60)
}
export function seconds(str) {
  const value=str.trim()
  if(!/^\d+(\.\d+|:[0-5]\d)?$/.test(value)) return null
  const [m,s='0']=value.split(':')
  const n = Math.round(Number(m)*60)+Number(s)
  return n>0 && n<=86400 ? n : null
}
export function createDraft(now, date=null, checked=[]) {
  return {id:crypto.randomUUID(),date:date||day(now),source:date?'manual':'timer',
    created:now,start:date?null:now,end:null,state:date?'review':'running',
    since:now,active:null,segments:[],note:'',task:'',total:'',
    details:checked.map(blankDetail)}
}
export const blankDetail = id=>({id,amount:'',source:'unknown'})
export function select(d,id) {
  let row=d.details.find(x=>x.id===id)
  if(!row) {row=blankDetail(id); d.details.push(row)}
  return row
}
// Persist boundaries, never count ticks. A pause is a segment of its own.
export function transition(d, action, now, id=null) {
  if(!d || d.state==='review' || now<d.since) return false
  if(d.state==='paused' ? !['resume','end'].includes(action) : !['pause','switch','end'].includes(action)) return false
  d.segments.push({start:d.since,end:now,paused:d.state==='paused',item:d.active})
  d.since=now
  if(action==='switch') {
    d.active=d.active===id?null:id
    if(d.active) select(d,d.active)
  }
  if(action==='pause') d.state='paused'
  if(action==='resume'){
    d.state='running'
    // A confirmed row tap resumes directly on that item. The ordinary
    // Continue button leaves the previous selection (including null) intact.
    if(id){
      d.active=id
      select(d,id)
    }
  }
  if(action==='end') {
    d.state='review'
    d.end=now
    d.active=null
    const t=elapsed(d,now)
    d.total=minutes(t.total)
    for(const [key,s] of t.parts) {
      const row=select(d,key)
      if(s>0) Object.assign(row,{amount:minutes(s),source:'timer'})
    }
  }
  return true
}
export function elapsed(d,now) {
  let ms=0
  const parts=new Map()
  function add(item,n) {
    ms+=n
    if(item) parts.set(item,(parts.get(item)||0)+n)
  }
  for(const seg of d.segments) if(!seg.paused) add(seg.item,seg.end-seg.start)
  if(d.state==='running') add(d.active,Math.max(0,now-d.since))
  for(const [key,n] of parts) parts.set(key,Math.floor(n/1000))
  return {total:Math.floor(ms/1000),parts}
}
export function commit(db) {
  const d=db.draft
  if(d?.state!=='review') return '没有待保存的练习'
  const total=seconds(d.total)
  if(!total) return '总时长须大于 0 且不超过 1440 分钟，秒数请填 0～59'
  if(!validDate(d.date)||d.date>day()) return '请选择今天或更早的日期'
  const details=d.details.map(x=>({id:x.id,practiced:true,seconds:seconds(x.amount),source:x.amount?x.source:'unknown'}))
  if(details.some(x=>x.source!=='unknown' && !x.seconds)) return '请检查分项分钟数，不确定可留空'
  if(details.reduce((n,x)=>n+x.seconds,0)>total) return '分项合计超过总时长，请调整后再保存'
  const {state,since,active,shown,...record}=d
  const session={...record,total,details,corrected:d.source==='timer' && elapsed(d,d.end).total!==total}
  db.sessions=db.sessions.filter(s=>s.id!==d.id).concat(session)
  db.draft=null
}
export const validDate=str=>/^\d{4}-\d\d-\d\d$/.test(str)&&Number.isFinite(Date.parse(str))&&new Date(str).toISOString().slice(0,10)===str
export function edit(s,now) {
  return {...structuredClone(s),state:'review',since:now,active:null,total:minutes(s.total),
    details:s.details.map(x=>({id:x.id,amount:minutes(x.seconds),source:x.source}))}
}
export function stats(sessions) {
  let total=0
  const songs=new Map(),daily=new Map()
  for(const s of sessions){
    total+=s.total
    daily.set(s.date,(daily.get(s.date)||0)+s.total)
    for(const x of s.details){
      if(!songs.has(x.id))songs.set(x.id,{count:0,timed:0,sum:0,estimated:false})
      const a=songs.get(x.id)
      a.count++
      if(x.seconds!=null){a.timed++;a.sum+=x.seconds}
      if(x.source==='estimate')a.estimated=true
    }
  }
  let last,run=0,longest=0
  for(const date of [...daily.keys()].sort()){
    // Parse calendar dates in UTC so daylight saving changes never split a streak.
    const index=Date.parse(date)/86400000
    run=index===last+1?run+1:1
    longest=Math.max(run,longest)
    last=index
  }
  return {total,count:sessions.length,days:daily.size,longest,daily,songs}
}
export const newest=(a,b)=>b.date.localeCompare(a.date)||b.created-a.created
