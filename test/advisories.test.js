import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { loadAdvisories } from '../server/advisories.js'

test('publishes sourced current advisories and filters expired or malformed entries', async t => {
  const dir=await mkdtemp(join(process.cwd(),'test-results-advisories-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const target=join(dir,'advisories.geojson')
  const valid={type:'Feature',geometry:{type:'Point',coordinates:[73.12,18.99]},properties:{
    name:'Test closure',type:'Road closure',severity:'Red alert',description:'Integration test record',
    source:'Test issuing source',sourceUrl:'https://example.test/notice',
    updatedAt:new Date(Date.now()-60000).toISOString(),expiresAt:new Date(Date.now()+60000).toISOString()
  }}
  const invalid={...valid,properties:{...valid.properties,sourceUrl:'javascript:alert(1)'}}
  const expired={...valid,properties:{...valid.properties,expiresAt:valid.properties.updatedAt}}
  await writeFile(target,JSON.stringify({type:'FeatureCollection',features:[valid,invalid,expired]}))
  const output=await loadAdvisories(target)
  assert.equal(output.length,1)
  assert.equal(output[0].sourceUrl,'https://example.test/notice')
  assert.deepEqual([output[0].lat,output[0].lng],[18.99,73.12])
})
