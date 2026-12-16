import distance from '@turf/distance'
import nearestPointOnLine from '@turf/nearest-point-on-line'

export const trafficProvider={
  name:'TomTom Traffic',
  url:'https://developer.tomtom.com/traffic-api/documentation/traffic-incidents/incident-details',
  keyUrl:'https://developer.tomtom.com/'
}
const nearKm=0.8
const maxBoxSpan=0.55
const maxRequests=16
const fields='{incidents{type,geometry{type,coordinates},properties{id,iconCategory,events{description,iconCategory},timeValidity,startTime,endTime,from,to,roadNumbers,delay}}}'

function validCoordinate(point) {
  return Array.isArray(point)&&point.length>=2&&Number.isFinite(point[0])&&Math.abs(point[0])<=180&&Number.isFinite(point[1])&&Math.abs(point[1])<=90
}
function longitudeStep(from,to) {
  return (to-from+540)%360-180
}
function wrapLongitude(lng) {
  return (lng+540)%360-180
}

// Sample by travel distance, as the density of route vertices varies widely.
export function trafficMapPoints(geometry) {
  if (!Array.isArray(geometry)||geometry.length<2) return []
  const line=geometry.map(([lat,lng])=>[lng,lat])
  if (!line.every(validCoordinate)) return []
  const km=[0]
  for (let i=1;i<line.length;i++) km.push(km[i-1]+distance(line[i-1],line[i]))
  const total=km.at(-1)
  if (!total) return []
  const sections=Math.min(24,Math.max(2,Math.ceil(total/15)))
  let end=1
  return Array.from({length:sections+1},(_,i)=>{
    const at=total*i/sections
    while (end<line.length-1&&km[end]<at) end++
    const fraction=(at-km[end-1])/(km[end]-km[end-1]||1)
    const [x,y]=line[end-1], [nx,ny]=line[end]
    const lat=(y+(ny-y)*fraction).toFixed(5)
    const lon=wrapLongitude(x+longitudeStep(x,nx)*fraction).toFixed(5)
    const label=i===0?'Start':i===sections?'Destination':(at<10?at.toFixed(1):Math.round(at))+' km from start'
    return {label,lat,lon}
  })
}
function bounds(points) {
  return points.reduce(([west,south,east,north],[lng,lat]) =>
    [Math.min(west,lng),Math.min(south,lat),Math.max(east,lng),Math.max(north,lat)],[180,90,-180,-90])
}
function pointsAlong(line,maxStepDegrees) {
  const samples=[line[0]]
  for (let i=1;i<line.length;i++) {
    const [lng,lat]=line[i-1], [nextLng,nextLat]=line[i]
    const dx=longitudeStep(lng,nextLng),dy=nextLat-lat
    const count=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/maxStepDegrees)
    for (let j=1;j<=count;j++) {
      const ratio=j/count
      samples.push([wrapLongitude(lng+dx*ratio),lat+dy*ratio])
    }
  }
  return samples
}
function providerBoxes(line) {
  const [west,south,east,north]=bounds(line)
  const room=nearKm/110+.002
  const cosine=Math.cos(Math.max(Math.abs(south),Math.abs(north))*Math.PI/180)
  const width=Math.min(.12,room/Math.max(.1,cosine))
  const low=Math.max(-89.99999,south-room),high=Math.min(89.99999,north+room)
  if (east-west>180) {
    const plus=line.filter(([lng])=>lng>=0),minus=line.filter(([lng])=>lng<0)
    return [[bounds(plus)[0]-width,low,180,high],[-180,low,bounds(minus)[2]+width,high]]
  }
  const before=west-width,after=east+width
  const boxes=[[Math.max(-180,before),low,Math.min(180,after),high]]
  if (before<-180) boxes.push([before+360,low,180,high])
  if (after>180) boxes.push([-180,low,after-360,high])
  return boxes
}

export function trafficCorridors(geometry) {
  if (!Array.isArray(geometry)||geometry.length<2) return []
  const line=geometry.map(point=>Array.isArray(point)?[point[1],point[0]]:null)
  if (!line.every(validCoordinate)) return []
  const sampled=pointsAlong(line,maxBoxSpan/2)
  let section=[]
  let start
  let coverage=[0,0,0,0]
  const segments=[]
  function flush() {
    if (section.length<2) return
    for (const bbox of providerBoxes(section)) segments.push({bbox,line:section})
  }
  for (const position of sampled) {
    if (!section.length) {start=position;coverage=[0,0,0,0]}
    const [lng,lat]=position, x=longitudeStep(start[0],lng), y=lat-start[1]
    const [left,bottom,right,top]=coverage
    const next=[Math.min(left,x),Math.min(bottom,y),Math.max(right,x),Math.max(top,y)]
    if ((next[2]-next[0]>maxBoxSpan||next[3]-next[1]>maxBoxSpan)&&section.length>=2) {
      const previous=section.at(-1)
      flush()
      section=[previous,position]
      start=previous
      const dx=longitudeStep(start[0],lng),dy=lat-start[1]
      coverage=[Math.min(0,dx),Math.min(0,dy),Math.max(0,dx),Math.max(0,dy)]
    } else {
      section.push(position)
      coverage=next
    }
  }
  flush()
  return segments
}

