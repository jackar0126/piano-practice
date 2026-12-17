import {shortlist} from './library.js'
import {day,pad,clock,duration,seconds,elapsed,newest,stats} from './model.js'
import {icon as i} from './icons.js'
export const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const btn=(a,label,cls='',id='',more='')=>`<button type="button" class="${cls}" data-action="${a}" data-id="${esc(id)}" ${more}>${label}</button>`
const pict={basic:'Piano',read:'BookOpen',piece:'Music',free:'Feather'}
export const nameOf=(db,id)=>[...db.categories,...db.items].find(x=>x.id===id)?.name||'未命名'
const name=(db,id)=>esc(nameOf(db,id))
const tile=id=>`<span class="tile ${id}">${i(pict[id]||'Music')}</span>`
const plus=(a,text,id='')=>btn(a,i('Plus')+text,'link',id)
const clipped=text=>`<span class="clip" title="${esc(text)}"><span>${esc(text)}</span></span>`
function list(db,ui) {
  const d=db.draft, review=d?.state==='review', t=d&&elapsed(d,Date.now())
  const songs=shortlist(db,ui)
  function row(item,child=false,expandable=false){
    const id=item.id, detail=d?.details.find(x=>x.id===id)
    const checked=d?!!detail:ui.picked.has(id)
    const active=d?.active===id
    const check=btn('check',checked?i('Check'):'','check '+(checked?'checked':''),id,`aria-label="练过${esc(item.name)}" aria-pressed="${checked}"`)
    if(d&&!review){
      const paused=d.state==='paused',running=active&&!paused
      const toggle=expandable?btn('expand',i(ui.fold.has(id)?'ChevronRight':'ChevronDown'),'fold',id,`aria-label="${ui.fold.has(id)?'展开':'收起'}${esc(item.name)}" aria-expanded="${!ui.fold.has(id)}"`):''
      const action=paused?'继续练琴并为':running?'停止':'开始'
      const time=active||t.parts.has(id)?clock(t.parts.get(id)||0):''
      const play=btn('switch',`<span data-time="${id}">${time}</span>${i(running?'Square':'Play')}`,'timing '+(active?'chosen':''),id,`aria-label="${action}${esc(item.name)}计时"`)
      return `<div class="entry ${child?'child':''} ${checked?'selected':''}">
        <div class="row track">
          <span class="rowtitle">${child?'':tile(id)}${clipped(item.name)}</span>
          ${toggle}${play}${check}
        </div>
      </div>`
    }
    const title=btn(expandable?'expand':'check',`${child?'':tile(id)}<span>${esc(item.name)}${item.archived?'（已归档）':''}</span>${expandable?i(ui.fold.has(id)?'ChevronRight':'ChevronDown'):''}`,'rowtitle',id)
    const value=detail&&seconds(detail.amount)
    const label=value?(detail.source==='estimate'?'约 ':'')+Math.floor(value/60)+':'+pad(value%60):detail?.amount?'待修正':'填时长'
    const amount=review&&checked?btn('amount',`<span>${label}</span>`,'amount '+detail.source,id,`aria-label="修改${esc(item.name)}时长"`):''
    return `<div class="entry ${child?'child':''} ${checked?'selected':''}">
      <div class="row">${title}${amount}${check}</div>
    </div>`
  }
  return `<div class="subhead"><h2>练习清单</h2><div class="tools">${plus('add','项目')}${plus('choose','选曲')}</div></div>
  <section class="card list">${db.categories.map(cat=>{
    const piece=cat.id==='piece'
    const items=piece?songs.items:db.items.filter(x=>x.category===cat.id&&(!x.archived||d?.details.some(r=>r.id===x.id)))
    const more=piece&&songs.more.length?btn('more','展开上次其余 '+songs.more.length+' 首','more'):''
    return `<div class="group">${row(cat,false,!!items.length)}${!ui.fold.has(cat.id)?items.map(x=>row(x,true)).join('')+more:''}</div>`
  }).join('')}</section>`
}
export function amountDialog(db,id){
  const x=db.draft.details.find(x=>x.id===id)
  const song=db.items.some(item=>item.id===id&&item.category==='piece')
  return `<form class="form" data-amount-form="${id}"><h2>${name(db,id)}</h2>
    <label>时长（分钟或分:秒）<input autofocus name="amount" data-amount="${id}" value="${esc(x.amount)}" placeholder="如 5 或 3:20"></label>
    <p class="hint">${x.source==='timer'?'当前为实际计时，手动更正后标为估算。':'手填标为估算，留空只记练过。'}</p>
    <div class="between">${btn('clear','只记练过','link')}${song?btn('all','全部计入这首','link',id):''}</div>
    <p class="danger" role="alert"></p>
    <div class="controls"><button type="button" class="secondary" data-close>取消</button><button class="primary">确定</button></div></form>`
}
function practice(db,ui){
  const d=db.draft, paused=d?.state==='paused'
  const last=[...db.sessions].sort(newest)[0]
  return `<div class="layout ${d?'live':''}"><div class="console">
    ${!d && last?.task?.trim()?`<section class="task">${i('Bookmark')}<div><b>下次先练</b><p>${esc(last.task)}</p></div></section>`:''}
    <section class="hero ${paused?'rest':''}">
    <div class="status"><em></em>${d?(paused?'已暂停':'正在练琴'):'准备练琴'}</div>
    <div id="clock">00:00</div>
    ${d?`<div class="current">${d.active?clipped(nameOf(db,d.active))+' <b id="part"></b>':'仅计总时长'}</div>`:''}
    <img src="./meadow.svg" alt="">
    </section>
    <div class="controls">${!d?btn('start',i('Play')+'开始练琴','primary')+btn('manual',i('SquarePen')+'补录','secondary'):
    (paused?btn('resume',i('Play')+'继续','primary'):btn('pause',i('Pause')+'暂停','primary'))+btn('end',i('Square')+'结束','secondary')}</div>
    </div><div>${list(db,ui)}
    ${d?`<p class="hint">${paused?'点项目可选择从哪一项继续练琴。':'点整行开始或切换计时，再点一次只计总时长。'}</p>`:''}</div></div>`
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
  <label>练习日期<input type="date" name="date" value="${esc(d.date)}" max="${day()}" ${d.source==='timer'?'disabled':''}></label>
  <label>总时长（分钟或分:秒）<input inputmode="decimal" name="total" placeholder="请输入分钟数" value="${esc(d.total)}"></label>
  <div class="between"><b id="total-time">${clock(seconds(d.total)||0)}</b><small id="balance">${balance(d)}</small></div>
  </section>${list(db,ui)}<p class="hint">时长按分:秒显示，点数字可以修改。只勾选也算练过。</p></div>
  <div class="notes"><section class="card form">
  <label>今天练了什么<textarea name="note" placeholder="选填，记下今天的感受和难点">${esc(d.note)}</textarea></label>
  <label>下次先练什么<textarea name="task" placeholder="选填，给下次的自己留一句话">${esc(d.task)}</textarea></label>
  </section></div></div>
  <div class="savebar">${btn('save',i('Check')+(editing?'保存修改':'保存练习'),'primary')}</div>`
}
function history(db,ui) {
  const date=ui.date, [y,m,n]=date.split('-').map(Number)
  const monthly=date.slice(0,7)
  const days=new Set(db.sessions.map(s=>s.date))
  const today=day(), selected=db.sessions.filter(s=>s.date===date).sort(newest)
  const a=stats(db.sessions)
  const songs=db.items.filter(x=>x.category==='piece'&&a.songs.has(x.id))
  const grid=Array.from({length:new Date(y,m,0).getDate()},(_,k)=>{
    const key=monthly+'-'+pad(k+1)
    return btn('date',k+1,(days.has(key)?'marked ':'')+(key===date?'picked':key===today?'today':''),key,key>today?'disabled':'')
  }).join('')
  return `<div class="summary"><div><b>${a.days}</b> 天<small>累计练琴</small></div><div><b>${a.count}</b> 场<small>练习场次</small></div><div><b>${Math.floor(a.total/60)}</b> 分 ${a.total%60?a.total%60+' 秒':''}<small>有效时长</small></div></div>
  <div class="layout"><div><section class="card calendar"><div class="between">${btn('month',i('ChevronLeft'),'','-1','aria-label="上个月"')}<b>${y} 年 ${m} 月</b>${btn('month',i('ChevronRight'),'','1','aria-label="下个月" '+(monthly>=today.slice(0,7)?'disabled':''))}</div>
  <div class="grid">${[...'一二三四五六日'].map(x=>'<small>'+x+'</small>').join('')}${'<span></span>'.repeat((new Date(y,m-1,1).getDay()+6)%7)}${grid}</div></section>
  <div class="subhead"><h2>${m} 月 ${n} 日 · ${selected.length} 场</h2>${plus('manual','补录',date)}</div>
  ${selected.map(s=>`<section class="card record"><div class="between"><strong>${duration(s.total)}</strong>${btn('edit',i('SquarePen')+'修改','link',s.id)}</div>
  <small>${s.source==='manual'?'补录':'计时 · '+new Date(s.start).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}${s.corrected?' · 已更正':''}</small>
  ${s.details.map(x=>`<div class="between detail"><span>${name(db,x.id)}</span><small>${x.source==='estimate'?'约 ':''}${duration(x.seconds)}</small></div>`).join('')}
  ${s.note?`<p>${esc(s.note)}</p>`:''}${s.task?`<p class="green">下次先练　${esc(s.task)}</p>`:''}</section>`).join('')||'<p class="hint">这天还没有练习记录</p>'}</div>
  <div><h2>曲目累计</h2><section class="card">${songs.map(x=>{
    const v=a.songs.get(x.id)
    return `<div class="song"><b>${esc(x.name)}${x.archived?'（已归档）':''}</b><small>练过 ${v.count} 次 · ${v.timed} 次有时长 · ${v.estimated?'约 ':''}${duration(v.timed?v.sum:null)}</small></div>`
  }).join('')||'<p class="empty">勾选曲目后，这里会显示次数和时长。</p>'}</section></div></div>`
}
function mine(db,extra){
  const {release,build}=document.documentElement.dataset
  return `<div class="layout"><div><div class="subhead"><h2>项目与曲目</h2>${plus('add','添加项目')}</div>
  ${[false,true].map(arch=>{
    const items=db.items.filter(x=>x.archived===arch)
    return `${arch&&items.length?'<h2>已归档</h2>':''}<section class="card">${items.map(x=>`<div class="song between"><div><b>${esc(x.name)}</b><small>${name(db,x.category)}</small></div><div class="tools">${x.category==='piece'&&db.items.filter(i=>i.category==='piece').length>1?btn('merge','合并','link',x.id):''}${btn('rename','改名','link',x.id)}${btn('archive',arch?'恢复':'归档','muted',x.id)}</div></div>`).join('')||(!arch?'<p class="empty">添加常练曲目或自定义项目，每次练琴都能直接选。</p>':'')}</section>`
  }).join('')}</div><div>${extra}</div></div>
  <footer class="version">${navigator.onLine?'':'离线 · '}${release} · ${build.slice(0,6)}</footer>`
}
export function view(db,ui,extra=''){
  if(db.draft?.state==='review')return review(db,ui)
  const tabs=[['practice','Piano','练琴'],['history','CalendarDays','记录'],['mine','UserRound','我的']]
  const now=new Date()
  const title=ui.page==='practice'?'<img src="./brand.svg" alt="">练琴记录':tabs.find(x=>x[0]===ui.page)[2]
  return `<header><h1>${title}</h1><div class="date">${now.getMonth()+1}月${now.getDate()}日　周${'日一二三四五六'[now.getDay()]}</div></header>
    ${ui.page==='practice'?practice(db,ui):ui.page==='history'?history(db,ui):mine(db,extra)}
    <nav>${tabs.map(([id,icon,title])=>btn('nav',i(icon)+title,ui.page===id?'active':'',id)).join('')}</nav>`
}
export function itemDialog(db,id,defaultCategory='piece') {
  const item=db.items.find(x=>x.id===id)
  return `<form method="dialog" class="form" data-id="${id}"><h2>${item?'修改名称':'添加项目'}</h2>
    <label>所属分类<select name="category" ${item?'disabled':''}>${db.categories.map(x=>`<option value="${x.id}" ${x.id===(item?.category||defaultCategory)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
    <label>曲名或项目名<input name="title" autofocus required maxlength="80" placeholder="输入名称" value="${esc(item?.name||'')}"></label>
    <div id="similar"></div><p class="danger" role="alert"></p><div class="controls"><button type="button" class="secondary" data-close>取消</button><button class="primary">确定</button></div></form>`
}
