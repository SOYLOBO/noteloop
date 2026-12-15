import {handProfile,stabilize,nutTracker} from './hand.js'
import {locateNeck} from './neck.js'
// Reference the first frame to avoid accumulating small errors across a take.
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const mix=(a,b,u)=>a.map((x,i)=>x+(b[i]-x)*u)

// String spacing grows towards the bridge. Estimate camera foreshortening
// from the remaining width change between the nut and fret 12.
export function fretPoint(points,string,fret){
  const [a,b,c,d]=points
  const r=Math.max(.42,Math.min(1.8,distance(a,b)*1.18/Math.max(.01,distance(c,d))))
  const u=2*(1-2**(-fret/12))
  const s=u*r/Math.max(.07,1+u*(r-1))
  return mix(mix(a,b,string),mix(c,d,string),s)
}
const transform=([a,b,x,y],[u,v])=>[a*u-b*v+x,b*u+a*v+y]
function patch(img,w,h,[x,y]){
  x=Math.round(x);y=Math.round(y)
  if(x<6||x>=w-6||y<6||y>=h-6)return
  const data=new Float32Array(121)
  let sum=0,k=0,xx=0,xy=0,yy=0
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    const p=(y+i)*w+x+j
    data[k++]=img[p];sum+=img[p]
    const dx=img[p+1]-img[p-1],dy=img[p+w]-img[p-w]
    xx+=dx*dx;xy+=dx*dy;yy+=dy*dy
  }
  const score=(xx*yy-xy*xy)/(xx+yy+1)
  if(score<1300)return
  let dev=0
  for(let i=0;i<121;i++){data[i]-=sum/121;dev+=data[i]**2}
  if(dev<1100)return
  const scale=1/Math.sqrt(dev)
  for(let i=0;i<121;i++)data[i]*=scale
  return {pos:[x,y],score,data}
}
function locate(p,img,w,h,model,radius){
  const [qx,qy]=transform(model,p.pos)
  const x=Math.round(qx),y=Math.round(qy)
  let best=.33,bx,by
  function candidate(cx,cy){
    if(cx<5||cy<5||cx>=w-5||cy>=h-5)return
    let val=0,dev=0,total=0,k=0
    for(let i=-5;i<=5;i++){
      let ix=(cy+i)*w+cx-5
      for(let j=0;j<11;j++){
        const l=img[ix++]
        val+=p.data[k++]*l;dev+=l*l;total+=l
      }
    }
    if(val<=0)return
    const score=val/Math.sqrt(1+dev-total*total/121)-.003*((cx-qx)**2+(cy-qy)**2)
    if(score>best){best=score;bx=cx;by=cy}
  }
  for(let i=-radius;i<=radius;i+=1)for(let j=-radius;j<=radius;j+=1)candidate(x+j,y+i)
  if(bx==null)return
  const x0=bx,y0=by
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)candidate(x0+j,y0+i)
  if(best>.47)return {u:p.pos[0],v:p.pos[1],x:bx,y:by,w:best}
}
function fit(matches){
  let u=0,v=0,x=0,y=0,s=0
  for(const m of matches){u+=m.u*m.w;v+=m.v*m.w;x+=m.x*m.w;y+=m.y*m.w;s+=m.w}
  u/=s;v/=s;x/=s;y/=s
  let a=0,b=0,n=0
  for(const m of matches){
    const i=m.u-u,j=m.v-v
    a+=m.w*(i*(m.x-x)+j*(m.y-y))
    b+=m.w*(i*(m.y-y)-j*(m.x-x))
    n+=m.w*(i*i+j*j)
  }
  a/=n;b/=n
  return [a,b,x-a*u+b*v,y-b*u-a*v]
}
// Fit a similarity transform from consistent pairs and ignore fingers crossing the neck.
function consensus(matches){
  const error=([a,b,x,y],p)=>(a*p.u-b*p.v+x-p.x)**2+(b*p.u+a*p.v+y-p.y)**2
  let best,weight=0
  for(let i=0;i<matches.length;i++)for(let j=i+1;j<matches.length;j++){
    const a=matches[i],b=matches[j]
    if((a.u-b.u)**2+(a.v-b.v)**2<625)continue
    const t=fit([a,b])
    if(t[0]<.68||t[0]>1.34||Math.abs(t[1])>.42)continue
    let score=0
    for(const p of matches)score+=p.w*Math.max(0,1-error(t,p)/8)
    if(score>weight){weight=score;best=t}
  }
  if(!best||weight<4)return
  const ok=matches.filter(p=>error(best,p)<7)
  if(ok.length<6)return
  return fit(ok)
}
export function neckTracker(first,w,h,pts){
  const initial=pts.map(([x,y])=>[x*w,y*h])
  const features=[]
  for(let f=1;f<=12;f++)for(let i=0;i<=6;i++){
    const hit=patch(first,w,h,fretPoint(initial,i/6,f))
    if(hit)features.push(hit)
  }
  const chosen=[]
  for(const hit of features.sort((a,b)=>b.score-a.score)){
    if(chosen.every(old=>distance(hit.pos,old.pos)>7))chosen.push(hit)
    if(chosen.length===42)break
  }
  if(chosen.length<8)throw Error('Try a larger, clearer view of the neck.')
  let last=[1,0,0,0],prev=last,lost=0
  return img=>{
    const predicted=last.map((v,i)=>v+.50*(v-prev[i]))
    const hits=chosen.map(p=>locate(p,img,w,h,predicted,lost?10:5)).filter(Boolean)
    const next=consensus(hits)
    prev=last
    if(next){last=next;lost=0}else lost++
    const points=initial.map(p=>transform(last,p)).map(([x,y])=>[x/w,y/h])
    return {pts:points,lost}
  }
}

