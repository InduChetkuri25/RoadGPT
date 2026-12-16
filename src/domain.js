import distance from '@turf/distance'
import nearestPointOnLine from '@turf/nearest-point-on-line'

export const cities = [
  ['Mumbai', 19.076,72.878], ['Pune',18.5204,73.8567], ['Lonavala',18.7546,73.4062],
  ['Navi Mumbai',19.033,73.0297], ['Panvel',18.99,73.1202], ['Khopoli',18.7856,73.3459],
  ['Khandala',18.7522,73.3764], ['Talegaon',18.735,73.675], ['Kamshet',18.761,73.546],
  ['Alibag',18.6414,72.8722], ['Karjat',18.9107,73.3235], ['Pen',18.735,73.097],
  ['Tamhini',18.463,73.395], ['Mulshi',18.505,73.507], ['Mahad',18.08,73.42],
  ['Nashik',19.9975,73.7898], ['Thane',19.2183,72.9781], ['Satara',17.68,74.02],
  ['Kolhapur',16.705,74.243], ['Goa',15.49,73.8278], ['Bengaluru',12.9716,77.5946],
  ['Hyderabad',17.385,78.4867], ['New Delhi',28.6139,77.209], ['Chennai',13.0827,80.2707],
  ['Jaipur',26.9124,75.7873], ['Ahmedabad',23.0225,72.5714], ['Kolkata',22.5726,88.3639],
  ['Aurangabad',19.8762,75.3433], ['Mysuru',12.2958,76.6394], ['Kochi',9.9312,76.2673]
].map(([name, lat, lng]) => ({name, lat, lng}))

export const demoGeometry = [
  [19.076,72.878],[19.059,72.905],[19.052,72.928],[19.062,72.951],[19.064,72.974],
  [19.052,72.994],[19.035,73.016],[19.024,73.029],[19.022,73.063],[19.015,73.085],
  [18.995,73.104],[18.978,73.126],[18.962,73.140],[18.946,73.158],[18.911,73.180],
  [18.885,73.198],[18.849,73.223],[18.822,73.253],[18.804,73.280],[18.793,73.321],
  [18.774,73.354],[18.760,73.367],[18.751,73.382],[18.759,73.400],[18.7546,73.4062],
  [18.745,73.424],[18.744,73.448],[18.736,73.472],[18.739,73.495],[18.754,73.522],
  [18.755,73.555],[18.741,73.578],[18.728,73.603],[18.718,73.634],[18.706,73.660],
  [18.686,73.695],[18.676,73.714],[18.654,73.727],[18.627,73.735],[18.596,73.750],
  [18.569,73.765],[18.554,73.786],[18.540,73.809],[18.531,73.836],[18.5204,73.8567]
]
export const demoRoute = { kind: 'demo', label: 'Via Mumbai–Pune Expressway', geometry: demoGeometry,
  distance: 149, minutes: 175, steps: [] }

