import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

test('both distributions carry the project, model, library and font notices',async()=>{
  const text=await readFile('dist/licenses.txt','utf8')
  const page=await readFile('offline/Noteloop.html','utf8')
  for(const value of ['SOYLOBO and Noteloop contributors','@spotify/basic-pitch 1.0.1',
    '@tensorflow/tfjs-backend-wasm','Noto Music','SIL OPEN FONT LICENSE',
    'David Bau','Mozilla Public License','mediabunny/-/mediabunny-']) {
    assert(text.includes(value), value)
    assert(page.includes(value), value)
  }
})
