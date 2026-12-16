import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Clock3, KeyRound, MapPinned, Radio, RefreshCw, TriangleAlert } from 'lucide-react'
import { getRouteTraffic,trafficMapPoints,trafficProvider } from './traffic-alerts'
import { protocolsForIncident } from './road-protocols'

const freshness=5*60000
const polling=3*60000

export function useRouteTraffic(route,online) {
  const [key,setKey]=useState('')
  const [automatic,setAutomatic]=useState(false)
  const [run,setRun]=useState(0)
  const [snapshot,setSnapshot]=useState(null)
  const [clock,setClock]=useState(Date.now)
  const eligible=route && ['router','import'].includes(route.kind)?route:null
  useEffect(() => {
    if (!eligible||!key||!online) return
    const job=new AbortController()
    setSnapshot({status:'checking',route:eligible})
    getRouteTraffic(eligible,key,{signal:job.signal}).then(result=>{
      if (!job.signal.aborted) {
        setClock(Date.now())
        setSnapshot({status:'checked',route:eligible,...result})
      }
    }).catch(error=>{
      if (!job.signal.aborted) setSnapshot({status:'error',route:eligible,error:error.message})
    })
    return () => job.abort()
  },[eligible,key,online,run])
  useEffect(() => {
    if (!key||!eligible) return
    const update=()=>setClock(Date.now())
    const timer=window.setInterval(update,20000)
    document.addEventListener('visibilitychange',update)
    return () => {window.clearInterval(timer);document.removeEventListener('visibilitychange',update)}
  },[key,eligible])
  useEffect(() => {
    if (!online||!automatic||!key||!eligible) return
    const timer=window.setInterval(()=>{if (!document.hidden) setRun(value=>value+1)},polling)
    return () => window.clearInterval(timer)
  },[online,automatic,key,eligible])

  function connect(value) {
    if (!/^[A-Za-z0-9_-]{8,150}$/.test(value.trim())) return false
    setSnapshot(null)
    setKey(value.trim())
    setRun(value=>value+1)
    return true
  }
  function disconnect() {
    setKey('')
    setAutomatic(false)
    setSnapshot(null)
  }

  const result=snapshot?.route===eligible?snapshot:null
  const status=!key?'unconfigured':!eligible?'needs-route':!online?'offline':result?.status==='checked'&&clock-result.checkedAt>freshness?'stale':result?.status||'checking'
  return {
    configured:!!key,online,eligible:!!eligible,status,checkedAt:result?.checkedAt,error:result?.error,
    incidents:status==='checked'?result.incidents.filter(incident=>!incident.expiresAt||Date.parse(incident.expiresAt)>clock):[],
    partial:result?.partial,covered:result?.covered,total:result?.total,
    automatic,setAutomatic,connect,disconnect,refresh:()=>setRun(value=>value+1)
  }
}

export function ProtocolList({entries}) {
  if (!entries.length) return null
  return <ul className="traffic-protocols">{entries.map(entry=><li key={entry.label+entry.text}>
    <a className="text-button" href={entry.url} target="_blank" rel="noreferrer">{entry.label} <ArrowUpRight size={13}/></a><p>{entry.text}</p>
  </li>)}</ul>
}

export function TrafficBanner({traffic,onOpen}) {
  if (!traffic.eligible||!traffic.configured) return null
  const {status,partial,incidents}=traffic
  const closures=incidents.filter(item=>item.type==='Road closure').length
  const accidents=incidents.length-closures
  const reports=[closures&&closures+' road closure'+(closures===1?'':'s'),accidents&&accidents+' accident'+(accidents===1?'':'s')].filter(Boolean).join(' and ')
  const messages={
    offline:'Offline. Live traffic alerts are unavailable.',
    stale:'Traffic check expired. Refresh for current reports.',
    error:'Could not check for accidents or closures.',
    checking:'Checking your route for accidents and closures…',
    checked:(partial?'Only part of your route was checked. ':'')+(reports?'TomTom reports '+reports+' near your route.':'No accidents or closures reported on the checked sections.')
  }
  return <div className={incidents.length||partial||['stale','error','offline'].includes(status)?'inline-alert traffic-banner':'muted traffic-banner'} role={incidents.length?'alert':'status'}>
    {incidents.length>0&&<TriangleAlert size={18}/>}<span>{messages[status]}</span>
    <button onClick={onOpen}>Traffic details</button>
  </div>
}

