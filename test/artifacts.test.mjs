import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'

async function runWorker(standalone){
  const assets=[]
  async function localFetch(path){
    if(String(path).startsWith('blob:'))return fetch(path)
    assert.equal(standalone,false,'The standalone worker requested an external URL')
    const url=new URL(path.url||path)
    assert.equal(url.origin,'https://example.invalid')
    assert(url.pathname.startsWith('/dist/engine/'))
    assets.push(url.pathname)
    const body=await readFile('.'+url.pathname)
    const mime=url.pathname.endsWith('.wasm')?'application/wasm':url.pathname.endsWith('.json')?'application/json':'application/octet-stream'
    return new Response(body,{headers:{'Content-Type':mime}})
  }
  let outcome
  const ctx={console,URL,navigator:{userAgent:'Mozilla/5.0',hardwareConcurrency:4},
    location:{href:standalone?'blob:null/mock':'https://example.invalid/dist/worker.js'},
    setTimeout,clearTimeout,performance,importScripts(){},fetch:localFetch,
    Response, Request, Headers,Blob,File,TextDecoder, TextEncoder,atob,btoa,crypto,
    postMessage(msg){if(!('progress' in msg))outcome=msg}}
  vm.createContext(ctx)
  vm.runInContext('globalThis.self=globalThis; globalThis.WorkerGlobalScope=Object',ctx)
  let code
  if(standalone){
    const page=await readFile('offline/Noteloop.html','utf8')
    const match=page.match(/atob\('([A-Za-z0-9+\/=]+)'\)/)
    assert(match)
    code=Buffer.from(match[1],'base64').toString()
  } else code=await readFile('dist/worker.js','utf8')
  vm.runInContext(code,ctx,{filename:'worker.js'})
  await vm.runInContext(`
    const tone=Float32Array.from({length:22050},(_,n)=>Math.sin(n*2*Math.PI*220/22050)*.48)
    self.onmessage({data:{instrument:'piano',tuning:[],mode:'balanced',audio:tone}})
  `,ctx)
  assert.equal(outcome.error,undefined)
  assert.equal(outcome.backend,'wasm')
  assert(outcome.notes.some(n=>n.p===57))
  assert(standalone?assets.length===0:assets.length>=3)
  return JSON.stringify(outcome.notes)
}
test('the static and single-file builds run the same recognizer with bundled assets',async()=>{
  assert.equal(await runWorker(false),await runWorker(true))
})
