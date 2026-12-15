import test from 'node:test'
import assert from 'node:assert/strict'
import {neckTracker,fretPoint} from '../src/motion.js'
import {anchorsAt} from '../src/visual.js'

test('frets use the calibrated nut and octave from either direction',()=>{
  const pts=[[230,100],[230,150],[40,40],[50,120]]
  assert.deepEqual(fretPoint(pts,0,0),pts[0])
  assert.deepEqual(fretPoint(pts,1,12),pts[3])
  const half=fretPoint(pts,.5,6)
  assert(half[0]>45&&half[0]<230)
  const frames=[{t:0,pts},{t:1,pts:pts.map(([x,y])=>[x+3,y+7])}]
  assert.deepEqual(anchorsAt(frames,.5)[0],[231.5,103.5])
})
test('moving, textured neck stays aligned and blank frames are flagged',()=>{
  const w=280,h=200,pts=[[.12,.2],[.12,.62],[.86,.18],[.86,.7]]
  const a=new Uint8Array(w*h)
  let seed=250
  for(let i=0;i<a.length;i++)a[i]=(seed=Math.imul(seed,1664525)+1013904223)>>>24
  const follow=neckTracker(a,w,h,pts)
  const translated=new Uint8Array(w*h)
  const by=2*w+3
  translated.set(a.subarray(0,a.length-by),by)
  const out=follow(translated)
  assert.equal(out.lost,0)
  out.pts.forEach(([x,y],i)=>{
    assert(Math.abs((x-pts[i][0])*w-3)<.2)
    assert(Math.abs((y-pts[i][1])*h-2)<.2)
  })
  assert(follow(new Uint8Array(w*h)).lost)
  assert.throws(()=>neckTracker(new Uint8Array(w*h),w,h,pts))
})
