import express from 'express'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const app=express()
app.use('/RoadGPT/app',express.static('dist-pages'))
const server=app.listen(0,'127.0.0.1')
await once(server,'listening')
const url='http://127.0.0.1:'+server.address().port+'/RoadGPT/app/'
let browser
try {
  browser=await chromium.launch({...(process.env.ROADGPT_CHROMIUM?{executablePath:process.env.ROADGPT_CHROMIUM}:{})})
  const context=await browser.newContext({viewport:{width:390,height:840},isMobile:true,hasTouch:true})
  const failed=[]
  const calls=[]
  const waze=[]
  await context.route('https://embed.waze.com/**',async request=>{
    waze.push(new URL(request.request().url()))
    await request.fulfill({contentType:'text/html',body:'<p>Traffic map fixture</p>'})
  })
  await context.addInitScript(() => {
    window.LanguageModel={
      availability:async ()=>'available',
      create:async () => ({
        prompt:async messages => messages[0].content.some(item=>item.type==='image')?'Test model received a photo.':'Test model received text.',
        destroy:()=>{}
      })
    }
  })
  await context.route('https://routing.openstreetmap.de/**',async request => {
    calls.push(request.request().url())
    await request.fulfill({json:{code:'Ok',routes:[{distance:154000,duration:7535,
      geometry:{coordinates:[[72.8777,19.076],[73.408,18.7546],[73.8567,18.5204]]},
      legs:[{steps:[{distance:1500,name:'Expressway',maneuver:{type:'turn',modifier:'left',location:[73.1,18.9]}}]}]}]}})
  })
  await context.route('https://api.tomtom.com/traffic/services/5/incidentDetails?**',request=>request.fulfill({json:{incidents:[{
    geometry:{type:'Point',coordinates:[73.408,18.7546]},
    properties:{id:'route-closure-test',iconCategory:8,timeValidity:'present',events:[{description:'Road works closure test report'}]}
  },{
    geometry:{type:'Point',coordinates:[73.405,18.755]},
    properties:{id:'route-accident-test',iconCategory:1,timeValidity:'present',events:[{description:'Accident test report'}]}
  }]}}))
  await context.route('https://en.wikipedia.org/w/api.php?**',async request => {
    calls.push(request.request().url())
    await request.fulfill({json:{query:{pages:[
      {pageid:55,title:'Pune bus crash fixture',extract:'Example historical article for browser testing.',coordinates:[{lat:18.52,lon:73.85}],
        thumbnail:{source:'https://upload.wikimedia.org/placeholder.jpg'},pageimage:'Placeholder.jpg'}
    ]}}})
  })
  await context.route('https://upload.wikimedia.org/**',request=>request.fulfill({
    contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j5sAAAAASUVORK5CYII=','base64')
  }))
  const page=await context.newPage()
  page.on('pageerror',error=>failed.push(error.message))
  await page.goto(url)
  await page.getByRole('heading',{name:'The road is yours.'}).waitFor({timeout:10000})
  await page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(()=>true),
    new Promise((_,reject)=>setTimeout(()=>reject(new Error('Offline cache failed')),12000))
  ]))
  await page.getByRole('button',{name:'Plan a trip'}).click()
  await page.getByLabel('Trip name',{exact:true}).fill('Online route test')
  await page.getByRole('button',{name:'Calculate route'}).click()
  await page.getByText('Road route',{exact:true}).first().waitFor({timeout:10000})
  assert.equal(new URL(calls[0]).pathname.split(';').length,3)
  await page.getByRole('button',{name:'Save trip'}).click()
  await page.getByRole('status').filter({hasText:'Trip saved'}).waitFor({timeout:10000})
  await page.getByRole('button',{name:'Live alerts',exact:true}).click()
  await page.getByLabel('Route location').selectOption({label:'Destination'})
  assert.equal(waze.length,0)
  await page.getByRole('button',{name:'Show Waze Live Map'}).click()
  await page.frameLocator('iframe[title="Waze Live Map"]').getByText('Traffic map fixture').waitFor()
  assert.equal(waze[0].searchParams.get('lat'),'18.52040')
  assert.equal(waze[0].searchParams.get('lon'),'73.85670')
  await page.getByRole('button',{name:'Close Waze map'}).click()
  await page.getByLabel('TomTom API key').fill('test-browser-key')
  await page.getByRole('button',{name:'Enable traffic alerts'}).click()
  await page.getByRole('heading',{name:'Reported road closure',exact:true}).waitFor()
  await page.getByRole('heading',{name:'Reported accident',exact:true}).waitFor()
  await page.getByRole('link',{name:'India emergency response — 112'}).waitFor()
  await page.getByRole('link',{name:'IRC:SP:55 — work zones'}).waitFor()
  await page.goto(url+'#assistant')
  await page.getByRole('alert').filter({hasText:'1 road closure and 1 accident'}).waitFor()
  await page.getByLabel('Message',{exact:true}).fill('Any accidents or closures from Mumbai to Pune today?')
  await page.getByRole('button',{name:'Send',exact:true}).click()
  await page.getByText('Reported road closure near your route').waitFor()
  await page.getByText('Reported accident near your route').waitFor()
  await page.getByRole('button',{name:'Traffic details'}).click()
  await page.getByRole('button',{name:'Plan a route'}).click()
  await page.getByLabel('Destination',{exact:true}).fill('Nashik')
  await page.getByRole('button',{name:'Live alerts',exact:true}).click()
  await page.getByText('Calculate a road route or open a recorded GPX track to check its corridor.').waitFor()
  assert.equal(await page.getByRole('heading',{name:'Reported road closure',exact:true}).count(),0)
  assert.equal(await page.getByRole('button',{name:'Show Waze Live Map'}).count(),0)
  await page.goto(url+'#assistant')
  await page.getByRole('heading',{name:'Travel assistant',exact:true}).waitFor()
  await page.getByLabel('Message',{exact:true}).fill('There is thick fog near Pune')
  await page.getByRole('button',{name:'Send',exact:true}).click()
  await page.getByText('Reduced visibility',{exact:true}).waitFor()
  await page.getByRole('link',{name:'IRC:67 — road signs'}).waitFor()
  await page.getByRole('heading',{name:'Pune bus crash fixture',exact:true}).waitFor()
  await page.getByRole('link',{name:'Image source and license'}).waitFor()
  await page.getByRole('button',{name:'Enable on-device AI'}).click()
  await page.getByText('On-device AI ready for text and photos.').waitFor()
  await page.locator('input[type=file]').setInputFiles({name:'road.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j5sAAAAASUVORK5CYII=','base64')})
  await page.getByRole('button',{name:'Send',exact:true}).click()
  await page.getByText('Test model received a photo.',{exact:true}).waitFor()
  await context.setOffline(true)
  await page.goto(url+'#trips')
  await page.getByText('Online route test',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.deepEqual(failed,[])
  console.log('Pages smoke passed: mobile layout, multi-stop road route, offline saved route, description warnings, live fixture alerts, IRC references, linked history images, photo AI UI.')
} finally {
  await browser?.close()
  await new Promise(resolve=>server.close(resolve))
}
