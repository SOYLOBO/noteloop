// The performance stays in the upper two thirds. The inset is pinned low
// so it can follow a picking hand without drifting up the neck.
import {drawClef, drawHeads, staffStep} from '../../src/staff.js'
import {pitch} from '../../src/music.js'
import {chordAt, stamp} from '../../src/visual.js'
import {colors, fingers} from './cues.mjs'

const white = '#fbfcff', black = '#0a1421', bg = '#181623'
const names = ['Thumb','Index','Middle','Ring']
const tone = f => colors[fingers.indexOf(f)] ?? '#dfdced'

export function overlay(c, lesson, frames, main, inset) {
  function text(str, x, y, size, ink=white, align='center', weight=700, max=1060) {
    c.font = weight+' '+size+'px "DM Sans",sans-serif'
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillStyle = ink
    c.fillText(str,x,y,max)
  }
  function line(x,y,u,v,ink,size=1) {
    c.beginPath(); c.moveTo(x,y); c.lineTo(u,v)
    c.lineWidth=size; c.strokeStyle=ink; c.stroke()
  }
  function dot(x,y,r,ink) {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle=ink; c.fill()
  }
  function box(x,y,w,h,r,ink) {
    c.beginPath(); c.roundRect(x,y,w,h,r); c.fillStyle=ink; c.fill()
  }
  function hand(points, rect, active, zoom) {
    if (!rect) return
    const {x,y,w,h,source:[sx,sy,sw,sh]} = rect
    if (zoom) { c.strokeStyle='#f7fbffcc'; c.lineWidth=3; c.strokeRect(x-2,y-2,w+4,h+4) }
    // The video itself remains visible when landmarks are missing.
    if (!points) return
    c.save()
    c.beginPath(); c.rect(x,y,w,h); c.clip()
    const joints=points.map(([u,v])=>[x+(u-sx)*w/sw,y+(v-sy)*h/sh])
    for (let j=0;j<4;j++) {
      const tip=(j+1)*4
      for (let k=tip-(j?3:2);k<tip;k++) {
        line(...joints[k],...joints[k+1],'#09132688',zoom?6:4)
        line(...joints[k],...joints[k+1],colors[j],zoom?3:2)
        dot(...joints[k],zoom?4:3,colors[j])
      }
    }
    for (const selected of [false,true]) for(let j=0;j<4;j++) {
      const on=active.includes(fingers[j])
      if(on!==selected) continue
      const [u,v]=joints[4+j*4],color=colors[j]
      const r=zoom?(on?15:9):(on?8:4)
      if(on) dot(u,v,r+9,color+'65')
      dot(u,v,r+2,black); dot(u,v,r,color)
      if(zoom) text(fingers[j],u,v,on?20:14,black,'center',850)
    }
    c.restore()
  }
  const pen={
    line,
    head(x,y,r,ink){
      c.beginPath(); c.ellipse(x,y,r*.69,r*.46,-.37,0,Math.PI*2)
      c.fillStyle=ink; c.fill()
    },
    path(commands,ink){
      c.beginPath()
      for(const {op,c:coords} of commands) c[({m:'moveTo',c:'bezierCurveTo',l:'lineTo',h:'closePath'})[op]](...coords)
      c.fillStyle=ink; c.fill()
    }
  }
  const steps=lesson.cues.flatMap(cue=>cue.notes.map(n=>staffStep(n.p,'guitar')))
  const high=steps.reduce((a,b)=>Math.max(a,b),13)
  const low=steps.reduce((a,b)=>Math.min(a,b),-7)
  const space=Math.min(14,264/(high-low))
  const top=1452+(high/2-4)*space
  const cursor=275, stringY=s=>1876-s*53
  let frame=0,first=0
  return (t) => {
    while(frame+1<frames.length && frames[frame+1].t<=t+1/60) frame++
    while(first<lesson.cues.length && lesson.cues[first].t<t-.65) first++
    const row=frames[frame]
    const points=row && Math.abs(t-row.t)<.1 ? row.points : null
    const now=t+1/60
    const cue=lesson.cues.findLast(event=>event.t<=now)
    const active=cue && cue.end>now ? cue.fingers : ''
    c.clearRect(0,0,1080,1920)
    c.lineCap='round'
    hand(points,main,active,false)
    hand(points,inset,active,true)
    box(0,1280,1080,640,0,bg)
    for(let j=0;j<4;j++) {
      const x=19+263*j, on=active.includes(fingers[j])
      box(x,1289,253,74,20,on?colors[j]:'#262a3c')
      dot(x+44,1326,27,on?black:colors[j])
      text(fingers[j],x+44,1326,35,on?colors[j]:black,'center',850)
      text(names[j],x+86,1326,34,on?black:white,'left',720)
    }
    box(0,1372,1080,56,0,'#222237')
    text(lesson.title,25,1400,31,white,'left',730,395)
    text(chordAt(lesson,t),494,1400,32,'#d9cfff')
    text(lesson.tuning.map(p=>pitch(p,false)).join('  '),740,1400,24,'#ddd9ee','center',600,290)
    text(stamp(t),1054,1400,31,white,'right')
    for(let i=0;i<5;i++) line(16,top+i*space,1060,top+i*space,'#767285',1.7)
    drawClef(pen,'guitar',60,top,space,white)
    lesson.tuning.forEach((p,s)=>{
      text(pitch(p,false),63,stringY(s),26,'#dedbef')
      line(111,stringY(s),1060,stringY(s),'#787485',1.6)
    })
    box(cursor-21,1436,42,470,8,'#c5adff22')
    line(cursor,1436,cursor,1905,'#99ffe2',3)
    c.save(); c.beginPath(); c.rect(106,1430,968,490); c.clip()
    for(let i=first;i<lesson.cues.length;i++) {
      const event=lesson.cues[i],x=cursor+(event.t-t)*390
      if(x>1100) break
      if(x<105) continue
      const lit=event.t<=now && event.end>now
      const ns=event.notes.map((n,k)=>({...n, finger:event.fingers[k]}))
      const ink=n=>event.end<=now?'#b7b3c9':tone(n.finger)
      drawHeads(pen,'guitar',ns,x,top,space,ink,ink,()=>lit)
      for (const note of ns) {
        if(note.s==null) continue
        const y=stringY(note.s),width=note.f<10?54:68,color=ink(note)
        box(x-width/2,y-16,width,32,9,lit?color:'#2a293b')
        text(note.finger,x-width/2+15,y,23,lit?black:color)
        text(String(note.f),x+12,y,25,lit?black:white)
        text(pitch(note.p),x,y+25,18,lit?color:'#dfdced')
      }
    }
    c.restore()
  }
}
