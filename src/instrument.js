// A deterministic, procedural instrument drawing. Only the highlights change
// between frames. The static artwork stays in a device-pixel backing store.
import { pitch as noteName } from './music.js'
const font = "'DM Sans', system-ui, sans-serif"
const pitch = p => noteName(Math.round(p),false)
const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n))
const tau = Math.PI*2
function colors(g,pairs) {
  for(const [k,col] of pairs) g.addColorStop(k,col)
  return g
}
function linear(c,x,y,X,Y,stops) {
  return colors(c.createLinearGradient(x,y,X,Y),stops)
}
function radial(c,x,y,r,stops) {
  return colors(c.createRadialGradient(x,y,0,x,y,r),stops)
}
function rect(c,x,y,w,h,color) {
  c.fillStyle=color
  c.fillRect(x,y,w,h)
}
function dot(c,x,y,r,color) {
  c.fillStyle=color
  c.beginPath(); c.arc(x,y,r,0,tau); c.fill()
}
function path(c,pts) {
  c.beginPath()
  c.moveTo(pts[0],pts[1])
  for(let i=2;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1])
}
function stroke(c,pts,w,color) {
  path(c,pts)
  c.strokeStyle=color; c.lineWidth=w; c.stroke()
}
function label(c,s,x,y,size,color,weight=700) {
  c.fillStyle=color; c.font=weight+' '+size+'px '+font
  c.textAlign='center'; c.textBaseline='middle'
  c.fillText(s,x,y+size*.045)
}
function seedRandom() {
  let seed=47243
  return ()=>((seed = (Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
}
function backdrop(c,w,h) {
  rect(c,0,0,w,h,linear(c,0,0,w,h,[[0,'#352b37'],[.25,'#211b28'],[.58,'#18141b'],[1,'#1a1013']]))
  rect(c,0,0,w,h,linear(c,0,0,0,h,[[0,'#977ea02b'],[.25,'#5140510a'],[.7,'#0a04148a'],[1,'#31202d66']]))
}
function guitarGeometry(w,h,tuning,notes,instrument) {
  const strings=tuning.length, mobile=w<570
  const scale=Math.min(h,w*.61)
  const unit=scale/280
  const board=scale*(mobile ? .67 : .61)
  const cy=h*.5-scale*.042
  const nut=Math.max(Math.min(w*.13,54),Math.min(w*.08,67*unit))
  const end=w*.711
  const r=Math.min(w*.131,Math.max(w*.103,136*unit))
  const hole={x:end+w*.052+r,y:cy,r}
  const fretless=instrument==='violin'||instrument==='cello'
  const frets=notes.filter(n=>n.f>0&&n.s!=null).map(n=>n.f)
  const high=Math.max(1,...frets), low=Math.min(high,...frets)
  let count=clamp(Math.floor(w/68),5,12)
  count=Math.max(count,high-low+1)
  const first=high>count ? Math.max(1,Math.min(low,Math.ceil((high-count)/3)*3+1)) : 1
  // Slightly softened equal-temperament spacing keeps high positions legible.
  const xFret=n=>nut+(end-nut)*(1-2**(-(n-first+1)/18))/(1-2**(-(count+.37)/18))
  const fromNut=x=>clamp((x-nut)/(end-nut),0,1)
  const mid=n=>(xFret(n)+xFret(n-1))/2
  const half=x=>board*(.5+fromNut(x)*.09)
  const spacing=x=>2*half(x)/(Math.max(3,strings-1)+1.19)
  const yString=(x,s)=>cy+spacing(x)*((strings-1)*.5-s)
  const endY=(x,s)=>yString(nut,s)+(yString(end,s)-yString(nut,s))*(x-nut)/(end-nut)
  const radius=x=>Math.min(spacing(x)*.455,nut*.39,20)
  const xOpen=nut*.46
  return {w,h,cy,unit,tuning,strings,nut,end,hole,fretless,count,first,xFret,mid,half,yString,endY,radius,xOpen,paired:instrument==='cuatro'}
}
function soundboard(c,g,rnd) {
  const {w,h,cy,end,unit:u}=g
  const edge=w<408 ? w*.446 : end-w*.217
  const shoulder=Math.min(w*.17,165*u)
  c.save()
  // Upper bout and contrasting binding.
  c.beginPath()
  c.moveTo(edge+shoulder,cy-450*u)
  c.bezierCurveTo(edge+shoulder*.39,cy-300*u,edge,cy-150*u,edge,cy)
  c.bezierCurveTo(edge,cy+148*u,edge+shoulder*.39,cy+300*u,edge+shoulder,cy+450*u)
  c.lineTo(w+20,cy+450*u);c.lineTo(w+20,cy-450*u);c.closePath()
  c.shadowColor='#0a0306aa'; c.shadowBlur=40*u;c.shadowOffsetX=-14*u
  c.fillStyle='#9c4721'; c.fill()
  c.shadowColor='transparent';c.shadowBlur=0;c.clip()
  const light=linear(c,edge,0,w,h*.22,[[0,'#803b22'],[.06,'#b5632c'],[.22,'#da8941'],[.57,'#ecac5c'],[.84,'#e6a457'],[1,'#c47132']])
  rect(c,0,0,w,h,light)
  for(const [sz,color] of [[27,'#2f130c'],[24,'#f7d597'],[17,'#622c14'],[14,'#fadfa6'],[12,'#451d0d'],[8,'#eed398'],[5,'#4b2919']]) {
    c.strokeStyle=color; c.lineWidth=sz*u;c.stroke()
  }
  // Bookmatched spruce, fine pores plus occasional darker threads.
  const len=w-edge, start=edge-shoulder*.1
  for(let y=0;y<h;y+=(1.35+rnd()**2*4.7)*u) {
    const b=(.42+rnd()**2*1.5)*u
    const dy=.7*u*Math.sin(y/32)
    const grain=(offset,width,color)=>{
      const yy=y+offset
      stroke(c,[start,yy,edge+.37*len,yy+dy*.8,w,yy+dy],width,color)
    }
    grain(0,b*1.8,'#6f2a0b22')
    grain(-b,b*.7,'#ffe6af46')
    grain(b*.2,b*.47,'#69230542')
  }
  for(let i=0;i<1300;i++) {
    const x=start+rnd()*len*1.12
    const y=rnd()*h, v=i%4
    const width=(.27+rnd()**4*1.6)*u
    stroke(c,[x,y,x+len*rnd()**3,y+rnd()*.8*u],width,v===0?'#fff2ba50':'#7b370f35')
  }
  rect(c,0,0,w,h,linear(c,0,0,0,h,[[0,'#4b1d1277'],[.2,'#fcd59923'],[.45,'#ffd27e45'],[.67,'#9d552300'],[1,'#5a1d0e99']]))
  rect(c,edge,0,w-edge,h,radial(c,edge+len*.41,0,len*.52,[[0,'#fff2b352'],[.46,'#ffce7c10'],[1,'#ae490500']]))
  // Rosette. It stays recognizable even in a narrow portrait crop.
  const {r,x:ox}=g.hole
  const ring=(radius,width,color)=>{
    c.beginPath();c.arc(ox,cy,r*radius,0,tau);c.strokeStyle=color;c.lineWidth=r*width;c.stroke()
  }
  for (const a of [1.04,1.18]){
    ring(a,.03,'#361a14');ring(a,.015,'#fed295');ring(a,.006,'#602614')
  }
  ring(1.11,.078,'#271515');ring(1.11,.064,'#edbd72');ring(1.11,.056,'#5a291b')
  ring(1.11,.047,'#211314')
  c.save()
  c.translate(ox,cy)
  for(let i=0;i<260;i++){
    c.rotate(tau/260)
    path(c,[0,1.09*r,.01*r,1.11*r,0,1.13*r,-.01*r,1.11*r])
    c.fillStyle=i%2?'#c9883b':'#ffdb9c';c.fill()
  }
  c.restore()
  ring(1.006,.009,'#ffdb9d')
  dot(c,ox,cy,r,linear(c,ox-r,cy-r,ox-r,cy+r,[[0,'#140c0d'],[.65,'#32170d'],[1,'#a45720']]))
  dot(c,ox,cy-r*.02,r*.97,radial(c,ox+r*.22,cy+r*.49,r*1.5,[[0,'#271617'],[.53,'#100909'],[1,'#090609']]))
  c.restore()
}
function wood(c,g,rnd) {
  const {unit:u,cy,nut,end,w,half}=g
  c.save()
  const top=cy-half(end),bottom=cy+half(end)
  c.beginPath()
  c.moveTo(-8,cy-half(nut)-12*u);c.lineTo(nut,cy-half(nut));c.lineTo(end-6*u,top)
  c.quadraticCurveTo(end,top,end,top+6*u);c.lineTo(end,bottom-6*u)
  c.quadraticCurveTo(end,bottom,end-6*u,bottom)
  c.lineTo(nut,cy+half(nut));c.lineTo(-8,cy+half(nut)+12*u);c.closePath()
  c.shadowColor='#080405be';c.shadowBlur=21*u;c.shadowOffsetY=13*u
  c.fillStyle='#2c120c';c.fill()
  c.shadowColor='transparent';c.shadowBlur=0;c.clip()
  rect(c,0,top-30*u,w,bottom-top+60*u,linear(c,0,0,end,0,[[0,'#2b1b1b'],[.25,'#593323'],[.57,'#422119'],[.87,'#583124'],[1,'#37211b']]))
  for(let i=0;i<2800;i++){
    let y=top-12*u+rnd()*(bottom-top+24*u),x=rnd()*end
    const last=x+end*.015+rnd()**3*end*.5
    const dy=(y-cy)*.07*(last-x)/end
    const color=rnd()>.64?'#ffd89b':'#130707'
    c.globalAlpha=rnd()*.145
    stroke(c,[x,y,(last+x)/2,y+dy*.45+(rnd()-.5)*u,last,y+dy],(.2+2.3*rnd()**5)*u,color)
  }
  c.globalAlpha=1
  rect(c,0,top,w,bottom-top,linear(c,0,top,0,bottom,[[0,'#100811aa'],[.15,'#20111115'],[.5,'#0b071133'],[.8,'#1c091066'],[1,'#0a060ecf']]))
  rect(c,0,top-30*u,nut,bottom-top+60*u,'#100c18ab')
  rect(c,0,top,w,bottom-top,linear(c,0,top,end*.87,bottom,[[0,'#00000815'],[.34,'#f8cf9d0b'],[.49,'#15061126'],[.88,'#e1976b22'],[1,'#321a10aa']]))
  for (const sign of [-1,1]){
    const edge=(y)=>[nut,cy+sign*(half(nut)-y*u),end,cy+sign*(half(end)-y*u)]
    stroke(c,edge(3.2),7*u,'#150e10')
    stroke(c,edge(2.8),3.4*u,sign<0?'#dec395':'#865b39')
    stroke(c,edge(5.8),.8*u,sign<0?'#d29862':'#c58855')
  }
  stroke(c,[end-u,top,end-u,bottom],3*u,'#160a09ca')
  c.restore()
}
function fretwork(c,g,rnd) {
  const {unit:u,half,cy,nut,count,first,xFret,mid,strings}=g
  const ivory=linear(c,nut-6*u,0,nut+6*u,0,[[0,'#744e32'],[.18,'#f3dfb6'],[.6,'#f9e8c1'],[.9,'#e1bb84'],[1,'#684231']])
  rect(c,nut-6*u,cy-half(nut)-u,12*u,2*half(nut)+2*u,ivory)
  for(let n=first;n<first+count;n++){
    const x=xFret(n),y=cy-half(x),a=2*half(x),b=Math.min(u*3.9,(x-xFret(n-1))*.14)
    const mx=mid(n)
    if(g.fretless){
      c.setLineDash([2*u,4*u])
      stroke(c,[mx,y+4*u,mx,y+a-4*u],1.1*u,'#f8e1c97a')
      c.setLineDash([])
    } else {
      rect(c,x-b*.98,y+4*u,b*2.1,a-8*u,'#0e040960')
      rect(c,x-b*.5,y+3*u,b,a-6*u,linear(c,x-b*.5,0,x+b*.5,0,[[0,'#402b20'],[.23,'#e5d4bd'],[.44,'#fff9eb'],[.66,'#b5aa97'],[1,'#574537']]))
      rect(c,x-b*.5,y+3*u,b,a-6*u,linear(c,0,y,0,y+a,[[0,'#150b07a8'],[.17,'#ffc88022'],[.5,'#f2cf9939'],[.68,'#4d211c70'],[.88,'#b6824917'],[1,'#060316c0']]))
    }
    const mark=n%12, ys=mark===0?[-.42,.42]:[3,5,7,9].includes(mark)?[strings%2 ? .16 : 0]:[]
    for(const delta of g.fretless?[]:ys){
      const y=cy+delta*half(mx),r=Math.min(u*7,(x-xFret(n-1))*.14)
      dot(c,mx,y,r+1,'#29130fdb')
      dot(c,mx,y,r,linear(c,mx-r,y,mx+r,y+r,[[0,'#e9d2b0'],[.39,'#acafa8'],[.55,'#eee0c9'],[1,'#c49e76']]))
      for(let j=0;j<16;j++)dot(c,mx+r*(rnd()-.5),y+r*(rnd()-.5),u*rnd()*2,'#fff9ee36')
    }
    const space=g.unit*151-half(mx)
    const sz=clamp((space-4)*.48,10,Math.max(13,16*u))
    const baseline=cy+half(mx)+space*.49
    const labelStep=Math.ceil(sz*1.4/(xFret(first+count-1)-xFret(first+count-2)))
    if(labelStep>1 && (n-first)%labelStep!==0) continue
    c.save()
    c.shadowColor='#0d0513';c.shadowBlur=5
    if(mx>g.w*.49)label(c,String(n),mx,baseline,sz,'#452112',600)
    label(c,String(n),mx,baseline,sz,'#fff1dc',600)
    c.restore()
  }
}
function strings(c,g) {
  const {w,unit:u,nut,tuning,strings:yCount,xOpen,radius,yString,endY}=g
  for(let s=0;s<yCount;s++){
    const y=yString(nut,s), y1=endY(w,s), y0=y-(y1-y)*nut/(w-nut)
    const b=clamp(1+(64-tuning[s])*.095,1.1,4.2)*Math.max(.63,u)
    const stripe=(dy,width,color)=>stroke(c,[0,y0+dy,w,y1+dy],width,color)
    stripe(5*u,b*1.5,'#0a050863');stripe(3*u,b+.7,'#0d060880')
    stripe(0,b+1,'#180b0888')
    const wound=tuning[s]<55
    stripe(0,b,linear(c,0,0,w,0,[[0,'#ae7951'],[.2,'#ffedc4'],[.46,wound?'#b07a3e':'#c3ae9b'],[.77,'#fff4d5'],[1,wound?'#bc804a':'#d3baa0']]))
    if(wound) {
      c.setLineDash([.8*u,Math.max(1.4,1.4*u)])
      stripe(.1*b,b*.92,'#43200974')
      c.setLineDash([])
    }
    stripe(-.22*b,Math.max(.42,b*.28),'#fffde4cb')
    if(g.paired){
      const pairGap=Math.max(2.6,Math.min(6,5*u))
      stripe(pairGap+.7,b*.85+1,'#1b110c88')
      stripe(pairGap,Math.max(.85,b*(s<2?.51:1)),'#f5dfbc')
    }
    const r=radius(nut)
    dot(c,xOpen,y,r*.96,'#17121bdf')
    label(c,pitch(tuning[s]),xOpen,y,r*(pitch(tuning[s]).length>1 ? .89 : 1.19),'#f1e3d4')
  }
}
function body(c,g) {
  const rnd=seedRandom()
  backdrop(c,g.w,g.h)
  soundboard(c,g,rnd)
  wood(c,g,rnd)
}
function beat(n,time) {
  return Math.exp(-12*Math.max(0,time-(n.t||0)))
}
function marker(c,x,y,r,n,time) {
  const pulse=beat(n,time)
  dot(c,x,y,r*2.5,radial(c,x,y,r*2.5,[[0,'#9e72ffbb'],[.38,'#935ff57a'],[1,'#8f5aff00']]))
  if(pulse>.02) {
    c.save()
    c.globalAlpha=pulse
    c.beginPath(); c.arc(x,y,(2-pulse)*r,0,tau)
    c.lineWidth=r*.12; c.strokeStyle='#ead9ff';c.stroke()
    c.restore()
  }
  dot(c,x,y,r*.98,'#f5ebff')
  dot(c,x,y,r*.89,linear(c,x,y-r,x,y+r,[[0,'#d8caff'],[1,'#b596ff']]))
  const name=pitch(n.p)
  label(c,name,x,y,r*(name.length===1?1.22:.94),'#1c1136',800)
}
function highlights(c,g,notes,time) {
  const {yString,endY,xOpen,nut,mid,w,radius,strings}=g
  for(const n of notes) {
    if (!Number.isInteger(n.s)||n.s<0||n.s>=strings||n.f==null)continue
    const x=n.f===0?xOpen:mid(n.f), y=n.f===0?yString(nut,n.s):yString(x,n.s)
    const r=radius(x)
    const start=n.f>0?x:nut
    stroke(c,[start,y,w,endY(w,n.s)],Math.max(.75,r*.13),linear(c,start,y,w,y,[[0,'#d6c3ff'],[.4,'#cfb7ff8a'],[1,'#cab3ff00']]))
    marker(c,x,y,r,n,time)
  }
}
const blackKey = p=>[1,3,6,8,10].includes(p%12)
function pianoGeometry(w,h,notes) {
  const octaves=clamp(Math.round(w/235),2,5)
  const pitches=notes.map(n=>n.p)
  const low=notes.length ? Math.min(...pitches) : 60
  const high=notes.length ? Math.max(...pitches) : 71
  const center=60-Math.floor(octaves/2)*12
  const first=Math.min(12*Math.floor(low/12),Math.max(center,12*(Math.floor(high/12)+1-octaves)))
  const last=Math.max(first+octaves*12-1,12*(Math.floor(high/12)+1)-1)
  const keys=[]
  const ww=w/((last-first+1)/12*7),hh=Math.min(h*.79,ww*5.9)
  const y=(h-hh)*.45
  let x=0
  for(let p=first;p<=last;p++) {
    const black=blackKey(p)
    const left=black?x-.296*ww:x
    const width=black?.592*ww:ww
    keys.push({p,black,x:left+.5,y,w:Math.max(.1,width-1),h:hh*(black ? .614 : 1)})
    if(!black)x+=ww
  }
  keys.sort((a,b)=>Number(a.black)-Number(b.black))
  return {w,h,first,last,keys,y,hh}
}
function pianoKey(c,key,n,time) {
  const {x,y,w,h,black,p}=key
  const depth=h*(black ? .057 : .04)
  const box=(dy,dh,color)=>{
    c.beginPath()
    if(c.roundRect)c.roundRect(x,y+dy,w,h+dh,[0,0,Math.min(h/26,w*.12),Math.min(h/26,w*.12)])
    else c.rect(x,y+dy,w,h+dh)
    c.fillStyle=color;c.fill()
  }
  if (black) {
    c.save()
    c.shadowColor='#100e1bc9';c.shadowBlur=5;c.shadowOffsetX=2;c.shadowOffsetY=4
    box(0,0,'#09070e');c.restore()
  } else box(0,0,n?'#6340a6':'#a09c97')
  const g=n
    ?[[0,'#7547e4'],[.65,'#ae89ff'],[1,'#dbceff']]
    :black
      ?[[0,'#0b0a0e'],[.22,'#292734'],[.82,'#1e1b23'],[.992,'#4f4c58'],[1,'#140f22']]
      :[[0,'#a09b97'],[.12,'#e6e1de'],[.84,'#fbf8f3'],[1,'#e1ddd9']]
  box(0,-depth*(n ? .38 : 1),linear(c,0,y,0,y+h,g))
  if(black || !n) {
    rect(c,x+.5,y,Math.max(.85,w*.055),h-depth,'#ffffff4d')
    rect(c,x+w-1,y,.85,h-depth,'#170c1c52')
  }
  if (n) {
    const r=Math.min(w*(black ? .68 : .45),18,h*.17)
    marker(c,x+w*.5,y+h-r*1.72,r,n,time)
  } else if (p%12===0 && w>14) {
    label(c,'C'+(p/12-1),x+w*.5,y+h*.86,Math.min(15,w*.53),'#665f74',600)
  }
}
function staticPiano(c,g) {
  backdrop(c,g.w,g.h)
  rect(c,0,g.y-3,g.w,4,'#922638')
  for(const key of g.keys)pianoKey(c,key)
}
function pianoHighlights(c,g,notes,time) {
  const active = new Map(notes.map(n=>[n.p,n]))
  // Repaint the overlapping black keys after the white faces are lit.
  for(const key of g.keys) {
    const n=active.get(key.p)
    if (n || (key.black && (active.has(key.p-1)||active.has(key.p+1)))) pianoKey(c,key,n,time)
  }
}
const cache = new WeakMap()
function backingCanvas(w,h){
  if(typeof OffscreenCanvas!=='undefined') return new OffscreenCanvas(w,h)
  const surface=document.createElement('canvas')
  surface.width=w;surface.height=h
  return surface
}
// Coordinates are in CSS pixels. Return the soundhole for chord labels.
export function drawInstrument(ctx,width,height,{notes=[],tuning=[],instrument,time=0}={}) {
  if(!(width>0&&height>0))return null
  const w=width,h=height
  const piano=instrument==='piano'||!tuning.length
  const g=piano?pianoGeometry(w,h,notes):guitarGeometry(w,h,tuning,notes,instrument)
  const tr=ctx.getTransform()
  const ratio=Math.min(2.5,Math.max(1,Math.hypot(tr.a,tr.b)),Math.sqrt(2600000/(w*h)))
  const size=[w,h,ratio,piano].join(':')
  const key=[size,instrument,tuning.join('.'),g.first,g.count||g.last].join(':')
  let entry=cache.get(ctx)
  if(entry?.key!==key){
    if(entry?.size!==size){
      const layer=()=>{
        const surface=backingCanvas(Math.ceil(w*ratio),Math.ceil(h*ratio))
        const art=surface.getContext('2d')
        art.scale(surface.width/w,surface.height/h)
        return art
      }
      entry={size,art:layer()}
      if(!piano){
        // The wood grain never changes when the visible frets move.
        const background=layer()
        body(background,g)
        entry.background=background.canvas
      }
      cache.set(ctx,entry)
    }
    const art=entry.art
    if(piano)staticPiano(art,g)
    else {
      art.drawImage(entry.background,0,0,w,h)
      fretwork(art,g,seedRandom())
      strings(art,g)
    }
    entry.key=key
  }
  ctx.save()
  ctx.beginPath(); ctx.rect(0,0,w,h); ctx.clip()
  ctx.drawImage(entry.art.canvas,0,0,w,h)
  if(piano)pianoHighlights(ctx,g,notes,time)
  else highlights(ctx,g,notes,time)
  ctx.restore()
  return g.hole ?? null
}
