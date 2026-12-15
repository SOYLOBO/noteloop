import {test} from 'node:test'
import assert from 'node:assert/strict'
import {staffStep,drawHeads} from '../src/staff.js'
import {instruments,arrange} from '../src/music.js'

test('staff locations match concert pitch and octave-transposing guitar and bass clefs',()=>{
  assert.equal(staffStep(64,'cuatro'),0)
  assert.equal(staffStep(60,'cuatro'),-2)
  assert.equal(staffStep(63,'cuatro'),-1)
  assert.equal(staffStep(67,'cuatro'),2)
  assert.equal(staffStep(52,'guitar'),0)
  assert.equal(staffStep(31,'bass'),0)
  assert.equal(staffStep(43,'cello'),0)
})
test('concert B2 and B3 have the correct ledger lines and noteheads',()=>{
  let lines=0,heads=0
  const out=drawHeads({line:()=>lines++,head:()=>heads++},'cuatro',[{p:47},{p:59}],20,12,10,'black','blue',()=>false)
  assert.equal(lines,6);assert.equal(heads,2)
  assert.deepEqual(out.map(hit=>hit.y),[102,67])
})
test('cuatro uses five courses and respects a position hint',()=>{
  const tuning=instruments.cuatro.presets.Standard
  assert.deepEqual(tuning,[47,52,57,62,67])
  const [note]=arrange([{p:59,d:.16,t:0,handFret:7}],tuning,'cuatro')
  assert.equal(note.f,7)
  assert.equal(note.s,1)
})