function closestPoint(coordinates, line) {
  const route={type:'LineString',coordinates:line}
  let closest=null
  for (const coordinate of pointsAlong(coordinates,.008)) {
    const p=nearestPointOnLine(route,coordinate,{units:'kilometers'})
    const separation=p.properties.pointDistance??p.properties.dist??distance(p.geometry.coordinates,coordinate)
    if (!closest||separation<closest.distance) closest={coordinate,distance:separation}
  }
  return closest
}

export function matchTrafficIncidents(incidents,line,now=Date.now()) {
  if (!Array.isArray(incidents)||line.length<2) return []
  return incidents.flatMap(incident=>{
    const {geometry,properties={}}=incident??{}
    if (typeof properties.id!=='string'||!properties.id||typeof properties.iconCategory!=='number') return []
    const category=new Set([properties.iconCategory,...(Array.isArray(properties.events)?properties.events.map(event=>event?.iconCategory):[])])
    if (!category.has(1)&&!category.has(8)) return []
    const start=Date.parse(properties.startTime),end=Date.parse(properties.endTime)
    if (properties.timeValidity==='future'||(Number.isFinite(start)&&start>now)||(Number.isFinite(end)&&end<=now)) return []
    const coordinates=geometry?.type==='Point'?[geometry.coordinates]:geometry?.type==='LineString'?geometry.coordinates:[]
    if (!Array.isArray(coordinates)||!coordinates.length||!coordinates.every(validCoordinate)) return []
    const match=closestPoint(coordinates,line)
    if (!match||match.distance>nearKm) return []
    const closed=category.has(8)
    const [lng,lat]=match.coordinate
    const text=(Array.isArray(properties.events)?properties.events.map(event=>event?.description):[]).find(item=>typeof item==='string'&&item.trim())
    return [{
      id:'traffic:'+properties.id,lat,lng,distance:match.distance,
      name:closed?'Reported road closure':'Reported accident',type:closed?'Road closure':'Accident',
      source:'TomTom Traffic · Near your route',sourceUrl:trafficProvider.url,
      severity:closed?'Red alert':'Caution',
      description:text?.slice(0,350)||(closed?'The traffic provider reports a closure near this route.':'The traffic provider reports an accident near this route.'),
      from:typeof properties.from==='string'?properties.from.slice(0,130):'',
      to:typeof properties.to==='string'?properties.to.slice(0,130):'',
      roads:Array.isArray(properties.roadNumbers)?properties.roadNumbers.filter(item=>typeof item==='string').slice(0,5).join(', '):'',
      delay:Number.isFinite(properties.delay)&&properties.delay>0?Math.ceil(properties.delay/60):null,
      startTime:Number.isFinite(start)?new Date(start).toISOString():null,
      expiresAt:Number.isFinite(end)?new Date(end).toISOString():null
    }]
  })
}
function trafficError(status) {
  if (status===401||status===403) return new Error('TomTom rejected the key. Check its Traffic API access and allowed website.')
  if (status===429) return new Error('The TomTom request limit was reached. Try later.')
  return new Error('TomTom Traffic is unavailable right now.')
}

export async function getRouteTraffic(route,key,{signal,fetcher=fetch,now=Date.now()}={}) {
  if (!['router','import'].includes(route?.kind)) throw new Error('Calculate a road route or open a recorded GPX track first.')
  if (!/^[A-Za-z0-9_-]{8,150}$/.test(key)) throw new Error('Enter a valid TomTom browser API key.')
  const corridors=trafficCorridors(route.geometry)
  if (!corridors.length) throw new Error('The chosen route has no usable geometry.')
  const eligible=corridors.slice(0,maxRequests)
  const result=new Map()
  let covered=0
  let failure
  async function check({bbox,line}) {
    signal?.throwIfAborted()
    const url=new URL('https://api.tomtom.com/traffic/services/5/incidentDetails')
    url.search=new URLSearchParams({key,bbox:bbox.map(value=>value.toFixed(5)).join(','),fields,
      language:'en-GB',categoryFilter:'1,8',timeValidityFilter:'present'})
    const timeout=AbortSignal.timeout(9000)
    let response
    try {
      response=await fetcher(url,{signal:signal?AbortSignal.any([signal,timeout]):timeout,credentials:'omit',cache:'no-store',referrerPolicy:'strict-origin-when-cross-origin'})
    } catch {
      signal?.throwIfAborted()
      throw trafficError()
    }
    if (!response.ok) throw trafficError(response.status)
    const reply=await response.json()
    if (!Array.isArray(reply.incidents)) throw new Error('The traffic service returned an unexpected response.')
    covered++
    for (const incident of matchTrafficIncidents(reply.incidents,line,now)) {
      const old=result.get(incident.id)
      if (!old||old.distance>incident.distance) result.set(incident.id,incident)
    }
  }
  for (let i=0;i<eligible.length;i+=2) {
    const settled=await Promise.allSettled(eligible.slice(i,i+2).map(check))
    signal?.throwIfAborted()
    for (const response of settled) if (response.status==='rejected') failure??=response.reason
    if (failure&&covered===0) throw failure
  }
  const incidents=[...result.values()].sort((a,b)=>(Number(b.severity==='Red alert')-Number(a.severity==='Red alert'))||a.distance-b.distance)
  return {incidents,covered,total:corridors.length,checkedAt:Date.now(),partial:covered<corridors.length}
}
