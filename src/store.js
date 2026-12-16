import { useCallback, useEffect, useRef, useState } from 'react'
import { uid } from './domain'

let opening
function database() {
  opening ||= new Promise((resolve,reject) => {
    const request=indexedDB.open('roadgpt',1)
    request.onupgradeneeded=() => request.result.createObjectStore('workspaces')
    request.onsuccess=() => resolve(request.result)
    request.onerror=() => reject(request.error)
  })
  return opening
}

async function snapshot(key,next) {
  const db=await database()
  return new Promise((resolve,reject) => {
    const tx=db.transaction('workspaces',next?'readwrite':'readonly')
    const store=tx.objectStore('workspaces')
    const request=next?store.put(next,key):store.get(key)
    tx.oncomplete=() => resolve(request.result)
    tx.onerror=() => reject(tx.error)
  })
}

export async function api(path,{body,method='GET',signal}={}) {
  if (import.meta.env.MODE==='pages') throw new Error('This edition saves trips on this device.')
  const response=await fetch('/api'+path,{method,signal,
    ...(body===undefined?{}:{body:JSON.stringify(body),headers:{'Content-Type':'application/json'}})})
  const data=await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed'),{status:response.status,data})
  return data
}

const empty=() => ({records:{},queue:[],conflicts:{}})
const keyOf=record => record.collection+'/'+record.id
export function useWorkspace(account,online) {
  const key=account?.id || 'guest'
  const [data,setData]=useState(empty)
  const [loaded,setLoaded]=useState(null)
  const [error,setError]=useState('')
  const current=useRef(empty())
  const active=useRef(key)
  const syncInProgress=useRef(false)
  active.current=key

  const update=useCallback((workspace,next) => {
    if (active.current!==workspace) return
    current.current=next
    setData(next)
    snapshot(workspace,next).catch(() => setError('Local storage is unavailable. Changes may be lost on reload.'))
  },[])

  useEffect(() => {
    let cancelled=false
    setLoaded(null)
    setData(empty())
    snapshot(key).then(value => {
      if (cancelled) return
      current.current=value || empty()
      setData(current.current)
      setLoaded(key)
    }).catch(() => {
      if (cancelled) return
      current.current=empty()
      setError('Local storage is unavailable. Changes may be lost on reload.')
      setLoaded(key)
    })
    return () => {cancelled=true}
  },[key])

  const save=useCallback((collection,body,deleted=false) => {
    if (active.current!==loaded) return
    const id=body.id || uid()
    const record={collection,id,body:{...body,id},deleted}
    const recordKey=keyOf(record)
    const previous=current.current
    const pending=previous.queue.find(entry => keyOf(entry)===recordKey)
    const version=previous.records[recordKey]?.version || 0
    const queue=account?[
      ...previous.queue.filter(entry => keyOf(entry)!==recordKey),
      {...record,baseVersion:pending?.baseVersion ?? version,operationId:uid()}
    ]:[]
    const next={...previous,records:{...previous.records,[recordKey]:{...record,version}},queue}
    update(key,next)
    return id
  },[account,key,loaded,update])

  const sync=useCallback(async () => {
    if (!online||!account||loaded!==key||syncInProgress.current) return
    syncInProgress.current=true
    try {
      const {records}=await api('/records')
      if (active.current!==key) return
      const previous=current.current
      const next={...previous,records:{...previous.records}}
      const pendingKeys=new Set(previous.queue.map(keyOf))
      for (const record of records) {
        const recordKey=keyOf(record)
        if (!pendingKeys.has(recordKey)) next.records[recordKey]=record
      }
      update(key,next)
      for (const op of next.queue) {
        if (active.current!==key) break
        const recordKey=keyOf(op)
        if (current.current.conflicts[recordKey]) continue
        try {
          const result=await api('/records',{method:'POST',body:op})
          if (active.current!==key) break
          const latest=current.current
          const pending=latest.queue.find(entry => keyOf(entry)===recordKey)
          const queue=latest.queue.filter(entry => keyOf(entry)!==recordKey)
          if (pending && pending.operationId!==op.operationId) {
            queue.push({...pending,baseVersion:result.version})
            update(key,{...latest,queue})
          } else update(key,{...latest,queue,records:{...latest.records,[recordKey]:result}})
        } catch (failure) {
          if (failure.status===403) {setError(failure.message);continue}
          if (failure.status!==409||!failure.data.conflict) throw failure
          const latest=current.current
          update(key,{...latest,conflicts:{...latest.conflicts,[recordKey]:failure.data.current || {version:0,deleted:true}}})
        }
      }
    } catch (failure) {
      if (failure.status===401) setError('Sign in again to sync changes.')
    } finally { syncInProgress.current=false }
  },[account,key,loaded,online,update])

  useEffect(() => {
    const timer=setTimeout(sync,350)
    return () => clearTimeout(timer)
  },[sync,data.queue.length])
  useEffect(() => {
    const timer=setInterval(sync,12000)
    return () => clearInterval(timer)
  },[sync])

  function resolveConflict(recordKey,keepLocal) {
    const previous=current.current
    if (!previous.conflicts[recordKey]) return
    const server=previous.conflicts[recordKey]
    const conflicts={...previous.conflicts}
    delete conflicts[recordKey]
    const queue=previous.queue.flatMap(op => keyOf(op)!==recordKey?[op]:keepLocal?[{...op,baseVersion:server.version,operationId:uid()}]:[])
    update(key,{...previous,conflicts,queue,records:keepLocal?previous.records:{...previous.records,[recordKey]:server}})
    setTimeout(sync,0)
  }

  const list=collection => Object.values(loaded===key?data.records:{}).filter(record => record.collection===collection&&!record.deleted).map(record => record.body)
  return {list,save,remove:(collection,body) => save(collection,body,true),sync,error,resolveConflict,conflicts:data.conflicts,pending:data.queue.length,ready:loaded===key}
}
