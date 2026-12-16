import { kmBetween, point } from './domain.js'

export const roadProvider = {
  name: 'FOSSGIS / OSRM',
  url: 'https://routing.openstreetmap.de/'
}

const places = new Map()
let roadRequest = Promise.resolve()
let placeRequest = Promise.resolve()

function abortableDelay(ms, signal) {
  signal?.throwIfAborted()
  if (!signal) return new Promise(resolve => setTimeout(resolve,ms))
  return new Promise((resolve,reject) => {
    const timer=setTimeout(() => {
      signal.removeEventListener('abort',abort)
      resolve()
    },ms)
    function abort() {clearTimeout(timer);reject(signal.reason)}
    signal.addEventListener('abort',abort,{once:true})
  })
}

// The public OSM services permit at most one request per second per client.
function enqueue(previous, task, signal) {
  const run=previous.then((last=0) => abortableDelay(Math.max(0,1100-(Date.now()-last)),signal))
  const result=run.then(() => task())
  return {result,tail:result.then(() => Date.now(),() => Date.now())}
}
function validPoint({lat,lng}={}) {
  return Number.isFinite(lat) && Math.abs(lat)<=90 && Number.isFinite(lng) && Math.abs(lng)<=180
}
async function json(url, signal, fetcher) {
  const timeout=AbortSignal.timeout(10000)
  const response=await fetcher(url,{signal:signal?AbortSignal.any([signal,timeout]):timeout})
  if (!response.ok) throw new Error(response.status===429?'The public service is busy. Try again shortly.':'The online service could not be reached.')
  return response.json()
}
function cachePlace(key, place) {
  if (places.size>=100) places.delete(places.keys().next().value)
  places.set(key,place)
  try {localStorage.setItem('roadgpt-geocode-cache',JSON.stringify([...places.entries()]))} catch { /* Memory cache stays available. */ }
}
function cachedPlace(key) {
  if (!places.size) {
    try {
      const saved=JSON.parse(localStorage.getItem('roadgpt-geocode-cache') || '[]')
      for (const [query,value] of saved.slice(-100)) if (validPoint(value)&&value.name) places.set(query,value)
    } catch { /* Local storage is optional. */ }
  }
  const match=places.get(key)
  return match && Date.now()-match.savedAt<30*86400000?match:null
}

export async function resolvePlace(value,{signal,fetcher=fetch}={}) {
  const input=String(value??'').trim().slice(0,220)
  const bundled=point(input)
  if (bundled) return bundled
  if (input.length<2) throw new Error('Enter a place name or latitude, longitude.')
  if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(input)) throw new Error('Latitude must be between −90 and 90, and longitude between −180 and 180.')
  const key=input.toLocaleLowerCase('en')
  const cached=cachedPlace(key)
  if (cached) return cached
  const task=enqueue(placeRequest,async () => {
    const repeated=cachedPlace(key)
    if (repeated) return repeated
    const url=new URL('search', 'https://nominatim.openstreetmap.org/')
    url.search=new URLSearchParams({q:input,format:'jsonv2',limit:'1','accept-language':'en'})
    const [result]=await json(url,signal,fetcher)
    const location={name:input,resolvedName:result?.display_name || input,lat:Number(result?.lat),lng:Number(result?.lon),savedAt:Date.now()}
    if (!validPoint(location)) throw new Error(`Could not find “${input}”. Try adding a state or country, or enter coordinates.`)
    cachePlace(key,location)
    return location
  },signal)
  placeRequest=task.tail
  return task.result
}

export function mapOSRMRoutes(data, points) {
  return (data?.routes??[]).flatMap((route,index) => {
    const geometry=(route.geometry?.coordinates??[]).map(([lng,lat]) => [lat,lng])
    if (geometry.length<2 || !geometry.every(([lat,lng])=>validPoint({lat,lng})) ||
      !Number.isFinite(route.distance) || route.distance<0 || !Number.isFinite(route.duration) || route.duration<0) return []
    const steps=(route.legs??[]).flatMap(leg => (leg.steps??[]).flatMap(step => {
      const [lng,lat]=step.maneuver?.location??[]
      const type=step.maneuver?.type
      if (!validPoint({lat,lng})|| typeof type!=='string') return []
      const label=type==='arrive'?'Arrive at the stop':type==='depart'?'Start driving':type.replace(/^./,letter=>letter.toUpperCase())
      return [{distance:Math.max(0,Number(step.distance)||0)/1000,location:[lat,lng],
        text:[label,step.maneuver.modifier,step.name&&'onto '+step.name].filter(Boolean).join(' ')}]
    }))
    return [{kind:'router',label:index?'Alternative road route '+index:'OpenStreetMap road route',
      provider:roadProvider.name,providerUrl:roadProvider.url,distance:route.distance/1000,minutes:route.duration/60,
      geometry,steps,points}]
  })
}

