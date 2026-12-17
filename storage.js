import {initial,migrate} from './model.js'
let connection, version=0, tail=Promise.resolve(), epoch=0
const key='piano-pending'
const pendingIds=new Set()
function journal(){
  try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
export async function open() {
  const req=indexedDB.open('piano-log',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('local')
  await new Promise((resolve,reject)=>{
    req.onsuccess=resolve
    req.onerror=()=>reject(req.error)
  })
  connection=req.result
  const current=await read()
  const pending=journal()
  if(pending?.bases?.includes(version)){
    // The previous page may still be finishing the very same transaction.
    try{await save(migrate(pending.data));return pending.data}
    catch(error){if(error.conflict)return read();throw error}
  }
  return current
}
export async function read() {
  const req=connection.transaction('local').objectStore('local').get('data')
  return new Promise((resolve,reject)=>{
    req.onsuccess=()=>{
      version=req.result?.revision||0
      resolve(migrate(req.result?.data||initial()))
    }
    req.onerror=()=>reject(req.error)
  })
}
// Compare revisions in the same transaction, so another tab cannot clobber a draft.
// A synchronous journal closes the gap between a tap and IndexedDB commit.
// Each queued snapshot can recover from any of its own pending parent revisions.
export function save(data) {
  const state=structuredClone(data), id=crypto.randomUUID(), guard=epoch
  try {localStorage.setItem(key,JSON.stringify({bases:[version,...pendingIds],id,data:state}))} catch {}
  pendingIds.add(id)
  const task=tail.then(async()=>{
    if(guard!==epoch){pendingIds.delete(id);return false}
    try {
      await write(state,id)
      try{if(journal()?.id===id)localStorage.removeItem(key)}catch{}
      return true
    } catch(e){epoch++;throw e}
    finally{pendingIds.delete(id)}
  })
  tail=task.catch(()=>{})
  return task
}
function write(data,id) {
  return new Promise((resolve,reject)=>{
    const tx=connection.transaction('local','readwrite')
    const store=tx.objectStore('local')
    const req=store.get('data')
    let conflict=false
    req.onsuccess=()=>{
      if((req.result?.revision||0)!==version) {conflict=true; tx.abort();return}
      store.put({revision:id,data},'data')
    }
    tx.oncomplete=()=>{version=id; resolve()}
    tx.onabort=()=>reject(Object.assign(new Error(conflict?'另一页面已更新，已重新读取，请重试':'本机存储失败，请检查可用空间'),{conflict}))
  })
}
