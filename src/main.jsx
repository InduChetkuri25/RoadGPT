import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, Bell, Bookmark, CarFront, Check, ChevronDown,
  ChevronRight, CircleHelp, ClipboardList, Clock3, Compass, Ellipsis, Fuel, House, Layers3, Map,
  Menu, Milestone, Navigation, Plus, Route, Settings, Shield, TriangleAlert, Users, Wallet, Wifi, WifiOff, X
} from 'lucide-react'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './style.css'
import RouteMap from './Map'
import { api, useWorkspace } from './store'
import { getPublicRoadRoutes, resolvePlace } from './online-travel'
import TravelAssistant from './TravelAssistant'
import RouteTraffic, { ProtocolList, TrafficBanner, useRouteTraffic } from './RouteTraffic'
import { protocolsForIncident } from './road-protocols'
import { cities, demoRoute, duration, kmBetween, point, regionalRoute, routeProgress, sampleAlerts, uid } from './domain'
import { Accounts, Assistance, Checklists, Expenses, FuelCalculator, Garage, GroupTrips, Reports, SettingsPage, Subscription, TripLibrary } from './pages'

const localOnly=import.meta.env.MODE==='pages'
const defaultDraft={origin:'Mumbai',destination:'Pune',stops:['Lonavala'],date:'',title:'Western Ghats Weekend',passengers:2,budget:'',status:'DRAFT',vehicle:'',notes:''}
const menus=[
  ['Dashboard',House,'home'], ['Trip planner',Route,'planner'], ['Route explorer',Map,'explorer'], ['Saved trips',Bookmark,'trips'],
  ['Vehicle garage',CarFront,'garage'], ['Expense manager',Wallet,'expenses'], ['Travel checklist',ClipboardList,'checklist'],
  ['Group trips',Users,'groups'], ['Offline maps',ArrowDownToLine,'offline'], ['Road assistance',Shield,'assistance'],
  ['Fuel calculator',Fuel,'fuel'], ['Travel assistant',CircleHelp,'assistant'], ['Live route alerts',TriangleAlert,'traffic'], ['Travel reports',Milestone,'reports'],
  ['Subscriptions',Layers3,'subscription'], ['Settings',Settings,'settings']
]
const navLookup=Object.fromEntries(menus.map(([label,,id]) => [id,label]))
const getPage=() => {
  const page=location.hash.slice(1).split('?')[0] || 'home'
  return localOnly && ['groups','subscription','admin'].includes(page)?'home':page
}
const sampleTrip={...defaultDraft,route:demoRoute,sample:true}

function readAccount() {
  if (localOnly) return null
  try {return JSON.parse(localStorage.getItem('roadgpt-account'))} catch {return null}
}
const readBrowser = (key,fallback) => {try {return localStorage.getItem(key) || fallback} catch {return fallback}}
function writeBrowser(key,value) {try {if (value===null) localStorage.removeItem(key); else localStorage.setItem(key,value)} catch { /* Workspace storage failure is reported by the store. */ }}

