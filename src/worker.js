import * as tf from '@tensorflow/tfjs'
import {setWasmPaths,setThreadsCount} from '@tensorflow/tfjs-backend-wasm'
import {infer,extract} from './inference.js'
self.onmessage=async ({data})=>{
  try {
    const embedded=self.noteloopModel
    const root=embedded ? null : new URL('./engine/',self.location.href).href
    const unpack=value=>Uint8Array.from(atob(value),x=>x.charCodeAt(0))
    if(embedded) {
      const urls={}
      for(const [name,binary] of Object.entries(embedded.wasm)){
        urls[name]=URL.createObjectURL(new Blob([unpack(binary)],{type:'application/wasm'}))
      }
      setWasmPaths(urls)
    } else setWasmPaths(root)
    setThreadsCount(1)
    let accelerated=false
    try{accelerated=await tf.setBackend('wasm')}catch{}
    if(!accelerated)await tf.setBackend('cpu')
    await tf.ready()
    const g=await tf.loadGraphModel(embedded ? tf.io.fromMemory({
      modelTopology:embedded.graph.modelTopology,
      signature:embedded.graph.signature,
      weightSpecs:embedded.graph.weightsManifest[0].weights,
      weightData:unpack(embedded.weights).buffer
    }) : root+'model.json')
    const result=await infer(g,data.audio, p=>self.postMessage({progress:p*.94}))
    g.dispose()
    const notes=extract(result,data.mode,data.instrument,data.tuning)
    self.postMessage({progress:1})
    self.postMessage({notes,backend:tf.getBackend()})
  }catch(e){postMessage({error:e.message || 'Analysis failed'})}
}