export const sampleAlerts = [
  { id:'demo-1', name:'Khandala Ghat', type:'Sharp curves', severity:'Caution', lat:18.774, lng:73.354, description:'Example mountain-road advisory. Slow down before bends and leave space ahead.', source:'Illustrative advisory' },
  { id:'demo-2', name:'Khopoli descent', type:'Steep descent', severity:'Caution', lat:18.804, lng:73.280, description:'Example steep-grade marker. Select a suitable gear before descending.', source:'Illustrative advisory' }
]
export const roadGuidance = [
  {title:'Breakdown safety', text:'If you can, pull away from moving traffic. Switch on your hazard lights. If staying inside puts you at risk and you can exit safely, move away from traffic. Contact a verified local assistance number.'},
  {title:'Flat tyre preparation', text:'Check tyre pressure, the spare, the jack and the wheel wrench before leaving. If you cannot stop on stable ground clear of traffic, arrange verified roadside assistance.'},
  {title:'Battery problems', text:'Check your owner’s manual for the correct starting procedure. Avoid jump-starting a leaking, damaged or frozen battery. Arrange professional assistance when the battery condition is uncertain.'},
  {title:'Vehicle overheating', text:'Pull over safely and shut off the engine. Let it cool and follow the owner’s manual. Opening a hot coolant cap can cause burns.'},
  {title:'Accident reporting', text:'Stop where safe, check for injuries and contact verified local emergency services if needed. When safe, document the location, time, vehicles and witness details, and follow local reporting requirements.'},
  {title:'Travel documents', text:'Check the route and destination requirements before departure. Carry the required licence, registration, insurance and any permits that apply to your vehicle.'},
  {title:'Emergency preparedness', text:'Share your itinerary with a trusted contact. Check the first aid kit, flashlight, water, charger and emergency contact details before departure.'}
]
export const tripStates = ['DRAFT','PLANNED','IN_PROGRESS','COMPLETED','CANCELLED']
export const expenseCategories = ['Fuel','Charging','Accommodation','Food','Tolls','Parking','Activities','Miscellaneous']
export const fuelTypes = ['Petrol','Diesel','CNG','Electric']
export const uid = () => globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36)
export const money = value => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value || 0)
export const duration = mins => mins == null ? '—' : `${Math.floor(Math.round(mins)/60)}h ${Math.round(mins)%60}m`
export const point = name => {
  const input = String(name || '').trim()
  const city = cities.find(item => item.name.toLowerCase() === input.toLowerCase())
  if (city) return city
  if (!/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(input)) return null
  const [lat,lng] = input.split(',').map(Number)
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { name: input, lat, lng } : null
}
export const kmBetween = (a,b) => distance([a.lng,a.lat],[b.lng,b.lat])
export function regionalRoute(points) {
  const sampleIndexes = { Mumbai:0, Lonavala:24, Pune:demoGeometry.length-1 }
  const indexes = points.map(p => sampleIndexes[p.name])
  if (indexes.every(i => i !== undefined) && new Set(indexes).size === indexes.length &&
      (indexes.every((i,n) => !n || i > indexes[n-1]) || indexes.every((i,n) => !n || i < indexes[n-1]))) {
    const first = indexes[0], last = indexes.at(-1)
    const geometry = demoGeometry.slice(Math.min(first,last),Math.max(first,last)+1)
    if (first > last) geometry.reverse()
    const share = Math.abs(last-first)/(demoGeometry.length-1)
    return {...demoRoute, geometry, distance:Math.round(149*share), minutes:Math.round(175*share)}
  }
  return {
    kind:'estimate', label:'Straight-line estimate', geometry:points.map(p => [p.lat,p.lng]),
    distance:Math.round(points.reduce((sum,p,i) => i ? sum + kmBetween(points[i-1],p) : sum,0)),
    minutes:null, steps:[]
  }
}
export function routeProgress(route, position) {
  if (!position || route.geometry.length<2) return null
  const line={type:'LineString',coordinates:route.geometry.map(([lat,lng]) => [lng,lat])}
  const project=(lng,lat) => nearestPointOnLine(line,[lng,lat]).properties
  const projection=project(position.lng,position.lat)
  const total=route.geometry.reduce((sum,[lat,lng],i) => i ? sum+kmBetween({lat,lng},{lat:route.geometry[i-1][0],lng:route.geometry[i-1][1]}) : sum,0)
  return {
    remaining:Math.max(0,total-projection.location),
    offRoute:projection.dist>Math.max(.25,(position.accuracy || 0)/1000),
    next:route.steps?.find(step => step.location && project(step.location[1],step.location[0]).location>projection.location+.02)
  }
}
export function travelCost({distance, efficiency, price, passengers, range, type}) {
  const km = Number(distance), rate = Number(efficiency), unitPrice = Number(price)
  if (km < 0 || rate <= 0 || unitPrice < 0 || ![km,rate,unitPrice].every(Number.isFinite)) return null
  const quantity = type === 'Electric' ? km * rate / 100 : km / rate
  const cost = quantity * unitPrice
  return {quantity,cost,roundTrip:cost*2,perPerson:cost/Math.max(1,Number(passengers)||1),
    stops: type === 'Electric' && Number(range)>0 ? Math.max(0,Math.ceil(km/Number(range))-1) : null}
}
export function settlements(expenses, members) {
  if (!members.length) return []
  const balances = new Map(members.map(member => [member,0]))
  for (const expense of expenses) {
    const cents = Math.round(Number(expense.amount)*100)
    if (!balances.has(expense.paidBy) || !Number.isSafeInteger(cents) || cents < 0) continue
    const people = expense.splitWith?.filter(person => balances.has(person)) || members
    if (!people.length) continue
    const share = Math.floor(cents/people.length)
    balances.set(expense.paidBy,balances.get(expense.paidBy)+cents)
    people.forEach((person,i) => balances.set(person,balances.get(person)-share-(i<cents%people.length?1:0)))
  }
  const credits = [...balances].filter(([,amount]) => amount > 0)
  const debits = [...balances].filter(([,amount]) => amount < 0)
  const result = []
  for (const debtor of debits) {
    for (const creditor of credits) {
      const cents = Math.min(-debtor[1],creditor[1])
      if (!cents) continue
      result.push({ from:debtor[0], to:creditor[0], amount:cents/100 })
      debtor[1] += cents
      creditor[1] -= cents
    }
  }
  return result
}
export function download(name, data, mime) {
  const url = URL.createObjectURL(new Blob([data],{type:mime}))
  const anchor = document.createElement('a')
  anchor.href=url
  anchor.download=name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
}
