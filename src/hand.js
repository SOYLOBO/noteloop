// Estimate a fretting region along a moving instrument instead of projecting a
// different fingering for every attack. All coordinates stay relative to the
// current neck until the final render. This keeps slides independent of camera motion.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
const mid=(a,b)=>mix(a,b,.5)
const mag=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const count=84
const pos=i=>(i+1)/count*1.32
export function handProfile(rgba,w,h,pts){
  const [a,b,c,d]=pts.map(([x,y])=>[x*w,y*h])
  const width=mag(a,b),length=mag(mid(a,b),mid(c,d))
  if(width<5||length<36)return null
  const radius=clamp(Math.round(width*1.2/length*count/1.32),5,16)
  const signal=new Float32Array(count)
  for(let i=0;i<count;i++){
    const x=pos(i),low=mix(a,c,x),high=mix(b,d,x)
    // Look for connected foreground continuing from the fingerboard onto
    // its lower edge. Frets and bright winding alone have very little area.
    let above=0,below=0
    for(let j=0;j<12;j++){
      const f=.27+j*.11
      const u=Math.round(low[0]+(high[0]-low[0])*f)
      const v=Math.round(low[1]+(high[1]-low[1])*f)
      if(u<0||u>=w||v<0||v>=h)continue
      const k=(u+v*w)*4,r=rgba[k],g=rgba[k+1],b=rgba[k+2]
      const bright=clamp(((r+2*g+b)*.25-53)/112,0,1)
      const warm=clamp((r-g+.2*(r-b)-7)/32,0,1)
      const weight=(.12+.88*bright)*(.4+.6*warm)
      if(j<7)above+=weight/7
      else below+=weight/5
    }
    signal[i]=Math.sqrt(above*below)*.8+above*.2
  }
  const conf=new Float32Array(count)
  for(let i=0;i<count;i++){
    let sum=0,total=0
    for(let j=Math.max(0,i-radius);j<=Math.min(count-1,i+radius);j++){
      const f=.5+.5*Math.cos(Math.PI*(j-i)/radius)
      total+=f;sum+=f*signal[j]
    }
    // Penalize a truncated region at the edge of the frame.
    conf[i]=sum/(total*.42+radius*.58)
  }
  return conf
}
function median(v){return v.sort((a,b)=>a-b)[v.length>>1]}
export function stabilize(keys,profiles){
  if(keys.length<3)return keys
  // A short, symmetric filter suppresses camera jitter without trailing
  // the player. Re-estimate only the small residual at fast movements.
  const output=keys.map((k,i)=>{
    if(!k.auto)return {...k}
    const win=keys.slice(Math.max(0,i-4),i+5).filter(q=>Math.abs(q.t-k.t)<.16)
    const pts=k.pts.map((p,l)=>p.map((z,j)=>{
      const m=median(win.slice().sort((a,b)=>Math.abs(a.t-k.t)-Math.abs(b.t-k.t)).slice(0,3).map(q=>q.pts[l][j]))
      let sum=0,total=0
      for(const q of win){
        const dev=Math.abs(q.pts[l][j]-m)
        const s=Math.exp(-.5*((q.t-k.t)/.049)**2)/(1+(dev/.028)**2)
        sum+=q.pts[l][j]*s;total+=s
      }
      return sum/total
    }))
    return {...k,pts}
  })
  if(!profiles?.some(row=>row?.some(s=>s>.15)))return output
  // Recover the most consistent path over the whole sequence so a specular
  // highlight or an isolated false positive cannot pull the marker away.
  let scores=new Float64Array(count)
  const links=[]
  for(let t=0;t<keys.length;t++){
    const prev=new Uint8Array(count),row=new Float64Array(count)
    const step=t?clamp((keys[t].t-keys[t-1].t)*25,.6,7):1
    for(let i=0;i<count;i++){
      let best=-Infinity
      for(let j=Math.max(0,i-18);j<=Math.min(count-1,i+18);j++){
        const cost=Math.abs(j-i)/step
        const score=scores[j]-.022*cost-.003*cost*cost
        if(score>best){best=score;prev[i]=j}
      }
      row[i]=best+(profiles[t]?.[i]||0)
    }
    links.push(prev);scores=row
  }
  let p=scores.indexOf(Math.max(...scores))
  const positions=[]
  for(let i=keys.length-1;i>=0;i--){
    positions[i]=p
    p=links[i][p]
  }
  for(let i=0;i<keys.length;i++){
    let sum=0,weight=0,confidence=0
    for(let j=Math.max(0,i-8);j<=Math.min(keys.length-1,i+8);j++){
      const p=positions[j],s=Math.exp(-.5*((keys[j].t-keys[i].t)/.09)**2)
      const strength=profiles[j]?.[p]||0
      confidence+=s*clamp((strength-.105)/.15,0,1)
      sum+=s*pos(p);weight+=s
    }
    const [a,b,c,d]=output[i].pts
    const u=sum/weight
    const hand=mix(mix(a,c,u),mix(b,d,u),.77)
    output[i].hand=[...hand,confidence/weight]
  }
  return output
}

