import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pitch,parsePitch,instruments,arrange,detectTuning,resolveTuning,detectChords} from '../src/music.js'

const regular=instruments.guitar.presets.Standard
const strum=(pitches,t=0,d=.8)=>pitches.map((p,id)=>({p,t,d,id}))
const playGuitar=notes=>arrange(notes,regular,'guitar')

test('all MIDI notes round trip including C-1 and G9',()=>{
  for (let i=0;i<=127;i++) assert.equal(parsePitch(pitch(i)),i)
  assert.equal(pitch(37,false),'C#')
  assert.equal(parsePitch(' C#4 '),61)
  assert.equal(parsePitch('D♭4'),61)
  assert.equal(parsePitch('b♯3'),60)
  assert.equal(parsePitch('Cb4'),59)
  for (const bad of ['C-2','G#9','C','H4','12','4D4',null]) assert.equal(parsePitch(bad),null)
})

test('guitar assignments handle open chords and lower position barre chords',()=>{
  const notes=strum([40,47,52,55,59,64])
  const copy=structuredClone(notes)
  const result=playGuitar(notes)
  assert.deepEqual(result.map(n=>n.f),[0,2,2,0,0,0])
  assert.deepEqual(result.map(n=>n.s),[0,1,2,3,4,5])
  assert.deepEqual(notes,copy)
  assert.deepEqual(playGuitar(strum([48,52,55,60,64])).map(n=>n.f),[3,2,0,1,0])
  assert.deepEqual(playGuitar(strum([41,48,53,57,60,65])).map(n=>n.f),[1,3,3,2,1,1])
  const low=instruments.guitar.presets['Low A']
  assert.deepEqual(arrange(strum([36,43,52]),low,'guitar').map(n=>n.f),[3,3,5])
})

test('re-entrant ukulele keeps physical string ordering',()=>{
  const tuning=instruments.ukulele.presets.Standard
  const notes=arrange(strum([67,60,64,72]),tuning,'ukulele')
  assert.deepEqual(notes.map(n=>n.p),[60,64,67,72])
  assert.deepEqual(notes.map(n=>n.s),[1,2,0,3])
  assert.deepEqual(notes.map(n=>n.f),[0,0,0,3])
})

test('infeasible pitches and excess simultaneous notes survive without duplicate strings',()=>{
  const result=playGuitar(strum([26,40,45,50,55,59,64,65,106]))
  assert.equal(result.length,9)
  const assigned=result.filter(n=>n.s!==null)
  assert.equal(assigned.length,6)
  assert.equal(new Set(assigned.map(n=>n.s)).size,6)
  assert.equal(result[0].f,null)
  assert.equal(result.at(-1).f,null)
  for (const n of assigned) assert.equal(regular[n.s]+n.f,n.p)
})

test('valid string locks take priority and impossible positions cannot displace them',()=>{
  const notes=[{t:0,d:.5,p:52,lockS:1},{t:.01,d:.5,p:50},{t:.02,d:.5,p:64,lockS:6}]
  const result=playGuitar(notes)
  assert.equal(result[0].s,1)
  assert.equal(result[0].f,7)
  assert.equal(result[1].s,2)
  assert.equal(result[2].s,null)
})

test('avoid clashing with a ringing string when possible and separate editable and playback duration',()=>{
  const chords=playGuitar([{t:.1,d:1,p:66},{t:0,d:1,p:64}])
  assert.notEqual(chords[0].s,chords[1].s)
  const muted=playGuitar([{t:0,d:.8,p:40},{t:.2,d:.8,p:41}])
  assert.equal(muted[0].d,.8)
  assert.equal(muted[0].end,.2)
  assert.equal(muted[1].end,1)
})

test('piano and pitch-only scores stay chromatic',()=>{
  for (const k of ['piano','other']) {
    const result=arrange(strum([21,60,108]),[],k)
    assert.ok(result.every(n=>n.s===null && n.f===null && n.end===.8))
  }
})

test('chord labels handle inversion, roll, seventh and changes',()=>{
  const notes=[...strum([52,55,60]),...strum([48,52,55],.6),...strum([45,52,57,60],1.2),...strum([50,54,57,60],2.4)]
  assert.deepEqual(detectChords(notes),[{t:0,name:'C'},{t:1.2,name:'Am'},{t:2.4,name:'D7'}])
  const roll=strum([40,47,55,59]).map((n,i)=>({...n,t:.2*i}))
  assert.deepEqual(detectChords(roll),[{t:0,name:'Em'}])
  const scale=strum([60,62,64,65,67,69,71,72],0,.15).map((n,i)=>({...n,t:.19*i}))
  assert.deepEqual(detectChords(scale),[])
  assert.deepEqual(detectChords(strum([45,52])),[])
  assert.deepEqual(detectChords([]),[])
})

test('weak, isolated and out-of-range bass notes do not force a tuning',()=>{
  const repeats=p=>[...strum([p]),...strum([p],.6)]
  for(const notes of [[],strum([38]),repeats(38).map(n=>({...n,score:.1})),repeats(40),repeats(21)]){
    const result=detectTuning(notes,'guitar')
    assert.equal(result.name,'Standard')
    assert.equal(result.fit,'uncertain')
  }
  assert.equal(detectTuning(repeats(38),'guitar').name,'Drop D')
  assert.equal(detectTuning(repeats(33),'guitar').name,'Low A')
  assert.equal(detectTuning(repeats(23),'bass').name,'5-string')
  assert.equal(detectTuning(repeats(55),'ukulele').name,'Low G')
  assert.equal(detectTuning(repeats(21),'piano'),null)
  assert.equal(detectTuning(repeats(21),'other'),null)
})
test('auto-detect distinguishes all preset open-string runs, including a single pass',()=>{
  for(const [instrument,spec] of Object.entries(instruments)){
    for(const [name,tuning] of Object.entries(spec.presets)){
      if(!tuning.length)continue
      for(const count of [1,3]){
        const raw=Array.from({length:count},(_,j)=>tuning.map((p,i)=>({p,t:i*.45+j*4,d:.6}))).flat()
        const result=detectTuning(raw,instrument)
        assert.equal(result.name,name,instrument+' '+name)
        assert.deepEqual(result.tuning,tuning)
        assert(!result.alternatives.some(alt=>alt.name===name))
      }
    }
  }
})
test('a deliberate preset or custom layout always takes priority',()=>{
  const raw=[...strum([38]),...strum([38],1)]
  for(const preset of ['Standard','Custom','Drop C']){
    const setup={instrument:'guitar',tuning:instruments.guitar.presets[preset]||[36,43,50],preset}
    assert.deepEqual(resolveTuning(setup,raw),{...setup,autoTuning:null})
  }
  const auto=resolveTuning({instrument:'guitar',preset:'Auto',tuning:[]},raw)
  assert.equal(auto.preset,'Drop D')
  assert.equal(auto.autoTuning.fit,'possible')
  assert(auto.autoTuning.alternatives.length)
})
