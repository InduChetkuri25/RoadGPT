import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Crosshair, Layers3, Minus, Plus } from 'lucide-react'
import { cities } from './domain'

const labels = cities.slice(0,16)
const terrain = [
  [[19.16,73.53],[19.12,73.69],[19.02,73.63],[18.99,73.49],[18.87,73.46],[18.79,73.54],[18.65,73.47],[18.61,73.36],[18.72,73.28],[18.83,73.30],[18.94,73.32]],
  [[18.73,73.16],[18.65,73.29],[18.48,73.48],[18.42,73.59],[18.36,73.47],[18.44,73.34],[18.48,73.12],[18.58,73.05]],
  [[19.30,73.10],[19.25,73.26],[19.17,73.24],[19.12,73.17],[19.15,73.06],[19.23,73.01]],
  [[19.33,73.51],[19.31,73.65],[19.24,73.78],[19.20,73.69],[19.24,73.54]],
  [[18.63,73.78],[18.62,73.90],[18.53,73.98],[18.37,73.93],[18.41,73.79],[18.51,73.70]]
]
const roads = [
  [0,3,4,10,5,2,8,7,1], [16,3,4,11,9], [11,12,13,1], [10,12,14], [16,15], [7,15], [1,17]
]
const lakes = [
  [[18.663,73.472],[18.642,73.509],[18.665,73.508],[18.691,73.537],[18.695,73.503],[18.674,73.523]],
  [[18.479,73.470],[18.500,73.496],[18.517,73.517],[18.528,73.542],[18.508,73.531],[18.484,73.510]],
  [[18.367,73.744],[18.402,73.765],[18.421,73.753],[18.414,73.776],[18.446,73.795],[18.427,73.808]]
]
const pointIcon = (cssClass, body) => L.divIcon({className:cssClass,html:body,iconSize:[20,20],iconAnchor:[10,10]})
const flag = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M4 22V3m0 1c6-4 10 4 16 0v11c-6 4-10-4-16 0"/></svg>'
const caution = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 8v5m0 3h.01M10.3 3.9 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>'
const createLabel = (value, style) => {
  const div = document.createElement('span')
  div.className = style
  div.textContent = value
  return div
}