export function PageHeading({eyebrow,title,description,children}) {
  return <div className="page-heading"><div>{eyebrow&&<div className="eyebrow"><span/>{eyebrow}</div>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{children&&<div className="heading-actions">{children}</div>}</div>
}

function App() {
  const [page,setPage]=useState(getPage)
  const [account,setAccount]=useState(readAccount)
  const [online,setOnline]=useState(navigator.onLine)
  const [offlineReady,setOfflineReady]=useState(false)
  const [theme,setTheme]=useState(() => readBrowser('roadgpt-theme','light'))
  const [installEvent,setInstallEvent]=useState(null)
  const [draft,setDraft]=useState(defaultDraft)
  const [route,setRoute]=useState(demoRoute)
  const [alternatives,setAlternatives]=useState([])
  const [routeLoading,setRouteLoading]=useState(false)
  const [routeNote,setRouteNote]=useState('')
  const [publishedAdvisories,setPublishedAdvisories]=useState(() => {
    try { return JSON.parse(readBrowser('roadgpt-advisories','[]')) } catch { return [] }
  })
  const [showTiles,setShowTiles]=useState(false)
  const [notice,setNotice]=useState('')
  const [dialog,setDialog]=useState(null)
  const [menuOpen,setMenuOpen]=useState(false)
  const [selectedAlert,setSelectedAlert]=useState(null)
  const [location,setLocation]=useState(null)
  const [navigationOn,setNavigationOn]=useState(false)
  const [voice,setVoice]=useState(false)
  const [geoError,setGeoError]=useState('')
  const [gpxError,setGpxError]=useState('')
  const [accountOpen,setAccountOpen]=useState(false)
  const planned=useRef(true)
  const draftRevision=useRef(0)
  const priorAccount=useRef(account?.id)
  const store=useWorkspace(account,online)

  const waypointNames=useMemo(() => [draft.origin,...draft.stops.filter(Boolean),draft.destination],[draft.origin,draft.stops,draft.destination])
  const points=useMemo(() => waypointNames.map(point),[waypointNames])
  const mapPoints=planned.current && route.points ? route.points : points
  const traffic=useRouteTraffic(planned.current&&!routeLoading?route:null,online)
  useEffect(()=>{
    if (selectedAlert?.id.startsWith('traffic:')&&!traffic.incidents.some(report=>report.id===selectedAlert.id)) setSelectedAlert(null)
  },[traffic.incidents,selectedAlert])
  const workspaceHazards=store.list('hazards')
  const showDemoAlerts=route.kind==='demo'
  const nearbyAdvisories=useMemo(() => publishedAdvisories.filter(alert => Date.parse(alert.expiresAt)>Date.now() && route.geometry.some(([lat,lng]) => Math.abs(lat-alert.lat)<0.1 && Math.abs(lng-alert.lng)<0.1)),[publishedAdvisories,route])
  const alerts=useMemo(() => [
    ...traffic.incidents,
    ...nearbyAdvisories.map(item => ({...item,source:online?item.source:item.source+' · offline copy'})),
    ...workspaceHazards,...(showDemoAlerts?sampleAlerts:[])
  ].sort((left,right) => Number(right.severity==='Red alert')-Number(left.severity==='Red alert')),
  [nearbyAdvisories,online,showDemoAlerts,JSON.stringify(workspaceHazards),JSON.stringify(traffic.incidents)])
  const trips=store.list('trips')
  const plan=store.list('subscription').find(item => item.id==='current')?.plan || 'Free'
  const notify=(value) => setNotice(value)
  const navigate=(next) => {locationHash(next);setPage(next);setMenuOpen(false);window.scrollTo(0,0)}
  function openTrip(trip,next='planner') {
    draftRevision.current+=1
    setDraft({...defaultDraft,...trip,stops:trip.stops || []})
    setRoute(trip.route || demoRoute)
    setAlternatives([])
    setRouteNote('')
    planned.current=!!trip.route
    navigate(next)
  }

  useEffect(() => {
    const change=() => {setPage(getPage());setMenuOpen(false)}
    const connection=() => setOnline(navigator.onLine)
    const install=event => {event.preventDefault();setInstallEvent(event)}
    window.addEventListener('hashchange',change)
    window.addEventListener('online',connection)
    window.addEventListener('offline',connection)
    window.addEventListener('beforeinstallprompt',install)
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js').then(() => navigator.serviceWorker.ready).then(() => setOfflineReady(true)).catch(() => {})
    }
    return () => {
      window.removeEventListener('hashchange',change)
      window.removeEventListener('online',connection)
      window.removeEventListener('offline',connection)
      window.removeEventListener('beforeinstallprompt',install)
    }
  },[])
  useEffect(() => {
    if (localOnly) return
    api('/auth/me').then(({user}) => setAccount(user)).catch(() => {})
  },[])
  useEffect(() => {
    if (!online) {setShowTiles(false);return}
    if (localOnly) return
    let active=true
    api('/advisories').then(({advisories}) => {
      if (!active) return
      setPublishedAdvisories(advisories)
      writeBrowser('roadgpt-advisories',JSON.stringify(advisories))
    }).catch(() => {})
    return () => {active=false}
  },[online])
  useEffect(() => {document.documentElement.dataset.theme=theme;writeBrowser('roadgpt-theme',theme)},[theme])
  useEffect(() => {
    if (!localOnly) writeBrowser('roadgpt-account',account?JSON.stringify(account):null)
    if (priorAccount.current && priorAccount.current!==account?.id) {
      draftRevision.current+=1
      setDraft(defaultDraft)
      setRoute(demoRoute)
      setAlternatives([])
      setRouteNote('')
      setLocation(null)
      setSelectedAlert(null)
      planned.current=true
    }
    priorAccount.current=account?.id
  },[account])
  useEffect(() => {
    if (!notice) return
    const timer=setTimeout(() => setNotice(''),4600)
    return () => clearTimeout(timer)
  },[notice])
  useEffect(() => {
    if (page!=='navigation') {setNavigationOn(false);setVoice(false);setLocation(null)}
  },[page])
  useEffect(() => {
    if (!navigationOn || !navigator.geolocation) return
    const id=navigator.geolocation.watchPosition(({coords}) => {
      setLocation({lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy})
      setGeoError('')
    },error => {setGeoError(error.message);setNavigationOn(false)},{enableHighAccuracy:true,maximumAge:5000,timeout:15000})
    return () => navigator.geolocation.clearWatch(id)
  },[navigationOn])

  const progress=useMemo(() => routeProgress(route,location),[location,route])
  const spoken=useRef('')
  const nextInstruction=progress?.next?.text
  useEffect(() => {
    if (!voice||!nextInstruction||!('speechSynthesis' in window)||spoken.current===nextInstruction) return
    spoken.current=nextInstruction
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(nextInstruction))
  },[voice,nextInstruction])

  function changeDraft(values) {
    if ('origin' in values||'destination' in values||'stops' in values) {
      planned.current=false
      draftRevision.current+=1
    }
    setDraft(previous => ({...previous,...values}))
  }
  async function calculate(customPoints) {
    if (routeLoading) return null
    const names=customPoints?.map(place => typeof place==='string'?place:place?.name) || waypointNames
    if (names.length<2 || names.length>20 || names.some(name => !name?.trim()) || names[0].trim().toLowerCase()===names.at(-1).trim().toLowerCase()) {
      setRouteNote('Choose different start and end points, with up to 18 stops.')
      return null
    }
    setRouteLoading(true)
    setRouteNote('')
    const revision=draftRevision.current
    const signal=AbortSignal.timeout(55000)
    try {
      const known=customPoints?.map(place => typeof place==='string'?point(place):place) || points
      const resolved=await Promise.all(known.map((place,index) => {
        if (place) return place
        if (!online) throw new Error('Offline, choose a bundled city or enter latitude, longitude for each point.')
        return resolvePlace(names[index],{signal})
      }))
      let result=regionalRoute(resolved),options=[]
      if (online) {
        try {
          const configured=localOnly?[]:(await api('/route',{method:'POST',body:{points:resolved},signal:AbortSignal.timeout(8500)})).routes
          const routes=configured?.length?configured:await getPublicRoadRoutes(resolved,{signal})
          result=routes[0]
          options=routes.slice(1)
        } catch {
          if (revision===draftRevision.current) setRouteNote('Online routing is unavailable. Showing a labelled demo or estimate.')
        }
      }
      if (revision!==draftRevision.current) return null
      const routeResult={...result,points:resolved}
      setRoute(routeResult)
      setAlternatives(options.map(option => ({...option,points:resolved})))
      planned.current=true
      return routeResult
    } catch (error) {
      if (revision===draftRevision.current) setRouteNote(error.message || 'Unable to find this route.')
      return null
    } finally {
      setRouteLoading(false)
    }
  }
  function planFromChat({origin,destination}) {
    openTrip({origin,destination,stops:[],title:origin+' to '+destination},'planner')
    calculate([origin,destination])
  }
  async function saveTrip() {
    if (!store.ready) return
    const freeLimit=!localOnly && plan==='Free' && !draft.id && trips.length>=5
    if (freeLimit) {notify('The Free plan includes 5 saved trips.');navigate('subscription');return}
    const selected=planned.current?route:await calculate()
    if (!selected) return
    const id=draft.id || uid()
    const trip={...draft,id,route:selected,sample:false,title:draft.title || `${draft.origin} to ${draft.destination}`,status:draft.status==='DRAFT'?'PLANNED':draft.status}
    store.save('trips',trip)
    setDraft(trip)
    notify('Trip saved')
  }
  async function install() {
    if (installEvent) {
      await installEvent.prompt()
      setInstallEvent(null)
    } else setDialog('install')
  }
  async function importGPX(file) {
    if (!file) return
    setGpxError('')
    try {
      if (file.size>2000000) throw new Error('Choose a GPX file under 2 MB.')
      const xml=new DOMParser().parseFromString(await file.text(),'application/xml')
      if (xml.querySelector('parsererror')) throw new Error('This GPX file could not be read.')
      const track=[...xml.querySelectorAll('trkpt,rtept')].map(node => [Number(node.getAttribute('lat') ?? NaN),Number(node.getAttribute('lon') ?? NaN)])
      if (track.length<2 || track.some(([lat,lng]) => !Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)) throw new Error('The file must contain a valid track or route.')
      const distance=track.reduce((total,[lat,lng],i) => i?total+kmBetween({lat,lng},{lat:track[i-1][0],lng:track[i-1][1]}):total,0)
      const title=xml.querySelector('trk > name,rte > name')?.textContent?.trim().slice(0,120)||file.name.replace(/\.gpx$/i,'')
      openTrip({title,origin:track[0].join(', '),destination:track.at(-1).join(', '),stops:[],route:{kind:'import',label:title,geometry:track,distance,minutes:null,steps:[]}},'explorer')
      notify('GPX track imported')
    } catch (error) {setGpxError(error.message)}
  }
  function exportRoute(format) {
    const geometry=route.geometry || []
    if (format==='geojson') {
      downloadFile('roadgpt-route.geojson',JSON.stringify({type:'Feature',properties:{source:route.kind},geometry:{type:'LineString',coordinates:geometry.map(([lat,lng]) => [lng,lat])}},null,2),'application/geo+json')
    } else {
      downloadFile('roadgpt-route.gpx',`<?xml version="1.0"?><gpx version="1.1" creator="RoadGPT" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>RoadGPT ${route.kind} track</name><trkseg>${geometry.map(([lat,lng]) => `<trkpt lat="${lat}" lon="${lng}"/>`).join('')}</trkseg></trk></gpx>`,'application/gpx+xml')
    }
  }

  const map=<RouteMap route={route} points={mapPoints} alerts={alerts} location={location} showTiles={showTiles} onAlert={setSelectedAlert}
    onLayers={() => online?setShowTiles(value => !value):notify('OpenStreetMap requires a connection. The offline map is active.')}/>
  const shared={store,account,online,plan,navigate,notify,setAccount,localOnly}
  const dashboardTrips=trips.length?trips:[sampleTrip]
  const heading=page==='home'?'Dashboard':navLookup[page]||({navigation:'Navigation',itinerary:'Itinerary',admin:'Administration'}[page]||'Workspace')
  const localStatus=online?'Online':'Offline'
  const initial=account?.name?.[0]?.toUpperCase() || 'G'

  return <div className="app-shell">
    {menuOpen&&<button className="sidebar-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)}/>}
    <aside className={`sidebar ${menuOpen?'sidebar-open':''}`}>
      <a className="brand" href="#home" onClick={event => {event.preventDefault();navigate('home')}}><span className="brand-mark"><Compass size={25}/></span><span>Road<span>GPT</span><small>TRAVEL WORKSPACE</small></span></a>
      <nav aria-label="Main navigation">
        {[['WORKSPACE',menus.slice(0,4)],['TRAVEL TOOLS',[...menus.slice(4,10),...menus.filter(item => ['assistant','traffic'].includes(item[2]))]],['PREFERENCES',[menus.at(-1)]]].map(([section,items]) => <div className="nav-section" key={section}><div className="nav-caption">{section}</div>
          {items.filter(([, ,id]) => !localOnly || id!=='groups').map(([label,Icon,id]) => <a key={id} href={'#'+id} aria-current={page===id?'page':undefined} className={page===id?'active':''} onClick={event => {event.preventDefault();navigate(id)}}><Icon size={18}/><span>{label}</span>{page===id&&<i/>}</a>)}
        </div>)}
      </nav>
      <div className="sidebar-footer">
        <div className="sidebar-status"><div className="sidebar-wifi">{online?<Wifi size={16}/>:<WifiOff size={16}/>}</div><div><strong>{offlineReady?'Offline-ready':'Offline workspace'}</strong><small>{offlineReady?'Map and tools available':'Install for offline access'}</small></div></div>
        <button className="install-link" onClick={install}><ArrowDownToLine size={16}/> Install RoadGPT <ChevronRight size={14}/></button>
      </div>
    </aside>
    <div className="content-shell">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setMenuOpen(true)}><Menu size={21}/></button><span>Workspace</span><ChevronRight size={14}/><strong>{heading}</strong></div>
        <div className="top-actions"><span className="online-pill"><i/>{localStatus}</span><button className="icon-button notification" aria-label="Road notifications" onClick={() => setDialog('alerts')}><Bell size={19}/>{alerts.length>0&&<i/>}</button><span className="top-divider"/>
          {localOnly?<span className="soft-tag">On this device</span>:<div className="account-area"><button className="account-trigger" aria-expanded={accountOpen} onClick={() => setAccountOpen(open => !open)}><span className="avatar">{initial}</span><span>{account?.name||'Guest'}</span><ChevronDown size={15}/></button>
            {accountOpen&&<div className="account-popover"><button onClick={() => {setAccountOpen(false);account?navigate('settings'):setDialog('account')}}>{account?'Account settings':'Sign in or create account'}</button>{account&&<button onClick={async () => {try {await api('/auth/logout',{method:'POST'});setAccount(null);setAccountOpen(false)} catch (error) {notify(error.message)}}}>Sign out</button>}</div>}
          </div>}
        </div>
      </header>
      <main className="main-content">
        {store.error&&<div className="inline-alert" role="status">{store.error}</div>}
        {Object.keys(store.conflicts).length>0&&<div className="inline-alert">{Object.keys(store.conflicts).map(key => <div key={key}>A synced record changed on another device. <button onClick={() => store.resolveConflict(key,true)}>Keep this device</button> <button onClick={() => store.resolveConflict(key,false)}>Use synced copy</button></div>)}</div>}
        {page!=='traffic'&&<TrafficBanner traffic={traffic} onOpen={()=>navigate('traffic')}/>}
        {page==='home'&&<>
          <PageHeading eyebrow="ROAD TRAVEL WORKSPACE" title="The road is yours." description={localOnly?"Plan road trips online, use offline maps, and save trips on this device.":"Plan your route, stay ahead of road alerts, and keep every trip organized."}>
            <button className="button primary" onClick={() => openTrip({...defaultDraft,title:'',route:demoRoute},'planner')}><Plus size={19}/> Plan a trip</button>
          </PageHeading>
          <section className="route-card" aria-label="Route overview">
            <div className="route-card-header"><div className="section-title"><span className="section-icon"><Map size={20}/></span><div><h2>Route overview</h2><p>Explore your route and road advisories.</p></div></div><button className="button subtle" onClick={() => navigate('explorer')}>Open route explorer <ArrowUpRight size={16}/></button></div>
            <div className="route-body">{map}<div className="route-sidebar"><div className="route-sidebar-label"><span>FEATURED ROUTE</span><span className="soft-tag">{route.kind==='demo'?'Demo':route.kind==='router'?'Routed':route.kind==='import'?'GPX':'Estimate'}</span></div>
              <div className="route-timeline"><div><i/><span><small>DEPARTURE</small><strong>{draft.origin||'Origin'}</strong></span></div><div><i/><span><small>DESTINATION</small><strong>{draft.destination||'Destination'}</strong></span></div></div>
              <p className="route-via">{route.label}</p>
              <div className="route-stats"><div><Route size={16}/><strong>{Math.round(route.distance)} km</strong><small>Distance</small></div><div><Clock3 size={16}/><strong>{duration(route.minutes)}</strong><small>Est. drive time</small></div></div>
              <button className="button route-button" onClick={() => navigate('navigation')}><Navigation size={16}/> View route details <ArrowRight size={16}/></button>
            </div></div>
          </section>
          <div className="dashboard-grid">
            <section className="panel recent-panel"><div className="panel-heading"><div className="section-title"><span className="section-icon"><Bookmark size={19}/></span><div><h2>Saved trips</h2><p>Pick up where you left off.</p></div></div><button className="text-button" onClick={() => navigate('trips')}>View all <ArrowRight size={15}/></button></div>
              {dashboardTrips.slice(0,2).map(trip => <button key={trip.id||'demo'} className="trip-preview" onClick={() => openTrip(trip)}><img src={import.meta.env.BASE_URL+"assets/ghats.webp"} alt="Winding mountain road in the Western Ghats"/><span className="trip-preview-text"><strong>{trip.title||'Untitled trip'}</strong><small>{trip.origin} <ArrowRight size={12}/> {trip.destination}</small><span className="trip-pill">{trip.sample?'Sample trip':trip.status.replaceAll('_',' ').toLowerCase()}</span></span><ChevronRight size={18}/></button>)}
            </section>
            <section className="panel alert-panel"><div className="panel-heading"><div className="section-title"><span className="section-icon warn-icon"><TriangleAlert size={19}/></span><div><h2>Road alerts</h2><p>{traffic.incidents.length?'Live provider reports near your route.':nearbyAdvisories.length?'Published notices and saved reports.':route.kind==='demo'?'Sample advisories along this route.':'Reports saved to this workspace.'}</p></div></div><button className="text-button" onClick={() => navigate('traffic')}>Live alerts <ArrowRight size={15}/></button></div>
              {!!alerts.length?alerts.slice(0,2).map(alert => <button className="alert-preview" key={alert.id} onClick={() => setSelectedAlert(alert)}><span className={`alert-symbol ${alert.severity==='Red alert'?'red':''}`}><TriangleAlert size={15}/></span><span><strong>{alert.name}</strong><small>{alert.type} · {alert.source}</small></span><ChevronRight size={16}/></button>):<p className="empty-note">No reports saved.</p>}
            </section>
          </div>
          <section className="quick-tools"><h2>Trip tools</h2><div>{[[Fuel,'Fuel calculator','fuel'],[CarFront,'Vehicle garage','garage'],[Wallet,'Trip expenses','expenses'],[ClipboardList,'Travel checklist','checklist'],[CircleHelp,'Travel assistant','assistant']].map(([Icon,label,next]) => <button className="panel" key={next} onClick={() => navigate(next)}><Icon size={19}/>{label}<ChevronRight size={15}/></button>)}</div></section>
        </>}
        {['planner','itinerary','explorer','navigation'].includes(page)&&<>
          <PageHeading eyebrow={page==='navigation'?'ROUTE WORKSPACE':'TRIP WORKSPACE'} title={page==='planner'?'Plan a trip':page==='itinerary'?'Travel itinerary':page==='navigation'?'Route details':'Route explorer'}
            description={page==='navigation'?'Review your route and stop safely before interacting.':page==='explorer'?'Explore road routes, demo tracks, and straight-line estimates.':'Set your route, stops, and travel details.'}>
            <button className="button subtle" onClick={() => navigate(page==='planner'?'itinerary':'planner')}>{page==='planner'?'Itinerary':'Edit trip'} <ArrowRight size={16}/></button>
            <button className="button subtle" onClick={() => navigate('traffic')}><TriangleAlert size={16}/> Live alerts</button>
            <button className="button primary" disabled={!store.ready||routeLoading} onClick={saveTrip}><Bookmark size={17}/> Save trip</button>
          </PageHeading>
          <div className="work-grid">
            <section className="panel tool-panel">
              {page==='planner'&&<form className="stack" onSubmit={event => {event.preventDefault();calculate()}}>
                <h2>Trip details</h2><label>Trip name<input value={draft.title} placeholder="Weekend road trip" onChange={event => changeDraft({title:event.target.value})}/></label>
                <datalist id="cities">{cities.map(city => <option key={city.name} value={city.name}/>)}</datalist>
                <label>Origin<input list="cities" placeholder="City, address, or coordinates" required value={draft.origin} onChange={event => changeDraft({origin:event.target.value})}/></label>
                {draft.stops.map((stop,index) => <label key={index}>Stop {index+1}<div className="field-row"><input list="cities" aria-label={'Stop '+(index+1)} value={stop} onChange={event => changeDraft({stops:draft.stops.map((item,i) => i===index?event.target.value:item)})}/><button className="icon-button" aria-label={'Remove stop '+(index+1)} type="button" onClick={() => changeDraft({stops:draft.stops.filter((_,i)=>i!==index)})}><X size={18}/></button></div></label>)}
                <button className="text-button align-start" type="button" disabled={draft.stops.length>=18} onClick={() => changeDraft({stops:[...draft.stops,'']})}><Plus size={16}/> Add stop</button>
                <label>Destination<input list="cities" placeholder="City, address, or coordinates" required value={draft.destination} onChange={event => changeDraft({destination:event.target.value})}/></label>
                <p className="muted">Online address search uses <a href="https://nominatim.org/" target="_blank" rel="noreferrer">Nominatim</a> with <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap data</a>. Check the resolved stops before using the route.</p>
                {route.points?.some(place => place.resolvedName)&&planned.current&&<ul className="steps">{route.points.filter(place => place.resolvedName).map((place,index) => <li key={index}>{place.name} · {place.resolvedName}</li>)}</ul>}
                <div className="form-grid"><label>Travel date<input type="date" value={draft.date} onChange={event => changeDraft({date:event.target.value})}/></label><label>Passengers<input type="number" min="1" value={draft.passengers} onChange={event => changeDraft({passengers:event.target.value})}/></label></div>
                <div className="form-grid"><label>Budget (₹)<input type="number" min="0" value={draft.budget} onChange={event => changeDraft({budget:event.target.value})}/></label><label>Vehicle<select value={draft.vehicle} onChange={event => changeDraft({vehicle:event.target.value})}><option value="">Choose a vehicle</option>{store.list('vehicles').map(vehicle => <option key={vehicle.id} value={vehicle.id}>{vehicle.make} {vehicle.model}</option>)}</select></label></div>
                {routeNote&&<p className="inline-alert">{routeNote}</p>}
                <button className="button primary" disabled={routeLoading}><Route size={17}/> {routeLoading?'Calculating…':'Calculate route'}</button>
              </form>}
              {page==='itinerary'&&<div className="stack"><h2>{draft.title||'Daily itinerary'}</h2>{[draft.origin,...draft.stops,draft.destination].filter(Boolean).map((stop,index) => <div className="stack itinerary-row" key={index}><strong>Day {index+1} · {stop}</strong><label>Stop duration (minutes)<input type="number" min="0" value={draft.schedule?.[index]?.duration||''} onChange={e => changeDraft({schedule:{...draft.schedule,[index]:{...draft.schedule?.[index],duration:e.target.value}}})}/></label><label>Activities and accommodation<textarea value={draft.schedule?.[index]?.notes||''} onChange={e => changeDraft({schedule:{...draft.schedule,[index]:{...draft.schedule?.[index],notes:e.target.value}}})}/></label></div>)}<label>Passenger names or trip notes<textarea value={draft.notes} onChange={event => changeDraft({notes:event.target.value})}/></label></div>}
              {page==='explorer'&&<div className="stack"><h2>Route options</h2><RouteSummary route={route}/>{routeNote&&<p className="inline-alert">{routeNote}</p>}<button className="button primary" disabled={routeLoading} onClick={() => calculate()}><Route size={17}/> Recalculate route</button>
                {alternatives.map(option => <button className="button subtle" key={option.label} onClick={() => {setAlternatives(previous => previous.map(item => item===option?route:item));setRoute(option)}}>{option.label} · {Math.round(option.distance)} km</button>)}
                <label>Import GPX track<input type="file" accept=".gpx,application/gpx+xml" onChange={event => importGPX(event.target.files?.[0])}/></label>{gpxError&&<p className="inline-alert">{gpxError}</p>}
                <div className="button-row"><button className="button subtle" onClick={() => exportRoute('gpx')}>Export GPX</button><button className="button subtle" onClick={() => exportRoute('geojson')}>Export GeoJSON</button></div>
                <button className="button subtle" onClick={() => navigate('navigation')}><Navigation size={16}/> Navigation workspace</button></div>}
              {page==='navigation'&&<div className="stack"><h2>{draft.origin} to {draft.destination}</h2><RouteSummary route={route}/><button className="button primary" onClick={() => {if (!navigator.geolocation) setGeoError('This browser does not support geolocation.'); else {if (navigationOn) setLocation(null);setNavigationOn(!navigationOn)}}}><Navigation size={17}/>{navigationOn?'Stop location tracking':'Use my location'}</button>
                {geoError&&<p className="inline-alert">{geoError}</p>}{progress&&<div className="inline-alert">{progress.offRoute?'You may be off the displayed route.':`About ${progress.remaining.toFixed(1)} km remaining on this track.`}{progress.offRoute&&online&&<button onClick={() => calculate([{...location,name:'Current location'},...mapPoints.slice(-1)])}>Calculate from my position</button>}</div>}
                {route.steps?.length>0?<><button className="button subtle" onClick={() => {if (voice) window.speechSynthesis?.cancel(); else spoken.current='';setVoice(!voice)}}>{voice?'Mute voice':'Enable voice instructions'}</button><ol className="steps">{route.steps.slice(0,80).map((step,index) => <li key={index}>{step.text} · {step.distance.toFixed(1)} km</li>)}</ol></>:<p className="muted">Turn guidance requires a configured routing engine.</p>}</div>}
            </section>
            <section className="panel big-map">{map}</section>
          </div>
        </>}
        {page==='trips'&&<TripLibrary {...shared} trips={trips} openTrip={openTrip} sampleTrip={sampleTrip}/>}
        {page==='garage'&&<Garage {...shared}/>}
        {page==='expenses'&&<Expenses {...shared}/>}
        {page==='fuel'&&<FuelCalculator route={route}/>}
        {page==='checklist'&&<Checklists {...shared}/>}
        {page==='groups'&&<GroupTrips {...shared} signIn={() => setDialog('account')}/>}
        {page==='assistance'&&<Assistance {...shared} showAlerts={() => setDialog('alerts')}/>}
        {page==='assistant'&&<TravelAssistant {...shared} route={route} draft={draft} advisories={publishedAdvisories} onPlan={planFromChat} traffic={traffic}/>}
        {page==='traffic'&&<>
          <PageHeading eyebrow="ROUTE WORKSPACE" title="Traffic and closures" description={traffic.eligible?`${draft.origin} → ${draft.destination}`:'Choose a route to check for reported incidents near it.'}>
            <button className="button subtle" onClick={() => navigate('planner')}><Route size={17}/> Plan a route</button>
          </PageHeading>
          <div className="work-grid">
            <RouteTraffic traffic={traffic} route={route} onAlert={setSelectedAlert}/>
            <section className="panel big-map">{map}</section>
          </div>
        </>}
        {page==='reports'&&<Reports {...shared}/>}
        {page==='subscription'&&<Subscription {...shared}/>}
        {['settings','admin'].includes(page)&&<SettingsPage {...shared} theme={theme} setTheme={setTheme} install={install} admin={page==='admin'} signIn={() => setDialog('account')}/>}
        {page==='offline'&&<>
          <PageHeading eyebrow="OFFLINE WORKSPACE" title="Offline maps" description="Bring your saved trips and travel tools with you." ><button className="button primary" onClick={install}><ArrowDownToLine size={17}/> Install RoadGPT</button></PageHeading>
          <div className="work-grid"><section className="panel tool-panel stack"><h2>Western India map pack</h2><p className="muted">Bundled world outline, Western India detail, and the Mumbai–Pune demo track. Save configured road routes while connected to use their geometry offline.</p>
            <span className="soft-tag align-start">{offlineReady?'Available offline':'Preparing offline cache'}</span><p className="muted">OpenStreetMap tiles are available online when the provider can be reached.</p>
            <h2>{localOnly?'Local storage':'Workspace sync'}</h2><p className="muted">{localOnly?'Changes are saved in this browser.':account?`${store.pending} change(s) waiting to sync.`:'Changes are saved on this device. Sign in to sync account trips across devices.'}</p>{!localOnly&&<button className="button subtle" disabled={!account||!online} onClick={store.sync}>Sync now</button>}</section><div className="panel big-map">{map}</div></div>
        </>}
        <footer className="content-footer"><span>RoadGPT · Built by Chetkuri Indu</span>{localOnly&&<a className="text-button" href="../downloads/RoadGPT-Laptop.zip"><ArrowDownToLine size={13}/> Download for laptop</a>}<button onClick={() => navigate('assistance')}>Travel safety <ArrowUpRight size={13}/></button></footer>
      </main>
      <nav className="mobile-nav" aria-label="Mobile navigation">{[['Home',House,'home'],['Plan',Route,'planner'],['Trips',Bookmark,'trips'],['Offline',ArrowDownToLine,'offline'],['More',Ellipsis,'more']].map(([text,Icon,id]) => <button key={id} className={page===id?'active':''} onClick={() => id==='more'?setMenuOpen(!menuOpen):navigate(id)}><Icon size={19}/><span>{text}</span></button>)}</nav>
    </div>
    {notice&&<div className="toast" role="status"><Check size={18}/>{notice}<button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={16}/></button></div>}
    {dialog&&<Modal close={() => setDialog(null)} title={{account:'Your RoadGPT account',install:'Install RoadGPT',alerts:'Road alerts'}[dialog]}>
      {dialog==='account'&&<Accounts setAccount={setAccount} onComplete={() => setDialog(null)}/>}
      {dialog==='install'&&<div className="stack"><p>Open the browser menu and choose <b>Install app</b> or <b>Add to home screen</b>. On a laptop, supported browsers may also show an install icon in the address bar.</p><span className="soft-tag align-start">{offlineReady?'Offline cache ready':'Connect once to prepare the offline cache'}</span></div>}
      {dialog==='alerts'&&<div className="stack"><p className="muted">Check each report’s source and date. Follow posted signs and official road updates.</p>{alerts.map(alert => <button className="alert-preview" key={alert.id} onClick={() => {setDialog(null);setSelectedAlert(alert)}}><span className={`alert-symbol ${alert.severity==='Red alert'?'red':''}`}><TriangleAlert size={16}/></span><span><strong>{alert.name}</strong><small>{alert.type} · {alert.source}</small></span><ChevronRight size={16}/></button>)}<button className="button primary" onClick={() => {setDialog(null);navigate('assistance')}}><Plus size={17}/> Add a local road report</button></div>}
    </Modal>}
    {selectedAlert&&<Modal close={() => setSelectedAlert(null)} title={selectedAlert.name}><div className="stack"><span className={`soft-tag align-start ${selectedAlert.severity==='Red alert'?'danger-text':''}`}>{selectedAlert.severity} · {selectedAlert.type}</span><p>{selectedAlert.description}</p>{selectedAlert.id.startsWith('traffic:')&&<ProtocolList entries={protocolsForIncident(selectedAlert)}/>}<p className="muted">{selectedAlert.source}{selectedAlert.updatedAt?' · Published '+selectedAlert.updatedAt:selectedAlert.createdAt?' · Saved '+selectedAlert.createdAt.slice(0,10):''}</p>{selectedAlert.sourceUrl&&<a href={selectedAlert.sourceUrl} target="_blank" rel="noreferrer" className="text-button align-start">{selectedAlert.id.startsWith('traffic:')?'Traffic provider':'View issuing source'} <ArrowUpRight size={15}/></a>}</div></Modal>}
  </div>
}
function locationHash(page) {
  const hash='#'+page
  if (location.hash!==hash) history.pushState(null,'',hash)
}
function downloadFile(name,text,type) {
  const url=URL.createObjectURL(new Blob([text],{type}))
  const anchor=document.createElement('a')
  anchor.href=url
  anchor.download=name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}
function RouteSummary({route}) {
  return <div className="stack"><span className="soft-tag align-start">{({demo:'Demo route',estimate:'Straight-line estimate',router:'Road route',import:'Imported track'})[route.kind]}</span><p className="muted">{route.label}</p>{route.providerUrl&&<p className="muted">Routing by <a href={route.providerUrl} target="_blank" rel="noreferrer">{route.provider}</a> using <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>. Times are estimates.</p>}<div className="route-stats"><div><Route size={16}/><strong>{Math.round(route.distance)} km</strong><small>Distance</small></div><div><Clock3 size={16}/><strong>{duration(route.minutes)}</strong><small>Est. drive time</small></div></div></div>
}
function Modal({title,children,close}) {
  const ref=useRef()
  useEffect(() => {ref.current?.showModal()},[])
  return <dialog ref={ref} className="modal" onCancel={close} onClick={event => {if (event.target===event.currentTarget) close()}}><div className="modal-inner"><header><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={close}><X size={21}/></button></header>{children}</div></dialog>
}

createRoot(document.getElementById('root')).render(<App/>)