export async function getPublicRoadRoutes(points,{signal,fetcher=fetch}={}) {
  if (points.length<2||points.length>20||!points.every(validPoint)) throw new Error('Enter two or more valid route points.')
  const waypoints=points.map(({lat,lng}) => lng+','+lat).join(';')
  const url=new URL('routed-car/route/v1/driving/'+waypoints,roadProvider.url)
  url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'true',alternatives:'true'})
  const task=enqueue(roadRequest,()=>json(url,signal,fetcher),signal)
  roadRequest=task.tail
  const data=await task.result
  if (data?.code!=='Ok') throw new Error('The road service did not find a drivable route between these points.')
  const routes=mapOSRMRoutes(data,points)
  if (!routes.length) throw new Error('The road service did not return route geometry.')
  return routes
}

const roadIncidentTitle=/\b(?:road|traffic|bus|car|truck|motor(?:cycle|way)?|vehicle|van|coach|highway|expressway|pedestrian|lorry|tanker|minibus|jeep|tractor|freeway)\b.*\b(?:crash(?:es)?|accident(?:s)?|collision(?:s)?|pile[- ]?up(?:s)?|disaster|overturn(?:s|ed)?|rollover|fire)\b|\b(?:crash(?:es)?|accident(?:s)?|collision(?:s)?|pile[- ]?up(?:s)?|disaster|overturn(?:s|ed)?|rollover)\b.*\b(?:road|traffic|bus|car|truck|motor(?:cycle|way)?|vehicle|van|coach|highway|expressway|pedestrian|lorry|tanker|minibus|jeep|tractor|freeway)\b/i
const articleURL=title => 'https://en.wikipedia.org/wiki/'+encodeURIComponent(title.replaceAll(' ','_'))
const acceptableImage=url => {
  try {
    const parsed=new URL(url)
    return parsed.protocol==='https:' && parsed.hostname==='upload.wikimedia.org'?parsed.href:null
  } catch { return null }
}
export function incidentArticles(pages, area) {
  const place=area.name.split(',')[0].trim().toLowerCase()
  return pages.flatMap(page => {
    if (typeof page.title!=='string'||!roadIncidentTitle.test(page.title)||/^list of\b/i.test(page.title)) return []
    const description=typeof page.extract==='string'?page.extract.replace(/\s+/g,' ').trim():''
    const coordinate=page.coordinates?.[0]
    const position={lat:coordinate?.lat,lng:coordinate?.lon}
    const distance=validPoint(position)?kmBetween(area,position):null
    const matchesPlace=place.length>=3 && new RegExp('(?:^|[^\\p{L}\\p{N}])'+place.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:$|[^\\p{L}\\p{N}])','iu').test(page.title+' '+description)
    if ((distance===null&&!matchesPlace)||(distance!==null&&distance>25)) return []
    const image=acceptableImage(page.thumbnail?.source)
    return [{id:page.pageid,title:page.title,description:description.slice(0,440),distance,
      url:articleURL(page.title),image,imageCredit:image&&page.pageimage?articleURL('File:'+page.pageimage):null}]
  }).sort((a,b) => (a.distance??26)-(b.distance??26)).slice(0,6)
}

export async function findIncidentArticles(area,{signal,fetcher=fetch}={}) {
  const url=new URL('https://en.wikipedia.org/w/api.php')
  const place=area.name.replace(/[^\p{L}\p{N} .,'-]/gu,'').split(',')[0].trim().slice(0,64)
  const topic='(accident OR crash OR collision OR pileup)'
  const named=place&&!/^[-\d. ]+$/.test(place)?`"${place}" ${topic}`:''
  const nearby=`nearcoord:25km,${area.lat},${area.lng} ${topic}`
  url.search=new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',
    generator:'search',gsrnamespace:'0',gsrlimit:'20',gsrsearch:named?`(${nearby}) OR (${named})`:nearby,
    prop:'coordinates|extracts|pageimages',exintro:'1',explaintext:'1',exchars:'500',exlimit:'20',
    pithumbsize:'360',pilicense:'free'})
  const data=await json(url,signal,fetcher)
  if (data.error) throw new Error('The historical source could not complete this search.')
  return incidentArticles(data.query?.pages??[],area)
}
