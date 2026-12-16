import express from 'express'
import { createServer } from 'node:http'
import { createHash, randomBytes, randomUUID, scrypt as callbackScrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { rateLimit } from 'express-rate-limit'
import { Server } from 'socket.io'
import { openDatabase } from './database.js'
import { getRoadRoutes, validCoordinates } from './routing.js'
import { loadAdvisories } from './advisories.js'

const scrypt=promisify(callbackScrypt)
const token=() => randomBytes(32).toString('base64url')
const digest=value => createHash('sha256').update(value).digest('hex')
const day=86400000
const collections=new Set(['trips','vehicles','expenses','checklists','contacts','hazards','preferences','subscription','invoices'])
const text=(value,limit) => typeof value==='string' ? value.trim().slice(0,limit) : ''
const idOk=value => typeof value==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value)
const emailOf=value => text(value,254).toLowerCase()
const fail=(status,message) => Object.assign(new Error(message),{status})
const profile=({id,email,name}) => ({id,email,name})
const parseCookie=header => (header || '').split(';').map(value => value.trim()).find(value => value.startsWith('roadgpt='))?.slice(8)
async function hashPassword(password,salt=randomBytes(16).toString('hex')) {
  return salt+':'+(await scrypt(password,salt,64)).toString('hex')
}
async function matches(password,encoded) {
  const hash=await hashPassword(password,encoded.split(':')[0])
  return timingSafeEqual(Buffer.from(hash),Buffer.from(encoded))
}

