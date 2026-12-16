import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Bookmark, CalendarDays, CarFront, Check, ClipboardList, Copy, Fuel, MapPin, Plus, Search, Shield, Trash2, TriangleAlert, Users, Wallet, X } from 'lucide-react'
import { io } from 'socket.io-client'
import { PageHeading } from './main'
import { api } from './store'
import { download, expenseCategories, fuelTypes, money, point, roadGuidance, settlements, travelCost, tripStates, uid } from './domain'

const SpendingChart=lazy(() => import('./SpendingChart'))
const readForm=event => Object.fromEntries(new FormData(event.currentTarget))
const titleCase=value => value.toLowerCase().replaceAll('_',' ').replace(/^./,letter => letter.toUpperCase())
const csvCell=value => '"'+String(value ?? '').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"'
const saveCSV=(name,rows) => download(name,rows.map(row => row.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8')
const Section=({title,children}) => <section className="panel tool-panel stack"><h2>{title}</h2>{children}</section>
const Empty=({children}) => <p className="empty-note">{children}</p>
const ErrorText=({children}) => children?<p className="inline-alert" role="alert">{children}</p>:null
const DeleteButton=({label,onClick}) => <button className="icon-button danger-text" type="button" aria-label={label} onClick={onClick}><Trash2 size={17}/></button>

export function Accounts({setAccount,onComplete}) {
  const [mode,setMode]=useState('login')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [recovery,setRecovery]=useState('')
  async function submit(event) {
    event.preventDefault()
    const body=readForm(event)
    setBusy(true)
    setError('')
    try {
      const result=await api('/auth/'+mode,{method:'POST',body})
      if (result.user) setAccount(result.user)
      if (result.recoveryCode) setRecovery(result.recoveryCode)
      else onComplete()
    } catch (failure) {setError(failure.message)}
    finally {setBusy(false)}
  }
  if (recovery) return <div className="stack"><p>Save this one-time recovery code in a secure place. You’ll need it to reset your password.</p><code className="recovery-code">{recovery}</code><button className="button primary" onClick={onComplete}>Done</button></div>
  return <form className="stack" onSubmit={submit}>
    <div className="button-row">{[['login','Sign in'],['signup','Create account'],['reset','Reset password']].map(([value,label]) => <button className={`button ${mode===value?'primary':'subtle'}`} type="button" key={value} onClick={() => {setMode(value);setError('')}}>{label}</button>)}</div>
    {mode==='signup'&&<label>Name<input name="name" autoComplete="name" maxLength="90" required/></label>}
    <label>Email<input name="email" type="email" autoComplete="email" required/></label>
    {mode==='reset'&&<label>Recovery code<input name="recoveryCode" autoComplete="off" required/></label>}
    <label>{mode==='reset'?'New password':'Password'}<input name="password" type="password" minLength={mode==='login'?undefined:10} maxLength="256" autoComplete={mode==='login'?'current-password':'new-password'} required/></label>
    <ErrorText>{error}</ErrorText><button className="button primary" disabled={busy}>{busy?'Working…':({login:'Sign in',signup:'Create account',reset:'Reset password'})[mode]}</button>
  </form>
}

export function TripLibrary({trips,openTrip,store,sampleTrip,plan,notify,navigate,localOnly}) {
  const [query,setQuery]=useState('')
  const records=trips.filter(trip => [trip.title,trip.origin,trip.destination].join(' ').toLowerCase().includes(query.toLowerCase()))
  function share(trip) {
    const text=JSON.stringify({title:trip.title,origin:trip.origin,destination:trip.destination,date:trip.date,stops:trip.stops,route:trip.route},null,2)
    download((trip.title||'roadgpt-trip').replace(/[^\w-]+/g,'-')+'.json',text,'application/json')
  }
  return <><PageHeading eyebrow="YOUR WORKSPACE" title="Saved trips" description="Manage plans and pick up where you left off."><button className="button primary" onClick={() => openTrip({...sampleTrip,title:'',sample:false})}><Plus size={18}/> New trip</button></PageHeading>
    <div className="stack"><label className="search-field"><Search size={18}/><input aria-label="Search trips" placeholder="Search trips" value={query} onChange={event => setQuery(event.target.value)}/></label>
      {records.map(trip => <article className="panel saved-row" key={trip.id}>
        <img src={import.meta.env.BASE_URL+"assets/ghats.webp"} alt="Western Ghats road"/><div><h2>{trip.title}</h2><p className="muted">{trip.origin} → {trip.destination}{trip.date?' · '+trip.date:''}</p><label>Status<select aria-label={'Status for '+trip.title} value={trip.status} onChange={event => store.save('trips',{...trip,status:event.target.value})}>{tripStates.map(state => <option key={state} value={state}>{titleCase(state)}</option>)}</select></label></div>
        <div className="button-row"><button className="button primary" onClick={() => openTrip(trip)}>Open trip</button><button className="button subtle" onClick={() => openTrip(trip,'itinerary')}>Itinerary</button><button className="button subtle" onClick={() => {
          if (!localOnly&&plan==='Free'&&trips.length>=5) {notify('The Free plan includes 5 saved trips.');navigate('subscription');return}
          store.save('trips',{...trip,id:uid(),title:trip.title+' (copy)',status:'DRAFT'})
        }}><Copy size={15}/> Duplicate</button><button className="button subtle" onClick={() => share(trip)}><ArrowDownToLine size={15}/> Share file</button><DeleteButton label={'Delete '+trip.title} onClick={() => {if (confirm('Delete this trip from your workspace?')) store.remove('trips',trip)}}/></div>
      </article>)}
      {!records.length&&<Section title={query?'No matching trips':'Your trips will appear here'}>{!query&&<button className="button subtle align-start" onClick={() => openTrip(sampleTrip)}><Bookmark size={16}/> Open the sample trip</button>}</Section>}
    </div></>
}

export function FuelCalculator({route}) {
  const [values,setValues]=useState({distance:Math.round(route.distance),efficiency:'',price:'',passengers:1,range:'',type:'Petrol'})
  const result=values.efficiency!==''&&values.price!==''?travelCost(values):null
  const electric=values.type==='Electric', cng=values.type==='CNG'
  const unit=electric?'kWh':cng?'kg':'L'
  const field=(label,name,props={}) => <label key={name}>{label}<input type="number" min="0" step="any" {...props} value={values[name]} onChange={event => setValues({...values,[name]:event.target.value})}/></label>
  return <><PageHeading eyebrow="TRIP TOOLS" title="Fuel calculator" description="Estimate fuel or charging costs using your own prices and vehicle efficiency."/>
    <div className="two-column"><Section title="Vehicle and journey"><label>Fuel type<select value={values.type} onChange={event => setValues({...values,type:event.target.value,efficiency:'',price:''})}>{fuelTypes.map(type => <option key={type}>{type}</option>)}</select></label><div className="form-grid">{field('Trip distance (km)','distance')}{field(electric?'Consumption (kWh/100 km)':`Efficiency (km/${unit})`,'efficiency')}{field(`Price (₹/${unit})`,'price')}{field('Passengers','passengers',{min:1,step:1})}{electric&&field('Usable range (km)','range')}</div></Section>
      <Section title="Trip estimate">{result?<div className="metric-grid"><Metric label="One-way cost" value={money(result.cost)}/><Metric label="Round trip" value={money(result.roundTrip)}/><Metric label="Per passenger" value={money(result.perPerson)}/><Metric label="Consumption" value={result.quantity.toFixed(1)+' '+unit}/>{result.stops!=null&&<Metric label="Estimated charging stops" value={result.stops}/>}</div>:<Empty>Enter efficiency and a current price to estimate your costs.</Empty>}</Section></div></>
}
const Metric=({label,value}) => <div className="metric"><small>{label}</small><strong>{value}</strong></div>

export function Garage({store}) {
  const [editing,setEditing]=useState(null)
  const [selected,setSelected]=useState('')
  const vehicles=store.list('vehicles')
  const vehicle=vehicles.find(item => item.id===selected)
  return <><PageHeading eyebrow="VEHICLE TOOLS" title="Vehicle garage" description="Keep vehicle details, inspection items, and service history together."><button className="button primary" onClick={() => setEditing({})}><Plus size={17}/> Add vehicle</button></PageHeading>
    <div className="two-column"><Section title="Your vehicles">{!vehicles.length&&<Empty>No vehicles added yet.</Empty>}{vehicles.map(item => <div className="record-row" key={item.id}><CarFront size={20}/><button className="record-main" onClick={() => setSelected(item.id)}><strong>{item.make} {item.model}</strong><small>{item.fuel} · {item.odometer||0} km</small></button><button className="text-button" onClick={() => setEditing(item)}>Edit</button><DeleteButton label={'Delete '+item.model} onClick={() => {if (confirm('Delete this vehicle and its service history?')) store.remove('vehicles',item)}}/></div>)}</Section>
      {editing&&<Section title={editing.id?'Edit vehicle':'Add a vehicle'}><form className="stack" key={editing.id||'new'} onSubmit={event => {event.preventDefault();const id=store.save('vehicles',{...editing,...readForm(event)});setSelected(id);setEditing(null)}}>
        <div className="form-grid"><label>Make<input name="make" required defaultValue={editing.make}/></label><label>Model<input name="model" required defaultValue={editing.model}/></label>
          <label>Fuel type<select name="fuel" defaultValue={editing.fuel}>{fuelTypes.map(type => <option key={type}>{type}</option>)}</select></label><label>Efficiency<input name="mileage" type="number" min="0" step="any" defaultValue={editing.mileage}/></label>
          <label>Odometer (km)<input name="odometer" type="number" min="0" defaultValue={editing.odometer}/></label><label>Next service date<input type="date" name="serviceDue" defaultValue={editing.serviceDue}/></label>
          <label>Insurance expiry<input name="insurance" type="date" defaultValue={editing.insurance}/></label><label>Registration expiry<input name="registration" type="date" defaultValue={editing.registration}/></label></div>
        <div className="button-row"><button className="button primary">Save vehicle</button><button type="button" className="button subtle" onClick={() => setEditing(null)}>Cancel</button></div>
      </form></Section>}
      {!editing&&vehicle&&<Section title={vehicle.make+' '+vehicle.model}><div className="metric-grid"><Metric label="Next service" value={vehicle.serviceDue||'Unscheduled'}/><Metric label="Service spend" value={money((vehicle.services||[]).reduce((sum,item) => sum+Number(item.cost),0))}/></div>
        {[[vehicle.serviceDue,'Service due'],[vehicle.insurance,'Insurance expires'],[vehicle.registration,'Registration expires']].filter(([date]) => date).map(([date,label]) => <p className={new Date(date+'T23:59:59').getTime()-Date.now()<30*86400000?'inline-alert':'muted'} key={label}>{label} {date}</p>)}
        <h3>Inspection checklist</h3>{['Tyres and spare','Lights and signals','Fluids and battery'].map(label => <label className="check-row" key={label}><input type="checkbox" checked={!!vehicle.inspection?.[label]} onChange={event => store.save('vehicles',{...vehicle,inspection:{...vehicle.inspection,[label]:event.target.checked}})}/>{label}</label>)}
        <h3>Service history</h3>{(vehicle.services||[]).map(item => <p className="muted" key={item.id}>{item.date} · {item.description} · {money(item.cost)}</p>)}<form className="stack" onSubmit={event => {event.preventDefault();store.save('vehicles',{...vehicle,services:[...(vehicle.services||[]),{...readForm(event),id:uid()}]});event.currentTarget.reset()}}><label>Service performed<input name="description" required/></label><div className="form-grid"><label>Date<input type="date" name="date" required/></label><label>Cost (₹)<input name="cost" type="number" min="0" step="0.01" required/></label></div><button className="button subtle">Log service</button></form>
        <h3>Fuel and charging history</h3>{(vehicle.fuelLog||[]).map(item => <p className="muted" key={item.id}>{item.date} · {item.quantity} {vehicle.fuel==='Electric'?'kWh':vehicle.fuel==='CNG'?'kg':'L'} · {money(item.cost)}</p>)}
        <form className="stack" onSubmit={event => {event.preventDefault();store.save('vehicles',{...vehicle,fuelLog:[...(vehicle.fuelLog||[]),{...readForm(event),id:uid()}]});event.currentTarget.reset()}}><div className="form-grid"><label>Date<input type="date" name="date" required/></label><label>Quantity<input name="quantity" type="number" min="0.01" step="0.01" required/></label><label>Cost (₹)<input name="cost" type="number" min="0" step="0.01" required/></label></div><button className="button subtle">Log fuel or charge</button></form></Section>}
    </div></>
}

export function Expenses({store,navigate}) {
  const [filter,setFilter]=useState('')
  const [error,setError]=useState('')
  const [participants,setParticipants]=useState('You')
  const [busy,setBusy]=useState(false)
  const trips=store.list('trips')
  const expenses=store.list('expenses').filter(item => !filter||item.tripId===filter)
  const members=[...new Set(participants.split(',').map(name => name.trim()).filter(Boolean))]
  const ledger=settlements(expenses,members)
  const total=expenses.reduce((sum,item) => sum+Number(item.amount),0)
  const budget=Number(trips.find(trip => trip.id===filter)?.budget)||0
  async function submit(event) {
    event.preventDefault()
    const form=event.currentTarget
    const values=readForm(event)
    const file=values.receipt
    setError('')
    setBusy(true)
    try {
      if (file?.size>1500000) throw new Error('Choose a receipt smaller than 1.5 MB.')
      if (file?.size && !['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type)) throw new Error('Use a JPG, PNG, WebP, or PDF receipt.')
      const receipt=file?.size?await new Promise((resolve,reject) => {
        const reader=new FileReader()
        reader.onload=() => resolve({url:reader.result,name:file.name})
        reader.onerror=() => reject(new Error('Could not read this receipt'))
        reader.readAsDataURL(file)
      }):null
      store.save('expenses',{...values,receipt,amount:Number(values.amount),splitWith:values.splitWith.split(',').map(name => name.trim()).filter(Boolean).length?values.splitWith.split(',').map(name => name.trim()).filter(Boolean):undefined})
      form.reset()
    } catch (failure) {setError(failure.message)}
    finally {setBusy(false)}
  }
  return <><PageHeading eyebrow="TRIP BUDGET" title="Expense manager" description="Log shared spending, track budgets, and settle your trip."><button className="button subtle" onClick={() => navigate('reports')}>Travel reports <ArrowRight size={16}/></button><button className="button primary" onClick={() => saveCSV('roadgpt-expenses.csv',[['Expense','Category','Amount (INR)','Paid by','Date'],...expenses.map(item => [item.label,item.category,item.amount,item.paidBy,item.date])])}><ArrowDownToLine size={17}/> Export CSV</button></PageHeading>
    <div className="two-column"><Section title="Add an expense"><form className="stack" onSubmit={submit}><label>Description<input name="label" required/></label><div className="form-grid"><label>Amount (₹)<input type="number" name="amount" min="0.01" max="10000000" step="0.01" required/></label><label>Category<select name="category">{expenseCategories.map(category => <option key={category}>{category}</option>)}</select></label><label>Paid by<input name="paidBy" defaultValue="You" required/></label><label>Date<input type="date" name="date"/></label></div><label>Trip<select name="tripId" defaultValue={filter}><option value="">Unassigned</option>{trips.map(trip => <option key={trip.id} value={trip.id}>{trip.title}</option>)}</select></label><label>Split with (comma separated)<input name="splitWith" placeholder="All participants"/></label><label>Receipt<input name="receipt" type="file" accept="image/png,image/jpeg,image/webp,application/pdf"/></label><ErrorText>{error}</ErrorText><button className="button primary" disabled={busy||!store.ready}><Plus size={17}/> Save expense</button></form></Section>
      <Section title="Expense ledger"><label>Filter by trip<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All trips</option>{trips.map(trip => <option key={trip.id} value={trip.id}>{trip.title}</option>)}</select></label><div className="metric-grid"><Metric label="Total spent" value={money(total)}/>{budget>0&&<Metric label="Budget remaining" value={money(budget-total)}/>}</div>
        {expenses.map(item => <div className="record-row" key={item.id}><Wallet size={17}/><div className="record-main"><strong>{item.label}</strong><small>{item.category} · {item.paidBy}</small></div><strong>{money(item.amount)}</strong>{item.receipt&&/^(data:image\/(png|jpeg|webp)|data:application\/pdf);base64,/i.test(item.receipt.url)&&<a className="text-button" href={item.receipt.url} download="receipt" aria-label="Download receipt"><ArrowDownToLine size={16}/></a>}<DeleteButton label={'Delete '+item.label} onClick={() => store.remove('expenses',item)}/></div>)}
        {!expenses.length&&<Empty>No expenses in this view.</Empty>}<label>Settlement participants<input value={participants} onChange={event => setParticipants(event.target.value)} placeholder="You, Alex, Priya"/></label>{ledger.map(item => <p key={item.from+item.to}>{item.from} pays {item.to} <strong>{money(item.amount)}</strong></p>)}{!ledger.length&&<Empty>No transfers needed for these participants.</Empty>}</Section>
    </div></>
}

export function Reports({store}) {
  const [trip,setTrip]=useState('')
  const expenses=store.list('expenses').filter(item => !trip||item.tripId===trip)
  const categories=expenseCategories.map(label => ({label,amount:expenses.filter(item => item.category===label).reduce((sum,item) => sum+Number(item.amount),0)})).filter(item => item.amount>0)
  return <><PageHeading eyebrow="TRIP BUDGET" title="Travel reports" description="See how your road trip budget was spent."/><Section title="Spending by category"><label>Trip<select value={trip} onChange={event => setTrip(event.target.value)}><option value="">All trips</option>{store.list('trips').map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>{categories.length?<><Suspense fallback={<p className="muted">Loading spending chart…</p>}><SpendingChart categories={categories}/></Suspense><button className="button subtle align-start" onClick={() => saveCSV('roadgpt-report.csv',[['Category','Amount (INR)'],...categories.map(item => [item.label,item.amount])])}><ArrowDownToLine size={16}/> Export report</button></>:<Empty>Add an expense to generate a spending report.</Empty>}</Section></>
}

export function Checklists({store}) {
  const [trip,setTrip]=useState('')
  const lists=store.list('checklists')
  const items=lists.filter(item => (item.trip||'')===trip)
  const suggestions=['Licence, registration, and insurance','Check tyre pressure and spare','Pack water and first aid kit','Save route and emergency contacts']
  function add(label) {if (label.trim()) store.save('checklists',{label:label.trim(),trip,done:false})}
  return <><PageHeading eyebrow="TRIP TOOLS" title="Travel checklist" description="Prepare your packing list and departure checks, even offline."/><div className="two-column"><Section title="Departure checklist"><label>Trip<select value={trip} onChange={event => setTrip(event.target.value)}><option value="">General checklist</option>{store.list('trips').map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
    <p className="muted">{items.filter(item => item.done).length} of {items.length} complete</p>
    {items.map(item => <div className="record-row" key={item.id}><label className="check-row record-main"><input type="checkbox" checked={item.done} onChange={event => store.save('checklists',{...item,done:event.target.checked})}/>{item.label}</label><DeleteButton label={'Delete '+item.label} onClick={() => store.remove('checklists',item)}/></div>)}
    <form className="field-row" onSubmit={event => {event.preventDefault();add(readForm(event).label);event.currentTarget.reset()}}><input aria-label="Checklist item" name="label" required placeholder="Add an item"/><button className="button primary" aria-label="Add checklist item"><Plus size={18}/></button></form>
    </Section><Section title="Suggested checks">{suggestions.map(label => <button className="button subtle align-start" disabled={items.some(item => item.label===label)} key={label} onClick={() => add(label)}><Plus size={15}/>{label}</button>)}</Section></div></>
}

export function Assistance({store,showAlerts}) {
  const [query,setQuery]=useState('')
  const [error,setError]=useState('')
  const guidance=roadGuidance.filter(item => (item.title+' '+item.text).toLowerCase().includes(query.trim().toLowerCase()))
  function report(event) {
    event.preventDefault()
    const values=readForm(event)
    const where=point(values.location)
    if (!where) {setError('Enter a supported city or coordinates as latitude, longitude.');return}
    store.save('hazards',{...values,id:uid(),lat:where.lat,lng:where.lng,source:'Unverified local report',createdAt:new Date().toISOString()})
    event.currentTarget.reset()
    setError('')
  }
  return <><PageHeading eyebrow="TRAVEL SAFETY" title="Road assistance"
    description="Find roadside preparation guidance, personal contacts, and local road reports."><button className="button primary" onClick={showAlerts}><TriangleAlert size={17}/> View road alerts</button></PageHeading>
    <div className="two-column"><Section title="Travel guidance"><label className="search-field"><Search size={18}/><input aria-label="Search travel guidance" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tyres, overheating, documents…"/></label>
      {guidance.map(item => <details key={item.title} className="guidance"><summary>{item.title}</summary><p>{item.text}</p></details>)}{!guidance.length&&<Empty>No matching local guidance.</Empty>}
    </Section>
    <div className="stack"><Section title="Add a road report"><p className="muted">Reports stay in your workspace and are marked unverified. For urgent incidents, use your verified local emergency contacts.</p><form className="stack" onSubmit={report}>
    <label>Report name<input name="name" required maxLength="100" placeholder="Road or landmark"/></label><label>Location<input name="location" required placeholder="City or latitude, longitude"/></label><div className="form-grid"><label>Type<select name="type" aria-label="Report type">{['Sharp curves','Accident-prone area','Accident report','Road closure','Steep descent','Roadworks','Other hazard'].map(item => <option key={item}>{item}</option>)}</select></label><label>Severity<select name="severity" aria-label="Report severity"><option>Caution</option><option>Red alert</option></select></label></div><label>Details<textarea name="description" required maxLength="500"/></label><ErrorText>{error}</ErrorText><button className="button primary"><Plus size={17}/> Save local report</button></form>
    {store.list('hazards').map(item => <div className="record-row" key={item.id}><TriangleAlert size={17}/><div className="record-main"><strong>{item.name}</strong><small>{item.type} · {item.severity}</small></div><DeleteButton label={'Delete '+item.name} onClick={() => store.remove('hazards',item)}/></div>)}</Section>
    <Section title="Emergency contacts">{store.list('contacts').map(contact => <div className="record-row" key={contact.id}><div className="record-main"><strong>{contact.name}</strong><small>{contact.phone}</small></div><DeleteButton label={'Delete '+contact.name} onClick={() => store.remove('contacts',contact)}/></div>)}<form className="stack" onSubmit={event => {event.preventDefault();store.save('contacts',readForm(event));event.currentTarget.reset()}}><div className="form-grid"><label>Name<input name="name" required/></label><label>Phone<input name="phone" type="tel" required/></label></div><button className="button subtle"><Plus size={16}/> Add contact</button></form></Section></div>
    </div></>
}

export function Subscription({store,plan}) {
  const [annual,setAnnual]=useState(false)
  const prices={Free:0,Plus:199,Pro:499}
  const subscription=store.list('subscription').find(item => item.id==='current')
  const invoices=store.list('invoices')
  function update(next) {
    const amount=prices[next]*(annual?12:1)
    const cycle=annual?'Annual':'Monthly'
    store.save('subscription',{id:'current',plan:next,cycle,updated:new Date().toISOString()})
    if (amount) store.save('invoices',{plan:next,cycle,amount,date:new Date().toISOString().slice(0,10)})
  }
  return <><PageHeading eyebrow="WORKSPACE PLANS" title="Subscriptions" description="Compare simulated INR plans. No payment is collected."><button className="button subtle" aria-pressed={annual} onClick={() => setAnnual(value => !value)}>{annual?'Annual pricing':'Monthly pricing'}</button></PageHeading>
    <div className="three-column">{Object.keys(prices).map(name => <Section key={name} title={name}><span className="plan-price">{money(prices[name]*(annual?12:1))}<small> / {annual?'year':'month'}</small></span><p>{name==='Free'?'Basic planning and up to five saved trips.':name==='Plus'?'Unlimited saved trips, budgeting and vehicle tools.':'Unlimited trips and group trip creation.'}</p><button className={`button ${name==='Pro'?'primary':'subtle'}`} disabled={name===plan&&(name==='Free'||subscription?.cycle===(annual?'Annual':'Monthly'))} onClick={() => update(name)}>{name===plan&&subscription?.cycle!==(annual?'Annual':'Monthly')&&name!=='Free'?'Change billing cycle':name===plan?'Current plan':name==='Free'?'Cancel paid plan':'Choose '+name}</button></Section>)}</div>
    <div className="spaced"><Section title="Simulated invoices">{!invoices.length&&<Empty>No invoices yet.</Empty>}{invoices.map(invoice => <div className="record-row" key={invoice.id}><div className="record-main"><strong>{invoice.plan} · {invoice.cycle}</strong><small>{invoice.date}</small></div><strong>{money(invoice.amount)}</strong><button className="icon-button" aria-label="Download invoice" onClick={() => saveCSV('roadgpt-invoice-'+invoice.id+'.csv',[['Plan','Cycle','Invoice date','Simulated amount (INR)'],[invoice.plan,invoice.cycle,invoice.date,invoice.amount]])}><ArrowDownToLine size={17}/></button></div>)}</Section></div></>
}

export function GroupTrips({account,signIn,plan,navigate,online,notify}) {
  const [groups,setGroups]=useState([])
  const [group,setGroup]=useState(null)
  const [choice,setChoice]=useState('')
  const [error,setError]=useState('')
  const [invite,setInvite]=useState('')
  const [join,setJoin]=useState(() => new URLSearchParams(location.hash.split('?')[1] || '').get('invite') || '')
  const [itinerary,setItinerary]=useState('')
  const [now,setNow]=useState(Date.now())
  const selection=useRef(choice)
  selection.current=choice

  async function refresh(id) {
    if (!account||!online) return
    try {
      const data=await api('/groups')
      setGroups(data.groups)
      if (id) {
        const next=await api('/groups/'+id)
        if (selection.current===id) setGroup(next)
      }
    } catch (failure) {setError(failure.message)}
  }
  useEffect(() => {
    if (!account||!online) return
    const socket=io()
    socket.on('group:changed',() => refresh(selection.current))
    refresh(selection.current)
    const timer=setInterval(() => {setNow(Date.now());refresh(selection.current)},30000)
    return () => {socket.disconnect();clearInterval(timer)}
  },[account,online])
  useEffect(() => {setGroup(null);setInvite('');refresh(choice)},[choice])
  useEffect(() => {if (group) setItinerary(group.itinerary)},[group?.id,group?.itinerary])

  async function act(path,body,method='POST') {
    setError('')
    try {return await api(path,{method,body})}
    catch (failure) {setError(failure.message);return null}
  }
  async function submitForm(event,path,method='POST') {
    event.preventDefault()
    const form=event.currentTarget
    const fields=readForm(event)
    const result=await act(path,fields,method)
    if (result) {form.reset();refresh(selection.current)}
    return result
  }

  return <><PageHeading eyebrow="TRIP COLLABORATION" title="Group trips" description="Share plans, checklists, messages, and expenses with your travel group."/>
    {!account?<Section title="Sign in for group trips"><button className="button primary align-start" onClick={signIn}>Sign in or create an account</button></Section>:!online?<Section title="Group trips need a connection"><Empty>Reconnect to open your groups and refresh shared plans.</Empty></Section>:<>
      <ErrorText>{error}</ErrorText>
      <div className="two-column"><Section title="Your groups">{groups.map(item => <button className={`button ${item.id===choice?'primary':'subtle'}`} key={item.id} onClick={() => setChoice(item.id)}><Users size={17}/>{item.name}<span className="muted">{item.role}</span></button>)}
        {plan==='Pro'?<form className="stack" onSubmit={async event => {const result=await submitForm(event,'/groups');if (result) setChoice(result.id)}}><label>New group name<input name="name" required maxLength="120"/></label><button className="button primary"><Plus size={16}/> Create group</button></form>:<button className="button subtle" onClick={() => navigate('subscription')}>View the Pro plan</button>}
        <form className="stack" onSubmit={async event => {
          event.preventDefault()
          const value=join.trim()
          const inviteToken=value.includes('invite=')?new URLSearchParams(value.split('?')[1]).get('invite'):value
          const result=await act('/groups/join',{token:inviteToken})
          if (result) {setChoice(result.id);setJoin('');history.replaceState(null,'','#groups')}
        }}><label>Invite link or code<input value={join} onChange={event => setJoin(event.target.value)} required/></label><button className="button subtle">Join group</button></form>
      </Section>
      {group&&<Section title={group.name}>
        <p className="muted">{group.members.map(item => item.name+' ('+item.role+')').join(', ')}</p>
        {group.role==='owner'&&<button className="button subtle align-start" onClick={async () => {const result=await act('/groups/'+group.id+'/invite',{});if (result) setInvite(location.origin+'/#groups?invite='+result.token)}}>Create 24-hour invite link</button>}
        {invite&&<label>Invite link<input value={invite} readOnly onFocus={event => event.target.select()}/></label>}
        <label>Shared itinerary<textarea value={itinerary} onChange={event => setItinerary(event.target.value)}/></label><button className="button subtle align-start" onClick={async () => {if (await act('/groups/'+group.id,{itinerary},'PATCH')) {notify('Itinerary updated');refresh(group.id)}}}>Save itinerary</button>
        <h3>Shared checklist</h3>
        {group.checklist.map((item,index) => <label className="check-row" key={index}><input type="checkbox" checked={item.done} onChange={async event => {await act('/groups/'+group.id,{checklist:group.checklist.map((entry,i) => i===index?{...entry,done:event.target.checked}:entry)},'PATCH');refresh(group.id)}}/>{item.label}</label>)}
        <form className="field-row" onSubmit={async event => {event.preventDefault();const form=event.currentTarget;const label=readForm(event).label.trim();if (label&&await act('/groups/'+group.id,{checklist:[...group.checklist,{label,done:false}]},'PATCH')) {form.reset();refresh(group.id)}}}><input name="label" aria-label="Shared checklist item" placeholder="New checklist item" required maxLength="200"/><button className="button subtle" aria-label="Add shared checklist item"><Plus size={16}/></button></form>
        <h3>Group messages</h3><div className="message-list">{group.messages.map(message => <div key={message.id}><strong>{message.name}</strong><p>{message.body}</p></div>)}{!group.messages.length&&<Empty>No messages yet.</Empty>}</div>
        <form className="field-row" onSubmit={event => submitForm(event,'/groups/'+group.id+'/messages')}><input name="body" aria-label="Message" placeholder="Write a message" required maxLength="2000"/><button className="button primary">Send</button></form>
        <h3>Shared expenses</h3>{group.expenses.map(item => <div className="record-row" key={item.id}><div className="record-main"><strong>{item.label}</strong><small>Paid by {item.paidBy}</small></div>{money(item.amount)}</div>)}
        <form className="form-grid" onSubmit={event => submitForm(event,'/groups/'+group.id+'/expenses')}><label>Expense<input name="label" required/></label><label>Amount (₹)<input name="amount" type="number" step="0.01" min="0.01" required/></label><button className="button subtle">Add shared expense</button></form>
        <h3>Temporary location sharing</h3><p className="muted">Share your current position with this group for 15 minutes. You can revoke access anytime.</p>
        {group.locations.filter(item => Number(item.expires)>now).map((item,index) => <p key={index}>{item.name} · {item.lat.toFixed(4)}, {item.lng.toFixed(4)}</p>)}
        <div className="button-row"><button className="button subtle" onClick={() => {
          if (!navigator.geolocation) {setError('Geolocation is unavailable');return}
          navigator.geolocation.getCurrentPosition(async ({coords}) => {if (await act('/groups/'+group.id+'/location',{lat:coords.latitude,lng:coords.longitude,consent:true},'PUT')) refresh(group.id)},failure => setError(failure.message),{timeout:15000})
        }}><MapPin size={16}/> Share my location</button><button className="button subtle" onClick={async () => {await act('/groups/'+group.id+'/location',undefined,'DELETE');refresh(group.id)}}>Revoke sharing</button></div>
      </Section>}
      </div></>}
  </>
}

export function SettingsPage({account,store,theme,setTheme,install,navigate,signIn,setAccount,admin,notify,localOnly}) {
  const [error,setError]=useState('')
  const [stats,setStats]=useState(null)
  const preferences=store.list('preferences').find(item => item.id==='main')
  useEffect(() => {
    if (admin&&account) api('/admin').then(setStats).catch(failure => setError(failure.message))
  },[admin,account])
  if (admin) return <><PageHeading eyebrow="WORKSPACE SETTINGS" title="Administration" description="View application activity counts."/><Section title="Workspace activity"><ErrorText>{error}</ErrorText>{stats&&<div className="metric-grid">{Object.entries(stats).map(([key,value]) => <Metric key={key} label={key.replaceAll('_',' ')} value={value}/>)}</div>}{!account&&<button className="button primary align-start" onClick={signIn}>Sign in</button>}</Section></>
  return <><PageHeading eyebrow="WORKSPACE SETTINGS" title="Settings" description="Manage your account, travel preferences, and app appearance."/>
    <div className="two-column"><Section title="Preferences"><label>Appearance<select value={theme} onChange={event => setTheme(event.target.value)}><option value="light">Light</option><option value="dark">Dark</option></select></label><form className="stack" key={preferences?.id||'new'} onSubmit={event => {event.preventDefault();store.save('preferences',{...readForm(event),id:'main'});notify('Preferences saved')}}><label>Preferred fuel type<select name="fuel" defaultValue={preferences?.fuel}>{fuelTypes.map(item => <option key={item}>{item}</option>)}</select></label><label>Travel preferences<textarea name="travel" defaultValue={preferences?.travel} placeholder="Default passenger needs, preferred stop types…"/></label><button className="button primary">Save preferences</button></form><div className="button-row"><button className="button subtle" onClick={install}>Install app</button>{!localOnly&&<><button className="button subtle" onClick={() => navigate('subscription')}>Subscriptions <ArrowUpRight size={15}/></button><button className="button subtle" onClick={() => navigate('admin')}>Administration <ArrowUpRight size={15}/></button></>}</div></Section>
      <Section title={localOnly?"Local workspace":"Account"}>{localOnly?<p>Trips, expenses, and checklists stay in this browser. Account sign-in and group sync require a RoadGPT server.</p>:!account?<button className="button primary align-start" onClick={signIn}>Sign in or create an account</button>:<>
        <p className="muted">{account.email}</p><form className="stack" onSubmit={async event => {event.preventDefault();try {const result=await api('/auth/me',{method:'PATCH',body:readForm(event)});setAccount(result.user);notify('Profile updated')} catch (failure) {setError(failure.message)}}}><label>Display name<input name="name" defaultValue={account.name} required maxLength="90"/></label><button className="button subtle">Update profile</button></form>
        <form className="stack" onSubmit={async event => {
          event.preventDefault()
          if (!confirm('Permanently delete your account and its synced records?')) return
          try {await api('/auth/me',{method:'DELETE',body:readForm(event)});await removeLocalAccount(account.id);setAccount(null);notify('Account deleted')}
          catch (failure) {setError(failure.message)}
        }}><label>Password to delete account<input name="password" type="password" required autoComplete="current-password"/></label><button className="button subtle danger-text">Delete account</button></form><ErrorText>{error}</ErrorText></>}</Section>
    </div></>
}

async function removeLocalAccount(id) {
  await new Promise((resolve,reject) => {
    const request=indexedDB.open('roadgpt',1)
    request.onupgradeneeded=() => request.result.createObjectStore('workspaces')
    request.onerror=() => reject(request.error)
    request.onsuccess=() => {
      const db=request.result
      const tx=db.transaction('workspaces','readwrite')
      tx.objectStore('workspaces').delete(id)
      tx.oncomplete=() => {db.close();resolve()}
      tx.onerror=() => {db.close();reject(tx.error)}
    }
  })
}
