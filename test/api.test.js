import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createApp } from '../server/index.js'
import { io } from 'socket.io-client'

async function start(sqlitePath) {
  const app=await createApp({sqlitePath})
  await new Promise(resolve => app.server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+app.server.address().port
  async function call(path,{method='GET',body,cookie}={}) {
    const response=await fetch(origin+'/api'+path,{method,headers:{
      ...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})
    },body:body===undefined?undefined:JSON.stringify(body)})
    return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}
  }
  return {...app,call,origin}
}
const password='local-test-passphrase'
const signup=(app,name) => app.call('/auth/signup',{method:'POST',body:{email:name+'@example.test',password,name}})
const record=(app,cookie,collection,id,version,operationId,body,deleted=false) =>
  app.call('/records',{method:'POST',cookie,body:{collection,id,operationId,baseVersion:version,body,deleted}})

test('registration, per-account persistence, offline sync conflict, and recovery', async t => {
  const dir=await mkdtemp(join(process.cwd(),'test-results-db-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const file=join(dir,'data.sqlite')
  let service=await start(file)
  t.after(() => service.close())
  const first=await signup(service,'first')
  const other=await signup(service,'other')
  assert.equal(first.status,201)
  assert.ok(first.data.recoveryCode)
  assert.equal((await service.call('/records')).status,401)
  assert.equal((await record(service,first.cookie,'trips','trip',0,'op1',{title:'Western Ghats',stops:['Lonavala']})).data.version,1)
  assert.equal((await record(service,first.cookie,'trips','trip',0,'op1',{title:'Western Ghats'})).data.version,1)
  const updated=await record(service,first.cookie,'trips','trip',1,'op2',{title:'Updated',stops:['Panvel','Lonavala']})
  assert.equal(updated.data.version,2)
  const conflict=await record(service,first.cookie,'trips','trip',1,'op3',{title:'Offline edit'})
  assert.equal(conflict.status,409)
  assert.equal(conflict.data.current.body.title,'Updated')
  const offlineVersion=await record(service,first.cookie,'trips','trip',2,'op4',{title:'Offline edit'})
  assert.equal(offlineVersion.data.version,3)
  assert.equal((await record(service,first.cookie,'vehicles','vehicle',0,'op5',{make:'Tata',model:'Nexon'})).status,200)
  assert.equal((await service.call('/records',{cookie:other.cookie})).data.records.length,0)
  await service.close()
  service=await start(file)
  const records=(await service.call('/records',{cookie:first.cookie})).data.records
  assert.ok(records.some(row => row.body.title==='Offline edit'))
  assert.ok(records.some(row => row.body.model==='Nexon'))
  const reset=await service.call('/auth/reset',{method:'POST',body:{email:'first@example.test',password:'new secure passphrase',recoveryCode:first.data.recoveryCode}})
  assert.equal(reset.status,200)
  assert.equal((await service.call('/auth/me',{cookie:first.cookie})).status,401)
  const login=await service.call('/auth/login',{method:'POST',body:{email:'first@example.test',password:'new secure passphrase'}})
  assert.equal(login.status,200)
  assert.equal((await service.call('/auth/me',{cookie:login.cookie,method:'DELETE',body:{password:'new secure passphrase'}})).status,200)
  assert.equal((await service.call('/auth/me',{cookie:login.cookie})).status,401)
})
test('Free trip limit and Pro group collaboration enforce permissions', async t => {
  const service=await start(':memory:')
  t.after(() => service.close())
  const owner=await signup(service,'owner'),member=await signup(service,'member')
  for (let i=0;i<5;i++) assert.equal((await record(service,owner.cookie,'trips','trip'+i,0,'trip'+i,{title:'Trip '+i})).status,200)
  assert.equal((await record(service,owner.cookie,'trips','extra',0,'extra',{title:'Trip 6'})).status,403)
  const create=() => service.call('/groups',{cookie:owner.cookie,method:'POST',body:{name:'Road Crew'}})
  assert.equal((await create()).status,403)
  assert.equal((await record(service,owner.cookie,'subscription','current',0,'sub',{plan:'Pro'})).status,200)
  assert.equal((await record(service,owner.cookie,'trips','extra',0,'extra',{title:'Trip 6'})).status,200)
  const group=await create()
  assert.equal(group.status,201)
  const path='/groups/'+group.data.id
  assert.equal((await service.call(path,{cookie:member.cookie})).status,404)
  const invite=await service.call(path+'/invite',{cookie:owner.cookie,method:'POST',body:{}})
  assert.equal((await service.call('/groups/join',{cookie:member.cookie,method:'POST',body:{token:invite.data.token}})).status,200)
  assert.equal((await service.call(path+'/invite',{cookie:member.cookie,method:'POST',body:{}})).status,403)
  const socket=io(service.origin,{extraHeaders:{cookie:owner.cookie},reconnection:false})
  t.after(() => socket.close())
  await new Promise((resolve,reject) => {socket.once('connect',resolve);socket.once('connect_error',reject)})
  const changed=new Promise(resolve => socket.once('group:changed',resolve))
  assert.equal((await service.call(path+'/messages',{cookie:member.cookie,method:'POST',body:{body:'Meet at 8'}})).status,201)
  assert.equal(await changed,group.data.id)
  assert.equal((await service.call(path+'/location',{cookie:member.cookie,method:'PUT',body:{lat:19,lng:73}})).status,400)
  assert.equal((await service.call(path+'/location',{cookie:member.cookie,method:'PUT',body:{lat:19,lng:73,consent:true}})).status,200)
  assert.equal((await service.call(path,{cookie:owner.cookie})).data.locations.length,1)
  assert.equal((await service.call(path+'/location',{cookie:member.cookie,method:'DELETE'})).status,200)
  const detail=await service.call(path,{cookie:owner.cookie})
  assert.equal(detail.data.locations.length,0)
  assert.equal(detail.data.messages[0].body,'Meet at 8')
})
