import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Camera, ImagePlus, Mic, Search, Send, Sparkles, Square, Volume2, X } from 'lucide-react'
import { PageHeading } from './main'
import { cities, kmBetween, uid } from './domain'
import { findIncidentArticles, resolvePlace } from './online-travel'
import { describeTrip, localTravelReply } from './travel-advice'
import { ProtocolList } from './RouteTraffic'
import { protocolsForDescription } from './road-protocols'
import { api } from './store'

const systemPrompt='You are RoadGPT, a general travel preparation assistant. Respond concisely. If given a photo, describe what is visibly present and mention uncertainties. Do not identify people, infer precise locations, or claim an accident, current road status, or danger level based on a photo or description. Never invent accident history or sources. For immediate hazards, advise consulting local emergency services or official road information as appropriate.'
const textCapability={expectedInputs:[{type:'text',languages:['en']}],expectedOutputs:[{type:'text',languages:['en']}]}
const imageCapability={...textCapability,expectedInputs:[...textCapability.expectedInputs,{type:'image'}]}
const speechRecognition=() => window.SpeechRecognition || window.webkitSpeechRecognition
const replySpeech=entry => [entry.text,...(entry.warnings||[]).map(warning=>warning.text),...(entry.protocols||[]).map(reference=>reference.text)].join(' ')
const recentReports=(entries,location) => location?entries.filter(item=>Number.isFinite(item.lat)&&Number.isFinite(item.lng)&&kmBetween(location,item)<=25):[]

