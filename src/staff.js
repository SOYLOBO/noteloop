// Proportional pitch notation. There is no inferred meter or invented beat
// length. Pitch and time come from the same note events used by the tab.
import {treble,guitar,bass,bass8} from './clefs.js'
const degree=[0,0,1,1,2,3,3,4,4,5,5,6]
const step=p=>7*Math.floor(p/12)+degree[p%12]
export function staffStep(p,instrument){
  const lower=instrument==='bass'||instrument==='cello'
  const octave=instrument==='guitar'||instrument==='bass'
  return step(p)+(octave?7:0)-step(lower?43:64)
}
export function drawClef(g,instrument,x,top,space,color){
  const low=instrument==='bass'||instrument==='cello'
  const symbol=low?(instrument==='bass'?bass8:bass):instrument==='guitar'?guitar:treble
  const scale=space/(low?232:236)
  const origin=top+(low?1:3)*space+(low?660:308)*scale
  g.path(symbol.map(([op,...coords])=>({op,c:coords.map((v,i)=>i%2?origin-v*scale:x+(v-(low?396:355))*scale)})),color)
}
export function drawHeads(g,instrument,notes,x,top,space,ink,accent,lit){
  const positions=notes.map(n=>({n,s:staffStep(n.p,instrument)})).sort((a,b)=>a.s-b.s)
  let prev=-100,shift=0
  const hits=[],sharps=[]
  for(const {n,s} of positions){
    const base=lit(n)?accent:ink
    const color=typeof base==='function'?base(n):base
    const y=top+(4-s/2)*space
    shift=s-prev<2&&!shift?space*.93:0
    prev=s
    const cx=x+shift
    const ledger=k=>g.line(cx-.88*space,top+(4-k/2)*space,cx+.88*space,top+(4-k/2)*space,color,space*.095)
    for(let k=-2;k>=s;k-=2)ledger(k)
    for(let k=10;k<=s;k+=2)ledger(k)
    if([1,3,6,8,10].includes(n.p%12)){
      let col=0
      while(sharps[col]!=null&&s-sharps[col]<4)col++
      sharps[col]=s
      const left=x-(1.04+.68*col)*space
      const stroke=(a,b,c,d,w)=>g.line(left+a*space,y+b*space,left+c*space,y+d*space,color,w*space)
      stroke(-.16,-.78,-.16,.94,.102);stroke(.16,-.94,.16,.78,.102)
      stroke(-.32,-.22,.32,-.44,.18);stroke(-.32,.44,.32,.22,.18)
    }
    g.head(cx,y,space,color)
    hits.push({n,x:cx,y,ww:0})
  }
  return hits
}
