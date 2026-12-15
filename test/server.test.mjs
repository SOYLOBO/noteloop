import {serve} from '../serve.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
const request=async(url,method='GET',headers={})=>{
  const response={headers:{},writeHead(n,h){this.status=n;Object.assign(this.headers,h)},setHeader(k,v){this.headers[k]=v},end(b){this.body=b}}
  await serve({url,method,headers},response)
  return response
}
test('static server supports WASM, audio ranges and a local home page', async()=>{
  assert((await request('/')).body.toString().includes('Noteloop'))
  assert.equal((await request('/engine/tfjs-backend-wasm.wasm','HEAD')).headers['Content-Type'],'application/wasm')
  const audio=await request('/amber.mp3','GET',{range:'bytes=8-19'})
  assert.equal(audio.status,206)
  assert.equal(audio.body.length,12)
})
test('static server declines uploads and files outside dist',async()=>{
  assert.equal((await request('/','POST')).status,405)
  assert.equal((await request('/%2E%2E/package.json')).status,404)
  assert.equal((await request('/assets/missing.js')).status,404)
})
