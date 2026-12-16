import test from 'node:test'
import assert from 'node:assert/strict'
import { findIncidentArticles, getPublicRoadRoutes, incidentArticles, resolvePlace } from '../src/online-travel.js'
import { descriptionWarnings } from '../src/travel-advice.js'

test('online road routing keeps multiple stops and attribution', async () => {
  const points=['Mumbai','Lonavala','Pune']
  const resolved=await Promise.all(points.map(value => resolvePlace(value)))
  const routes=await getPublicRoadRoutes(resolved,{fetcher:async input => {
    assert.equal(input.hostname,'routing.openstreetmap.de')
    assert.equal(input.pathname.split(';').length,3)
    return new Response(JSON.stringify({code:'Ok',routes:[{
      distance:155000,duration:10200,geometry:{coordinates:resolved.map(({lat,lng})=>[lng,lat])},
      legs:[{steps:[{name:'Mumbai–Pune Expressway',distance:2500,maneuver:{type:'turn',modifier:'left',location:[73,19]}}]}]
    }]}))
  }})
  assert.equal(routes[0].kind,'router')
  assert.equal(routes[0].provider,'FOSSGIS / OSRM')
  assert.equal(routes[0].distance,155)
  assert.match(routes[0].steps[0].text,/left/)
})

test('geocoding an address validates results and returns the resolved name', async () => {
  const place=await resolvePlace('Airport Terminal 7, test address',{fetcher:async input => {
    assert.equal(input.hostname,'nominatim.openstreetmap.org')
    assert.equal(input.searchParams.get('q'),'Airport Terminal 7, test address')
    return new Response(JSON.stringify([{lat:'19',lon:'73',display_name:'Terminal 7, Test City'}]))
  }})
  assert.equal(place.lat,19)
  assert.equal(place.resolvedName,'Terminal 7, Test City')
  await assert.rejects(resolvePlace('91, 73',{fetcher:()=>{throw Error('invalid coordinates must not be sent')}}), /Latitude/)
})

test('accident lookup limits results by road incident, distance, and safe images', async () => {
  const area=await resolvePlace('Pune')
  const nearby={pageid:1,title:'Example bus crash',extract:'Historical collision report.',coordinates:[{lat:18.53,lon:73.8}],
    thumbnail:{source:'https://upload.wikimedia.org/example.jpg'},pageimage:'Example.jpg'}
  const pages=[nearby,{...nearby,pageid:2,title:'Pune railway station'}, {...nearby,pageid:3,title:'Remote road crash',coordinates:[{lat:51,lon:0}]},
    {pageid:4,title:'Pune road accident',extract:'Published account places this event in Pune.',thumbnail:{source:'http://images.example.invalid/photo'}}]
  const hits=incidentArticles(pages,area)
  assert.deepEqual(hits.map(item=>item.id),[1,4])
  assert.equal(hits[0].imageCredit,'https://en.wikipedia.org/wiki/File%3AExample.jpg')
  assert.equal(hits[1].image,null)
  const fetched=await findIncidentArticles(area,{fetcher:async url => {
    assert.equal(url.searchParams.get('origin'),'*')
    assert.equal(url.searchParams.get('pilicense'),'free')
    return new Response(JSON.stringify({query:{pages}}))
  }})
  assert.deepEqual(fetched,hits)
})

test('warnings are precautions based on the submitted text', () => {
  const warnings=descriptionWarnings('Heavy rain, flooded road and fog')
  assert.deepEqual(warnings.map(item=>item.title),['Reduced visibility','Water over the road','Reduced road grip'])
  assert.deepEqual(descriptionWarnings('Would you help plan the trip?'),[])
})
