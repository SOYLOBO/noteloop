// A local line detector for fretted necks. Work at a fixed preview resolution,
// looking for thin bright ridges, then for a family of metal fret segments.
const rad=Math.PI/180
const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]
const pos=(n,u,v)=>[n[0]*u-n[1]*v,n[1]*u+n[0]*v]
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]
function ridges(img,w,h){
  const points=[],weights=new Uint8Array(w*h)
  const steps=[1,w,w+1,w-1]
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
    const i=y*w+x,c=img[i]
    if(c<38)continue
    let best=0
    for(const step of steps){
      if(c<img[i+step]||c<img[i-step]||c===img[i-step]&&c!==img[i+step])continue
      const f=c-img[i+2*step],b=c-img[i-2*step]
      if(f>8&&b>8)best=Math.max(best,Math.min(f,b)+.25*(f+b))
    }
    if(best<23)continue
    weights[i]=Math.min(100,best)
    points.push(i)
  }
  return {points,weights}
}
function segments(img,w,h){
  const {points,weights}=ridges(img,w,h)
  const span=Math.ceil(Math.hypot(w,h))+2
  const stride=span*2,acc=new Float32Array(180*stride)
  const normals=Array.from({length:180},(_,a)=>[Math.cos(a*rad),Math.sin(a*rad)])
  // A weighted Hough transform. Limit the work on very busy backgrounds.
  const step=Math.max(1,Math.ceil(points.length/22000))
  const xs=[],ys=[],ws=[]
  for(let j=0;j<points.length;j+=step){
    const i=points[j]
    xs.push(i%w);ys.push(Math.floor(i/w));ws.push(weights[i])
  }
  for(let a=0;a<180;a++){
    const offset=a*stride+span,[c,s]=normals[a]
    for(let j=0;j<xs.length;j++)acc[offset+Math.round(c*xs[j]+s*ys[j])]+=ws[j]
  }
  const peaks=[]
  for(let a=0;a<180;a++)for(let u=-span+2;u<span-2;u++){
    const i=a*stride+span+u,z=acc[i]
    if(z*step<930||z<acc[i-1]||z<acc[i+1])continue
    if(a>0&&z<acc[i-stride]||a<179&&z<acc[i+stride])continue
    peaks.push({a,u,z})
  }
  peaks.sort((a,b)=>b.z-a.z)
  const lines=[]
  for(const {a,u} of peaks.slice(0,460)){
    const n=normals[a],v=[-n[1],n[0]]
    // Find the longest well-supported section of this line, allowing gaps at
    // intersections with the strings. Avoid mistaking scattered votes for a fret.
    let start=-span,total=0,best=0,end=0,begin=0
    for(let y=-span;y<=span;y++){
      let peak=0
      const px=n[0]*u+v[0]*y,py=n[1]*u+v[1]*y
      if(px>=2&&py>=2&&px<w-2&&py<h-2){
        for(let j=-1;j<=1;j++){
          const l=Math.round(px+n[0]*j*.85)+w*Math.round(py+n[1]*j*.85)
          peak=Math.max(peak,weights[l])
        }
      }
      total+=Math.min(1,peak/60)-.54
      if(total>best){best=total;begin=start;end=y}
      if(total<=0){total=0;start=y+1}
    }
    if(end-begin<15||best<5)continue
    const mid=pos(n,u,(begin+end)/2),len=end-begin
    const dupe=lines.some(l=>Math.abs(dot(l.n,n))>.988&&Math.abs(dot(l.n,mid)-l.u)<3&&Math.abs(dot(l.v,mid)-l.center)<(l.len+len)*.42)
    if(!dupe)lines.push({a,u,n,v,mid,center:(begin+end)/2,len,best,p:pos(n,u,begin),q:pos(n,u,end)})
  }
  return lines.sort((a,b)=>b.best-a.best)
}

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const along=(bars,point)=>{
  const slopes=[]
  for(let i=0;i<bars.length;i++)for(let j=0;j<i;j++){
    const a=bars[i],b=bars[j]
    if(Math.abs(a.u-b.u)>5)slopes.push((a[point]-b[point])/(a.u-b.u))
  }
  const slope=median(slopes)
  const intercept=median(bars.map(b=>b[point]-slope*b.u))
  return u=>slope*u+intercept
}
function project(lines,n){
  const v=[-n[1],n[0]]
  return lines.map(l=>{
    const a=dot(l.p,v),b=dot(l.q,v)
    return {l,u:dot(l.mid,n),low:Math.min(a,b),high:Math.max(a,b),center:dot(l.mid,v),width:Math.abs(b-a)}
  }).sort((a,b)=>a.u-b.u)
}
function family(lines){
  let winner=null,weight=0
  const pool=lines.slice(0,75)
  for(let i=0;i<pool.length;i++){
    const a=pool[i]
    const near=lines.filter(b=>Math.abs(dot(a.n,b.n))>.956&&b.len>.43*a.len&&b.len<2.25*a.len)
    if(near.length<5)continue
    for(const b of near){
      const dx=dot(a.n,b.mid)-a.u
      if(Math.abs(dx)<a.len*.62)continue
      const slope=(dot(a.v,b.mid)-a.center)/dx
      if(Math.abs(slope)>.94)continue
      const group=near.filter(l=>Math.abs(dot(a.v,l.mid)-a.center-slope*(dot(a.n,l.mid)-a.u))<.19*l.len+2)
      if(group.length<5)continue
      const typical=median(group.map(l=>l.len))
      const selected=[]
      for(const l of group){
        if(!selected.some(t=>Math.abs(dot(a.n,t.mid)-dot(a.n,l.mid))<.065*typical+1))selected.push(l)
      }
      if(selected.length<5)continue
      const coords=selected.map(l=>dot(a.n,l.mid))
      const extent=(Math.max(...coords)-Math.min(...coords))/typical
      if(extent<1||extent>14)continue
      const score=selected.reduce((m,l)=>m+Math.min(40,l.best),0)*Math.min(1,extent/1.5)
      if(score>weight){weight=score;winner=selected}
    }
  }
  return winner
}
// Within a continuous run, fret positions follow a projected geometric series.
// Fit the perspective parameter separately from translation and scale.
function series(bars){
  let longest=[]
  for(let i=0;i<bars.length-1;i++){
    const run=[bars[i],bars[i+1]]
    for(let j=i+2;j<bars.length;j++){
      const prev=run.at(-1),step=prev.u-run.at(-2).u,gap=bars[j].u-prev.u
      if(gap<step*.72-1)continue
      if(Math.abs(gap-step)>step*.22+1.2)break
      run.push(bars[j])
    }
    if(run.length>longest.length)longest=run
  }
  if(longest.length<5)return
  const length=longest.length
  let best=Infinity,get
  for(let k=-1.8;k<=1.45;k+=.005){
    const q=i=>1-2**(-i/12)
    const x=i=>q(i)/Math.max(.09,1-k*q(i))
    let sx=0,sxx=0,sy=0,sxy=0
    for(const [i,bar] of longest.entries()){
      const u=x(i)
      sx+=u;sxx+=u*u;sy+=bar.u;sxy+=u*bar.u
    }
    const scale=(length*sxy-sx*sy)/(length*sxx-sx*sx)
    const offset=(sy-sx*scale)/length
    const predict=i=>offset+scale*x(i)
    const res=longest.reduce((sum,b,i)=>sum+(b.u-predict(i))**2,0)+k*k*.04
    if(res<best){best=res;get=predict}
  }
  const avg=(longest.at(-1).u-longest[0].u)/(length-1)
  if(Math.sqrt(best/length)>avg*.095+1)return
  return {run:longest,get}
}
function orientation(set){
  const ref=set[0].n
  const angle=median(set.map(l=>Math.atan2(l.n[1]*ref[0]-l.n[0]*ref[1],dot(l.n,ref)) +
    Math.PI*(dot(l.n,ref)<0?(l.n[1]*ref[0]-l.n[0]*ref[1]>0?-1:1):0)))
  let n=pos(ref,Math.cos(angle),Math.sin(angle))
  const bars=project(set,n),seq=series(bars)
  if(!seq)return
  const {run,get}=seq
  const last=run.length-1,wide=along(run,'width')
  const shape=Math.log(Math.max(1,wide(get(last)))/Math.max(1,wide(get(0))))
  const taper=Math.log((get(last)-get(last-1))/(get(1)-get(0)))
  if(2*shape<taper)n=n.map(x=>-x)
  return n
}
function fretPattern(img,w,h,lines,set){
  if(!set)return null
  const n=orientation(set)
  if(!n)return null
  const bars=project(set,n),seq=series(bars)
  if(!seq)return null
  const {get,run}=seq
  const edge1=along(bars,'low'),edge2=along(bars,'high')
  const width=u=>edge2(u)-edge1(u)
  const at=(u,r)=>pos(n,u,edge1(u)+width(u)*r)
  const inside=([x,y])=>x>1&&y>1&&x<w-2&&y<h-2
  const brightness=(u,r)=>{
    const p=at(u,r)
    return inside(p)?img[Math.round(p[1])*w+Math.round(p[0])]:0
  }
  const strength=u=>{
    let total=0
    for(let k=1;k<20;k++){
      const r=k/20
      const white=brightness(u,r)
      const contrast=white-(brightness(u+3,r)+brightness(u-3,r))*.5
      total+=clamp(contrast,0,100)
    }
    return total/19
  }
  const candidates=[]
  for(let j=0;j<=14;j++){
    const expected=get(-j),gap=get(1-j)-expected
    if(gap<3||width(expected)<9||!inside(at(expected,.5)))break
    let contrast=-1,u=expected
    for(let x=expected-gap*.42;x<=expected+gap*.42;x+=.55){
      const val=strength(x)
      if(val>contrast){u=x;contrast=val}
    }
    candidates.push({j,u,contrast})
  }
  if(!candidates.length)return null
  const strong=candidates.filter(c=>c.contrast>Math.max(14,candidates[0].contrast*.32))
  const nut=strong.at(-1)
  if(!nut||nut.j+2>=candidates.length)return null
  const u0=nut.u,u12=get(12-nut.j)
  if(u12-u0<65||width(u0)<10||width(u12)<10||!inside(at(u12,.5)))return null
  const pts=[at(u0,.09),at(u0,.91),at(u12,.09),at(u12,.91)]
  if(!pts.every(inside))return null
  // A repeating pattern on a shirt or a wall is not enough. There must
  // also be long string-like ridges within the estimated fingerboard.
  const a=at(u0,.5),b=at(u12,.5)
  const axis=[b[0]-a[0],b[1]-a[1]],length=Math.hypot(...axis)
  if(length<2.15*width(u0)||width(u12)<.72*width(u0))return null
  const strings=lines.filter(l=>{
    const u=dot(l.mid,n),v=n[0]*l.mid[1]-n[1]*l.mid[0]
    return Math.abs(dot(l.v,axis))>.975*length&&l.len>.3*length&&
      u>u0-.05*length&&u<u12+.3*length&&v>edge1(u)-.1*width(u)&&v<edge2(u)+.1*width(u)
  })
  if(strings.length<2)return null
  if(pts[0][1]>pts[1][1])[pts[0],pts[1],pts[2],pts[3]]=[pts[1],pts[0],pts[3],pts[2]]
  return {pts:pts.map(([x,y])=>[x/w,y/h]),count:run.length}
}

