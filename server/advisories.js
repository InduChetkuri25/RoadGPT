import { readFile } from 'node:fs/promises'
import { validCoordinates } from './routing.js'

export async function loadAdvisories(file=process.env.ROAD_ADVISORIES_FILE) {
  if (!file) return []
  const source=JSON.parse(await readFile(file,'utf8'))
  if (source.type!=='FeatureCollection' || !Array.isArray(source.features)) throw new Error('Road advisories must be a GeoJSON FeatureCollection')
  return source.features.slice(0,2000).flatMap((feature,index) => {
    if (feature.geometry?.type!=='Point') return []
    const [lng,lat]=feature.geometry.coordinates || []
    const {name,type,severity,description,source,sourceUrl,updatedAt,expiresAt}=feature.properties || {}
    const updated=Date.parse(updatedAt),expiry=Date.parse(expiresAt)
    if (!validCoordinates({lat,lng})||![name,type,description,source,sourceUrl].every(field => typeof field==='string' && field.trim())||
      !['Caution','Red alert'].includes(severity)||!Number.isFinite(updated)||!Number.isFinite(expiry)||updated>Date.now()||expiry<=Date.now()) return []
    let url
    try {url=new URL(sourceUrl)} catch {return []}
    if (url.protocol!=='https:'||url.username||url.password) return []
    return [{id:'published-'+index,lat,lng,name:name.slice(0,150),type:type.slice(0,120),severity,
      description:description.slice(0,1000),source:source.slice(0,150),sourceUrl:url.href,updatedAt:new Date(updated).toISOString().slice(0,10),expiresAt:new Date(expiry).toISOString()}]
  })
}
