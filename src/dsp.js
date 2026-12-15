// Attack timing and harmonic evidence, all in the analysis worker.
// Reuse the DFT scratch buffers across frames. Magnitudes are normalized
// to the local peak later, so absolute gain has little effect.
function spectrum(audio, size, window = size) {
  const re = new Float32Array(size), im = new Float32Array(size)
  const bit = new Uint16Array(size), c = new Float32Array(size), s = new Float32Array(size)
  const out = new Float32Array(size/2)
  const hann = Float32Array.from({length:window}, (_,k)=>(1-Math.cos(2*Math.PI*k/window))*2/window)
  for(let i=0;i<size;i++){
    c[i]=Math.cos(2*Math.PI*i/size)
    s[i]=Math.sin(2*Math.PI*i/size)
    bit[i]=(bit[i>>1]>>1) | ((i&1)*size/2)
  }
  return center=>{
    im.fill(0)
    re.fill(0)
    const begin = Math.round(center-window/2)
    for(let i=Math.max(0,-begin);i<window&&i+begin<audio.length;i++)re[bit[i]]=hann[i]*audio[i+begin]
    for(let n=1;n<size;n*=2){
      const step=size/(2*n)
      for(let block=0;block<size;block+=2*n){
        for(let i=block,k=0;i<block+n;i++,k+=step){
          const j=i+n
          const x=re[j]*c[k]+im[j]*s[k], y=im[j]*c[k]-re[j]*s[k]
          re[j]=re[i]-x; re[i]+=x
          im[j]=im[i]-y; im[i]+=y
        }
      }
    }
    for(let k=0;k<out.length;k++)out[k]=Math.sqrt(re[k]*re[k]+im[k]*im[k])
    return out
  }
}

// Short-window positive spectral flux finds a pick even when the model
// starts a note early. Compare with neighbors to tolerate small pitch slides.
function attacks(audio,sr) {
  const size=1024, hop=128, fft=spectrum(audio,size)
  const bins=210, prev=Array.from({length:3},()=>new Float32Array(bins+1))
  const flux=new Float32Array(Math.ceil(audio.length/hop))
  for(let i=0;i<flux.length;i++){
    const y=fft(i*hop), past=prev[i%3]
    for(let j=3;j<bins;j++){
      const change = y[j]-Math.max(past[j-1],past[j],past[j+1])
      if(change>0)flux[i]+=Math.log1p(change*2200)
    }
    past.set(y.subarray(0,bins+1))
  }
  const sm=flux.map((f,i)=>f*.5+((flux[i-1]||0)+(flux[i+1]||0))*.25)
  const result=[]
  for(let i=0;i<sm.length;i++){
    const val=sm[i]
    if(val<2||val<=sm[i-1]||val<sm[i+1])continue
    let lo=0
    for(let j=i-10;j<=i+10;j++)if(j!==i)lo+=sm[j]||0
    const contrast=val/(.75+lo/20)
    if(contrast<1.38)continue
    const t=Math.max(0,i*hop/sr-.003), last=result.at(-1)
    if(last&&t-last.t<.072){
      if(last.val>=val)continue
      result.pop()
    }
    result.push({t,val,contrast})
  }
  return result
}

const hz = p=>440*2**((p-69)/12)
// A longer window resolves the spacing of low-string harmonics. Compare
// local maxima before and after each onset to distinguish new picks from
// ringing strings. Cache the evidence across all candidates at this onset.
function createEvidence(audio,sr) {
  const size=4096, fft=spectrum(audio,size,3072)
  const db = a=>20*Math.log10(a+1e-7)
  return t=>{
    const before=fft((t-.081)*sr).slice()
    const y=fft((t+.105)*sr)
    const peaks=[]
    let peak=0
    for(let i=4;i<y.length-1;i++){
      if(y[i]<y[i-1]||y[i]<=y[i+1])continue
      const level=db(y[i]), a=db(y[i-1]), b=db(y[i+1])
      const f=(i+.5*(b-a)/(2*level-a-b))*sr/size
      const ref=Math.max(before[i-1],before[i],before[i+1])
      peaks.push({f,level,flux:level-db(ref)})
      peak=Math.max(peak,y[i])
    }
    const mx = db(peak)
    const cache={}
    function evidence(p) {
      if(cache[p])return cache[p]
      let gain=0,odd=0,low=0,support=0,fund=0
      const partials=[]
      const root=hz(p)
      let j=0
      for(let h=1;h<=12;h++){
        const f=root*h
        if(f>sr*.49)break
        const tol=Math.max(3.8,Math.min(.024*f,27))
        while(j<peaks.length&&peaks[j].f<f-tol)j++
        let best=null
        for(let k=j;k<peaks.length&&peaks[k].f<=f+tol;k++){
          if(!best||peaks[k].level>best.level)best=peaks[k]
        }
        if(!best)continue
        const mag=Math.min(1, Math.max(0,(best.level-mx+38)/30))
        const novelty=Math.max(0,Math.min(1,best.flux/12))
        const value = mag*novelty
        if(h===1)fund=mag
        if(h<5)low+=mag
        partials.push({h,value,f:best.f,mag})
        if(h%2)odd+=mag
        if(mag>.24)support++
        gain+=value
      }
      return cache[p]={gain,odd,low,support,fund,partials}
    }
    // Random broadband peaks can coincide with many harmonic series.
    // Only infer extra pitches when a narrow peak stands above the floor.
    let power=0
    for(let i=4;i<y.length;i++)power+=y[i]*y[i]
    evidence.tonal=peak*peak > .035*power
    evidence.peak=peak
    return evidence
  }
}