export async function createApp(options={}) {
  const db=await openDatabase(options)
  const app=express()
  const server=createServer(app)
  const io=new Server(server,{serveClient:false})
  const production=process.env.COOKIE_SECURE==='true'
  const query=db.query
  const one=async (sql,...args) => (await query(sql,...args)).rows[0]
  const cookie={httpOnly:true,sameSite:'lax',secure:production,path:'/'}
  const publicOrigin=process.env.PUBLIC_ORIGIN

  app.disable('x-powered-by')
  app.use((req,res,next) => {
    res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'strict-origin-when-cross-origin',
      'Permissions-Policy':'geolocation=(self), microphone=(), camera=()'})
    if (req.path.startsWith('/api/')) res.set('Cache-Control','no-store')
    next()
  })
  app.use('/api',express.json({limit:'6mb'}))
  app.use('/api',(req,_res,next) => {
    const origin=req.get('origin')
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && (req.get('sec-fetch-site')==='cross-site' ||
      (origin && origin!==publicOrigin && new URL(origin).host!==req.get('host')))) return next(fail(403,'Origin does not match this workspace'))
    next()
  })
  app.use('/api',rateLimit({windowMs:60000,limit:240,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Please wait before retrying'}}))
  const authLimit=rateLimit({windowMs:15*60000,limit:25,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many attempts. Try again later.'}})
  app.use(['/api/auth/signup','/api/auth/login','/api/auth/reset'],authLimit)

  async function session(header) {
    const value=parseCookie(header)
    if (!value) return null
    return one('SELECT users.* FROM users JOIN sessions ON sessions.user_id=users.id WHERE sessions.token=? AND sessions.expires>?',digest(value),Date.now())
  }
  async function authenticate(req,_res,next) {
    req.user=await session(req.headers.cookie)
    if (!req.user) throw fail(401,'Sign in to continue')
    next()
  }
  const audit=(user,action) => query('INSERT INTO audit_logs VALUES (?,?,?,?)',randomUUID(),user,action,Date.now())
  async function issueSession(res,user) {
    const value=token()
    await query('DELETE FROM sessions WHERE expires<=?',Date.now())
    await query('INSERT INTO sessions VALUES (?,?,?)',digest(value),user.id,Date.now()+7*day)
    res.cookie('roadgpt',value,{...cookie,maxAge:7*day})
  }

  app.get('/api/health',(_req,res) => res.json({ok:true,routing:process.env.OSRM_URL?'osrm':process.env.VALHALLA_URL?'valhalla':null,assistant:!!process.env.OLLAMA_URL}))
  app.post('/api/auth/signup',async (req,res) => {
    const {password}=req.body
    const email=emailOf(req.body.email),name=text(req.body.name,90)
    if (!name || !/^\S+@\S+\.\S+$/.test(email) || typeof password!=='string' || password.length<10 || password.length>256) throw fail(400,'Enter a name, a valid email and a password of 10–256 characters')
    const value=token(),user={id:randomUUID(),email,name}
    const result=await query('INSERT INTO users VALUES (?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING',user.id,email,name,await hashPassword(password),digest(value),Date.now())
    if (!result.rowCount) throw fail(409,'This email is already registered')
    await audit(user.id,'signup')
    await issueSession(res,user)
    res.status(201).json({user,recoveryCode:value})
  })
  app.post('/api/auth/login',async (req,res) => {
    const user=await one('SELECT * FROM users WHERE email=?',emailOf(req.body.email))
    const password=req.body.password
    if (typeof password!=='string'||password.length>256) throw fail(401,'Incorrect email or password')
    const reference=user?.password || '86d19607f41e7083c44fa0a00c560364:'+ '0'.repeat(128)
    const valid=await matches(password,reference)
    if (!user || !valid) throw fail(401,'Incorrect email or password')
    await issueSession(res,user)
    await audit(user.id,'login')
    res.json({user:profile(user)})
  })
  app.post('/api/auth/reset',async (req,res) => {
    const recovery=text(req.body.recoveryCode,256), password=req.body.password
    if (typeof password!=='string'||password.length<10||password.length>256||!recovery) throw fail(400,'Enter your recovery code and a new password of 10–256 characters')
    const user=await one('SELECT * FROM users WHERE email=? AND recovery=?',emailOf(req.body.email),digest(recovery))
    if (!user) throw fail(401,'Could not verify the recovery code')
    const nextCode=token(),passwordHash=await hashPassword(password)
    await db.transaction(async tx => {
      const result=await tx('UPDATE users SET password=?,recovery=? WHERE id=? AND recovery=?',passwordHash,digest(nextCode),user.id,digest(recovery))
      if (!result.rowCount) throw fail(409,'Recovery code was already used')
      await tx('DELETE FROM sessions WHERE user_id=?',user.id)
    })
    await audit(user.id,'password.reset')
    res.json({recoveryCode:nextCode})
  })
  app.get('/api/auth/me',authenticate,(req,res) => res.json({user:profile(req.user)}))
  app.patch('/api/auth/me',authenticate,async (req,res) => {
    const name=text(req.body.name,90)
    if (!name) throw fail(400,'Enter a display name')
    await query('UPDATE users SET name=? WHERE id=?',name,req.user.id)
    res.json({user:profile({...req.user,name})})
  })
  app.post('/api/auth/logout',async (req,res) => {
    const value=parseCookie(req.headers.cookie)
    if (value) await query('DELETE FROM sessions WHERE token=?',digest(value))
    res.clearCookie('roadgpt',cookie).json({ok:true})
  })
  app.delete('/api/auth/me',authenticate,async (req,res) => {
    const password=req.body.password
    if (typeof password!=='string'||password.length>256||!await matches(password,req.user.password)) throw fail(403,'Password is incorrect')
    await query('DELETE FROM users WHERE id=?',req.user.id)
    res.clearCookie('roadgpt',cookie).json({ok:true})
  })

  const decodeRecord=row => ({collection:row.collection,id:row.id,version:row.version,deleted:!!row.deleted,body:JSON.parse(row.body)})
  app.get('/api/records',authenticate,async (req,res) => {
    const {rows}=await query('SELECT * FROM records WHERE user_id=?',req.user.id)
    res.json({records:rows.map(decodeRecord)})
  })
  app.post('/api/records',authenticate,async (req,res) => {
    const {collection,id,baseVersion,operationId,deleted,body}=req.body
    if (!collections.has(collection)||!idOk(id)||!idOk(operationId)||!Number.isInteger(baseVersion)||baseVersion<0||!body||typeof body!=='object'||Array.isArray(body)||typeof deleted!=='boolean') throw fail(400,'Invalid record')
    const packed=JSON.stringify(body),actor=req.user.id
    if (packed.length>3000000) throw fail(413,'Record is too large')
    if (collection==='subscription' && !deleted && !['Free','Plus','Pro'].includes(body.plan)) throw fail(400,'Unknown plan')
    const result=await db.transaction(async tx => {
      const operation=await tx('INSERT INTO operations VALUES (?,?) ON CONFLICT DO NOTHING',actor,operationId)
      const current=async () => (await tx('SELECT * FROM records WHERE user_id=? AND collection=? AND id=?',actor,collection,id)).rows[0]
      if (!operation.rowCount) {
        const previous=await current()
        if (!previous) throw fail(409,'Operation already used')
        return decodeRecord(previous)
      }
      if (collection==='trips' && !baseVersion && !deleted) {
        await tx('UPDATE users SET name=name WHERE id=?',actor)
        const active=(await tx("SELECT count(*) AS count FROM records WHERE user_id=? AND collection='trips' AND deleted=0",actor)).rows[0]
        const subscription=(await tx("SELECT body FROM records WHERE user_id=? AND collection='subscription' AND id='current' AND deleted=0",actor)).rows[0]
        const plan=subscription?JSON.parse(subscription.body).plan:'Free'
        if (plan==='Free' && Number(active.count)>=5 && !await current()) throw fail(403,'The Free plan includes 5 synced trips')
      }
      let written
      if (!baseVersion) {
        written=await tx('INSERT INTO records VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING',actor,collection,id,1,packed,Number(deleted))
      } else {
        written=await tx('UPDATE records SET version=version+1,body=?,deleted=? WHERE user_id=? AND collection=? AND id=? AND version=?',packed,Number(deleted),actor,collection,id,baseVersion)
      }
      if (!written.rowCount) {
        await tx('DELETE FROM operations WHERE user_id=? AND id=?',actor,operationId)
        const latest=await current()
        return {conflict:true,current:latest?decodeRecord(latest):null}
      }
      return decodeRecord(await current())
    })
    res.status(result.conflict?409:200).json(result)
  })
  app.get('/api/advisories',async (_req,res) => {
    try {res.json({advisories:await loadAdvisories()})}
    catch {throw fail(503,'Published road reports are unavailable')}
  })
  app.post('/api/assistant',async (req,res) => {
    const base=process.env.OLLAMA_URL
    if (!base) throw fail(503,'A local assistant model is not configured')
    const question=text(req.body.question,500)
    if (!question) throw fail(400,'Enter a travel question')
    try {
      const response=await fetch(base.replace(/\/$/,'')+'/api/generate',{method:'POST',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(25000),
        body:JSON.stringify({model:process.env.OLLAMA_MODEL||'llama3.2',stream:false,prompt:question,
          system:'You are a road trip planning assistant. Give general planning advice. You have no live traffic, provider, emergency dispatch or road safety data. For immediate hazards, defer to posted signs and official local sources.'})})
      if (!response.ok) throw new Error()
      const answer=text((await response.json()).response,8000)
      if (!answer) throw new Error()
      res.json({answer})
    } catch {throw fail(502,'The local assistant model is unavailable')}
  })
  app.post('/api/route',async (req,res) => {
    const {points}=req.body
    if (!Array.isArray(points)||points.length<2||points.length>20||!points.every(validCoordinates)) throw fail(400,'Enter between 2 and 20 valid points')
    try { res.json({routes:await getRoadRoutes(points)}) }
    catch { throw fail(502,'The configured routing engine is unavailable') }
  })

  const groupRole=(group,user) => one('SELECT role FROM trip_members WHERE group_id=? AND user_id=?',group,user)
  const membership=async (req,_res,next) => {
    req.membership=await groupRole(req.params.id,req.user.id)
    if (!req.membership) throw fail(404,'Group not found')
    next()
  }
  const emit=async id => {
    const {rows}=await query('SELECT user_id FROM trip_members WHERE group_id=?',id)
    for (const member of rows) io.to('user:'+member.user_id).emit('group:changed',id)
  }
  io.use(async (socket,next) => {
    try {
      const origin=socket.handshake.headers.origin
      if (origin && origin!==publicOrigin && new URL(origin).host!==socket.handshake.headers.host) return next(new Error('Origin check failed'))
      const user=await session(socket.handshake.headers.cookie)
      if (!user) return next(new Error('Sign in required'))
      socket.data.userId=user.id
      next()
    } catch { next(new Error('Session unavailable')) }
  })
  io.on('connection',socket => {
    socket.join('user:'+socket.data.userId)
    const timer=setInterval(async () => {
      try { if (!await session(socket.handshake.headers.cookie)) socket.disconnect(true) }
      catch {socket.disconnect(true)}
    },30000)
    socket.on('disconnect',() => clearInterval(timer))
  })
  app.get('/api/groups',authenticate,async (req,res) => {
    const {rows}=await query('SELECT groups.id,groups.name,trip_members.role FROM groups JOIN trip_members ON group_id=groups.id WHERE user_id=?',req.user.id)
    res.json({groups:rows})
  })
  app.post('/api/groups',authenticate,async (req,res) => {
    const name=text(req.body.name,120),id=randomUUID()
    if (!name) throw fail(400,'Enter a group name')
    const record=await one("SELECT body,deleted FROM records WHERE user_id=? AND collection='subscription' AND id='current'",req.user.id)
    if (!record || record.deleted || JSON.parse(record.body).plan!=='Pro') throw fail(403,'The simulated Pro plan is required to create a group')
    await db.transaction(async tx => {
      await tx('INSERT INTO groups VALUES (?,?,?,?,?)',id,name,req.user.id,'[]','')
      await tx('INSERT INTO trip_members VALUES (?,?,?)',id,req.user.id,'owner')
    })
    res.status(201).json({id,name})
  })
  app.post('/api/groups/join',authenticate,async (req,res) => {
    const invitation=await one('SELECT group_id FROM invites WHERE token=? AND expires>?',digest(text(req.body.token,200)),Date.now())
    if (!invitation) throw fail(404,'Invite is invalid or expired')
    await query('INSERT INTO trip_members VALUES (?,?,?) ON CONFLICT DO NOTHING',invitation.group_id,req.user.id,'member')
    await emit(invitation.group_id)
    res.json({id:invitation.group_id})
  })
  app.get('/api/groups/:id',authenticate,membership,async (req,res) => {
    const id=req.params.id
    const group=await one('SELECT id,name,checklist,itinerary FROM groups WHERE id=?',id)
    const [members,messages,expenses,locations]=await Promise.all([
      query('SELECT users.id,users.name,role FROM trip_members JOIN users ON users.id=user_id WHERE group_id=?',id),
      query('SELECT trip_messages.id,users.name,body,trip_messages.created FROM trip_messages JOIN users ON users.id=user_id WHERE group_id=? ORDER BY trip_messages.created DESC LIMIT 100',id),
      query('SELECT group_expenses.id,users.name,body FROM group_expenses JOIN users ON users.id=user_id WHERE group_id=?',id),
      query('SELECT users.name,lat,lng,expires FROM location_sharing_sessions JOIN users ON users.id=user_id WHERE group_id=? AND expires>?',id,Date.now())
    ])
    res.json({...group,checklist:JSON.parse(group.checklist),role:req.membership.role,members:members.rows,messages:messages.rows.reverse(),
      expenses:expenses.rows.map(row => ({id:row.id,paidBy:row.name,...JSON.parse(row.body)})),locations:locations.rows})
  })
  app.post('/api/groups/:id/invite',authenticate,membership,async (req,res) => {
    if (req.membership.role!=='owner') throw fail(403,'Only the owner can invite members')
    const value=token()
    await query('INSERT INTO invites VALUES (?,?,?)',digest(value),req.params.id,Date.now()+day)
    res.json({token:value})
  })
  app.patch('/api/groups/:id',authenticate,membership,async (req,res) => {
    const {checklist,itinerary}=req.body
    if (Array.isArray(checklist) && checklist.length<=100 && checklist.every(item => typeof item?.label==='string' && item.label.length<=200 && typeof item.done==='boolean')) {
      await query('UPDATE groups SET checklist=? WHERE id=?',JSON.stringify(checklist),req.params.id)
    } else if (typeof itinerary==='string') await query('UPDATE groups SET itinerary=? WHERE id=?',text(itinerary,10000),req.params.id)
    else throw fail(400,'Invalid group update')
    await emit(req.params.id)
    res.json({ok:true})
  })
  app.post('/api/groups/:id/messages',authenticate,membership,async (req,res) => {
    const body=text(req.body.body,2000)
    if (!body) throw fail(400,'Enter a message')
    await query('INSERT INTO trip_messages VALUES (?,?,?,?,?)',randomUUID(),req.params.id,req.user.id,body,Date.now())
    await emit(req.params.id)
    res.status(201).json({ok:true})
  })
  app.post('/api/groups/:id/expenses',authenticate,membership,async (req,res) => {
    const label=text(req.body.label,120), amount=Number(req.body.amount)
    if (!label||!Number.isFinite(amount)||amount<=0||amount>10000000) throw fail(400,'Enter a name and positive amount')
    await query('INSERT INTO group_expenses VALUES (?,?,?,?)',randomUUID(),req.params.id,req.user.id,JSON.stringify({label,amount}))
    await emit(req.params.id)
    res.status(201).json({ok:true})
  })
  app.put('/api/groups/:id/location',authenticate,membership,async (req,res) => {
    if (!validCoordinates(req.body)||req.body.consent!==true) throw fail(400,'Location sharing requires explicit consent')
    await query('DELETE FROM location_sharing_sessions WHERE expires<=?',Date.now())
    await query('INSERT INTO location_sharing_sessions VALUES (?,?,?,?,?) ON CONFLICT(group_id,user_id) DO UPDATE SET expires=excluded.expires, lat=excluded.lat, lng=excluded.lng',
      req.params.id,req.user.id,Date.now()+15*60000,req.body.lat,req.body.lng)
    await emit(req.params.id)
    res.json({ok:true})
  })
  app.delete('/api/groups/:id/location',authenticate,membership,async (req,res) => {
    await query('DELETE FROM location_sharing_sessions WHERE group_id=? AND user_id=?',req.params.id,req.user.id)
    await emit(req.params.id)
    res.json({ok:true})
  })
  app.get('/api/admin',authenticate,async (req,res) => {
    if (!process.env.ADMIN_EMAIL || req.user.email!==emailOf(process.env.ADMIN_EMAIL)) throw fail(403,'Administration is available to the configured administrator')
    const out=await Promise.all(['users','groups','records','audit_logs'].map(async table => [table,Number((await one('SELECT count(*) AS count FROM '+table)).count)]))
    res.json(Object.fromEntries(out))
  })
  app.use('/api',(_req,res) => res.status(404).json({error:'API endpoint not found'}))
  app.use(express.static(resolve('dist'),{setHeaders(res,path) {if (path.endsWith('/sw.js')) res.setHeader('Cache-Control','no-cache')}}))
  app.get(/.*/,(_req,res) => res.sendFile(resolve('dist/index.html')))
  app.use((error,_req,res,_next) => {
    const status=Number(error.status)||500
    if (status>=500 && status!==502) console.error(error)
    res.status(status).json({error:status===500?'Unexpected server error':error.message})
  })
  return {app,server,close:async () => {await new Promise(resolveClose => io.close(resolveClose));await db.close()}}
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const {server}=await createApp()
  server.listen(Number(process.env.PORT)||3000,'0.0.0.0',() => console.log('RoadGPT listening on port',server.address().port))
}