function TrafficMap({geometry}) {
  const [open,setOpen]=useState(false)
  const [section,setSection]=useState(0)
  const points=useMemo(()=>trafficMapPoints(geometry),[geometry])
  if (!points.length) return null
  const {lat,lon}=points[section]||points[0]
  return <div className="stack traffic-inspection">
    <h3>Check traffic without a key</h3>
    <p className="muted">View Waze community reports around a point on your route. Opening the map shares that point with Waze. Coverage varies and this map does not trigger automatic warnings.</p>
    <label>Route location<select value={section} onChange={event=>setSection(Number(event.target.value))}>
      {points.map(({label},index)=><option value={index} key={index}>{label}</option>)}
    </select></label>
    <button className="button subtle align-start" onClick={()=>setOpen(value=>!value)} aria-expanded={open}><MapPinned size={16}/>{open?'Close Waze map':'Show Waze Live Map'}</button>
    {open&&<>
      <iframe title="Waze Live Map" src={'https://embed.waze.com/iframe?zoom=12&lat='+lat+'&lon='+lon+'&ct=livemap&pin=1'} referrerPolicy="no-referrer" allowFullScreen/>
      <a className="text-button align-start" href={'https://www.waze.com/live-map?latlng='+lat+'%2C'+lon+'&zoom=12'} target="_blank" rel="noreferrer">Open map on Waze <ArrowUpRight size={14}/></a>
    </>}
  </div>
}

export default function RouteTraffic({traffic,onAlert,route}) {
  const [key,setKey]=useState('')
  const [invalid,setInvalid]=useState(false)
  const status=traffic.status
  const messages={
    'needs-route':'Calculate a road route or open a recorded GPX track to check its corridor.',
    'checking':'Checking for accidents and closures near your selected route…',
    'offline':'Connect to the internet to check for current provider reports.',
    'stale':'The last check is over five minutes old. Refresh to see current results.'
  }
  return <section className="panel tool-panel stack route-traffic" aria-label="Live route alerts">
    <h2><Radio size={19}/> Live route alerts</h2>
    {!traffic.eligible&&!traffic.configured&&<p className="inline-alert">Calculate a road route or open a GPX track first. You can then view traffic on Waze without a key, or enable automatic checks with TomTom.</p>}
    {traffic.eligible&&traffic.online&&!traffic.configured&&<TrafficMap geometry={route.geometry}/>}
    {!traffic.configured&&<form className="stack" onSubmit={event=>{
      event.preventDefault()
      if (!traffic.connect(key)) {setInvalid(true);return}
      setInvalid(false)
      setKey('')
    }}>
      <h3>Automatic route checks</h3>
      <p className="muted">Connect a TomTom browser API key to check accidents and road closures within 800 m of your route. Only TomTom receives the key and route search areas. The key stays in this tab until you reload or disconnect.</p>
      <label>TomTom API key<input type="password" value={key} onChange={event=>{setInvalid(false);setKey(event.target.value)}} autoComplete="off" maxLength={150} required spellCheck={false}/></label>
      {invalid&&<p className="inline-alert" role="alert">Enter a valid TomTom browser API key.</p>}
      <div className="button-row"><button className="button primary"><KeyRound size={16}/> Enable traffic alerts</button><a className="text-button" href={trafficProvider.keyUrl} target="_blank" rel="noreferrer">Get a TomTom key <ArrowUpRight size={14}/></a></div>
    </form>}
    {traffic.configured&&<>
      {messages[status]&&<p className="muted" role="status">{messages[status]}</p>}
      {status==='error'&&<p className="inline-alert" role="alert">{traffic.error}</p>}
      {status==='checked'&&<>
        <p className="muted traffic-timestamp" role="status"><Clock3 size={14}/> Checked {new Date(traffic.checkedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})} · {trafficProvider.name}</p>
        {traffic.partial&&<p className="inline-alert">Partial check. The provider replied for {traffic.covered} of {traffic.total} route sections.</p>}
        {!traffic.incidents.length&&<p className="muted">No accident or closure reports returned for the checked sections. Conditions can change.</p>}
        {traffic.incidents.map(incident=><article className="travel-message stack" key={incident.id}>
          <small className="muted">{incident.source}</small>
          <h3><TriangleAlert className="travel-inline-icon" size={16}/> {incident.name}</h3>
          <p>{incident.description}</p>
          {(incident.roads||incident.from||incident.to)&&<p className="muted">{[incident.roads,[incident.from,incident.to].filter(Boolean).join(' → ')].filter(Boolean).join(' · ')}</p>}
          {incident.delay!=null&&<p className="muted">Provider delay estimate: {incident.delay} min</p>}
          <ProtocolList entries={protocolsForIncident(incident)}/>
          {onAlert&&<button className="button subtle align-start" onClick={()=>onAlert(incident)}>View report</button>}
        </article>)}
      </>}
      <div className="button-row">
        <button className="button subtle" disabled={!traffic.online||!traffic.eligible||status==='checking'} onClick={traffic.refresh}><RefreshCw size={15}/> Check now</button>
        <button className="text-button" onClick={traffic.disconnect}>Disconnect key</button>
      </div>
      <label className="check-row"><input type="checkbox" checked={traffic.automatic} onChange={event=>traffic.setAutomatic(event.target.checked)}/> Refresh every 3 minutes while this tab is visible</label>
      {traffic.eligible&&traffic.online&&<TrafficMap geometry={route.geometry}/>}
    </>}
    <p className="muted">Reports may refer to a nearby or parallel road. Follow on-site signs and official diversions. <a className="text-button" href={trafficProvider.url} target="_blank" rel="noreferrer">Traffic source <ArrowUpRight size={14}/></a></p>
  </section>
}
