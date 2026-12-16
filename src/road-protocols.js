export const roadSigns={
  label:'IRC:67 — road signs',
  text:'Observe the posted warning, regulatory and diversion signs. Follow directions from police or authorized traffic controllers where present.',
  url:'https://irc.nic.in/'
}
export const workZones={
  label:'IRC:SP:55 — work zones',
  text:'Follow temporary signs, traffic controllers and marked diversions. Keep outside barricades and give workers and other road users extra space.',
  url:'https://irc.nic.in/'
}
export const emergencyIndia={
  label:'India emergency response — 112',
  text:'For urgent help in India, call 112 from a safe place. Share the road name, direction of travel, landmark and any injuries with the dispatcher.',
  url:'https://112.gov.in/'
}
export const closureAdvice={
  label:roadSigns.label,
  text:'Before departing, verify the affected stretch and the legal diversion with the road authority. Never cross a closure barrier. Follow official signs and traffic controllers.',
  url:roadSigns.url
}

export function protocolsForDescription(text) {
  const entries=new Set()
  const general=/\b(?:IRC(?:\s+protocols?)?|Indian Roads Congress)\b(?!\s*[:\-]?\s*(?:67|SP))/i.test(text)
  if (/\b(?:closed|closure\w*|road\s?block\w*|blocked|landslide\w*)\b/i.test(text)) entries.add(closureAdvice)
  else if (general||/\b(?:IRC\s*[:\-]?\s*67|road\w*|traffic|route|diversion\w*|detour\w*|barricad\w*|sign\w*|ghat\w*|blind bend\w*|flood\w*|fog\w*|mist|rain\w*|obstruct\w*|accident\w*|collision\w*|crash\w*)\b/i.test(text)) entries.add(roadSigns)
  if (general||/\b(?:SP\s*[:\-]?\s*55|work\s?zone\w*|road\s?work\w*|construction|maintenance|temporary signal\w*|temporary diversions?)\b/i.test(text)) entries.add(workZones)
  if (/\b(?:injur\w*|bleed\w*|trapped|unconscious|crash\w*|collision\w*|accident\w*|vehicle fire)\b/i.test(text)) entries.add(emergencyIndia)
  return [...entries]
}

export function protocolsForIncident(incident) {
  const entries=protocolsForDescription(incident.type+' '+incident.description)
  return entries.length?entries:[roadSigns]
}
