// Sounding MIDI pitches, in physical order from the bass side of the neck.
// Re-entrant tunings deliberately do not sort by pitch. On fretless instruments
// f is the semitone distance from the open string, not a physical fret marker.
export const instruments = {
  guitar: {
    name: 'Guitar', frets: 24,
    presets: {
      Standard: [40,45,50,55,59,64],
      'Drop D': [38,45,50,55,59,64],
      'Half step down': [39,44,49,54,58,63],
      'Whole step down': [38,43,48,53,57,62],
      'Drop C#': [37,44,49,54,58,63],
      'Drop C': [36,43,48,53,57,62],
      'Drop B': [35,42,47,52,56,61],
      'Open D': [38,45,50,54,57,62],
      'Open E': [40,47,52,56,59,64],
      'Open A': [40,45,52,57,61,64],
      'Double drop D': [38,45,50,55,59,62],
      'Open G': [38,43,50,55,59,62],
      DADGAD: [38,45,50,55,57,62],
      'Low A': [33,40,47,52,55,59],
      '7-string': [35,40,45,50,55,59,64]
    }
  },
  bass: {
    name: 'Bass', frets: 24,
    presets: {
      Standard: [28,33,38,43],
      'Drop D': [26,33,38,43],
      'Half step down': [27,32,37,42],
      'Whole step down': [26,31,36,41],
      'Drop C': [24,31,36,41],
      '5-string': [23,28,33,38,43],
      '6-string': [23,28,33,38,43,48]
    }
  },
  // Each line represents a pair of strings played as a single course.
  cuatro: {name:'Puerto Rican cuatro', frets:20, presets:{
    Standard:[47,52,57,62,67], 'Half step down':[46,51,56,61,66],
    'Whole step down':[45,50,55,60,65]
  }},
  ukulele: {
    name: 'Ukulele', frets: 18,
    presets: {
      Standard: [67,60,64,69],
      'Low G': [55,60,64,69],
      Baritone: [50,55,59,64],
      'D tuning': [69,62,66,71]
    }
  },
  piano: {name: 'Piano', frets: 0, presets: {Standard: []}},
  violin: {name: 'Violin', frets: 29, presets: {
    Standard: [55,62,69,76], 'Cross A': [57,64,69,76], 'Cross G': [55,62,67,74],
    'Half step down': [54,61,68,75], 'Whole step down': [53,60,67,74]
  }},
  mandolin: {name: 'Mandolin', frets: 22, presets: {
    Standard: [55,62,69,76], 'Cross A': [57,64,69,76], 'Cross G': [55,62,67,74],
    'Half step down': [54,61,68,75], 'Whole step down': [53,60,67,74]
  }},
  cello: {name: 'Cello', frets: 28, presets: {
    Standard: [36,43,50,57], 'C G D G': [36,43,50,55],
    'Half step down': [35,42,49,56], 'Whole step down': [34,41,48,55]
  }},
  other: {name: 'Other', frets: 24, presets: {Standard: []}}
}

