import {newest,elapsed} from './model.js'

// Keep the original names. Normalization is used only for lookup.
export const key=s=>s.normalize('NFKC').toLowerCase().replace(/[\s《》「」“”]/gu,'')
const versions=/进阶版?|初级版?|高级版?|简易版?|简化版?|原版|完整版|改编版?|入门版?|四手联弹|独奏版/g
function parse(name){
  const text=name.normalize('NFKC').toLowerCase().replace(/(\d+)\s*第/g,'$1 第')
  const numbers=(text.match(/\d+/g)||[]).map(n=>n.replace(/^0+(?=\d)/,''))
  const version=(text.match(versions)||[]).join('')
  const words=text.replace(versions,'').replace(/车尔尼|czerny|练习曲|op\.?|no\.?|第|首|号|曲集|[\p{P}\p{Z}\s\d]/gu,'')
  return {numbers,version,words}
}
function overlap(a,b){
  const pool=[...b]
  let count=0
  for(const c of a){
    const j=pool.indexOf(c)
    if(j>=0){pool.splice(j,1);count++}
  }
  return count
}
function compare(query,name){
  const a=key(query),b=key(name)
  if(!a)return {score:0,reason:''}
  if(a===b)return {score:120,reason:'同名曲目',exact:true}
  const q=parse(query),s=parse(name)
  const direct=b.includes(a)
  const common=overlap(q.numbers,s.numbers)
  const mismatch=common<Math.min(q.numbers.length,s.numbers.length)
  const shared=overlap(q.words,s.words)
  const ratio=shared/Math.max(q.words.length,s.words.length,1)
  const version=q.version!==s.version&&(q.version||s.version)
  // Avoid matching a different exercise solely on its collection or generic words.
  if(mismatch&&!direct)return null
  let score=0, reason=''
  if(!mismatch&&common>=2){
    score=102
    reason='编号相同 · '+s.numbers.filter(n=>q.numbers.includes(n)).join(' / ')
    if(q.numbers.length!==s.numbers.length){reason+='，请核对多出的数字';score-=6}
  }else if(!mismatch&&common===1&&(direct||!q.words||!s.words||ratio>=0.55)){
    score=72
    reason='编号相近，请核对曲名'
  }else if((shared>=3&&ratio>=0.63)||(shared>=2&&ratio===1)){
    score=80+ratio*10
    reason='曲名用字相近，请核对'
  }else if(direct||a.length>=3&&a.includes(b)&&b.length>=3){
    score=60
    reason=mismatch?'部分匹配，编号不同':'曲名包含相同文字'
  }
  if(!score)return null
  if(version){reason='版本标注不同，可分开保存';score-=8}
  return {score,reason}
}
export function matches(db,query,exclude=''){
  const hits=[]
  for(const item of db.items){
    if(item.category!=='piece'||item.id===exclude)continue
    let hit=compare(query,item.name)
    if(query)for(const alias of item.aliases||[]){
      const other=compare(query,alias)
      if(other&&(!hit||other.score>hit.score)){
        hit={...other,exact:false,reason:'曾用名 · '+alias}
      }
    }
    if(hit)hits.push({item,...hit})
  }
  return hits.sort((a,b)=>b.score-a.score||Number(a.item.archived)-Number(b.item.archived))
}
export function shortlist(db,ui){
  const d=db.draft
  const pieces=new Map(db.items.filter(x=>x.category==='piece').map(x=>[x.id,x]))
  const editing=d&&db.sessions.some(s=>s.id===d.id)
  const recent=editing?[]:([...db.sessions].sort(newest)[0]?.details||[])
    .map(x=>x.id).filter(id=>pieces.has(id)&&!pieces.get(id).archived)
  const checked=d?d.details.map(x=>x.id):[...ui.picked]
  const ids=new Set([...recent.slice(0,3),...(d?.shown||ui.added),...checked])
  const items=[...ids].map(id=>pieces.get(id)).filter(item=>item&&(!item.archived||checked.includes(item.id)))
  return {items,more:recent.filter(id=>!ids.has(id))}
}
export function addToList(db,ui,ids){
  const selected=new Set(db.draft?.shown||ui.added)
  for(const id of ids){
    const x=db.items.find(item=>item.id===id&&item.category==='piece')
    if(x){x.archived=false;selected.add(id)}
  }
  if(db.draft)db.draft.shown=[...selected]
  else ui.added=selected
  ui.fold.delete('piece')
}
export function rememberNames(item,names){
  item.aliases=[...new Set([...(item.aliases||[]),...names])].filter(n=>n!==item.name)
}
// Merge only after confirmation. Compute a new snapshot so preview and cancellation
// never change a session. Keep the sum of assigned seconds, including unknowns.
export function mergeSongs(db,from,to){
  if(db.draft||from===to)throw Error('请先完成练习，并选择两首不同的曲目')
  const copy=structuredClone(db)
  const lookup=id=>copy.items.find(x=>x.category==='piece'&&x.id===id)
  const old=lookup(from),keep=lookup(to)
  if(!old||!keep)throw Error('未找到该曲目')
  rememberNames(keep,[old.name,...(old.aliases||[])])
  keep.archived=false
  let overlapCount=0
  for(const s of copy.sessions){
    const left=s.details.find(x=>x.id===from)
    const right=s.details.find(x=>x.id===to)
    for(const segment of s.segments)if(segment.item===from)segment.item=to
    if(left&&right){
      overlapCount++
      const timed=[left,right].filter(x=>x.seconds!=null)
      right.seconds=timed.length?timed.reduce((sum,x)=>sum+x.seconds,0):null
      right.source=!timed.length?'unknown':timed.some(x=>x.source==='estimate')?'estimate':'timer'
      s.details=s.details.filter(x=>x.id!==from)
    }else if(left)left.id=to
    const combined=right||left
    // Separate timer segments may have lost fractional seconds at the original
    // per-song rounding boundary, or a timed allocation may have been removed.
    if(combined?.source==='timer'&&elapsed(s,s.end).parts.get(to)!==combined.seconds)
      combined.source='estimate'
  }
  copy.items=copy.items.filter(x=>x.id!==from)
  return {copy,overlapCount}
}
