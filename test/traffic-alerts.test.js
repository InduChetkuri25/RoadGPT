import test from 'node:test'
import assert from 'node:assert/strict'
import { getRouteTraffic, matchTrafficIncidents, trafficCorridors, trafficMapPoints } from '../src/traffic-alerts.js'
import { protocolsForDescription, protocolsForIncident } from '../src/road-protocols.js'
import { describeTrip, descriptionWarnings } from '../src/travel-advice.js'

const now=Date.parse('2026-12-15T12:00:00Z')
const road=[[19.076,72.8777],[18.7546,73.408],[18.5204,73.8567]]
const point=(id,iconCategory,coordinates,extra={})=>({
  geometry:{type:'Point',coordinates},
  properties:{id,iconCategory,timeValidity:'present',events:[{description:'Provider incident report'}],...extra}
})

test('route corridors have bounded provider areas, including long straight segments',()=>{
  const boxes=trafficCorridors([[19,72],[19,76]])
  assert.ok(boxes.length>4)
  assert.ok(boxes.every(({bbox:[w,s,e,n]})=>e-w<.6&&n-s<.6))
  assert.deepEqual(trafficCorridors([[91,20],[90,22]]),[])
  assert.deepEqual(trafficCorridors([[19,72],[19,72]]),[])
})

test('incident matching excludes expired, future and far-off reports',()=>{
  const line=road.map(([lat,lng])=>[lng,lat])
  const matched=matchTrafficIncidents([
    point('closure',8,[73.408,18.7546]),
    point('crash',1,[73.405,18.755]),
    point('food',0,[73.408,18.7546]),
    point('off-route',1,[73.61,18.7546]),
    point('expired',1,[73.408,18.7546],{endTime:'2026-12-15T00:00:00Z'}),
    point('future',8,[73.408,18.7546],{startTime:'2026-12-16T00:00:00Z'})
  ],line,now)
  assert.deepEqual(matched.map(item=>item.type),['Road closure','Accident'])
  assert.match(matched[0].source,/Near your route/)
})

test('traffic API scans selected route, filters categories and deduplicates incidents',async()=>{
  const requests=[]
  const result=await getRouteTraffic({kind:'router',geometry:road},'testing-key',{now,fetcher:async (url,options)=>{
    requests.push(url)
    assert.equal(options.credentials,'omit')
    assert.equal(url.hostname,'api.tomtom.com')
    assert.equal(url.searchParams.get('categoryFilter'),'1,8')
    assert.equal(url.searchParams.get('timeValidityFilter'),'present')
    return new Response(JSON.stringify({incidents:[point('same',8,[73.408,18.7546])]}))
  }})
  assert.ok(requests.length>1)
  assert.equal(result.partial,false)
  assert.equal(result.incidents.length,1)
  await assert.rejects(getRouteTraffic({kind:'estimate',geometry:road},'testing-key'),/road route/)
  await assert.rejects(getRouteTraffic({kind:'router',geometry:road},'testing-key',{fetcher:async()=>new Response('{}',{status:403})}),/rejected the key/)
})

test('the scan reports partial coverage if a box fails',async()=>{
  let count=0
  const result=await getRouteTraffic({kind:'router',geometry:road},'testing-key',{fetcher:async()=>{
    if (count++===0) return new Response('{}',{status:503})
    return new Response('{"incidents":[]}')
  }})
  assert.equal(result.partial,true)
  assert.ok(result.covered>0)
  assert.ok(result.covered<result.total)
})

test('input can describe an explicit trip and gets applicable Indian references',()=>{
  assert.deepEqual(describeTrip('Are roads closed from Mumbai to Pune today?'),{origin:'Mumbai',destination:'Pune'})
  assert.equal(describeTrip('I saw a closure near Pune'),null)
  const references=protocolsForDescription('Accident and a closed lane at a work zone')
  assert.ok(references.some(item=>item.label.startsWith('IRC:67')))
  assert.ok(references.some(item=>item.label.startsWith('IRC:SP:55')))
  assert.ok(references.some(item=>item.label.includes('112')))
  assert.equal(references.length,3)
  assert.equal(protocolsForDescription('Tell me the IRC protocols').length,2)
  assert.equal(protocolsForIncident({type:'Road closure',description:'Construction near interchange'}).length,2)
  assert.deepEqual(describeTrip('The road from Mumbai to Pune is closed for construction'),{origin:'Mumbai',destination:'Pune'})
  assert.deepEqual(describeTrip('Mumbai to Pune traffic'),{origin:'Mumbai',destination:'Pune'})
  assert.equal(describeTrip('What to do after an accident?'),null)
  assert.equal(descriptionWarnings('It is blocked')[0].title,'Possible obstruction or closure')
})

test('keyless traffic map samples the road by distance and handles the dateline',()=>{
  const points=trafficMapPoints([[0,0],[0,.001],[0,.1]])
  assert.equal(points[1].lon,'0.05000')
  assert.equal(points.at(-1).lon,'0.10000')
  const across=trafficMapPoints([[19,179.98],[19,-179.98]])
  assert.ok(Math.abs(Number(across[1].lon))>179)
  assert.deepEqual(trafficMapPoints([[0,0],[0,0]]),[])
})

test('reports crossing the route are matched even when their endpoints are far away',()=>{
  const incident={...point('works',8,[0,0]),geometry:{type:'LineString',coordinates:[[72.9,18.9],[72.9,19.1]]}}
  const matched=matchTrafficIncidents([incident],[[72.8,19],[73,19]],now)
  assert.equal(matched.length,1)
  assert.ok(matched[0].distance<.8)
})
