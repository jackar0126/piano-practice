import {icon} from './icons.js'
import {matches,key,mergeSongs,shortlist,addToList,recentSongs,studyOptions,studyList} from './library.js'
import {duration,stats} from './model.js'
import {esc,btn,badge,emojiPicker,previewEmoji,saveEmoji} from './view.js'
import {download,validate} from './transfer.js'

const searchIcon='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>'
const close=`<button type="button" data-close aria-label="关闭">${icon('X')}</button>`
const header=title=>`<div class="sheethead"><h2>${title}</h2>${close}</div>`
function choice(hit,action,label,disabled=false,selected=false){
  const {item,reason}=hit
  return btn(action,`${badge(item)||icon('Music')}<span>${esc(item.name)}${item.archived?'（已归档）':''}${reason?'<small>'+esc(reason)+'</small>':''}</span><b>${label}</b>`,
    'songpick'+(selected?' markedPick':''),item.id,disabled?'disabled':'')
}
export function studyPicker(dialog,db,ui,finish,create){
  const included=new Set(studyList(db,ui).map(x=>x.id))
  const options=studyOptions(db).filter(x=>x.id!=='lesson')
  dialog.innerHTML=`<div class="sheet study-picker">
    ${header('选择学习项目')}
    <label class="searchbox">${searchIcon}<input type="search" maxlength="80" aria-label="搜索学习项目" placeholder="搜索学习项目"></label>
    ${btn('new-study',icon('Plus')+'新建学习项目','link')}
    <div class="results"></div></div>`
  const input=dialog.querySelector('input')
  function filter(){
    const q=input.value.trim().toLowerCase()
    dialog.querySelector('.results').innerHTML=options.filter(x=>x.name.toLowerCase().includes(q)).map(x=>{
      const exists=included.has(x.id)
      return btn('use-study',`${icon('BookOpen')}<span>${esc(x.name)}</span><b>${exists?'清单中':x.archived?'恢复并选用':'选用'}</b>`,
        'songpick',x.id,exists?'disabled':'')
    }).join('')||'<p class="hint">未找到学习项目，可以新建。</p>'
  }
  input.oninput=filter
  filter()
  dialog.onclick=e=>{
    const control=e.target.closest('button')
    if(!control)return
    if(control.hasAttribute('data-close'))return dialog.close()
    const {action,id}=control.dataset
    if(action==='new-study')return create(input.value.trim())
    if(action==='use-study'){
      addToList(db,ui,[id],'study')
      dialog.close()
      finish('已加入本次清单')
    }
  }
  dialog.showModal()
}
export function picker(dialog,db,ui,finish,mergeFrom=''){
  const byId=id=>db.items.find(x=>x.id===id)
  const old=byId(mergeFrom)
  const included=new Set(shortlist(db,ui).map(x=>x.id))
  const recent=new Map([...recentSongs(db)].map((id,index)=>[id,index]))
  const pending=new Set()
  let multi=false,query='',prepared=null
  const find=s=>dialog.querySelector(s)
  function show(){
    dialog.innerHTML=`<div class="sheet">
      ${header(old?'合并到哪一首？':'选择曲目')}
      ${old?`<p class="hint">将「${esc(old.name)}」并入选中的曲目。下一步核对记录。</p>`:''}
      <label class="searchbox">${searchIcon}<input type="search" id="query" maxlength="80" aria-label="搜索曲目" placeholder="${old?'搜索要保留的曲目':'搜索旧曲，或输入新曲名'}" value="${esc(query)}"></label>
      <div class="picktools"></div><div class="results"></div><div class="submitPick"></div>
    </div>`
    find('#query').oninput=e=>{query=e.target.value.trim();filter(true)}
    filter(true)
    if(!dialog.open)dialog.showModal()
  }
  function filter(reset){
    const hits=matches(db,query||old?.name||'',mergeFrom)
    if(old&&!query){
      const seen=new Set(hits.map(x=>x.item.id))
      hits.push(...matches(db,'',mergeFrom).filter(x=>!seen.has(x.item.id)))
    }
    const exact=hits.some(h=>h.exact)
    if(!old){
      const create=exact?'<small>同名曲目已存在</small>':btn('new',icon('Plus')+(query?'新建此曲':'新建曲目'),'link')
      find('.picktools').innerHTML=create+btn('multi',multi?'取消多选':'多选','link')
    }
    const grouped=!query&&!old&&recent.size>0
    if(grouped)hits.sort((a,b)=>(recent.get(a.item.id)??Infinity)-(recent.get(b.item.id)??Infinity))
    const list=find('.results')
    list.innerHTML=hits.map((h,k)=>{
      if(old)return choice(h,'target','保留这首')
      const id=h.item.id,selected=pending.has(id),exists=included.has(id)
      const heading=grouped?(k===0?'最近 3 场练过':k===recent.size?'其他曲目':''):''
      return (heading?'<small class="pickgroup">'+heading+'</small>':'')+choice(h,'use',exists?'清单中':selected?'已选':h.item.archived?'恢复并选用':'选用',exists,selected)
    }).join('')||`<p class="hint">${old?'没有找到曲目，请换个关键词。':'没有找到相似曲目。可用上方「新建曲目」添加。'}</p>`
    if(reset)list.scrollTop=0
    find('.submitPick').innerHTML=multi?btn('apply-picks',`加入本次清单（${pending.size}）`,'primary full','',pending.size?'':'disabled'):''
  }
  function use(ids){
    addToList(db,ui,ids)
    dialog.close()
    finish('已加入本次清单')
  }
  function create(){
    dialog.innerHTML=`<form class="sheet" id="newSong">${header('新建曲目')}
      <label>曲目名称<input name="title" required maxlength="80" value="${esc(query)}" placeholder="输入曲名"></label>
      ${emojiPicker()}<div id="similar"></div><div class="controls">${btn('back','返回','secondary')}<button class="primary">新建并加入</button></div></form>`
    const form=find('form')
    const input=form.elements.title
    form.oninput=()=>suggestions(form,db)
    form.oninput()
    if(!query)input.focus()
    form.onsubmit=e=>{
      e.stopPropagation()
      e.preventDefault()
      const name=input.value.trim()
      if(!key(name)||!suggestions(form,db))return
      const id=crypto.randomUUID()
      const item={id,category:'piece',name,archived:false}
      saveEmoji(form,item)
      db.items.push(item)
      pending.add(id)
      use(pending)
    }
  }
  function preview(id){
    const keep=byId(id)
    prepared=mergeSongs(db,mergeFrom,id)
    const overlapDates=db.sessions.filter(s=>[mergeFrom,id].every(ref=>s.details.some(x=>x.id===ref))).map(s=>s.date).sort()
    const a=stats(db.sessions).songs,after=stats(prepared.copy.sessions).songs.get(id)
    const description=x=>`<div class="mergeName">${esc(x.name)}<small>${a.get(x.id)?.count||0} 次</small></div>`
    dialog.innerHTML=`<div class="sheet">${header('确认合并曲目')}
      <p class="hint">将这首曲目</p>${description(old)}
      <p class="hint">合并到</p>${description(keep)}
      <p>保留「${esc(keep.name)}」${keep.archived?'并恢复到在练':''}，旧名称仍可搜索。合计 ${after?.count||0} 次，${after?.timed?'已记时长 '+(after.estimated?'约 ':'')+duration(after.sum).trim():'未填时长'}。</p>
      <p class="hint">同场出现 ${prepared.overlapCount} 次。同一场只计一次，已填时长相加，场次和总时长不变。</p>
      ${overlapDates.length?'<details><summary>查看重合场次日期</summary>'+overlapDates.map(esc).join('、')+'</details>':''}
      <p class="danger">合并无法直接撤销。若为不同版本，请返回保留两首。</p>
      ${btn('before-backup',icon('Download')+'下载合并前备份','link')}
      <div class="controls">${btn('back','返回','secondary')}${btn('confirm-merge','确认合并','primary',id)}</div></div>`
  }
  dialog.onclick=e=>{
    const control=e.target.closest('button')
    if(!control)return
    if(control.hasAttribute('data-close'))return dialog.close()
    const {action,id}=control.dataset
    if(action==='multi'){multi=!multi;pending.clear();filter(false)}
    if(action==='use'||action==='reuse'){
      if(multi&&action==='use'){
        if(pending.has(id))pending.delete(id);else pending.add(id)
        return filter(false)
      }
      pending.add(id)
      return use(pending)
    }
    if(action==='apply-picks')use(pending)
    if(action==='new')create()
    if(action==='back')show()
    if(action==='target')preview(id)
    if(action==='before-backup')download(db,'backup')
    if(action==='confirm-merge'&&prepared){
      const next=validate(prepared.copy)
      if(ui.added.delete(mergeFrom))ui.added.add(id)
      prepared=null
      Object.assign(db,next)
      dialog.close()
      finish('曲目已合并')
    }
  }
  show()
}

// Also check when adding from “我的” or changing a project's category.
export function suggestions(form,db){
  const box=form.querySelector('#similar')
  const submit=form.querySelector('.primary')
  const text=form.elements.title.value.trim()
  const isSong=!form.elements.category||form.elements.category.value==='piece'
  previewEmoji(form,isSong)
  const hits=isSong&&key(text)?matches(db,text,form.dataset.id):[]
  const exact=hits.some(x=>x.exact)
  submit.disabled=!!isSong&&(!key(text)||exact)
  const rename=!!form.dataset.id
  const heading=exact?'已有同名曲目。不同版本请在名称中注明。':rename?'找到相似曲名，可在「我的」核对后合并。':'可能是同一首。沿用旧曲可保留历史。'
  box.innerHTML=hits.length?`<p class="hint">${heading}</p><div class="suggestions">${hits.slice(0,4).map(hit=>choice(hit,'reuse',rename?'已存在':hit.item.archived?'恢复并沿用':'沿用这首',rename)).join('')}</div>`:''
  if(!rename&&isSong)submit.textContent=hits.length&&!exact?'仍要新建':form.id==='newSong'?'新建并加入':'确定'
  else submit.textContent='确定'
  return !submit.disabled
}
