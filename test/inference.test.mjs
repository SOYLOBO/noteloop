import test from 'node:test'
import assert from 'node:assert/strict'
import {refine} from '../src/dsp.js'

const sr = 22050
const note = (p,t=.22,score=.9,a=.62)=>({p,t,score,a,d:.36})

// Synthesize independently triggered, decaying harmonic tones so timing,
// fundamental and polyphony checks need no recordings or model downloads.
function tones(events){
  const audio = new Float32Array(sr)
  for(const {p,t,weak} of events){
    const f = 440*2**((p-69)/12)
    for(let i=Math.ceil(t*sr);i<audio.length;i++){
      const elapsed = i/sr-t
      const envelope = Math.min(1,elapsed*200)*Math.exp(-elapsed*6)
      for(let h=1;h<=12;h++){
        const level = weak&&h===1 ? .13 : h**(-.7)
        audio[i]+=envelope*level*Math.sin(2*Math.PI*f*h*elapsed)*.1
      }
    }
  }
  return audio
}

test('silence produces no notes, even if the model fires',()=>{
  assert.deepEqual(refine(new Float32Array(sr),sr,[note(55)]),[])
})

test('recover a quiet bass fundamental from lower odd harmonics',()=>{
  for(const p of [28,31,34,37]){
    const audio=tones([{p,t:.2,weak:true}])
    const out=refine(audio,sr,[note(p+12)],'balanced','bass')
    assert.deepEqual(out.map(n=>n.p),[p])
    assert.ok(Math.abs(out[0].t-.2)<.03)
  }
})

test('collapse duplicates around one pick but keep subsequent picks',()=>{
  const audio=tones([{p:57,t:.2},{p:57,t:.56}])
  const out=refine(audio,sr,[note(57,.18),note(57,.23),note(57,.55)])
  assert.deepEqual(out.map(n=>n.p),[57,57])
  assert.ok(out[0].t+out[0].d<=out[1].t+.001)
  assert.ok(out[1].t+out[1].d<=1)
})

test('a strong piano octave and third survive as simultaneous notes',()=>{
  const chord=[48,60,64]
  const audio=tones(chord.map(p=>({p,t:.2})))
  const out=refine(audio,sr,chord.map(p=>note(p)),'balanced','piano')
  assert.deepEqual(out.map(n=>n.p),chord)
  assert.equal(new Set(out.map(n=>n.t)).size,1)
})

test('a guitar chord survives and a weak overtone of a single pick is suppressed',()=>{
  const events=[40,47,52,56].map(p=>({p,t:.2}))
  const audio=tones([...events,{p:45,t:.68}])
  const ns=events.map(({p})=>note(p)).concat(note(45,.68),note(57,.68,.5,.23))
  const out=refine(audio,sr,ns,'balanced','guitar',[40,45,50,55,59,64])
  assert.deepEqual(out.map(n=>n.p),[40,47,52,56,45])
})

test('broadband attacks do not generate a chord from noise',()=>{
  let seed=1337
  const audio=Float32Array.from({length:sr},(_,i)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const t=i/sr%.5
    return t<.15 ? 0 : (seed/2**31-1)*Math.exp(-5*(t-.15))
  })
  assert.deepEqual(refine(audio,sr,[]),[])
})

test('run local model with the same WASM inference path as the worker',async()=>{
  const tf=await import('@tensorflow/tfjs')
  await import('@tensorflow/tfjs-backend-wasm')
  const {readFile}=await import('node:fs/promises')
  const {infer,extract}=await import('../src/inference.js')
  const dir=new URL('../node_modules/@spotify/basic-pitch/model/',import.meta.url)
  const meta=JSON.parse(await readFile(new URL('model.json',dir),'utf8'))
  const weights=await readFile(new URL(meta.weightsManifest[0].paths[0],dir))
  await tf.setBackend('wasm')
  const model=await tf.loadGraphModel(tf.io.fromMemory({
    modelTopology:meta.modelTopology,
    weightSpecs:meta.weightsManifest[0].weights,
    weightData:weights.buffer.slice(weights.byteOffset,weights.byteOffset+weights.length)
  }))
  try {
    const audio=tones([{p:57,t:.17},{p:62,t:.6}])
    let progress=0
    const result=await infer(model,audio,x=>{progress=x})
    assert.equal(progress,1)
    const out=extract(result,'balanced','guitar')
    assert.ok(out.some(n=>n.p===57&&Math.abs(n.t-.17)<.05))
    assert.ok(out.some(n=>n.p===62&&Math.abs(n.t-.6)<.05))
  }finally{
    model.dispose()
  }
})
