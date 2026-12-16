import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createApp } from '../server/index.js'

const app=await createApp({sqlitePath:':memory:'})
await new Promise(resolve => app.server.listen(0,'127.0.0.1',resolve))
const base='http://127.0.0.1:'+app.server.address().port
let browser
try {
  browser=await chromium.launch({
    ...(process.env.ROADGPT_CHROMIUM?{executablePath:process.env.ROADGPT_CHROMIUM}:{}),
    args:['--no-sandbox']
  })
  const context=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  const heading=name => page.getByRole('heading',{name,exact:true})
  const open=async (path,name) => {
    await page.goto(base+path)
    await heading(name).waitFor()
  }
  await open('/','The road is yours.')
  await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready, new Promise((_,reject) => setTimeout(() => reject(new Error('Offline cache did not activate')),15000))
  ]).then(() => true))
  await page.getByRole('button',{name:'Guest'}).click()
  await page.getByRole('button',{name:'Sign in or create account'}).click()
  await page.getByRole('button',{name:'Create account',exact:true}).click()
  await page.getByLabel('Name',{exact:true}).fill('Browser Tester')
  await page.getByLabel('Email',{exact:true}).fill('browser@example.test')
  await page.getByLabel('Password',{exact:true}).fill('browser-test-passphrase')
  await page.getByRole('button',{name:'Create account',exact:true}).last().click()
  await page.getByRole('button',{name:'Done',exact:true}).click()
  await page.getByRole('button',{name:'Plan a trip'}).click()
  await heading('Plan a trip').waitFor()
  await page.getByLabel('Trip name').fill('Ghats smoke trip')
  await page.getByRole('button',{name:'Add stop'}).click()
  await page.getByLabel('Stop 2',{exact:true}).fill('Panvel')
  await page.getByRole('button',{name:'Calculate route'}).click()
  await page.getByRole('button',{name:'Save trip'}).click()
  await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor()
  await pollRecords(page,records => records.some(row => row.body.title==='Ghats smoke trip' && row.body.stops.includes('Panvel')))

  await context.setOffline(true)
  await open('/#checklist','Travel checklist')
  await page.getByRole('textbox',{name:'Checklist item',exact:true}).fill('Charge the phone')
  await page.getByRole('button',{name:'Add checklist item'}).click()
  await page.getByText('Charge the phone',{exact:true}).waitFor()
  await page.getByRole('checkbox',{name:'Charge the phone'}).check()
  await open('/#expenses','Expense manager')
  await page.getByLabel('Description',{exact:true}).fill('Offline parking')
  await page.getByLabel('Amount (₹)',{exact:true}).fill('150')
  await page.getByRole('button',{name:'Save expense'}).click()
  await page.getByText('Offline parking',{exact:true}).waitFor()
  await page.reload()
  await page.getByText('Offline parking',{exact:true}).waitFor()
  await context.setOffline(false)
  await pollRecords(page,records => records.some(row => row.body.label==='Offline parking') && records.some(row => row.body.label==='Charge the phone' && row.body.done))

  await open('/#garage','Vehicle garage')
  await page.getByRole('button',{name:'Add vehicle'}).click()
  await page.getByLabel('Make',{exact:true}).fill('Tata')
  await page.getByLabel('Model',{exact:true}).fill('Nexon')
  await page.getByRole('button',{name:'Save vehicle'}).click()
  await page.getByRole('heading',{name:'Tata Nexon',exact:true}).waitFor()
  await pollRecords(page,records => records.some(row => row.body.model==='Nexon'))

  await open('/#reports','Travel reports')
  await page.locator('.recharts-surface').first().waitFor()
  await open('/#assistance','Road assistance')
  await page.getByLabel('Report name').fill('Local test incident')
  await page.getByLabel('Location',{exact:true}).fill('Panvel')
  await page.getByLabel('Report type',{exact:true}).selectOption('Accident report')
  await page.getByLabel('Report severity',{exact:true}).selectOption('Red alert')
  await page.getByLabel('Details',{exact:true}).fill('Test report for this workspace.')
  await page.getByRole('button',{name:'Save local report'}).click()
  await page.getByRole('button',{name:'View road alerts'}).click()
  await page.getByRole('button',{name:/Local test incident.*Unverified local report/}).waitFor()
  await page.getByRole('button',{name:'Close dialog'}).click()

  const mobile=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1})
  const phone=await mobile.newPage()
  await phone.goto(base)
  await phone.getByRole('heading',{name:'The road is yours.'}).waitFor()
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth<=innerWidth),true)
  await phone.getByRole('navigation',{name:'Mobile navigation'}).getByRole('button',{name:'Plan'}).click()
  await phone.getByRole('heading',{name:'Plan a trip',exact:true}).waitFor()
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth<=innerWidth),true)
  assert.deepEqual(errors,[])
  console.log('Browser smoke passed: registration, multi-stop planning, offline reload, checklist and expense sync, garage, reports, local red alerts, and mobile navigation.')
} finally {
  await browser?.close()
  await app.close()
}

async function pollRecords(page,predicate) {
  const deadline=Date.now()+15000
  while (Date.now()<deadline) {
    const records=await page.evaluate(async () => {
      try {
        const result=await fetch('/api/records')
        return result.ok?(await result.json()).records:[]
      } catch {return []}
    })
    if (predicate(records)) return
    await new Promise(resolve => setTimeout(resolve,180))
  }
  throw new Error('Expected records did not sync to the server')
}
