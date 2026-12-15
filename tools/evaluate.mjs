// Evaluate a local 22.05 kHz mono float32 file with the same inference path used by the website.
import fs from 'node:fs'
import {extract} from '../src/inference.js'
import {recognizer} from './recognize.mjs'
const model=await recognizer()
for(const path of process.argv.slice(2)){
  const raw=fs.readFileSync(path),a=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4)
  console.time(path)
  const output=await model.analyze(a)
  console.timeEnd(path)
  for(const mode of ['balanced','precise','sensitive']) {
    console.time(mode)
    const notes=extract(output,mode,process.env.INSTRUMENT || 'guitar')
    console.timeEnd(mode)
    console.log(mode,notes.length,notes.slice(0,25).map(n=>n.t.toFixed(2)+'/'+n.p).join(' '))
    fs.writeFileSync(path+'.'+mode+'.json',JSON.stringify(notes))
  }
}
model.dispose()
