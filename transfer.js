import {migrate,categories,studyItems,validDate,day,stats,duration,elapsed} from './model.js'
import {validSlot,validSchedule,validLesson} from './lessons.js'
import {nameOf,btn,esc} from './view.js'
import {icon as i} from './icons.js'
import {emojiChoices} from './library.js'
const row=(a,icon,title)=>btn(a,i(icon)+title+i('ChevronRight'),'export')
export function panel(){
  return `<h2>数据管理</h2><section class="card">
    ${row('sessions','FileSpreadsheet','导出场次 CSV')}
    ${row('details','ListMusic','导出明细 CSV')}
    ${row('backup','Download','完整备份 JSON')}
    ${row('restore','Upload','从备份恢复')}
    <input type="file" id="import" accept=".json,application/json" hidden></section>
    <p class="hint">记录只存在本机当前浏览器。换机或清除网站数据前，请先完成并保存练习，再下载完整备份。CSV 仅供分析。</p>
    <section class="card offline"><div class="between"><b>离线使用</b><small id="offline"></small></div>
    <p class="hint">首次联网打开后，等到显示「离线已就绪」再断网。可在浏览器菜单或分享菜单中添加到主屏幕，之后请固定从同一入口使用。</p></section>`
}
export function download(db,kind){
  const json=kind==='backup'
  const text=json?JSON.stringify(db,null,2):csv(db,kind)
  const file=new Blob([text],{type:json?'application/json':'text/csv;charset=utf-8'})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(file)
  link.download=`练琴${{sessions:'场次',details:'明细',backup:'备份'}[kind]}-${day()}.${json?'json':'csv'}`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
function csv(db,kind){
  const lines=[]
  function append(...cells){
    lines.push(cells.map(cell=>{
      let s=String(cell??'')
      if(/^[\s]*[=+@-]/.test(s))s="'"+s
      return '"'+s.replaceAll('"','""')+'"'
    }).join(','))
  }
  if(kind==='sessions'){
    append('场次编号','本地练习日期','开始时间 UTC','结束时间 UTC','有效秒数','来源','总时长已更正','今天练了什么','下次先练')
    for(const s of db.sessions)append(s.id,s.date,s.start==null?'':new Date(s.start).toISOString(),
      s.end==null?'':new Date(s.end).toISOString(),s.total,s.lessonSlot?'自动记课':s.source==='manual'?'补录':'计时',s.corrected?'是':'否',s.note,s.task)
  }else{
    append('场次编号','分类编号','分类名称','项目编号','曲目编号','名称','已练过','分配秒数','分配来源')
    for(const s of db.sessions)for(const x of s.details){
      const item=studyItems.find(r=>r.id===x.id)||db.items.find(r=>r.id===x.id)
      const category=item?.category||x.id
      append(s.id,category,nameOf(db,category),item?.id,item?.category==='piece'?x.id:'',nameOf(db,x.id),'是',x.seconds,
        {timer:'计时',estimate:'估算',unknown:'未填'}[x.source])
    }
  }
  return '\uFEFF'+lines.join('\r\n')+'\r\n'
}
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(s)
const timestamp=n=>Number.isSafeInteger(n)&&n>=0&&n<8640000000000000
const positive=n=>Number.isInteger(n)&&n>0&&n<=86400
function check(value,msg='文件内容或编号关联不完整'){
  if(!value)throw new Error(msg)
}
function unique(rows){
  check(Array.isArray(rows))
  const ids=new Set(rows.map(x=>x.id))
  check(ids.size===rows.length,'文件中有重复编号')
  return ids
}
export function validate(db){
  check(db?.version===1,'备份版本不兼容')
  check(db.draft===null && db.settings && typeof db.settings==='object'&&!Array.isArray(db.settings))
  if(db.settings.weeklyLesson!==undefined)check(validSchedule(db.settings.weeklyLesson),'自动记课设置无效')
  const queue=db.settings.pendingLessons
  if(queue!==undefined)check(Array.isArray(queue)&&queue.every(validLesson)&&new Set(queue.map(x=>x.date)).size===queue.length,'待确认课程无效')
  check(Array.isArray(db.categories))
  migrate(db)
  const cats=unique(db.categories)
  check(cats.size===categories.length&&categories.every(c=>db.categories.some(x=>x.id===c.id&&x.name===c.name)))
  const ids=unique(db.items)
  for(const x of db.items)check(uuid(x.id)&&cats.has(x.category)&&typeof x.name==='string'&&x.name.trim()&&typeof x.archived==='boolean')
  for(const x of db.items)if(x.aliases!==undefined)check(Array.isArray(x.aliases)&&x.aliases.every(v=>typeof v==='string'&&v.trim()))
  for(const x of db.items)if(x.emoji!==undefined)check(x.category==='piece'&&(x.emoji===''||emojiChoices.includes(x.emoji)),'曲目标记无效')
  const known=id=>ids.has(id)||cats.has(id)||studyItems.some(x=>x.id===id)
  unique(db.sessions)
  for(const s of db.sessions){
    if(s.lessonSlot!==undefined)check(s.source==='manual'&&validSlot(s.lessonSlot),'自动课程时段无效')
    check(uuid(s.id)&&timestamp(s.created)&&typeof s.date==='string'&&validDate(s.date)&&positive(s.total))
    check(typeof s.note==='string'&&typeof s.task==='string'&&typeof s.corrected==='boolean'&&Array.isArray(s.segments))
    if(s.source==='timer'){
      check(timestamp(s.start)&&timestamp(s.end)&&s.segments.length)
      let cursor=s.start
      for(const seg of s.segments){
        check(seg.start===cursor&&timestamp(seg.end)&&seg.end>=cursor&&typeof seg.paused==='boolean'&&(seg.item===null||known(seg.item)))
        cursor=seg.end
      }
      check(cursor===s.end)
    }else check(s.source==='manual'&&s.start===null&&s.end===null&&!s.segments.length)
    const raw=elapsed(s,s.end)
    check(s.corrected===(s.source==='timer'&&raw.total!==s.total))
    unique(s.details)
    let sum=0
    for(const x of s.details){
      check(known(x.id)&&x.practiced===true)
      check(x.source==='unknown'?x.seconds===null:positive(x.seconds)&&(x.source==='estimate'||(x.source==='timer'&&x.seconds===raw.parts.get(x.id))))
      sum+=x.seconds
    }
    check(sum<=s.total,'备份中分项超过总时长')
  }
  return db
}
export function preview(data,current){
  const a=stats(data.sessions),dates=data.sessions.map(s=>s.date).sort()
  return `<div class="form"><h2>确认恢复备份</h2>
    <p>${dates.length?esc(dates.at(0))+' 至 '+esc(dates.at(-1)):'无练习记录'}</p>
    <p>${a.days} 天 · ${a.count} 场 · ${duration(a.total)}</p>
    <p>含 ${data.items.length} 个自定义项目和曲目</p>
    <p class="danger">将覆盖本机现有的 ${current.sessions.length} 场记录、项目和设置，无法撤销。建议先下载当前备份。</p>
    <div class="controls"><button data-close class="secondary">取消</button><button data-confirm class="primary">覆盖并恢复</button></div></div>`
}