const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
const white = {C:0, D:2, E:4, F:5, G:7, A:9, B:11}
export function pitch(midi, octave=true) {
  if (!Number.isInteger(midi) || midi<0 || midi>127) return ''
  return names[midi%12] + (octave ? Math.floor(midi/12)-1 : '')
}
export function parsePitch(value) {
  const parts = /^([A-Ga-g])([#♯b♭]?)(-?\d{1,2})$/.exec(String(value).trim())
  if (!parts) return null
  const [, letter, accidental, octave] = parts
  const semitone = !accidental ? 0 : /[#♯]/.test(accidental) ? 1 : -1
  const midi = 12*(Number(octave)+1) + white[letter.toUpperCase()] + semitone
  return midi>=0 && midi<=127 ? midi : null
}
const chronological = (a,b) => a.t-b.t || a.p-b.p
const confidence = n => Math.min(1, Math.max(0, n.score ?? n.a ?? .75))

// Compare a bounded set of common tunings. Audio gives us pitches, not string
// identities. Repeated lows constrain range, and sustained open pitches and
// playable simultaneous shapes help distinguish presets that share a bass.
export function detectTuning(notes,instrument) {
  const spec=instruments[instrument]
  const standard=spec?.presets.Standard
  if(!standard?.length)return null
  const pitches=new Map()
  const clean=notes.filter(n=>Number.isInteger(n.p)&&Number.isFinite(n.t)&&n.d>=.08&&
    confidence(n)>=.3&&(n.a??1)>=.1).sort(chronological)
  for(const n of clean){
    const h=pitches.get(n.p)||{last:-Infinity,count:0,time:0}
    if(n.t-h.last<=.14)continue
    h.last=n.t
    h.count++
    h.time+=Math.min(1,n.d)
    pitches.set(n.p,h)
  }
  const repeated=[...pitches].filter(([,h])=>h.count>=2&&h.time>=.22).map(([p])=>p)
  const bottom=Math.min(...Object.values(spec.presets).flat())
  // Ignore out-of-range subharmonics if there is a much stronger playable
  // bass. A pair of octave errors shouldn't veto the whole recording.
  const reliable=repeated.filter(p=>p>=bottom)
  const minimum=Math.min(...(reliable.length&&Math.max(...reliable.map(p=>pitches.get(p).count))>=5?reliable:repeated))
  const sets=Object.entries(spec.presets)
  const belowRange=minimum<bottom
  const supportedBass=!belowRange&&minimum<Math.min(...standard)
  const openWeight=p=>{
    const h=pitches.get(p)
    if(!h)return 0
    return .35+.35*Math.min(1,h.count/3)+.30*Math.min(1,h.time/.9)
  }
  // Sample chord attacks across the whole clip to keep phone latency bounded.
  // Strip string locks since they describe the old tuning of an edited lesson.
  const chords=groupAttacks(clean,.09).filter(g=>g.notes.length>=2&&g.notes.length<=8)
  const sample=[]
  for(let i=0;i<Math.min(32,chords.length);i++){
    const group=chords[Math.floor(i*chords.length/Math.min(32,chords.length))]
    sample.push({notes:group.notes.map(({lockS,...n})=>n)})
  }
  const ranked=[]
  for(const [name,tuning] of sets){
    const base=Math.min(...tuning)
    if(!belowRange&&base>minimum)continue
    const changed=tuning.length===standard.length?
      tuning.filter((p,i)=>p!==standard[i]).length:3+Math.abs(tuning.length-standard.length)
    const matches=tuning.filter(p=>pitches.has(p)).length
    const repeats=tuning.filter(p=>repeated.includes(p)).length
    const complete=matches===tuning.length
    const open=tuning.reduce((n,p)=>n+openWeight(p),0)
    // Penalize a shape only when its notes would collide or stretch far apart.
    let penalty=0
    for(const group of sample){
      const best=shapes(group,tuning,spec.frets)[0]
      penalty+=Math.min(4, best.cost*.36+2*(group.notes.length-best.picks.length))
    }
    let score=6*open/tuning.length-.17*changed-penalty/Math.max(1,sample.length)
    if(name==='Standard')score+=.45
    if(complete){
      score+=.85
      // A run through every string can reveal a five-, six- or seven-string
      // instrument even if each note was plucked only once.
      if(pitches.size===tuning.length)score+=1.45
    }
    if(minimum===base)score+=.85
    if(base<minimum&&Number.isFinite(minimum))score-=.17*Math.min(5,minimum-base)
    if(tuning.length>standard.length&&!supportedBass&&!complete)score-=1
    ranked.push({name,tuning:[...tuning],matches,repeats,complete,score})
  }
  ranked.sort((a,b)=>b.score-a.score)
  const first=ranked[0]
  const fallback=belowRange||(!supportedBass&&!first.complete&&
    (first.repeats<2||pitches.size<3))
  // A melody high on the neck can fit many tunings. Do not infer alternate
  // open strings from a few isolated pitches, or from a single low artifact.
  const winner=fallback?ranked.find(r=>r.name==='Standard'):first
  const gap=winner.score-(ranked.find(r=>r!==winner)?.score??-Infinity)
  const close=gap<.7
  const alternatives=ranked.filter(r=>r!==winner).slice(0,2).map(({name,tuning})=>({name,tuning}))
  const fit=fallback?'uncertain':close||winner.repeats<3?'possible':'likely'
  let reason
  if(belowRange)reason='Repeated '+pitch(minimum)+' falls below every preset. Using Standard as a starting point.'
  else if(fallback)reason='Too few distinctive pitches to identify the tuning. Using Standard for now.'
  else {
    const evidence=[]
    if(supportedBass)evidence.push('Repeated '+pitch(minimum)+' is below standard '+pitch(Math.min(...standard))+'.')
    if(winner.matches>1)evidence.push('Heard '+winner.matches+' of '+winner.tuning.length+' open-string pitches.')
    if(close)evidence.push('Several tunings fit this passage.')
    else if(winner.repeats<3)evidence.push('More open strings would help confirm it.')
    reason=evidence.join(' ')
  }
  return {name:winner.name,tuning:winner.tuning,fit,reason,alternatives}
}

// Resolve only an explicit auto request. An explicit Standard or Custom
// selection must survive import even when a lower pitch is detected.
export function resolveTuning(setup,notes){
  const auto=setup.preset==='Auto'?detectTuning(notes,setup.instrument):null
  return auto?{instrument:setup.instrument,preset:auto.name,tuning:auto.tuning,autoTuning:auto}:
    {...setup,autoTuning:null}
}
// Simultaneous attacks share a single assignment. Group from a fixed first
// attack so a flurry of short but distinct notes cannot chain into one chord.
function groupAttacks(notes, tolerance=.055) {
  const groups=[]
  for (const note of notes) {
    const previous=groups.at(-1)
    if (!previous || note.t-previous.t>tolerance) groups.push({t:note.t, notes:[note]})
    else previous.notes.push(note)
  }
  return groups
}

function shapes(group, tuning, limit) {
  // Place explicit edits and constrained lower pitches first. A string cannot
  // be used twice in a strum, even if one of the original pitches is noisy.
  const choices=group.notes.map(n=>{
    const strings=[]
    for (let s=0;s<tuning.length;s++) {
      if (Number.isInteger(n.lockS) && n.lockS!==s) continue
      const f=n.p-tuning[s]
      if (Number.isInteger(f) && f>=0 && f<=limit) strings.push({n,s,f})
    }
    return {n, strings, locked:Number.isInteger(n.lockS)}
  }).sort((a,b)=>b.locked-a.locked || a.strings.length-b.strings.length ||
    confidence(b.n)-confidence(a.n) || a.n.p-b.n.p)
  let options=[{picks:[], used:0, cost:0, low:Infinity, high:0}]
  for (const {n,strings,locked} of choices) {
    if (!strings.length) continue
    let next=[]
    for (const o of options) {
      let assigned=false
      for (const pick of strings) {
        const {s,f}=pick
        if (o.used & (1<<s)) continue
        const low=f ? Math.min(o.low,f) : o.low, high=Math.max(o.high,f)
        let cost=o.cost + (f ? .24+.093*f+.036*Math.max(0,f-9)**2 : 0)
        // Optional observed hand position is a soft preference. An open
        // course can ring while the hand is high on the neck.
        if (Number.isFinite(n.handFret)) cost+=f ? .89*Math.max(0,Math.abs(f-n.handFret)-.9) : .72
        const strain=span=>Math.max(0,span-3)**2*1.7
        cost+=strain(high-low)-strain(o.high-o.low)
        for (const old of o.picks) {
          // Allow crossing voices when a re-entrant tuning calls for one.
          if ((old.n.p-n.p)*(tuning[old.s]-tuning[s])<0) cost+=.75
        }
        next.push({picks:[...o.picks,pick],used:o.used|(1<<s),low,high,cost})
        assigned=true
      }
      if (!assigned) next.push({...o,cost:o.cost+(locked ? 1000 : 100+confidence(n))})
    }
    // Bound work on dense piano mixtures interpreted as a string instrument.
    if (next.length>48) next=next.sort((a,b)=>a.cost-b.cost).slice(0,48)
    options=next
  }
  // Strums are easier across consecutive strings. Allow skipped strings for
  // fingerpicking pairs, and when a more compact hand position needs them.
  for (const o of options) {
    if (o.picks.length<3) continue
    const indices=o.picks.map(p=>p.s)
    o.cost+=.85*(Math.max(...indices)-Math.min(...indices)+1-indices.length)
  }
  return options.sort((a,b)=>a.cost-b.cost).slice(0,14)
}

function connect(prev,shape,t) {
  const {high,low,picks}=shape
  const position=high ? (high+low)/2 : prev.position
  const near=Math.max(0,1-(t-prev.t)/1.35)
  let cost=prev.cost+shape.cost
  if (prev.position) cost+=.5*near*Math.abs(position-prev.position)
  for (const {n,s,f} of picks) {
    const old=prev.ringing[s]
    if (old && old.n.p!==n.p) {
      const overlap=old.n.t+old.n.d-n.t
      cost+=Math.min(9,Math.max(0,overlap-.025)*34)
    }
    if (prev.picks.length===1 && picks.length===1) {
      const last=prev.picks[0]
      cost+=near*Math.abs(last.s-s)*(last.n.p===n.p ? 2.4 : .22)
    }
    if (!f) continue
    for (const other of prev.ringing) {
      if (!other || !other.f || (shape.used & (1<<other.s)) || other.n.t+other.n.d<=n.t+.04) continue
      cost+=Math.max(0,Math.abs(f-other.f)-4)*1.8
    }
  }
  return {position,cost}
}

export function arrange(notes, tuning, instrument) {
  const out=notes.map(n=>({...n,s:null,f:null,end:n.t+n.d})).sort(chronological)
  if (!tuning?.length || instrument==='piano' || !out.length) return out
  const limit=instruments[instrument]?.frets ?? 24
  // Dynamic programming over playable chord shapes. Retain the cheapest
  // predecessor per shape and recover the whole path after the last attack.
  let states=[{cost:0,position:0,t:-Infinity,picks:[],ringing:Array(tuning.length).fill(null)}]
  for (const group of groupAttacks(out)) {
    const paths=[]
    for (const shape of shapes(group,tuning,limit)) {
      let cost=Infinity,position,best
      for (const prev of states) {
        const path=connect(prev,shape,group.t)
        if (path.cost<cost) {cost=path.cost; position=path.position; best=prev}
      }
      const ringing=best.ringing.slice()
      for (const pick of shape.picks) ringing[pick.s]=pick
      paths.push({cost,position,t:group.t,picks:shape.picks,ringing,prev:best})
    }
    states=paths
  }
  const nextStart=Array(tuning.length).fill(Infinity)
  for (let step=states.reduce((a,b)=>a.cost<=b.cost ? a:b);step;step=step.prev) {
    for (const {n,s,f} of step.picks) {
      n.s=s
      n.f=f
      n.end=Math.min(n.end,nextStart[s])
      nextStart[s]=n.t
    }
  }
  return out
}

const forms = [
  ['', [0,4,7]], ['m',[0,3,7]], ['7',[0,4,7,10]], ['maj7',[0,4,7,11]],
  ['m7',[0,3,7,10]], ['dim',[0,3,6]], ['aug',[0,4,8]], ['sus2',[0,2,7]],
  ['sus4',[0,5,7]], ['7sus4',[0,5,7,10]], ['7sus2',[0,2,7,10]], ['m7b5',[0,3,6,10]],
  ['dim7',[0,3,6,9]], ['6',[0,4,7,9]], ['m6',[0,3,7,9]]
]

function nameChord(tones) {
  const weights=new Float32Array(12)
  let lowest=Infinity, total=0, distinct=0
  for (const n of tones) {
    const pc=n.p%12
    const weight=(.5+.5*confidence(n))*Math.min(1,.45+n.d)
    if (!weights[pc]) distinct++
    total+=weight
    weights[pc]+=weight
    lowest=Math.min(lowest,n.p)
  }
  const bass=lowest%12
  if (distinct===2 && weights[(bass+7)%12] && new Set(tones.map(n=>n.p)).size>=3) return names[bass]+'5'
  if (distinct<3 || distinct>5) return null
  let best=0, label=null
  for (let root=0;root<12;root++) {
    if (!weights[root]) continue
    for (const [suffix,pcs] of forms) {
      if (pcs.length>distinct) continue
      let covered=0
      for (const shift of pcs) {
        const weight=weights[(root+shift)%12]
        if (!weight) {covered=0;break}
        covered+=weight
      }
      if (covered<.88*total) continue
      const score=covered/total+(root===bass ? .08 : 0)+(root===tones[0].p%12 ? .03 : 0)
      if (score>best) {best=score;label=names[root]+suffix}
    }
  }
  return label
}

export function detectChords(notes,duration=Infinity) {
  const groups=groupAttacks(notes.filter(n=>n.t>=0 && n.t<duration && n.d>=.06 &&
    Number.isInteger(n.p) && confidence(n)>=.23).sort(chronological),.13)
  for (const group of groups) {
    group.bass=Math.min(...group.notes.map(n=>n.p))
    group.direct=group.notes.length>=3 ? nameChord(group.notes) : null
  }
  const changes=[]
  let blockUntil=-1, anchor=null
  for (let i=0;i<groups.length;i++) {
    const {t,notes:attack,direct,bass}=groups[i]
    if (!direct && t<blockUntil) continue
    // Treat a broken chord as a unit. A descending bass or another clear
    // strum starts a new phrase, rather than completing an unrelated triad.
    const tones=[...attack]
    if (!direct) {
      let lowest=bass
      for (let k=i-1;k>=0 && t-groups[k].t<.72;k--) lowest=Math.min(lowest,groups[k].bass)
      if (bass>lowest) continue
      for (let j=i+1;j<groups.length;j++) {
        const next=groups[j]
        if (next.t-t>1.12 || next.t-groups[j-1].t>.55 || next.direct || next.bass<bass || tones.length>=10) break
        tones.push(...next.notes)
      }
    }
    if (tones.length<3) continue
    // Don't name a scale or short monophonic fragment as a chord.
    const overlaps=tones.some((n,k)=>k && n.t < tones[k-1].t+tones[k-1].d-.045)
    if (!overlaps && tones.length<4) continue
    const name=direct || nameChord(tones)
    if (!name) continue
    const previous=changes.at(-1)
    // Brief melodic variations over a held chord should not make its name flicker.
    if (previous && (previous.name===name || t-previous.t<.26)) continue
    if (!direct && previous && t-previous.t<2 &&
        (previous.name===name+'7' || previous.name===name+'maj7')) continue
    if (!direct && anchor && t-anchor.t<2.4) {
      const sameRoot=name.match(/^[A-G]#?/)[0]===anchor.direct.match(/^[A-G]#?/)[0]
      const rising=tones.length>=4 && tones[0].p<tones[1].p && tones[1].p<tones[2].p && tones[2].p<tones[3].p
      if (sameRoot || (bass>=anchor.bass && !rising)) continue
    }
    let start=t
    // A bass attack may anticipate the rest of a chord. Backdate a clean
    // triad when the same isolated bass was struck in the preceding beat.
    if (direct) {
      for (let k=i-1;k>=0 && t-groups[k].t<1.1;k--) {
        if (groups[k].direct || groups[k].bass<bass || (previous && groups[k].t-previous.t<.26)) break
        if (groups[k].bass===bass) start=groups[k].t
      }
    }
    changes.push({t:start,name})
    if (direct) anchor=groups[i]
    blockUntil=t+.65
  }
  return changes
}