const lows={cuatro:45,bass:21,guitar:30,ukulele:48,mandolin:50,violin:49,cello:32}
function nearest(rows,t) {
  let i=0,j=rows.length
  while(i<j) {
    const m=(i+j)>>1
    if(rows[m].t<t)i=m+1
    else j=m
  }
  if(!i||i<rows.length&&rows[i].t-t<t-rows[i-1].t)return rows[i]
  return rows[i-1]
}
function buildGroups(notes,attacks,mode) {
  const groups=attacks.map(a=>({...a,ns:[]}))
  const unlinked=[]
  for(const n of notes){
    const a=nearest(groups,n.t)
    if(a&&Math.abs(a.t-n.t)<.073){
      a.ns.push(n)
    }else {
      if(n.score<(mode==='sensitive' ? .45 : .48)&&n.a<.4)continue
      if(!unlinked.length||n.t-unlinked.at(-1).t>.052)unlinked.push({t:n.t,ns:[]})
      unlinked.at(-1).ns.push(n)
    }
  }
  return [...groups,...unlinked].sort((a,b)=>a.t-b.t)
}
export function refine(audio,sr,notes,mode='balanced',instrument='guitar',tuning=[]) {
  const min=Math.max(21,Math.min(lows[instrument]||21,...tuning))
  const pluck=['bass','guitar','ukulele','mandolin','cuatro'].includes(instrument)
  const checkLowOctaves=instrument==='bass'||instrument==='guitar'
  let mx=0
  for(const x of audio)mx=Math.max(mx,Math.abs(x))
  if(!mx)return []
  const groups=buildGroups(notes,attacks(audio,sr),mode)
  const makeEvidence=createEvidence(audio,sr)
  const output=[]
  const last=new Map()
  const threshold=({precise:.58,balanced:.44,sensitive:.34})[mode]
  for(const {t,ns,val=0,contrast=0} of groups) {
    if(!ns.length&&(!pluck||contrast<1.58||val<20||mode==='precise'))continue
    const evidence=makeEvidence(t)
    if(evidence.peak<mx*.0035)continue
    // Start with one neural-model candidate per pitch. Only add a missed
    // pluck if multiple harmonics grew together, and mark it low-confidence.
    const candidates=new Map()
    for(const n of ns) {
      if(n.p<min)continue
      const old=candidates.get(n.p)
      if(!old||n.score>old.score)candidates.set(n.p,n)
    }
    if(evidence.tonal&&pluck&&mode!=='precise'&&val>20){
      let best=0
      for(let p=min;p<=(checkLowOctaves?78:93);p++){
        const r=evidence(p)
        if(r.gain>best)best=r.gain
      }
      for(let p=min;p<=(checkLowOctaves?78:93);p++){
        if(candidates.has(p))continue
        const r=evidence(p)
        if(r.low<2.15||r.odd<1.5||r.support<4||r.gain<Math.max(1.65,.65*best))continue
        candidates.set(p,{t,p,d:.23,score:.37,a:.3,dsp:true})
      }
    }
    const chord=ns.filter(n=>n.score>.73&&n.a>.33).length>=3
    // A low note may have a very weak first harmonic on phone audio.
    // An octave above cannot explain the odd partials of a lower note.
    if(evidence.tonal&&checkLowOctaves&&!chord){
      for(const [p,n] of [...candidates]){
        if(p-12<min||p>52||n.dsp)continue
        const sub=evidence(p-12),hi=evidence(p)
        const odd=sub.partials.filter(x=>x.h%2&&x.mag>.32)
        const strong=sub.low>=2.5&&sub.odd>=2.35&&odd.length>=3
        if(strong&&sub.gain>hi.gain*.51&&!candidates.has(p-12)){
          candidates.set(p-12,{...n,p:p-12,score:n.score*.94})
        }
      }
    }
    const scored=[]
    for(const n of candidates.values()){
      const r=evidence(n.p)
      if(r.fund<.1&&r.low<1.3&&n.score<.56)continue
      const quality=n.score+.12*n.a
      const rank=quality+.27*r.gain+.1*r.low+.05*r.odd
      scored.push({n,r,quality,rank})
    }
    scored.sort((a,b)=>b.rank-a.rank)
    // Assign spectral peaks to the strongest candidates first. A weaker
    // proposal needs energy on its own peaks to count as another string.
    const used=new Set()
    const selected=[]
    let recovered=0
    for(const {n,r,quality,rank} of scored){
      if(rank<.7)continue
      // The two bass courses of the Puerto Rican cuatro normally sound in
      // octaves. Keep a single tab event for a matched, simultaneous pair.
      if(instrument==='cuatro'&&n.p>=59&&n.p<=68&&candidates.has(n.p-12)){
        const lower=candidates.get(n.p-12)
        if(lower.score>=.45&&lower.a>=.22&&evidence(n.p-12).odd>=1.6)continue
      }
      if(checkLowOctaves&&n.p>=(instrument==='bass'?69:92))continue
      if(evidence.tonal&&checkLowOctaves&&!chord&&n.p>=min+12&&n.p<=52&&candidates.has(n.p-12)){
        const sub=evidence(n.p-12)
        if(sub.odd>2&&sub.low>=2.3&&sub.gain>=.5*r.gain)continue
      }
      let extra=0,independent=0,shared=0
      for(const {value,mag,f} of r.partials){
        if(used.has(f))shared+=mag
        else {extra+=value; independent+=mag}
      }
      // Doubled strings produce strong partials. In a cuatro strum they
      // are poor evidence for an extra note beside a model detection.
      if(n.dsp&&instrument==='cuatro'&&mode==='balanced'&&(ns.some(other=>other.score>.44)||recovered))continue
      if(n.dsp&&(recovered>=2||extra<1.2||independent<1.72))continue
      if(n.dsp&&selected.length&&r.fund===0&&r.low<2.6)continue
      if(pluck){
        // Octaves and twelfths are common false positives from a single
        // string, but often intentional in confidently detected chords.
        const harmonic=selected.some(x=>n.p-x.p===12||n.p-x.p===19)
        const weak=instrument==='bass'||n.dsp||n.a<.39||(n.score<.85&&n.a<.51)
        if(!chord&&harmonic&&weak){
          const limit=Math.max(2.7,...selected.map(x=>evidence(x.p).gain*1.1))
          if(r.gain<limit)continue
        }
        if(!val&&n.score<.6&&n.a<.45)continue
        if(!n.dsp&&quality+Math.min(.16,r.gain*.07)<threshold+.08)continue
        if(selected.length&&independent<shared*.52&&quality<.87)continue
        if(extra<.5&&quality<.74)continue
        if(selected.length&&extra<.85&&quality<.67)continue
        if(!val&&n.score<.53&&extra<1.4)continue
        if(r.low<.6&&quality<.78)continue
      }else if(n.score<threshold && (!val||n.score+.15<threshold||extra<1.5))continue
      else if(instrument==='piano'){
        const prev=last.get(n.p)
        if(prev&&t-prev.t<.86&&n.score<prev.score-.12&&quality<.82)continue
        if((r.gain<.75&&quality<.72)||(!val&&n.score<.56))continue
      }
      if(selected.some(a=>Math.abs(a.p-n.p)===1)&&pluck)continue
      if(last.has(n.p)){
        const prev=last.get(n.p), gap=t-prev.t
        if(gap<.087||gap<.166&&extra<2.5){
          prev.d=Math.min(audio.length/sr-prev.t,Math.max(prev.d,n.t+n.d-prev.t))
          continue
        }
        prev.d=Math.min(prev.d,gap)
      }
      const out={p:n.p,a:n.a,d:Math.min(audio.length/sr-t,Math.max(.06,n.t+n.d-t)),t,score:n.score}
      if(n.dsp)recovered++
      selected.push(out)
      last.set(n.p,out)
      for(const h of r.partials)used.add(h.f)
    }
    output.push(...selected.sort((a,b)=>a.p-b.p))
  }
  return output
}
