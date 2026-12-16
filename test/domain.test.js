import { test } from 'node:test'
import assert from 'node:assert/strict'
import { point, regionalRoute, routeProgress, settlements, travelCost } from '../src/domain.js'
import { getRoadRoutes } from '../server/routing.js'
import { createServer } from 'node:http'

test('Mumbai–Lonavala–Pune has labelled demo geometry in both directions', () => {
  const points=['Mumbai','Lonavala','Pune'].map(point)
  const outbound=regionalRoute(points),inbound=regionalRoute(points.toReversed())
  assert.equal(outbound.kind,'demo')
  assert.equal(outbound.distance,149)
  assert.deepEqual(inbound.geometry,outbound.geometry.toReversed())
  assert.ok(outbound.geometry.some(([lat,lng]) => lat===points[1].lat && lng===points[1].lng))
})
test('unbundled routes are explicitly straight-line and have no travel duration', () => {
  const route=regionalRoute(['Mumbai','Nashik','Pune'].map(point))
  assert.equal(route.kind,'estimate')
  assert.ok(route.distance>200)
  assert.equal(route.minutes,null)
  assert.equal(point('90, 181'),null)
})
test('fuel and EV estimates use supplied unit prices and efficiencies', () => {
  assert.deepEqual(travelCost({type:'Petrol',distance:150,efficiency:15,price:100,passengers:4}),
    {quantity:10,cost:1000,roundTrip:2000,perPerson:250,stops:null})
  assert.deepEqual(travelCost({type:'Electric',distance:300,efficiency:20,price:10,passengers:2,range:150}),
    {quantity:60,cost:600,roundTrip:1200,perPerson:300,stops:1})
  assert.equal(travelCost({type:'Diesel',distance:10,efficiency:0,price:100}),null)
})
test('settlements preserve every paise and honor selected participants', () => {
  assert.deepEqual(settlements([{amount:100,paidBy:'A'},{amount:12,paidBy:'C',splitWith:['B','C']}],['A','B','C']),
    [{from:'B',to:'A',amount:39.33},{from:'C',to:'A',amount:27.33}])
})
test('OSRM adapter forwards all waypoints and returns road geometry and maneuver data', async t => {
  let request
  const service=createServer((req,res) => {
    request=req.url
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify({routes:[{distance:149000,duration:10500,geometry:{coordinates:[[72,19],[73,18.7],[74,18.5]]},legs:[{steps:[{distance:750,maneuver:{type:'turn',modifier:'right',location:[73,18.7]},name:'Expressway'}]}]}]}))
  })
  await new Promise(resolve => service.listen(0,'127.0.0.1',resolve))
  t.after(() => new Promise(resolve => service.close(resolve)))
  const results=await getRoadRoutes(['Mumbai','Lonavala','Pune'].map(point),{osrm:'http://127.0.0.1:'+service.address().port})
  assert.match(request,/route\/v1\/driving\/72\.878,19\.076;73\.4062,18\.7546;73\.8567,18\.5204\?/)
  assert.equal(results[0].kind,'router')
  assert.equal(results[0].distance,149)
  assert.deepEqual(results[0].steps[0].location,[18.7,73])
})

test('route progress snaps to the closest segment rather than its endpoints', () => {
  const route={geometry:[[0,0],[0,1]],steps:[{text:'Turn right',location:[0,0.9]}]}
  const state=routeProgress(route,{lat:0.0001,lng:0.5,accuracy:20})
  assert.equal(state.offRoute,false)
  assert.ok(state.remaining>55&&state.remaining<56)
  assert.equal(state.next.text,'Turn right')
  assert.equal(routeProgress(route,{lat:0.1,lng:0.5,accuracy:20}).offRoute,true)
})