export default function TravelAssistant({store,online,localOnly,draft,route,advisories,onPlan,traffic,navigate}) {
  const [message,setMessage]=useState('')
  const [messages,setMessages]=useState([])
  const [place,setPlace]=useState('')
  const [history,setHistory]=useState(null)
  const [historyBusy,setHistoryBusy]=useState(false)
  const [historyError,setHistoryError]=useState('')
  const [pending,setPending]=useState(false)
  const [listening,setListening]=useState(false)
  const [speakReplies,setSpeakReplies]=useState(false)
  const [photo,setPhoto]=useState(null)
  const [notice,setNotice]=useState('')
  const [model,setModel]=useState(null)
  const [modelStatus,setModelStatus]=useState('')
  const [serverAI,setServerAI]=useState(false)
  const [serverSelected,setServerSelected]=useState(false)
  const recognition=useRef(null)
  const modelRef=useRef(null)
  const modelJob=useRef(null)
  const historyJob=useRef(null)
  const previews=useRef(new Set())
  const upload=useRef(null)
  const bottom=useRef(null)

  useEffect(() => {
    if (!localOnly && online) api('/health').then(result=>setServerAI(result.assistant)).catch(()=>setServerAI(false))
  },[localOnly,online])
  useEffect(() => {
    const urls=previews.current
    return () => {
      recognition.current?.abort()
      modelJob.current?.abort()
      historyJob.current?.abort()
      modelRef.current?.session.destroy()
      window.speechSynthesis?.cancel()
      urls.forEach(url=>URL.revokeObjectURL(url))
    }
  },[])
  useEffect(() => {
    if (messages.length && bottom.current) bottom.current.scrollTop=bottom.current.scrollHeight
  },[messages])

  function append(entry) {
    setMessages(previous => [...previous.slice(-19),entry])
  }
  useEffect(() => {
    const retained=new Set(messages.map(entry=>entry.photo?.url).filter(Boolean))
    if (photo) retained.add(photo.url)
    for (const url of previews.current) {
      if (retained.has(url)) continue
      URL.revokeObjectURL(url)
      previews.current.delete(url)
    }
  },[messages,photo])

  function say(text) {
    if (!window.speechSynthesis || !text) return
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
  }

  function startListening() {
    if (listening) {recognition.current?.stop();return}
    const Speech=speechRecognition()
    if (!Speech) return
    setNotice('')
    try {
      const mic=new Speech()
      recognition.current=mic
      mic.lang='en-IN'
      mic.interimResults=false
      mic.onresult=event => {
        const words=Array.from(event.results).map(result=>result[0].transcript).join(' ')
        setMessage(previous=>[previous.trim(),words.trim()].filter(Boolean).join(' ').slice(0,1200))
      }
      mic.onend=()=>setListening(false)
      mic.onerror=event => {
        setListening(false)
        setNotice(event.error==='not-allowed'?'Microphone access was denied. You can still type your message.':'Voice input is unavailable right now. Try typing instead.')
      }
      mic.start()
      setListening(true)
    } catch {setNotice('Voice input could not start. Try typing instead.')}
  }

  function attach(file) {
    if (!file) return
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8_000_000) {
      setNotice('Choose a JPEG, PNG, or WebP image under 8 MB.')
      return
    }
    const url=URL.createObjectURL(file)
    previews.current.add(url)
    setPhoto({file,url})
    setNotice('')
  }

  async function activateModel() {
    if (!window.LanguageModel || modelJob.current || model) return
    const job=new AbortController()
    modelJob.current=job
    setModelStatus('Checking this device…')
    try {
      const imageState=await window.LanguageModel.availability(imageCapability).catch(()=> 'unavailable')
      const images=imageState!=='unavailable'
      const capabilities=images?imageCapability:textCapability
      const available=images?imageState:await window.LanguageModel.availability(textCapability)
      if (available==='unavailable') {setModelStatus('On-device AI is unavailable on this device. Travel guidance is still available.');return}
      setModelStatus(available==='available'?'Starting on-device AI…':'Preparing on-device AI. The browser may download a model.')
      const session=await window.LanguageModel.create({
        ...capabilities,signal:job.signal,initialPrompts:[{role:'system',content:systemPrompt}],
        monitor(monitoring) {
          monitoring.addEventListener('downloadprogress',event=>setModelStatus(`Preparing on-device AI · ${Math.round(event.loaded*100)}%`))
        }
      })
      if (job.signal.aborted) {session.destroy();return}
      const next={session,images}
      modelRef.current=next
      setModel(next)
      setServerSelected(false)
      setModelStatus(images?'On-device AI ready for text and photos.':'On-device AI ready for text. Photo analysis is unavailable on this device.')
    } catch {
      if (!job.signal.aborted) setModelStatus('The browser could not start on-device AI. Travel guidance is still available.')
    } finally {modelJob.current=null}
  }

  async function searchHistory(value=place) {
    const name=value.trim()
    if (!name || !online) return
    historyJob.current?.abort()
    const job=new AbortController()
    historyJob.current=job
    setHistoryBusy(true)
    setHistoryError('')
    setHistory(null)
    try {
      const area=await resolvePlace(name,{signal:job.signal})
      const articles=await findIncidentArticles(area,{signal:job.signal})
      if (!job.signal.aborted) setHistory({area,articles})
    } catch (error) {
      if (!job.signal.aborted) setHistoryError(error.message || 'Accident history could not be loaded.')
    } finally {if (historyJob.current===job) setHistoryBusy(false)}
  }

  async function send(event) {
    event.preventDefault()
    const text=message.trim()
    if ((!text&&!photo)||pending) return
    const attachment=photo
    append({id:uid(),role:'You',text,photo:attachment})
    setMessage('')
    setPhoto(null)
    setNotice('')
    const mentionedCity=cities.find(city=>new RegExp('(?:^|[^a-z])'+city.name+'(?:$|[^a-z])','i').test(text))
    const area=place.trim() || mentionedCity?.name
    if (area&&online&&!historyBusy&&history?.area.name!==area) {
      if (!place) setPlace(area)
      searchHistory(area)
    }
    const guidance=localTravelReply(text,draft,route)
    const requested=describeTrip(text)
    const sameRoute=requested&&traffic.eligible&&['origin','destination'].every(name=>requested[name].toLowerCase()===draft[name].trim().toLowerCase())
    const trip=sameRoute?null:requested
    const protocols=protocolsForDescription(requested?text+' route':text)
    const showTraffic=!!requested||/\b(?:traffic|alerts?|closures?|accidents?|crash\w*|collision\w*|blocked|closed|incidents?|road\s?works?|construction)\b/i.test(text)
    let reply=trip?'I can check this trip once you choose the route. Open the proposed trip below to calculate it and view live alerts.':guidance.text
    if (sameRoute&&!guidance.warnings.length) reply='I’m using your selected route from '+draft.origin+' to '+draft.destination+', including any stops.'
    let role='RoadGPT guidance'
    if (attachment && !model?.images) reply=(text?reply+' ':'')+'Your photo was attached locally. Image analysis requires on-device AI with photo support. You can describe what you see for travel guidance.'
    if (model && (!attachment || model.images) || (serverSelected && online && !attachment)) {
      setPending(true)
      try {
        if (model) {
          const content=[{type:'text',value:text||'Describe the visible road or vehicle conditions in this image.'}]
          if (attachment) content.push({type:'image',value:attachment.file})
          reply=await model.session.prompt([{role:'user',content}],{signal:AbortSignal.timeout(30000)})
          role='On-device AI'
        } else {
          const result=await api('/assistant',{method:'POST',body:{question:text},signal:AbortSignal.timeout(30000)})
          reply=result.answer
          role='Ollama AI'
        }
      } catch {
        reply=guidance.text+' The AI did not respond. The road guidance below still applies when relevant.'
      } finally {setPending(false)}
    }
    const answer={id:uid(),role,text:reply,warnings:guidance.warnings,protocols,trip,showTraffic}
    append(answer)
    if (speakReplies) say(replySpeech(answer))
  }

  const official=recentReports(advisories.filter(item=>Date.parse(item.expiresAt)>Date.now()),history?.area)
  const local=recentReports(store.list('hazards'),history?.area)
  return <>
    <PageHeading eyebrow="TRAVEL SAFETY" title="Travel assistant" description="Ask about road conditions, Indian road-sign and work-zone guidance, or documented past accidents.">
      <button className="button subtle" onClick={()=>navigate('traffic')}>{traffic.incidents.length?traffic.incidents.length+' reports near your route':'Live route alerts'} <ArrowUpRight size={15}/></button>
    </PageHeading>
    <div className="two-column travel-assistant">
      <section className="panel tool-panel stack" aria-label="Travel chat">
        <h2>Travel chat</h2>
        <div className="travel-conversation stack" ref={bottom} aria-live="polite" aria-relevant="additions text">
          {!messages.length&&<p className="muted">Try “There’s heavy fog near Lonavala. What should I watch for?”</p>}
          {messages.map(entry=><article className={entry.role==='You'?'travel-message travel-message-user':'travel-message'} key={entry.id}>
            <div className="travel-message-head"><strong>{entry.role}</strong>{entry.role!=='You'&&'speechSynthesis' in window&&<button className="icon-button" aria-label="Read reply aloud" onClick={()=>say(replySpeech(entry))}><Volume2 size={16}/></button>}</div>
            {entry.photo&&<img className="travel-photo" src={entry.photo.url} alt="Your attached road or vehicle photo"/>}
            {entry.text&&<p>{entry.text}</p>}
            {entry.warnings?.map(warning=><div className="travel-warning" key={warning.title}>
              <small>{warning.level} · Based on your description</small><strong>{warning.title}</strong><p>{warning.text}</p>
            </div>)}
            {entry.protocols?.length>0&&<div className="stack"><small className="muted">India road guidance · Based on your message</small><ProtocolList entries={entry.protocols}/></div>}
            {entry.showTraffic&&!entry.trip&&<div className="stack">
              <small className="muted">{traffic.eligible?draft.origin+' → '+draft.destination:'No road route selected'}{traffic.status==='checked'?' · TomTom · '+new Date(traffic.checkedAt).toLocaleTimeString():''}</small>
              {traffic.partial&&traffic.status==='checked'&&<p className="inline-alert">Only part of the route was checked.</p>}
              {traffic.status==='checked'?(traffic.incidents.length?traffic.incidents.slice(0,3).map(incident=><p key={incident.id}><strong>{incident.name} near your route</strong> · {[incident.roads,incident.description].filter(Boolean).join(' · ')}</p>):<p className="muted">No accident or closure reports returned for the checked sections.</p>):<p className="muted">{{
                checking:'Checking for accident and closure reports…', offline:'Current reports need an internet connection.',
                stale:'Traffic check expired. Refresh in Live alerts.',error:traffic.error,
                'needs-route':'Calculate a road route first.'
              }[traffic.status]||'After calculating a route, check Waze without a key or connect TomTom for automatic reports.'}</p>}
              <button className="text-button align-start" onClick={()=>navigate('traffic')}>Open live alerts <ArrowUpRight size={14}/></button>
            </div>}
            {entry.trip&&<button className="button subtle" onClick={()=>onPlan(entry.trip)}>Plan {entry.trip.origin} → {entry.trip.destination}</button>}
          </article>)}
          {pending&&<p className="muted">Preparing a reply…</p>}
        </div>
        <form className="stack" onSubmit={send}>
          <label>Message<textarea value={message} onChange={event=>setMessage(event.target.value)} maxLength={1200} placeholder="Describe the road or vehicle conditions"/></label>
          {photo&&<div className="travel-attachment"><img className="travel-photo" src={photo.url} alt="Photo ready to send"/><button className="icon-button" type="button" aria-label="Remove photo" onClick={()=>setPhoto(null)}><X size={17}/></button></div>}
          <input hidden type="file" ref={upload} accept="image/jpeg,image/png,image/webp" onChange={event=>{attach(event.target.files?.[0]);event.target.value=''}}/>
          <div className="button-row">
            <button type="button" className="button subtle" disabled={!speechRecognition()} aria-pressed={listening} onClick={startListening}>{listening?<Square size={16}/>:<Mic size={16}/>} {listening?'Stop dictation':'Use microphone'}</button>
            <button type="button" className="button subtle" onClick={()=>upload.current?.click()}><ImagePlus size={16}/> Add photo</button>
            <button className="button primary" disabled={pending || (!message.trim()&&!photo)}><Send size={16}/> Send</button>
          </div>
          {notice&&<p className="inline-alert" role="status">{notice}</p>}
          {speechRecognition()&&<p className="muted">Voice input uses your browser’s speech service.</p>}
          {'speechSynthesis' in window&&<label className="check-row"><input type="checkbox" checked={speakReplies} onChange={event=>{setSpeakReplies(event.target.checked);if(!event.target.checked)window.speechSynthesis.cancel()}}/> Read new replies aloud</label>}
        </form>
        <div className="travel-ai stack">
          <h3><Sparkles size={16}/> AI options</h3>
          {window.LanguageModel&&<button className="button subtle align-start" disabled={!!model||!!modelJob.current} onClick={activateModel}>Enable on-device AI</button>}
          <p className="muted">{modelStatus || (window.LanguageModel?'Compatible devices can process text and photos locally.':'On-device AI is unavailable in this browser. Text and voice still work with RoadGPT guidance.')}</p>
          {serverAI&&<label className="check-row"><input type="checkbox" disabled={!!model} checked={serverSelected} onChange={event=>setServerSelected(event.target.checked)}/> Send text questions to the configured Ollama server</label>}
        </div>
      </section>
      <section className="panel tool-panel stack" aria-label="Accident history">
        <h2>Accident history</h2>
        <form className="stack" onSubmit={event=>{event.preventDefault();searchHistory()}}>
          <label>Area or coordinates<input value={place} onChange={event=>setPlace(event.target.value)} maxLength={120} placeholder="City, road, or latitude, longitude" required/></label>
          <button className="button primary align-start" disabled={historyBusy||!online}><Search size={16}/> {historyBusy?'Searching…':'Search accident history'}</button>
        </form>
        <p className="muted">Past incidents from Wikipedia. Coverage varies by location. For current closures and incidents, check the local road authority.</p>
        {!online&&<p className="muted">Connect to search documented incidents.</p>}
        {historyError&&<p className="inline-alert" role="alert">{historyError}</p>}
        {history&&<div className="stack" aria-live="polite">
          <p><strong>Results near {history.area.resolvedName||history.area.name}</strong></p>
          {official.map(item=><article className="travel-message" key={item.id}><small>Time-limited advisory · {item.source}</small><h3>{item.name}</h3><p>{item.description}</p>{item.sourceUrl&&<a className="text-button" href={item.sourceUrl} target="_blank" rel="noreferrer">Issuing source <ArrowUpRight size={14}/></a>}</article>)}
          {local.map(item=><article className="travel-message" key={item.id}><small>{item.severity} · Unverified local report</small><h3>{item.name}</h3><p>{item.description}</p></article>)}
          {!history.articles.length&&<p className="muted">No matching accident articles were found in this source for the area searched.</p>}
          {history.articles.map(item=><article className="travel-incident" key={item.id??item.title}>
            {item.image&&<figure><a href={item.imageCredit||item.url} target="_blank" rel="noreferrer"><img src={item.image} alt={'Image accompanying '+item.title} loading="lazy" referrerPolicy="no-referrer"/></a>{item.imageCredit&&<figcaption><a href={item.imageCredit} target="_blank" rel="noreferrer">Image source and license <ArrowUpRight size={12}/></a></figcaption>}</figure>}
            <div className="stack">
              <small className="muted">Historical article{item.distance!=null?' · '+item.distance.toFixed(1)+' km from search point':''}</small>
              <h3>{item.title}</h3>{item.description&&<p>{item.description}</p>}
              {!item.image&&<span className="muted"><Camera size={14} className="travel-inline-icon"/> No source image available</span>}
              <a className="text-button align-start" href={item.url} target="_blank" rel="noreferrer">Read on Wikipedia <ArrowUpRight size={14}/></a>
            </div>
          </article>)}
        </div>}
      </section>
    </div>
  </>
}