// At lower resolutions the fret wires can disappear but the nut can still
// be measured where a short, bright bar crosses two or more long strings.
function smallNeck(img,w,h,lines,instrument){
  let best=0,found=null
  const min=Math.max(60,Math.max(w,h)*.13)
  const sample=(x,y)=>x>=0&&x<w-1&&y>=0&&y<h-1?img[Math.round(y)*w+Math.round(x)]:0
  const long=lines.filter(l=>l.len>=min&&l.best>22)
  for(const l of long.slice(0,9)){
    const near=long.filter(q=>Math.abs(dot(q.n,l.n))>.997&&Math.abs(dot(q.mid,l.n)-l.u)<20)
    if(near.length<2||l.best<36)continue
    const start=Math.floor(l.center-l.len/2),end=Math.ceil(l.center+l.len/2)
    const [nx,ny]=l.n,[dx,dy]=l.v
    for(let u=start;u<=end;u++){
      const x=l.u*nx+u*dx,y=l.u*ny+u*dy
      const contrast=(x,y)=>Math.min(140,sample(x,y)-(sample(x+dx*3,y+dy*3)+sample(x-dx*3,y-dy*3))*.5)
      // Reject isolated glints. Allow small gaps where a string crosses.
      let a=-27,b=0,run=0,peak=0,first=0
      for(let j=-27;j<=27;j++){
        const value=contrast(x+nx*j,y+ny*j)
        run+=clamp(value-29,-30,78)
        if(run>peak){first=a;b=j;peak=run}
        if(run<=0){a=j+1;run=0}
      }
      const span=b-first+1
      if(peak<420||span<11||span>38||first>3||b< -3)continue
      const half=(b+first)/2
      const direction=u-l.center>0?-1:1
      const palm=near.filter(q=>{
        const v=dot(q.mid,l.n)-l.u-half
        return Math.abs(v)<span*.63&&(dot(q.mid,l.v)-u)*direction>min*.25
      })
      if(palm.length<2)continue
      const reach=Math.max(...palm.map(q=>(dot(q.mid,l.v)-u)*direction+q.len/2))
      if(reach<span*5||reach>span*16)continue
      // The saddle can look like a second nut. Require the darker wood of
      // the neck rather than a pale soundboard on either side of the bar.
      const nearby=[]
      for(let k=5;k<=29;k+=3)for(let r=-6;r<=6;r+=2){
        nearby.push(sample(x+dx*direction*k+nx*(half+r),y+dy*direction*k+ny*(half+r)))
      }
      if(median(nearby)>132)continue
      const avgLength=span*({cuatro:5,ukulele:5.2,bass:9.5,mandolin:5.4}[instrument]||7.7)
      // The distance to fret twelve is half the vibrating string length.
      // Blend the visible reach of the strings with the nut-width estimate.
      const length=clamp(reach*(instrument==='cuatro'?.51:.57),avgLength*.87,avgLength*1.18)
      const slope=instrument==='cuatro'?0:.018
      const point=(u,r)=>[(x+nx*(half+r+u*slope)+dx*u*direction)/w,(y+ny*(half+r+u*slope)+dy*u*direction)/h]
      const size=span*.35
      const pts=[point(0,-size),point(0,size),point(length,-size*1.2),point(length,size*1.2)]
      if(pts.flat().some(v=>v<=0||v>=1))continue
      const score=peak*Math.min(1,reach/(avgLength*1.55))*Math.min(1,palm.length/3)
      if(score>best){best=score;found={pts,approximate:true}}
    }
  }
  return found
}
export function locateNeck(img,w,h,instrument='guitar'){
  if(w<80||h<80||img.length!==w*h)return null
  const lines=segments(img,w,h)
  const set=family(lines)
  if(set&&set.length>=9&&median(set.map(l=>l.len))>55)return fretPattern(img,w,h,lines,set)
  return fretPattern(img,w,h,lines,set)||smallNeck(img,w,h,lines,instrument)
}
