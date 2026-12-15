// The model's training input is 22,050 Hz mono. Evaluate overlapped windows
// separately so temporary tensors don't grow with the length of the recording.
import * as tf from '@tensorflow/tfjs'
import {outputToNotesPoly} from '@spotify/basic-pitch'
import {refine} from './dsp.js'

export const sampleRate = 22050
const size = 43844, stride = size - 30 * 256, trim = 15, framesPerStep = 142
export async function infer(graph, audio, progress = () => {}) {
  const frames=[],onsets=[], buf=new Float32Array(size)
  for (let i=0; i<audio.length; i+=stride) {
    buf.fill(0)
    const start=i-trim*256
    buf.set(audio.subarray(Math.max(0,start),start+size),Math.max(0,-start))
    tf.tidy(()=>{
      const signals = graph.execute(tf.tensor3d(buf,[1,size,1]),['Identity_1','Identity_2'])
      for (let p=0;p<2;p++) {
        const mat=signals[p].dataSync()
        const dest=p ? onsets : frames
        for(let j=trim;j<trim+framesPerStep;j++) {
          if (dest.length*stride/framesPerStep>=audio.length) break
          dest.push(mat.slice(j*88,(j+1)*88))
        }
      }
    })
    progress(Math.min(1,(i+stride)/audio.length))
  }
  return {frames,onsets,audio,duration:audio.length/sampleRate}
}
export function extract({frames,onsets,audio,duration},mode='balanced',instrument='guitar',tuning=[]){
  if(frames.length<7)return []
  const [attack,hold,length]=({balanced:[.43,.26,5],precise:[.55,.36,7],sensitive:[.32,.19,4]})[mode]
  // Keep time in the original samples, accounting for Basic Pitch overlap.
  const sec=stride/(sampleRate*framesPerStep)
  const out=outputToNotesPoly(frames,onsets,attack,hold,length,false,null,null,false,7)
  const notes=out.map(n=>{
    const t=Math.max(0,n.startFrame*sec)
    const strength=Math.max(...onsets.slice(Math.max(0,n.startFrame-2),n.startFrame+3).map(row=>row[n.pitchMidi-21]))
    return {t,d:Math.min(duration-t,n.durationFrames*sec),p:n.pitchMidi,a:n.amplitude,score:strength}
  }).filter(n=>n.d>=.045).sort((a,b)=>a.t-b.t||a.p-b.p)
  return audio ? refine(audio,sampleRate,notes,mode,instrument,tuning) : notes
}
