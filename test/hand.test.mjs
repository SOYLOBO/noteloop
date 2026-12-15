import {test} from 'node:test'
import assert from 'node:assert/strict'
import {handProfile,stabilize,nutTracker} from '../src/hand.js'
const pts=[[.1,.4],[.1,.5],[.7,.39],[.7,.51]]
test('follows foreground at the lower edge of the neck and ignores a one-frame jump',()=>{
  const w=300,h=240
  function profile(at){
    const data=new Uint8ClampedArray(w*h*4)
    for(let x=at-18;x<at+18;x++)for(let y=105;y<150;y++)data.set([200,150,120,255],(x+y*w)*4)
    return handProfile(data,w,h,pts)
  }
  const keys=Array.from({length:31},(_,i)=>({t:i/30,auto:i>0,pts}))
  const profiles=keys.map((_,i)=>profile(i===15?225:120))
  const path=stabilize(keys,profiles)
  assert(path.every(({hand:[x,y,c]})=>Math.abs(x-.4)<.04&&y>.46&&y<.51&&c>.65))
  assert(!keys[0].hand)
})
test('a quiet interval fades the marker instead of moving it to a different fret',()=>{
  const keys=Array.from({length:45},(_,i)=>({t:i/30,auto:i>0,pts}))
  const rows=keys.map((_,i)=>{
    const row=new Float32Array(84)
    if(i<10||i>35)row[26]=1
    return row
  })
  const out=stabilize(keys,rows)
  assert(out[0].hand[2]>.9)
  assert(out[22].hand[2]<.1)
  assert(Math.abs(out[22].hand[0]-out[0].hand[0])<.01)
})
test('a compact neck tracker declines to follow an invisible nut',()=>{
  const follow=nutTracker(300,240,pts)
  assert.equal(follow(new Uint8Array(300*240)).lost,1)
})
