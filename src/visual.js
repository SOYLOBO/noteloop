import {drawClef,drawHeads,staffStep} from './staff.js'
import {instruments,pitch} from './music.js'
import {drawInstrument} from './instrument.js'
import {fretPoint} from './motion.js'
const purple='#6c4ce7'
export const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
export const stamp=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
export const active=(notes,t)=>notes.filter(n=>n.t<=t+.025&&n.end>t+.025)
export const chordAt=(track,t)=>track.chords.findLast(c=>c.t<=t+.046)?.name||''
export function sizeCanvas(el){
  const ratio=Math.min(2,window.devicePixelRatio||1)
  const w=el.clientWidth,h=el.clientHeight
  if(el.width!==Math.round(w*ratio)||el.height!==Math.round(h*ratio)){
    el.width=Math.round(w*ratio);el.height=Math.round(h*ratio)
  }
  const c=el.getContext('2d')
  c.setTransform(ratio,0,0,ratio,0,0)
  return [c,w,h]
}
function box(c,x,y,w,h,r,fill){
  c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
}
function label(c,text,x,y,size,color,weight=650,align='center'){
  c.font=weight+' '+size+'px "DM Sans", sans-serif'
  c.fillStyle=color;c.textBaseline='middle';c.textAlign=align;c.fillText(text,x,y)
}
function line(c,x,y,x2,y2,color,weight=1){
  c.strokeStyle=color;c.lineWidth=weight;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke()
}
export function waveform(a){
  const out=[]
  for(let i=0;i<1450;i++){
    let peak=0
    for(let j=Math.floor(i*a.length/1450);j<(i+1)*a.length/1450;j+=3)peak=Math.max(peak,Math.abs(a[j]||0))
    out.push(peak)
  }
  const max=Math.max(...out,.01)
  return out.map(p=>Math.pow(p/max,.73))
}
export function drawWave(el,track,t,loop){
  const [c,w,h]=sizeCanvas(el)
  c.clearRect(0,0,w,h)
  if(!w)return
  if(loop)box(c,loop[0]/track.duration*w,0,(loop[1]-loop[0])/track.duration*w,h,4,'#f2eeff')
  const cursor=t/track.duration*w
  const vals=track.wave
  for(let x=1;x<w;x+=3.5){
    const val=vals[Math.floor(x/w*vals.length)]||.05
    let dh=Math.max(3,val*(h-3))
    box(c,x,(h-dh)/2,2.3,dh,1,x<cursor?purple:'#b7b4ca')
  }
  box(c,clamp(cursor-1,0,w-2),0,2,h,1,purple)
}
// One drawing routine supports both the interactive practice timeline and the burned-in video.
export function timeline(c,w,h,track,t,roll,zoom=1,dark=false,portrait=false){
  const {notes,tuning,chords}=track
  const mobile=w<560
  const staff=!roll&&h>=280
  const px=(staff?(mobile?155:211):(mobile?109:129))*zoom
  const x0=mobile?42:67,lead=mobile?36:59
  const cursor=portrait?w*.255:x0+lead
  const xFor=sec=>cursor+(sec-t)*px
  const atX=x=>Math.max(0,t+(x-cursor)/px)
  const t1=atX(w+25)
  const fg=dark?'#f7f4ff':'#262236', bg=dark?'#181623':'#fff',hair=dark?'#6b6877':'#c9c8d4',faint=dark?'#3c394b':'#e9e8ef'
  const accent=portrait?'#9ef5d8':dark?'#bfa9ff':purple
  const activeInk=dark?'#1b162b':'white'
  const top=staff?Math.min(184,h*.5):52,bottom=h-22
  let span=13
  if(staff)for(const n of notes)if(n.s!=null)span=Math.max(span,Math.abs(staffStep(n.p,track.instrument)-4))
  const space=Math.min(10,(top-50)/span)
  const staffTop=(top+18)/2-space*2
  const pen={
    line:(...args)=>line(c,...args),
    head:(x,y,z,ink)=>{
      c.fillStyle=ink;c.beginPath();c.ellipse(x,y,.66*z,.44*z,-.37,0,2*Math.PI);c.fill()
    },
    path:(commands,ink)=>{
      c.beginPath()
      for(const {op,c:coords} of commands)c[({m:'moveTo',c:'bezierCurveTo',l:'lineTo',h:'closePath'})[op]](...coords)
      c.fillStyle=ink;c.fill()
    }
  }
  c.save();c.fillStyle=bg;c.fillRect(0,0,w,h)
  c.textBaseline='middle'
  const hits=[]
  const gap=(bottom-top)/Math.max(1,tuning.length-1)
  const tabY=s=>bottom-s*gap
  const timeColors=dark?'#bcb8ca':'#706b82'
  let min=108,max=21
  if(roll)for(const n of notes){min=Math.min(min,n.p);max=Math.max(max,n.p)}
  if(!Number.isFinite(min)||max<min){min=48;max=66}
  if(max-min<12){min-=5;max+=6}
  const lane=(bottom-top+20)/(max-min+1)
  function yFor(midi){return top-10+lane*(max-midi+.5)}
  if(roll){
    let last=-100
    for(let p=max;p>=min;p--){
      const y=yFor(p)
      if([1,3,6,8,10].includes(p%12))box(c,x0,y-lane/2,w-x0,lane,0,dark?'#252232':'#f6f5f9')
      if(y-last>14&&(p%12===0||lane>=15||p===max)){label(c,pitch(p),x0*.51,y,12,timeColors);last=y}
    }
  }else{
    if(staff){
      for(let i=0;i<5;i++)line(c,x0*.14,staffTop+i*space,w-13,staffTop+i*space,hair,.9)
      drawClef(pen,track.instrument,x0*.54,staffTop,space,fg)
    }
    for(const [s,p] of tuning.entries()){
      label(c,pitch(p,false),x0*.55,tabY(s),mobile?13:14,timeColors,650)
      line(c,x0,tabY(s),w-13,tabY(s),hair,.95)
    }
  }
  c.beginPath();c.rect(x0-4,0,w-x0-6,h);c.clip()
  const cursorTop=staff?48:top
  let lastLabel=-100
  const step=px<95?2:1
  for(let i=Math.max(0,Math.floor(atX(x0)/step)*step);i<=t1;i+=step){
    const x=xFor(i)
    line(c,x,cursorTop-10,x,bottom+10,faint)
  }
  for(let i=0;i<chords.length;i++){
    const {t:start,name}=chords[i]
    if(start>t1)break
    const x=xFor(start)
    if(x<x0-12||x-lastLabel<53)continue
    if(portrait&&(x<cursor+38||x>w-10-name.length*4))continue
    line(c,x,cursorTop-14,x,bottom+10,dark?'#494452':'#ddd9e9',1)
    const lit=start<=t+.047 && (chords[i+1]?.t??Infinity)>t+.047
    label(c,name,x,21,15,lit?accent:fg,750)
    lastLabel=x
  }
  if(!chords.length)for(let i=Math.floor(atX(x0));i<t1;i+=step){
    label(c,stamp(i),xFor(i),21,12,timeColors,500)
  }
  box(c,cursor-12,cursorTop-15,24,bottom-cursorTop+30,5,dark?'#c5adff22':'#7954e615')
  line(c,cursor,cursorTop-17,cursor,bottom+13,accent,2)
  c.fillStyle=accent;c.beginPath();c.moveTo(cursor-5,cursorTop-20);c.lineTo(cursor+5,cursorTop-20);c.lineTo(cursor,cursorTop-13);c.fill()
  if(staff){
    const groups=[],current=[]
    for(const n of notes){
      if(n.t>t1)break
      if((xFor(n.t)<x0-14&&(!portrait||n.end<t))||n.s==null)continue
      if(portrait&&n.t<=t+.025&&n.end>t+.025){current.push(n);continue}
      const last=groups.at(-1)
      if(last&&n.t-last.t<.047&&!last.notes.some(q=>q.s===n.s))last.notes.push(n)
      else groups.push({t:n.t,notes:[n]})
    }
    for(const group of groups){
      const gx=xFor(group.t)
      if(portrait&&(gx<x0+7||gx>w-10||gx<cursor&&gx>cursor-17))continue
      hits.push(...drawHeads(pen,track.instrument,group.notes,gx,staffTop,space,fg,dark?'#91f3d5':purple,n=>n.t<=t+.025&&n.end>t+.025))
    }
    if(current.length)hits.push(...drawHeads(pen,track.instrument,current,cursor,staffTop,space,fg,'#a3ffe0',()=>true))
  }
  const recent=new Map()
  for(const n of notes){
    if(n.t>t1)break
    const lit=n.t<=t+.025&&n.end>t+.025
    if(roll){
      const x=xFor(n.t),y=yFor(n.p),ww=Math.max(3,px*(n.end-n.t)-2)
      if(x+ww<x0)continue
      const bh=Math.max(1.6,lane*.86)
      box(c,x,y-bh/2,ww,bh,Math.min(3,bh/2),lit?accent:dark?'#72658b':'#b6a4f6')
      if(ww>29&&bh>12)label(c,pitch(n.p),x+5,y,11,lit?activeInk:fg,650,'left')
      hits.push({n,x,y,ww})
      continue
    }
    if(n.s===null||n.s===undefined) continue
    let x=portrait&&lit?cursor:xFor(n.t),y=tabY(n.s)
    if(portrait&&!lit&&(x<x0+7||x>w-10||x<cursor&&x>cursor-19))continue
    if(x<x0-12)continue
    if(x-(recent.get(n.s)??-100)<(mobile?16:19) && !lit)continue
    recent.set(n.s,x)
    const named=staff&&gap>=25
    const width=staff?(n.f<10?16:21):(n.f<10?22:29),height=Math.min(named?18:23,gap*.92)
    const on=lit&&(portrait||t-n.t<.27)
    box(c,x-width/2,y-height/2,width,height,on?7:4,on?accent:bg)
    label(c,String(n.f),x,y+.3,Math.min(mobile?14:15,height*.78),on?activeInk:lit?accent:fg,700)
    if(named)label(c,pitch(n.p),x,y+14.5,10.2,lit?(dark?'#91f3d5':purple):timeColors,650)
    hits.push({n,x,y,ww:0})
  }
  c.restore()
  return {hits,atX,cursor}
}
export function rectFor(media,w,h){
  const q=Math.min(w/media.videoWidth,h/media.videoHeight)
  const vw=media.videoWidth*q,vh=media.videoHeight*q
  return [(w-vw)/2,(h-vh)/2,vw,vh]
}
function anchorsAt(points,t){
  const right=points.findIndex(k=>k.t>t)
  if(right===-1)return points.at(-1).pts
  if(!right)return points[0].pts
  const a=points[right-1],b=points[right]
  const u=(t-a.t)/(b.t-a.t)
  return a.pts.map(([x,y],i)=>[x+u*(b.pts[i][0]-x),y+u*(b.pts[i][1]-y)])
}
export function alignment(c,w,h,pts){
  const a=pts.map(([x,y])=>[x*w,y*h])
  const names=['Nut · low','Nut · high','12 · low','12 · high']
  for(const [u,v] of [[0,1],[1,3],[3,2],[2,0]])line(c,...a[u],...a[v],'#cec0ff',2)
  for(let i=0;i<4;i++){
    const [x,y]=a[i]
    box(c,x-8,y-8,16,16,8,'#fefaff');box(c,x-5,y-5,10,10,5,purple)
    const nx=clamp(x,35,w-35),ny=clamp(y+(i%2?23:-23),12,h-12)
    box(c,nx-34,ny-10,68,20,6,'#19152cec');label(c,names[i],nx,ny,11,'white')
  }
}
export {anchorsAt}
// Interpolate the measured hand, separately from the changing tab position.
// A jump to a different string or an open note should never move the cursor.
function handAt(track,t){
  const keys=track.anchors
  if(!keys.length)return
  let i=0,j=keys.length
  while(i<j){const m=(i+j)>>1;if(keys[m].t<=t)i=m+1;else j=m}
  const a=keys[Math.max(0,i-1)],b=keys[Math.min(i,keys.length-1)]
  const ha=a.hand,hb=b.hand
  if(!ha||!hb||t-a.t>.36||b.t-t>.36)return
  const u=a===b?0:(t-a.t)/(b.t-a.t)
  return ha.map((v,k)=>v+(hb[k]-v)*u)
}
function handGuide(c,w,h,track,t){
  const point=handAt(track,t)
  if(!point)return
  const [u,v,confidence]=point,x=u*w,y=v*h
  if(confidence<.02||u<=0||u>=1||v<=0||v>=1)return
  // Bridge short rests so the marker doesn't blink between plucks.
  let strength=0
  for(const n of track.notes){
    if(n.t>t+.13)break
    if(n.end<t-.28)continue
    strength=Math.max(strength,Math.min((t-n.t+.13)/.11,(n.end-t+.28)/.2,1))
  }
  if(strength<=0)return
  const scale=clamp(w/1080,.47,1.4),r=13*scale
  c.save()
  c.globalAlpha*=confidence*strength
  c.lineCap='round'
  const pitches=[...new Set(active(track.notes,t).map(n=>pitch(n.p)))].slice(-4)
  if(pitches.length){
    const name=pitches.join('  ')
    const size=clamp(28*scale,12,34)
    c.font='700 '+size+'px "DM Sans", sans-serif'
    const width=c.measureText(name).width+size
    const cx=clamp(x,width/2+4,w-width/2-4)
    const cy=y>size*2.5?y-size*1.84:y+size*1.84
    box(c,cx-width/2,cy-size*.77,width,size*1.54,size*.45,'#0b1a28ee')
    label(c,name,cx,cy,size,'#a5ffe0',700)
  }
  const circle=(r,color,weight)=>{
    c.beginPath();c.arc(x,y,r,0,Math.PI*2)
    if(weight){c.strokeStyle=color;c.lineWidth=weight*scale;c.stroke()}
    else{c.fillStyle=color;c.fill()}
  }
  circle(r,'#0d112fbb',6.2);circle(r,'#95ffe1',3.2)
  circle(r*.45,'#101222a1');circle(r*.31,'#a3ffe5')
  c.restore()
}
function overlay(c,w,h,track,t,notes,render){
  if(track.guide!==false&&track.anchors.some(k=>k.hand)){
    handGuide(c,w,h,track,t)
    return
  }
  const unit=Math.min(w,h)/(render?470:340)
  const aligned=track.anchors.length&&track.tuning.length>1
  const pts=aligned&&anchorsAt(track.anchors,t).map(([x,y])=>[x*w,y*h])
  const y=render==='docked'?h*.91:render?h*.59:h*.87
  if(!aligned&&notes.length){
    const all=Array.from(new Set(notes.map(n=>pitch(n.p)))).slice(-9)
    const fw=Math.min(unit*40,(w-18)/all.length)
    for(const [i,str] of all.entries()){
      const x=w/2+(i-(all.length-1)*.5)*fw
      box(c,x-fw*.46,y-fw*.38,fw*.92,fw*.76,fw*.2,'#181528df')
      label(c,str,x,y,fw*.36,'#eeeaff')
    }
  }
  if(aligned){
    if(notes.length&&render==='docked'){
      const played=notes.filter(n=>n.s!=null)
      if(played.length){
        const latest=played.at(-1)
        const [u,v]=fretPoint(pts,0,Math.max(0,latest.f-.35))
        const fs=clamp(unit*13,15,23)
        const text=[...new Set(played.map(n=>pitch(n.p)))].join('  ')
        c.font='700 '+fs+'px "DM Sans",sans-serif'
        const width=c.measureText(text).width+fs*1.05
        const cx=clamp(u,width/2+5,w-width/2-5)
        const cy=clamp(v-fs*1.75,fs,h-fs*1.4)
        box(c,cx-width/2,cy-fs*.77,width,fs*1.54,fs*.45,'#17132cee')
        label(c,text,cx,cy,fs,'#a5ffe0',700)
      }
    }
    for(const n of notes){
      if(n.s==null)continue
      const a=n.s/(track.tuning.length-1)
      const [x,yy]=fretPoint(pts,a,n.f===0?0:n.f-.43)
      const separation=Math.hypot(pts[0][0]-pts[1][0],pts[0][1]-pts[1][1])/(track.tuning.length-1)
      const r=Math.min(Math.max(3.6,separation*.56),Math.max(7,unit*(12+3*Math.exp(-Math.max(0,t-n.t)*14))))
      box(c,x-r-1.5,yy-r-1.5,r*2+3,r*2+3,r+2,'#17132ccc')
      box(c,x-r,yy-r,r*2,r*2,r,n.f===0?'#89f6cf':'#d1beff')
      if(r>=9)label(c,pitch(n.p,false),x,yy,r,'#17132c',750)
    }
  }
}
export function scene(c,w,h,track,t,video){
  if(!w||!h)return
  const notes=active(track.notes,t)
  if(video){
    c.fillStyle='#191622';c.fillRect(0,0,w,h)
    if(video.readyState>=2&&video.videoWidth){
      const [x,y,vw,vh]=rectFor(video,w,h)
      c.save();c.translate(x,y);c.drawImage(video,0,0,vw,vh)
      overlay(c,vw,vh,track,t,notes,false);c.restore()
    }
  }else{
    return drawInstrument(c,w,h,{notes,tuning:track.tuning,instrument:track.instrument,time:t})
  }
}
// Portrait videos reserve a separate band for the performance and use all
// remaining height for pitch notation, synchronized tab and live note names.
function vertical(c,t,w,h,ph,track,notes){
  const panel=h-ph,tab=!!track.tuning.length
  const header=Math.min(panel*.108,w*.118)
  const footer=Math.min(panel*.083,w*.093)
  const area=tab?368:226,scale=(panel-header-footer)/area
  const cursor=w*.255,unit=header/102
  const dark='#181623',bright='#a4ffe3',soft='#bcb8cf'
  c.fillStyle=dark;c.fillRect(0,ph,w,panel)
  c.fillStyle='#28253b';c.fillRect(0,ph,w,header)
  const y=ph+header*.5
  const current=chordAt(track,t)
  const held=notes.length||track.notes.some(n=>n.t<t&&n.end>t-.42)
  const pitches=Array.from(new Set(notes.map(n=>pitch(n.p)))).slice(-6).join('  ')
  const small=Math.min(unit*18,w/47)
  label(c,'CHORD',cursor*.47,ph+header*.252,small,soft,700)
  label(c,held&&current?current:'–',cursor*.47,ph+header*.664,Math.min(unit*41,w/(Math.max(6,current.length)*3.3)),'#d0bbff',800)
  label(c,'NOTES',cursor+w*.05,ph+header*.252,small,soft,700,'left')
  label(c,pitches||'–',cursor+w*.05,ph+header*.665,Math.min(unit*41,w*.485/(Math.max(7,pitches.length)*.61)),bright,750,'left')
  label(c,stamp(t),w*.96,y,Math.min(w/29,unit*33),'#f2edff',650,'right')
  c.save();c.translate(0,ph+header);c.scale(scale,scale)
  timeline(c,w/scale,area,track,t,!tab,1,true,true)
  c.restore()
  line(c,w*.037,h-footer,w*.963,h-footer,'#454155',1.4)
  const title=instruments[track.instrument].name
  const tuning=track.tuning.map(p=>pitch(p,false)).join('  ')
  const sz=Math.min(footer*.38,w*.033)
  label(c,title,w*.04,h-footer*.51,sz,'#f4f2ff',700,'left')
  label(c,tuning,w*.96,h-footer*.51,sz,soft,600,'right')
  if(track.guide!==false&&track.anchors.some(k=>k.hand)){
    handGuide(c,w,ph,track,t)
  }else {
    c.save();c.beginPath();c.rect(0,0,w,ph);c.clip()
    overlay(c,w,ph,track,t,notes,'docked');c.restore()
  }
}
export function movieOverlay(track,video){
  let fitted
  return (c,t,w,h,pictureHeight=h,pictureWidth=w)=>{
    if(pictureWidth!==w&&!fitted){
      // Preserve all of a portrait recording. Re-map normalized points into
      // the centered picture area without shifting the tab or playhead.
      const fit=([x,...rest])=>[.5+(x-.5)*pictureWidth/w,...rest]
      track={...track,anchors:track.anchors.map(a=>({...a,pts:a.pts.map(fit),hand:a.hand&&fit(a.hand)}))}
      fitted=true
    }
    const notes=active(track.notes,t)
    if(video&&pictureHeight<h){
      if(track.portrait)return vertical(c,t,w,h,pictureHeight,track,notes)
      overlay(c,w,pictureHeight,track,t,notes,'docked')
      const panel=h-pictureHeight
      const tab=!!track.tuning.length
      const size=Math.min(panel/(tab?16.4:13.5),w/32)
      const area=tab?368:226
      const scale=(panel-size*2.3)/area
      const center=pictureHeight+size*1.14
      c.fillStyle='#262239';c.fillRect(0,pictureHeight,w,panel)
      const title=instruments[track.instrument].name
      const tuning=track.tuning.map(p=>pitch(p,false)).join(' ')
      label(c,title+'   '+tuning,size*.85,center,size*.84,'#efeaff',650,'left')
      const current=chordAt(track,t)
      const tones=[...new Set(notes.map(n=>pitch(n.p)))].slice(-6).join('  ')
      const occupied=notes.length||track.notes.some(n=>n.t<t&&n.end>t-.65)
      if(occupied&&current)label(c,current,w*.53,center,size*1.17,'#c7b5ff',800)
      label(c,tones||stamp(t),w-size*.8,center,size*.85,'#91f3d5',650,'right')
      c.save();c.translate(0,h-area*scale);c.scale(scale,scale)
      timeline(c,w/scale,area,track,t,!tab,1,true)
      c.restore()
      return
    }
    const factor=Math.min(w/545,h/610)
    const area=!video&&track.tuning.length?368:226
    const th=area>226?h*.49:Math.min(h*.375,factor*232)
    if(!video)drawInstrument(c,w,h-th,{notes,time:t,tuning:track.tuning,instrument:track.instrument})
    else overlay(c,w,h,track,t,notes,true)
    const current=chordAt(track,t)
    if(current){
      const size=Math.min(h,w)/22,bw=Math.max(2,current.length*.65+.8)*size
      box(c,size*.6,size*.6,bw,size*1.48,size*.3,'#161524cf')
      label(c,current,size*.6+bw/2,size*1.36,size,'#fff')
    }
    const scale=th/area
    c.save();c.translate(0,h-th);c.scale(scale,scale)
    timeline(c,w/scale,area,track,t,!track.tuning.length,1,true)
    c.restore()
  }
}
