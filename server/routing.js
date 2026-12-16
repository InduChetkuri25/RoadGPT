export const validCoordinates = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat)<=90 && Math.abs(p.lng)<=180

export async function getRoadRoutes(points,{osrm=process.env.OSRM_URL,valhalla=process.env.VALHALLA_URL}={}) {
  if (!osrm && !valhalla) return []
  const signal=AbortSignal.timeout(7000)
  if (osrm) {
    const path=points.map(p => p.lng+','+p.lat).join(';')
    const response=await fetch(osrm.replace(/\/$/,'')+'/route/v1/driving/'+path+'?overview=full&geometries=geojson&steps=true&alternatives=true',{signal})
    if (!response.ok) throw new Error('OSRM request failed')
    const result=await response.json()
    return (result.routes || []).map((route,index) => ({
      kind:'router',label:index?'Alternative '+index:'OSRM road route',distance:route.distance/1000,minutes:route.duration/60,
      geometry:route.geometry.coordinates.map(([lng,lat]) => [lat,lng]),
      steps:route.legs.flatMap(leg => leg.steps.map(step => ({
        distance:step.distance/1000,location:[...step.maneuver.location].reverse(),
        text:[step.maneuver.type.replace(/^./,letter => letter.toUpperCase()),step.maneuver.modifier,step.name && 'onto '+step.name].filter(Boolean).join(' ')
      })))
    }))
  }
  const response=await fetch(valhalla.replace(/\/$/,'')+'/route',{method:'POST',headers:{'content-type':'application/json'},signal,
    body:JSON.stringify({locations:points.map(({lat,lng}) => ({lat,lon:lng})),costing:'auto',units:'kilometers'})})
  if (!response.ok) throw new Error('Valhalla request failed')
  const {trip}=await response.json()
  if (!trip?.legs) return []
  const legs=trip.legs.map(leg => ({...leg,geometry:decodeShape(leg.shape)}))
  return [{kind:'router',label:'Valhalla road route',distance:trip.summary.length,minutes:trip.summary.time/60,
    geometry:legs.flatMap(leg => leg.geometry),
    steps:legs.flatMap(leg => (leg.maneuvers||[]).map(step => ({text:step.instruction,distance:step.length,location:leg.geometry[step.begin_shape_index]})))}]
}
function decodeShape(encoded) {
  let index=0,lat=0,lng=0
  const points=[]
  while (index<encoded.length) {
    const read = () => {
      let value=0,bits=0,byte
      do {
        if (index>=encoded.length || bits>30) throw new Error('Invalid route geometry')
        byte=encoded.charCodeAt(index++)-63
        value|=(byte&31)<<bits
        bits+=5
      } while (byte>=32)
      return value&1?~(value>>1):value>>1
    }
    lat+=read()
    lng+=read()
    points.push([lat/1e6,lng/1e6])
  }
  return points
}
