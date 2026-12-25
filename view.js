import {shortlist,studyList,songEmoji,emojiChoices} from './library.js'
import {day,pad,clock,duration,seconds,elapsed,newest,stats,studyItems} from './model.js'
import {planLabel,weekdays,weekday,recurrence,lengthOf,overlaps,dueLessons,ended} from './lessons.js'
import {icon as i} from './icons.js'
export const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const btn=(a,label,cls='',id='',more='')=>`<button type="button" class="${cls}" data-action="${a}" data-id="${esc(id)}" ${more}>${label}</button>`
const pict={basic:'Piano',read:'BookOpen',piece:'Music',free:'Feather',study:'School'}
export const nameOf=(db,id)=>[...db.categories,...studyItems,...db.items].find(x=>x.id===id)?.name||'未命名'
const name=(db,id)=>esc(nameOf(db,id))
export function badge(item){
  const symbol=songEmoji(item)
  return symbol?`<span aria-hidden="true" class="badge">${esc(symbol)}</span>`:''
}
export function emojiPicker(item){
  const option=(value,label)=>`<label><input type="radio" name="symbol" value="${value}" ${value===(item?.emoji??'auto')?'checked':''}><span>${label}</span></label>`
  return `<details class="symbols"><summary>曲目标记 <span class="preview"></span></summary>
    <div class="modes">${option('auto','自动匹配')}${option('','不显示')}</div>
    <div class="palette">${emojiChoices.map(x=>option(x,x)).join('')}</div></details>`
}
export function previewEmoji(form,isSong){
  const panel=form.querySelector('.symbols')
  panel.hidden=!isSong
  const value=form.elements.symbol.value
  const auto=songEmoji({category:'piece',name:form.elements.title.value})
  panel.querySelector('.preview').textContent=value==='auto'?(auto?auto+'  自动匹配':'点此选表情'):value||'不显示'
}
export function saveEmoji(form,item){
  const value=form.elements.symbol.value
  if(item.category==='piece'&&value!=='auto')item.emoji=value
  else delete item.emoji
}
const tile=id=>`<span class="tile ${id}">${i(pict[id]||'Music')}</span>`
const plus=(a,text,id='')=>btn(a,i('Plus')+text,'link',id)
const clipped=text=>`<span class="clip" title="${esc(text)}"><span>${esc(text)}</span></span>`
function list(db,ui) {
  const d=db.draft, review=d?.state==='review', t=d&&elapsed(d,Date.now())
  const songs=shortlist(db,ui)
  function row(item,child=false,expandable=false){
    const id=item.id, detail=d?.details.find(x=>x.id===id)
    const mark=child?badge(item):tile(id)
    const style=child?'child'+(mark?' illustrated':''):''
    const checked=!!detail
    const active=d?.active===id
    const chooseStudy=id==='study'?btn('choose-study',i('Plus')+'选择','link choose-study','','aria-label="选择学习项目"'):''
    if(!review){
      const paused=d?.state==='paused',running=active&&!paused
      const toggle=expandable?btn('expand',i(ui.fold.has(id)?'ChevronRight':'ChevronDown'),'fold',id,`aria-label="${ui.fold.has(id)?'展开':'收起'}${esc(item.name)}" aria-expanded="${!ui.fold.has(id)}"`):''
      const action=paused?'继续练琴并为':running?'暂停':d?'开始或继续':'开始练琴并为'
      const time=active||t?.parts.has(id)?clock(t.parts.get(id)||0):''
      const title=btn('switch',mark+clipped(item.name),'rowtitle',id,`aria-label="${action}${esc(item.name)}计时"`)
      const timer=`<span class="timing ${running?'chosen':''}"><span data-time="${id}">${time}</span>${i(running?'Pause':'Play')}</span>`
      return `<div class="entry ${style} ${checked?'selected':''}">
        <div class="row track ${running?'counting':''}">
          ${title}${toggle}${chooseStudy}${timer}
        </div>
      </div>`
    }
    const check=btn('check',checked?i('Check'):'','check '+(checked?'checked':''),id,`aria-label="练过${esc(item.name)}" aria-pressed="${checked}"`)
    const title=btn(expandable?'expand':'check',`${mark}<span>${esc(item.name)}${item.archived?'（已归档）':''}</span>${expandable?i(ui.fold.has(id)?'ChevronRight':'ChevronDown'):''}`,'rowtitle',id)
    const value=detail&&seconds(detail.amount)
    const label=value?(detail.source==='estimate'?'约 ':'')+Math.floor(value/60)+':'+pad(value%60):detail?.amount?'待修正':'填时长'
    const amount=review&&checked?btn('amount',`<span>${label}</span>`,'amount '+detail.source,id,`aria-label="修改${esc(item.name)}时长"`):''
    return `<div class="entry ${style} ${checked?'selected':''}">
      <div class="row">${title}${chooseStudy}${amount}${check}</div>
    </div>`
  }
  return `<div class="subhead"><h2>练习清单</h2><div class="tools">${plus('add','项目')}${plus('choose','选曲')}</div></div>
  <section class="card list">${db.categories.map(cat=>{
    const piece=cat.id==='piece'
    const items=piece?songs:cat.id==='study'?studyList(db,ui):db.items.filter(x=>x.category===cat.id&&(!x.archived||d?.details.some(r=>r.id===x.id)))
    return `<div class="group ${cat.id==='study'?'learning':''}">${row(cat,false,!!items.length)}${!ui.fold.has(cat.id)?items.map(x=>row(x,true)).join(''):''}</div>`
  }).join('')}</section>`
}
function timeFields(field,value,id=''){
  // Drafts from earlier releases can contain minutes, decimal minutes or m:ss.
  const normalized=value.includes('.')&&seconds(value)?clock(seconds(value)):value
  const [min,sec]=normalized.split(':')
  return `<div class="time-fields">
    <label><input type="text" inputmode="numeric" maxlength="4" autocomplete="off" name="${field}" ${id?'autofocus data-amount="'+id+'"':''} value="${esc(min)}" placeholder="0">分钟</label>
    <label><input type="text" inputmode="numeric" maxlength="2" autocomplete="off" name="${field}Sec" value="${esc(sec??(min?'00':''))}" placeholder="00">秒</label>
  </div>`
}
export function amountDialog(db,id){
  const x=db.draft.details.find(x=>x.id===id)
  const song=db.items.some(item=>item.id===id&&item.category==='piece')
  return `<form class="form" data-amount-form="${id}"><h2>${name(db,id)}</h2>
    ${timeFields('amount',x.amount,id)}
    <div class="adjust">${btn('step','− 1 分钟','','-1')}${btn('step','＋ 1 分钟','','1')}</div>
    <p class="hint">${x.source==='timer'?'当前为实际计时，手动更正后标为估算。':'手填标为估算，留空只记练过。'}</p>
    <div class="between">${btn('clear','只记练过','link')}${song?btn('all','全部计入这首','link',id):''}</div>
    <p class="danger" role="alert"></p>
    <div class="controls"><button type="button" class="secondary" data-close>取消</button><button class="primary">确定</button></div></form>`
}
function practice(db,ui){
  const d=db.draft, paused=d?.state==='paused'
  const last=db.sessions.filter(s=>!s.lessonSlot||s.task.trim()).sort(newest)[0]
  return `<div class="layout ${d?'live':''}"><div class="console">
    ${!d && last?.task?.trim()?`<section class="task">${i('Bookmark')}<div><b>下次先练</b><p>${esc(last.task)}</p></div></section>`:''}
    <section class="hero ${paused?'rest':''}">
    ${d?`<div class="status"><em></em>${paused?'已暂停':'正在练琴'}</div>
    <div id="clock">00:00</div>`:`<div class="status today-label">今天已练</div>
    <div class="today-total"><span class="today-minutes"></span><small>分钟</small></div>`}
    ${d?`<div class="current">${d.active?badge(db.items.find(x=>x.id===d.active))+clipped(nameOf(db,d.active))+' <b id="part"></b>':'仅计总时长'}</div>`:''}
    <img src="./meadow.svg" alt="">
    </section>
    <div class="controls">${!d?btn('start',i('Play')+'开始练琴','primary')+btn('manual',i('SquarePen')+'补录','secondary'):
    (paused?btn('resume',i('Play')+'继续','primary'):btn('pause',i('Pause')+'暂停','primary'))+btn('end',i('Square')+'结束','secondary')}</div>
    </div><div>${list(db,ui)}</div></div>`
}
export function startDialog(db,id){
  return `<div class="form start-prompt">
    <h2 id="start-title">开始练琴吗？</h2>
    <p>${name(db,id)}</p>
    <div class="controls"><button type="button" class="secondary" data-close>取消</button>
    ${btn('start-item',i('Play')+'开始','primary',id)}</div>
  </div>`
}
export function resumeDialog(db,id){
  const switching=db.draft.active&&db.draft.active!==id
  return `<div class="form resume-prompt">
    <h2 id="resume-title">继续练琴吗？</h2>
    <p>${switching?'切换到':'继续练'}「<strong>${name(db,id)}</strong>」</p>
    <p class="hint">确认后才开始计时，休息时间不计入练习。</p>
    <div class="controls"><button type="button" class="secondary" data-close>保持暂停</button>
    ${btn('resume-item',i('Play')+(switching?'切换并继续':'继续练琴'),'primary',id)}</div>
  </div>`
}
export function balance(d) {
  const total=seconds(d.total)||0
  const sum=d.details.reduce((n,x)=>n+(seconds(x.amount)||0),0)
  return `<span class="${sum>total?'danger':''}">${sum>total?'超出 ':'未细分 '}${duration(Math.abs(total-sum))}</span>`
}
function review(db,ui){
  const d=db.draft, editing=db.sessions.some(x=>x.id===d.id)
  return `<header><h1>${editing?'修改记录':d.source==='manual'?'补录练习':'收琴'}</h1>${btn('discard',editing?'取消修改':'放弃','muted')}</header>
  <div class="layout"><div><section class="card form">
  <label>练习日期<input type="date" name="date" value="${esc(d.date)}" max="${day()}" ${d.source==='timer'||d.lessonSlot?'disabled':''}></label>
  <div class="between"><b>总时长</b><small id="balance">${balance(d)}</small></div>
  ${timeFields('total',d.total)}
  </section>${list(db,ui)}<p class="hint">时长按分:秒显示，点数字可以修改。只勾选也算练过。</p></div>
  <div class="notes"><section class="card form">
  <label>今天练了什么<textarea name="note" placeholder="选填，记下今天的感受和难点">${esc(d.note)}</textarea></label>
  <label>下次先练什么<textarea name="task" placeholder="选填，给下次的自己留一句话">${esc(d.task)}</textarea></label>
  </section></div></div>
  <div class="savebar">${btn('save',i('Check')+(editing?'保存修改':'保存练习'),'primary')}</div>`
}
// A decorative staff stays in the free space beside the duration.
const staff=`<svg class="staff" aria-hidden="true" viewBox="0 0 160 84" fill="none" preserveAspectRatio="xMaxYMid meet">
  <defs><linearGradient id="fadeStaff"><stop stop-color="#5b9e79" stop-opacity="0"/><stop offset=".32" stop-color="#5b9e79"/></linearGradient></defs>
  <g stroke="url(#fadeStaff)" stroke-width="1.15" opacity=".34" transform="translate(0 -3)">
    <path d="M-5 28C53 74 99 63 170 8M-5 35C53 81 99 70 170 15M-5 42C53 88 99 77 170 22M-5 49C53 95 99 84 170 29M-5 56C53 102 99 91 170 36"/>
  </g>
  <g fill="#49896d" transform="translate(69 54) rotate(8)">
    <path d="M0 0v-24l21-6v25h-2.6v-19L2.6-19V0Z"/>
    <ellipse cx="-3" cy="0" rx="6.2" ry="4.3" transform="rotate(-25 -3 0)"/>
    <ellipse cx="15.5" cy="-5" rx="6.2" ry="4.3" transform="rotate(-25 15.5 -5)"/>
  </g>
  <g fill="#6ca47e" transform="translate(126 38) rotate(-9)">
    <ellipse cx="-3" cy="0" rx="5.2" ry="3.8" transform="rotate(-23)"/>
    <path d="M0 2v-23h2.4c.8 6 11 6 7.5 15C9-10 5-10 2.4-13V1Z"/>
  </g>
  <path fill="#d7a953" d="M47 17Q47.8 23 54 24Q47.8 25 47 31Q46 25 40 24Q46 23 47 17M111 59Q112 63 116 64Q112 65 111 69Q110 65 106 64Q110 63 111 59"/>
</svg>`
function totalDisplay(seconds){
  const hours=Math.floor(seconds/3600),mins=Math.floor(seconds%3600/60)
  return hours?`<b>${hours}</b> 小时 <b>${mins}</b> 分`:seconds&&mins===0?'不足 <b>1</b> 分钟':`<b>${mins}</b> 分钟`
}
export function animateToday(){
  const el=document.querySelector('#lifetime')
  if(!el||matchMedia('(prefers-reduced-motion: reduce)').matches)return
  const total=Number(el.dataset.total),today=Number(el.dataset.today)
  if(today<=0)return
  const start=performance.now(),base=total-today
  const summary=el.closest('.summary')
  summary.classList.add('growing')
  let previous=''
  function frame(now){
    if(!el.isConnected)return
    const t=Math.min(1,Math.max(0,(now-start-160)/1550))
    const value=t===1?total:base+Math.floor(today*t*t*(3-2*t))
    const text=totalDisplay(value)
    if(text!==previous){el.innerHTML=text;previous=text}
    if(t<1)requestAnimationFrame(frame)
    else summary.classList.remove('growing')
  }
  frame(start)
}
function summary(a){
  const today=a.daily.get(day())||0
  const gain=today?`<span class="gain">今天 ${today<60?'不足 1':'+'+Math.floor(today/60)} 分钟</span>`:''
  return `<section class="summary" aria-label="练琴总览">
    <div class="effective"><div><small>${i('Clock3')}有效总时长${gain}</small>
      <span role="img" aria-label="${duration(a.total).trim()}" id="lifetime" data-total="${a.total}" data-today="${today}">${totalDisplay(a.total)}</span></div>${staff}</div>
    <div class="metrics">
      <div><small>${i('CalendarDays')}累计练琴</small><b>${a.days}</b> 天</div>
      <div><small>${i('Flame')}最长连续</small><b>${a.longest}</b> 天</div>
      <div class="sessions"><small>${i('Music')}练习场次</small><b>${a.count}</b> 场</div>
    </div>
  </section>`
}
const heat=s=>s>=7200?4:s>=3600?3:s>=1800?2:s>0?1:0
function history(db,ui) {
  const date=ui.date, [y,m,n]=date.split('-').map(Number)
  const monthly=date.slice(0,7)
  const today=day(), selected=db.sessions.filter(s=>s.date===date).sort(newest)
  const a=stats(db.sessions)
  const songs=db.items.filter(x=>x.category==='piece'&&a.songs.has(x.id))
  const grid=Array.from({length:new Date(y,m,0).getDate()},(_,k)=>{
    const key=monthly+'-'+pad(k+1)
    const sum=a.daily.get(key)||0
    return btn('date',k+1,`heat${heat(sum)} ${key===date?'picked':''} ${key===today?'today':''}`,key,
      `aria-label="${key}，${sum?duration(sum).trim():'未练习'}" aria-pressed="${key===date}" ${key===today?'aria-current="date"':''} ${key>today?'disabled':''}`)
  }).join('')
  return `${summary(a)}
  <div class="layout"><div><section class="card calendar"><div class="between">${btn('month',i('ChevronLeft'),'','-1','aria-label="上个月"')}<b>${y} 年 ${m} 月</b>${btn('month',i('ChevronRight'),'','1','aria-label="下个月" '+(monthly>=today.slice(0,7)?'disabled':''))}</div>
  <div class="grid">${[...'一二三四五六日'].map(x=>'<small>'+x+'</small>').join('')}${'<span></span>'.repeat((new Date(y,m-1,1).getDay()+6)%7)}${grid}</div>
  <div class="legend">${['＜30','30–59','60–119','≥120'].map((label,j)=>`<span><i class="heat${j+1}"></i>${label}</span>`).join('')}分钟</div></section>
  <div class="subhead"><h2>${m} 月 ${n} 日 · ${selected.length} 场</h2>${plus('manual','补录',date)}</div>
  ${selected.length>1?`<small class="day-total">当天合计 ${duration(a.daily.get(date))}</small>`:''}
  ${selected.map(s=>`<section class="card record"><div class="between"><strong>${duration(s.total)}</strong>${btn('edit',i('SquarePen')+'修改','link',s.id)}</div>
  ${s.lessonSlot?`<div class="between auto-record"><small>课表记录 · ${s.lessonSlot.start}–${s.lessonSlot.end}</small>${btn('undo-class','撤销这次','muted',s.id)}</div>`:
    `<small>${s.source==='manual'?'补录':'计时 · '+new Date(s.start).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}${s.corrected?' · 已更正':''}</small>`}
  ${s.details.map(x=>`<div class="between detail"><span>${badge(db.items.find(item=>item.id===x.id))}${name(db,x.id)}</span><small>${x.source==='estimate'?'约 ':''}${duration(x.seconds)}</small></div>`).join('')}
  ${s.note?`<p>${esc(s.note)}</p>`:''}${s.task?`<p class="green">下次先练　${esc(s.task)}</p>`:''}</section>`).join('')||'<p class="hint">这天还没有练习记录</p>'}</div>
  <div><h2>曲目累计</h2><section class="card">${songs.map(x=>{
    const v=a.songs.get(x.id)
    return `<div class="song"><b>${badge(x)}${esc(x.name)}${x.archived?'（已归档）':''}</b><small>练过 ${v.count} 次 · ${v.timed} 次有时长 · ${v.estimated?'约 ':''}${duration(v.timed?v.sum:null)}</small></div>`
  }).join('')||'<p class="empty">保存练过的曲目后，这里会显示次数和时长。</p>'}</section></div></div>`
}
export function libraryRows(db,query){
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s/g,'')
  const q=normalize(query)
  const canMerge=db.items.filter(x=>x.category==='piece').length>1
  const found=db.items.filter(x=>!q||[x.name,...(x.aliases||[])].some(s=>normalize(s).includes(q)))
  if(!found.length)return `<p class="empty">${q?'没有匹配的项目或曲目':'可在右上角添加自定义项目或曲目。'}</p>`
  return [false,true].map(arch=>{
    const items=found.filter(x=>x.archived===arch)
    if(!items.length)return ''
    return `<h2>${arch?'已归档':'在练'} · ${items.length}</h2><section class="card">${items.map(x=>`
      <div class="song between"><div><b>${badge(x)}${esc(x.name)}</b><small>${name(db,x.category)}</small></div>
      <div class="tools">${x.category==='piece'&&canMerge?btn('merge','合并','link',x.id):''}${btn('rename',x.category==='piece'?'编辑':'改名','link',x.id)}${btn('archive',arch?'恢复':'归档','muted',x.id)}</div></div>`).join('')}</section>`
  }).join('')
}
export function scheduleDialog(plan){
  const p=plan||{start:'',end:''}
  return `<form class="form schedule-form" data-schedule>
    <h2 id="schedule-title">上课提醒与记课</h2>
    <p class="hint">按手机本地时间，下课后打开页面确认。确认上过课才计入统计。</p>
    <label>上课频率<select name="weeks"><option value="1">每周一次</option><option value="2" ${p.weeks===2?'selected':''}>每两周一次</option></select></label>
    <label>下次上课日期<input type="date" name="next" required min="${day()}" value="${p.next>=day()?p.next:''}"></label>
    <div class="lesson-times">
      <label>上课时间<input type="time" required name="start" value="${p.start}"></label>
      <label>下课时间<input type="time" required name="end" value="${p.end}"></label>
    </div>
    <p id="lesson-preview" aria-live="polite"></p>
    <label class="skip"><input type="checkbox" name="skip" ${p.skip?'checked':''}>跳过下一次课</label>
    <small>从所选日期开始循环。跳过一次不会改变之后的上课日。</small>
    <p class="danger" role="alert"></p>
    <div class="controls"><button type="button" class="secondary" data-close>取消</button><button class="primary">${p.enabled?'保存设置':'开启提醒'}</button></div>
    ${p.enabled?btn('disable-class','关闭课表提醒','stop-plan'):''}
  </form>`
}
const dateLabel=date=>date.slice(5).replace('-',' 月 ')+' 日 · '+weekdays[weekday(date)]
export function attendance(db,slot){
  const conflict=overlaps(db,slot)
  return `<div class="form class-prompt">
    <div class="between"><h2 id="lesson-title" tabindex="-1" autofocus>这节课上了吗？</h2>${btn('later','稍后','muted')}</div>
    <div class="class-ticket"><b>${dateLabel(slot.date)}</b><span>${slot.start}–${slot.end} · ${lengthOf(slot)} 分钟</span></div>
    <div class="attendance-actions"><p class="${conflict?'danger':'hint'}">${conflict?'这段时间已有练琴计时。请核对，避免重复计算。':'确认后计入「老师授课」。已手动记过，可选「不再记录」。'}</p>
    ${btn('attend','上过了，确认记录','primary')}
    <div class="between">${btn('missed','没上 / 不再记录','muted')}${btn('move-class','调到其他日期','link')}</div></div>
    <div hidden class="move-date"><label>实际或计划上课日<input type="date" name="move" value="${slot.date}"></label>
      <p class="hint">仅调整这一节，原课表不变。下课后再确认。</p><div class="controls">${btn('move-back','返回','secondary')}${btn('move-confirm','确定改期','primary')}</div></div>
    <p class="danger" role="alert"></p>
  </div>`
}
export function matchDialog(date,slots,plan){
  const label={next:'待上课',record:'已入账',pending:'待确认'}
  return `<div class="form class-prompt">
    <h2 id="lesson-title" tabindex="-1" autofocus>这次是调课吗？</h2>
    <p>正在保存 ${dateLabel(date)} 的老师授课。请选择要替代的课，或单独记一次。</p>
    <div class="class-options">${slots.map((x,k)=>btn('match-class',
      `<span><b>${dateLabel(x.date)}</b><small>${x.start}–${x.end} · ${label[x.kind]}</small></span><strong>${x.kind==='record'?'替换记录':x.kind==='next'?'替代下次':'替代此课'}</strong>`,'',String(k))).join('')}
    </div>
    ${plan?.enabled&&date!==slots[0].date?`<label class="skip"><input type="checkbox" name="shift">以后改为${recurrence(plan)}的${weekdays[weekday(date)]}</label>
      <small>勾选后从本次日期重新排课，仍为 ${plan.start}–${plan.end}。不勾选则只处理本次。</small>`:''}
    <div class="controls">${btn('cancel-match','返回','secondary')}${btn('match-class','单独记一次','primary','extra')}</div>
  </div>`
}
function mine(db,extra){
  const {release,build}=document.documentElement.dataset
  const pieces=db.items.filter(x=>x.category==='piece').length
  const overview=btn('manage',`<span class="tile piece">${i('ListMusic')}</span>
    <span><b>项目与曲目</b><small>${pieces} 首曲目 · ${db.items.length-pieces} 个自定义项目</small></span>${i('ChevronRight')}`,'card manager')
  const plan=db.settings.weeklyLesson
  const course=btn('schedule',`<span class="tile study">${i('School')}</span>
    <span><b>上课提醒与记课</b><small>${planLabel(plan)}${plan?.enabled&&plan.skip?' · 下次跳过':''}</small></span>${i('ChevronRight')}`,'card manager')
  const moves=(db.settings.pendingLessons||[]).filter(x=>!ended(x)).map(x=>`<small class="moved">单次改期 · ${x.date}　${x.start}–${x.end}</small>`).join('')
  return `<div class="mine"><div>${overview}${course}${moves}</div>${extra}</div>
  <footer class="version">${btn('update',`<span id="local-version">${navigator.onLine?'':'离线 · '}${release} · ${build.slice(0,6)}</span><span id="check-label">检查更新</span>`,'version-link')}</footer>`
}
export function view(db,ui,extra=''){
  if(db.draft?.state==='review')return review(db,ui)
  const tabs=[['practice','Piano','练琴'],['history','CalendarDays','记录'],['mine','UserRound','我的']]
  const nav=`<nav>${tabs.map(([id,icon,title])=>btn('nav',i(icon)+title,ui.page===id?'active':'',id)).join('')}</nav>`
  if(ui.page==='mine'&&ui.manage)return `<div class="library">
    <header>${btn('nav',i('ChevronLeft')+'我的','link','mine')}<h1>项目与曲目</h1>${plus('add','添加')}</header>
    <input type="search" id="library-query" placeholder="搜索项目、曲名或曾用名" aria-label="搜索项目与曲目" value="${esc(ui.query)}">
    <div id="library-rows">${libraryRows(db,ui.query)}</div></div>${nav}`
  const now=new Date()
  const due=dueLessons(db)
  const title=ui.page==='practice'?'<img src="./brand.svg" alt="">练琴记录':tabs.find(x=>x[0]===ui.page)[2]
  const liveTotal=ui.page==='practice'?'<span class="today-live">今天已练 <b class="today-minutes"></b> 分钟</span>':''
  return `<header><h1>${title}</h1><div class="date">${now.getMonth()+1}月${now.getDate()}日　周${'日一二三四五六'[now.getDay()]}${liveTotal}</div></header>
    ${!db.draft&&due.length?btn('pending',i('School')+due.length+' 节课待确认'+i('ChevronRight'),'pending'):''}
    ${ui.page==='practice'?practice(db,ui):ui.page==='history'?history(db,ui):mine(db,extra)}
    ${nav}`
}
export function itemDialog(db,id,defaultCategory='piece') {
  const item=db.items.find(x=>x.id===id)
  return `<form method="dialog" class="form" data-id="${id}"><h2>${item?(item.category==='piece'?'编辑曲目':'修改名称'):'添加项目'}</h2>
    <label>所属分类<select name="category" ${item?'disabled':''}>${db.categories.map(x=>`<option value="${x.id}" ${x.id===(item?.category||defaultCategory)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label>曲名或项目名<input name="title" autofocus required maxlength="80" placeholder="输入名称" value="${esc(item?.name||'')}"></label>
    ${emojiPicker(item)}<div id="similar"></div><p class="danger" role="alert"></p><div class="controls"><button type="button" class="secondary" data-close>取消</button><button class="primary">确定</button></div></form>`
}