export default function RouteMap({ route, points, alerts, location, showTiles, onLayers, onAlert }) {
  const ref = useRef(null)
  const map = useRef(null)
  const layers = useRef(null)
  const alertHandler = useRef(onAlert)
  alertHandler.current=onAlert

  useEffect(() => {
    const instance = L.map(ref.current,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,zoomAnimation:false,minZoom:2,zoomSnap:0.25,maxZoom:18})
    instance.setView([18.82,73.29],8.75)
    map.current=instance
    instance.createPane('globalBase').style.zIndex=204
    const background=instance.createPane('offlineBase')
    background.style.zIndex=205
    for (const [name,index] of [['topography',220],['roadNetwork',224],['placeLabels',430]]) {
      instance.createPane(name).style.zIndex=index
    }
    let active=true
    fetch(import.meta.env.BASE_URL+'assets/global-land.geojson').then(response => response.json()).then(data => {
      if (active) L.geoJSON(data,{pane:'globalBase',interactive:false,
        style:{color:'#afc5b1',weight:1,fillColor:'#edf0df',fillOpacity:1}}).addTo(instance)
    }).catch(() => {})
    fetch(import.meta.env.BASE_URL+'assets/western-india.geojson').then(response => {
      if (!response.ok) throw new Error('Map pack unavailable')
      return response.json()
    }).then(data => {
      if (!active) return
      L.geoJSON(data,{interactive:false,
        pane:'offlineBase',
        style:f => f.properties.kind === 'land' ?
          {color:'#afc5b1',weight:1,fillColor:'#edf0df',fillOpacity:1} :
          {pane:'roadNetwork',color:'#fffdf3',weight:1.5,opacity:0.92}
      }).addTo(instance)
    }).catch(() => {})
    terrain.forEach(shape => {
      L.polygon(shape,{pane:'topography',color:'#c5d8b7',weight:1,fillColor:'#c9dcbd',fillOpacity:.56,interactive:false}).addTo(instance)
      const center=L.latLngBounds(shape).getCenter()
      for (const scale of [.83,.68,.53]) {
        const detail=shape.map(([lat,lng]) => [center.lat+(lat-center.lat)*scale,center.lng+(lng-center.lng)*scale])
        L.polygon(detail,{pane:'topography',color:'#afcba7',opacity:.38,weight:.8,fillColor:'#bed6b4',fillOpacity:.18,interactive:false}).addTo(instance)
      }
    })
    lakes.forEach(shape => L.polygon(shape,{pane:'topography',color:'#c2d8ce',weight:1,fillColor:'#b4d2c9',fillOpacity:.75,interactive:false}).addTo(instance))
    for (const road of roads) {
      const shape=road.map(i => [cities[i].lat,cities[i].lng])
      L.polyline(shape,{pane:'roadNetwork',color:'#d4d2b8',weight:3,opacity:.7,interactive:false}).addTo(instance)
      L.polyline(shape,{pane:'roadNetwork',color:'#fcf6dd',weight:1.5,opacity:.95,interactive:false}).addTo(instance)
    }
    labels.filter((_,i) => i===3 || i===7 || i===9 || i===10 || i===11 || i===12 || i===13 || i===15).forEach(city => {
      L.marker([city.lat,city.lng],{pane:'placeLabels',interactive:false,icon:pointIcon('map-label',createLabel(city.name,'map-city'))}).addTo(instance)
    })
    L.marker([18.74,72.69],{pane:'placeLabels',interactive:false,icon:pointIcon('map-label',createLabel('Arabian Sea','map-sea'))}).addTo(instance)
    L.marker([18.93,73.49],{pane:'placeLabels',interactive:false,icon:pointIcon('map-label',createLabel('WESTERN GHATS','map-region'))}).addTo(instance)
    layers.current=L.layerGroup().addTo(instance)
    const observer=new ResizeObserver(() => {if (active) instance.invalidateSize({pan:false})})
    observer.observe(ref.current)
    return () => {active=false;observer.disconnect();instance.remove();map.current=null}
  },[])

  useEffect(() => {
    if (!showTiles || !map.current) return
    const instance=map.current
    const pane=instance.getPane('liveMap') || instance.createPane('liveMap')
    pane.style.zIndex=420
    const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{pane:'liveMap',maxZoom:18})
    layer.addTo(instance)
    return () => layer.remove()
  },[showTiles])

  useEffect(() => {
    if (!map.current) return
    const instance=map.current
    const layer=layers.current
    layer.clearLayers()
    if (route?.geometry.length) {
      L.polyline(route.geometry,{color:'#f9fbef',weight:10,opacity:.98,lineCap:'round'}).addTo(layer)
      L.polyline(route.geometry,{color:'#2c644f',weight:5,opacity:1,lineCap:'round',dashArray:route.kind==='estimate'?'8 8':null}).addTo(layer)
    }
    points.filter(Boolean).forEach((point,i,all) => {
      const end=i===all.length-1 && i>0
      const marker=L.marker([point.lat,point.lng],{title:point.name,alt:point.name,icon:pointIcon(end?'map-destination':i?'map-stop':'map-origin',end?flag:'')}).addTo(layer)
      marker.bindTooltip(createLabel(point.name,'route-place'),{permanent:true,direction:i===0?'top':'right',offset:i===0?[0,-12]:[11,0],className:'route-label'})
    })
    alerts.forEach(alert => {
      const marker=L.marker([alert.lat,alert.lng],{title:alert.name,alt:alert.name,icon:pointIcon('map-hazard '+(alert.severity==='Red alert'?'map-hazard-red':''),caution)}).addTo(layer)
      marker.on('click',() => alertHandler.current?.(alert))
    })
  },[route,points,alerts])

  useEffect(() => {
    if (route?.geometry.length) map.current?.fitBounds(route.geometry,{padding:[65,64],maxZoom:12,animate:false})
  },[route])

  useEffect(() => {
    if (!map.current || !location) return
    const marker=L.circleMarker([location.lat,location.lng],{radius:8,color:'white',weight:3,fillColor:'#2276cd',fillOpacity:1}).addTo(map.current).bindTooltip('Your location')
    return () => marker.remove()
  },[location])

  function recenter() {
    if (location) map.current?.setView([location.lat,location.lng],12)
    else if (route?.geometry.length) map.current?.fitBounds(route.geometry,{padding:[65,64],maxZoom:12,animate:false})
  }

  return <div className="map-wrap" aria-label="Interactive route map">
    <div className="map-canvas" ref={ref}/>
    <button className="map-layer" aria-pressed={showTiles} onClick={onLayers}><Layers3 size={15}/> {showTiles?'OpenStreetMap':'Offline base map'}</button>
    <div className="map-controls">
      <div><button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}><Plus size={17}/></button><button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}><Minus size={17}/></button></div>
      <div><button aria-label="Recenter map" onClick={recenter}><Crosshair size={16}/></button></div>
    </div>
    <div className="map-key"><span/><b>{route?.kind==='router'?'Road route':route?.kind==='estimate'?'Straight-line estimate':route?.kind==='import'?'Imported track':'Demo route'}</b></div>
    <small className="map-credit">{showTiles?<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>:'Natural Earth · Illustrative detail'}</small>
  </div>
}
