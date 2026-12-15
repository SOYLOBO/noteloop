import test from 'node:test'
import {detailBox} from '../tools/picking/crop.mjs'
import assert from 'node:assert/strict'
import {cuesFor, timedCues} from '../tools/picking/cues.mjs'

const pluck = (t,s) => ({t, s, f: 0, p:[40,45,50,55,59,64][s]})
test('picking suggestions preserve pairs and do not trigger again on ringing notes', () => {
  const notes = [pluck(0,5), pluck(.01,1), pluck(.13,3), pluck(.15,4)]
  const cues = timedCues(cuesFor(notes, []))
  assert.deepEqual(cues.map(c=>c.fingers), ['PA','IM'])
  assert.equal(cues[0].end, .13)
  assert(cues.every(c=>c.basis==='strings'))
})
test('independent motion can change the suggestion on the same string', () => {
  const rows = [3,1,2].map((digit,i) => ({
    t:i*.4, motion:[0,1,2,3].map(j=>j === digit ? .09 : 0)
  }))
  const cues = cuesFor(rows.map(row=>pluck(row.t,4)), rows)
  assert.deepEqual(cues.map(c=>c.fingers), ['A','I','M'])
})
test('overfull gestures are unassigned and edited finger counts are validated', () => {
  const cues = cuesFor([0,1,2,3,4].map(i=>pluck(0,i)), [])
  assert.equal(cues[0].fingers,'?????')
  assert.throws(()=>timedCues([{...cues[0],fingers:'P'}]),/per note/)
})

test('the inset frames all four tips and stays within the selected crop',()=>{
  const roi=[20,40,640,480]
  const frames=[{},...Array.from({length:5},(_,i)=>({
    points:Array.from({length:21},(_,j)=>[300+8*i,144+10*j])
  }))]
  const [x,y,w,h]=detailBox(frames,roi)
  assert(x>=20 && y>=40 && w<640 && h<480 && x+w<=660 && y+h<=520)
  assert(x<300 && x+w>332 && y<184 && y+h>304)
  assert.deepEqual(detailBox([{}],roi),roi)
})
