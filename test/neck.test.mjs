import {test} from 'node:test'
import assert from 'node:assert/strict'
import {locateNeck} from '../src/neck.js'

const w=652,h=330
function neck(mirror=false,frets=true){
  const gray=new Uint8Array(w*h).fill(34)
  const nut=98,scale=310
  const xs=Array.from({length:17},(_,i)=>Math.round(nut+2*scale*(1-2**(-i/12))))
  for(let x=nut;x<=xs.at(-1);x++){
    const span=56+(x-nut)*.04
    for(let y=0;y<h;y++){
      const r=(y-165)/span+.5
      if(r<0||r>1)continue
      const bar=frets&&xs.some(v=>Math.abs(x-v)<=1)
      let v=bar?221:22
      for(let j=0;j<6;j++)if(Math.abs((r-.09-.164*j)*span)<.88)v=bar?240:192
      gray[(mirror?w-x-1:x)+y*w]=v
    }
  }
  return gray
}
test('finds the nut and octave with either camera orientation',()=>{
  for(const mirror of [false,true]){
    const result=locateNeck(neck(mirror),w,h)
    assert.ok(result)
    const [a,b,c,d]=result.pts
    assert(a[1]<b[1]&&c[1]<d[1])
    assert(Math.abs(a[0]*w-(mirror?w-99:98))<6)
    assert(Math.abs(c[0]*w-(mirror?w-409:408))<12)
  }
})
test('leaves the overlay unaligned when the frame lacks a neck',()=>{
  assert.equal(locateNeck(new Uint8Array(w*h),w,h),null)
  assert.equal(locateNeck(neck(false,false),w,h),null)
  assert.equal(locateNeck(new Uint8Array(3),1,3),null)
})
