import { point } from './domain.js'

const guidance = [
  {match:/\b(?:injur\w*|bleed\w*|trapped|unconscious|accident\w*|crash(?:ed)?|collision|smoke|vehicle fire|on fire)\b/i,
    level:'Urgent if happening now', title:'Get clear of moving traffic',
    text:'If someone is injured or there is immediate danger, contact local emergency services from a safe place. Stay clear of moving traffic and follow dispatcher instructions.'},
  {match:/\b(?:fog\w*|mist|poor visibility|whiteout|visibility)\b/i,level:'Caution',title:'Reduced visibility',
    text:'Slow down, increase following distance, and use low-beam headlights in fog. If you cannot see far enough to stop safely, pull well clear of the road when safe.'},
  {match:/\b(?:flood\w*|waterlog\w*|standing water|washed out|submerged)\b/i,level:'Avoid the affected stretch',title:'Water over the road',
    text:'Turn around and choose another route. Water can hide washed-out pavement and can move a vehicle.'},
  {match:/\b(?:rain\w*|snow\w*|black ice|icy|slippery|hail|aquaplan\w*|hydroplan\w*)\b/i,level:'Caution',title:'Reduced road grip',
    text:'Slow down smoothly before bends, leave extra space, and avoid abrupt braking and steering. Pull over safely if driving conditions deteriorate.'},
  {match:/\b(?:landslide|rockfall|falling rocks|road ?block\w*|blocked|closures?|closed|debris|fallen tree)\b/i,level:'Check before proceeding',title:'Possible obstruction or closure',
    text:'Check the local road authority for closures and diversions. Follow barriers and instructions on site. Turn around where it is safe if the road is blocked.'},
  {match:/\b(?:work\s?zone\w*|road\s?work\w*|construction|maintenance)\b/i,level:'Caution',title:'Road works or temporary traffic control',
    text:'Slow down on approach. Follow signs, speed limits, temporary lane markings, and instructions from authorized traffic controllers.'},
  {match:/\b(?:ghat\w*|hairpin\w*|blind bend\w*|steep|mountain|downhill|sharp turn\w*)\b/i,level:'Caution',title:'Steep grades and tight bends',
    text:'Reduce speed before turns. On a sustained descent, select a suitable lower gear and follow the vehicle manual. Avoid overtaking where visibility is limited.'},
  {match:/\b(?:flat tyre|flat tire|puncture|blowout|engine overheating|breakdown|broke down|overheating)\b/i,level:'Pull over safely',title:'Possible vehicle trouble',
    text:'Move clear of traffic when safe. Use hazard lights as appropriate and arrange professional help if you cannot safely continue.'},
  {match:/\b(?:night|dark|sleep\w*|drows\w*|tired|fatigue)\b/i,level:'Caution',title:'Low visibility or fatigue',
    text:'Use a safe rest area if you feel drowsy. Allow extra time and increase your following distance in darkness.'}
]

export function descriptionWarnings(message) {
  const text=message.trim()
  if (!text) return []
  return guidance.filter(rule=>rule.match.test(text)).map(({level,title,text})=>({level,title,text}))
}

export function localTravelReply(text, draft, route) {
  const warnings=descriptionWarnings(text)
  if (warnings.length) return {warnings,text:'These precautions match your description. Follow posted signs and check local road authorities for current conditions.'}
  if (/\b(?:IRC|Indian Roads Congress)\b/i.test(text)) return {warnings,text:'Here is practical guidance based on Indian Roads Congress standards. Follow the posted controls and local authority instructions for your route.'}
  if (/\b(?:traffic|alerts?|incidents?)\b/i.test(text)) return {warnings,text:'Check the provider reports below for the selected route. Always confirm restrictions with local road authorities before you leave.'}
  if (/\b(?:distance|long|time|duration|route)\b/i.test(text) && Number.isFinite(route?.distance)) {
    const type=route.kind==='router'?'road route estimate':route.kind==='estimate'?'straight-line estimate':route.kind==='import'?'imported track':'demo route'
    const duration=Number.isFinite(route.minutes)?`, with an estimated driving time of ${Math.round(route.minutes)} minutes`:''
    return {warnings,text:`Your ${draft.origin} to ${draft.destination} ${type} is ${Math.round(route.distance)} km${duration}.`}
  }
  return {warnings,text:'I can suggest driving precautions for conditions such as fog, flooding, sharp bends, and breakdowns. For documented past incidents, enter a city or coordinates in Accident history.'}
}

export function describeTrip(text) {
  const input=text.trim()
  const match=input.match(/\bfrom\s+([\p{L}\p{M}\d ,.()'-]{2,65}?)\s+to\s+([\p{L}\p{M}\d ,.()'-]{2,65}?)(?=[?!;]|,\s*(?:any|are|is|what|with|and)\b|\s+(?:with|and|via|please|today|tomorrow|is|are|has|was|due|for|any|now)\b|$)/iu)
    ||input.match(/^([\p{L}\p{M}.'-]+(?: [\p{L}\p{M}.'-]+){0,3})\s+(?:to|→)\s+([\p{L}\p{M}.'-]+(?: [\p{L}\p{M}.'-]+){0,3}?)(?=[?!;,]|\s+(?:traffic|accidents?|closures?|today|alerts?)\b|$)/iu)
  const origin=match?.[1].trim(),destination=match?.[2].trim().replace(/\.$/,'')
  if (!origin||!destination||origin.toLowerCase()===destination.toLowerCase()) return null
  if (!/^from /i.test(match[0])&&!input.includes('→')&&(!point(origin)||!point(destination))) return null
  return {origin,destination}
}