// Sample only the local video track. Reuse one reduced canvas for all frames.
export async function followNeck({file,duration,media,start,pts,progress,signal,instrument,compact=false}){
  const m=await import('mediabunny')
  const input=new m.Input({source:new m.BlobSource(file),formats:[m.MP4,m.QTFF,m.WEBM,m.MATROSKA]})
  const scale=Math.min(1,(compact?720:480)/Math.max(media.videoWidth,media.videoHeight))
  const w=Math.round(media.videoWidth*scale),h=Math.round(media.videoHeight*scale)
  const surface=document.createElement('canvas')
  surface.width=w;surface.height=h
  const ctx=surface.getContext('2d',{willReadFrequently:true,alpha:false})
  const gray=new Uint8Array(w*h)
  const keys=[{t:start,pts}]
  const profiles=[]
  let match,last=-Infinity,failures=0,consecutive=0,processed=0
  const tracker=points=>compact?nutTracker(w,h,points):neckTracker(gray,w,h,points)
  try{
    const track=await input.getPrimaryVideoTrack()
    if(!track||!(await track.canDecode()))throw Error('Motion tracking requires a video decoder on this device.')
    const sink=new m.VideoSampleSink(track)
    for await(const frame of sink.samples(start,duration)){
      try {
        signal.throwIfAborted()
        const t=frame.timestamp
        if(t-last<.030)continue
        last=t
        frame.draw(ctx,0,0,w,h)
        const data=ctx.getImageData(0,0,w,h).data
        for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(data[j]+2*data[j+1]+data[j+2])>>2
        if(!match){
          match=tracker(pts)
          if(compact)match(gray)
          profiles.push(handProfile(data,w,h,pts))
        }else {
          let result=match(gray)
          if(result.lost){
            failures++;consecutive++
            if(instrument&&consecutive%4===0){
              const found=locateNeck(gray,w,h,instrument)
              if(found&&!!found.approximate===compact){
                // A new observation can restart tracking after an occlusion.
                const prev=keys.at(-1).pts
                const size=points=>distance(points[0],points[2])
                const ratio=size(found.pts)/size(prev)
                if(ratio>.68&&ratio<1.42&&distance(prev[0],found.pts[0])<.27){
                  try{
                    match=tracker(found.pts)
                    result=compact?match(gray):{pts:found.pts,lost:0}
                  }catch{}
                }
              }
            }
          }
          if(!result.lost&&t>start){
            consecutive=0
            keys.push({t,pts:result.pts,auto:true})
            profiles.push(handProfile(data,w,h,result.pts))
          }
          if(consecutive>45)break
        }
        if(++processed%8===0){
          progress(Math.min(1,(t-start)/(duration-start)),'Following the neck…')
          await new Promise(resolve=>setTimeout(resolve,0))
        }
      }finally{frame.close()}
    }
    if(keys.length<3)throw Error('Could not follow the neck from here. Choose a clearer view earlier in the clip.')
    return {keys:stabilize(keys,profiles),partial:keys.at(-1).t<duration-.3||failures>keys.length*.15}
  }finally{input.dispose();surface.width=surface.height=0}
}