// A compact neck is often shorter than a hand in a close-up. Match the
// transverse nut and longitudinal string highlights instead of hand texture.
export function nutTracker(w,h,pts){
  const [a,b,c,d]=pts.map(([x,y])=>[x*w,y*h])
  const wide=mag(a,b),endWidth=mag(c,d)
  let [x,y]=mid(a,b)
  const [ex,ey]=mid(c,d),length=Math.hypot(ex-x,ey-y)
  let theta=Math.atan2(ey-y,ex-x),lost=0,vx=0,vy=0
  const sign=Math.cos(theta)>0?1:-1
  const initial=theta
  let start=true
  return img=>{
    const nx=-sign*Math.sin(theta),ny=sign*Math.cos(theta)
    const dx=Math.cos(theta),dy=Math.sin(theta)
    const px=Math.round(x+vx),py=Math.round(y+vy)
    const radius=Math.min(44,Math.round(wide*(start?.45:.84)+lost*3))
    const sample=(x,y)=>x>=0&&x<w-1&&y>=0&&y<h-1?img[Math.round(y)*w+Math.round(x)]:0
    let best=-1,ax=x,ay=y
    const side=clamp(wide*.23,2.8,6)
    for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
      const u=px+i,v=py+j
      let score=0
      for(let k=-6;k<=6;k++){
        const t=wide*.105*k
        const a=u+nx*t,b=v+ny*t
        const z=sample(a,b)-(sample(a+dx*side,b+dy*side)+sample(a-dx*side,b-dy*side))*.5
        score+=clamp(z,-50,158)
      }
      score-=Math.hypot(i,j)*(lost?3:6)
      if(score>best){best=score;ax=u;ay=v}
    }
    // A fast slide is usually the hand crossing the nut. Refuse to jump
    // several frets lengthwise to follow it. Reacquire after the occlusion.
    const slide=Math.abs((ax-x)*dx+(ay-y)*dy)
    if(best<395||slide>wide*(.52+.16*Math.min(3,lost))){
      vx=vy=0;lost++
      return {lost}
    }
    let high=-Infinity,angle=theta
    for(let k=-10;k<=10;k++){
      const t=theta+k*.011
      if(Math.abs(t-initial)>.68)continue
      const dx=Math.cos(t),dy=Math.sin(t),nx=-sign*dy,ny=sign*dx
      let score=-Infinity
      for(let j=-7;j<=-2;j++){
        let sum=0
        for(let m=2;m<=32;m++){
          const u=ax+length*dx*m/32+nx*wide*j*.1,v=ay+length*dy*m/32+ny*wide*j*.1
          const z=sample(u,v)-.5*(sample(u+1.6*nx,v+1.6*ny)+sample(u-1.6*nx,v-1.6*ny))
          sum+=clamp(z,-26,90)
        }
        score=Math.max(score,sum)
      }
      score-=Math.abs(k)*12
      if(score>high){high=score;angle=t}
    }
    theta=angle
    vx=clamp((ax-x)*.66,-10,10);vy=clamp((ay-y)*.66,-10,10)
    x=ax;y=ay;lost=0;start=false
    const ct=Math.cos(theta),st=Math.sin(theta)
    const at=(u,v)=>[(x+u*ct-sign*v*st)/w,(y+u*st+sign*v*ct)/h]
    return {lost,pts:[at(0,-wide/2),at(0,wide/2),at(length,-endWidth/2),at(length,endWidth/2)]}
  }
}
