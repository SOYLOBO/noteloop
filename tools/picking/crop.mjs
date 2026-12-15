// Crop once for the whole performance. Motion inside the crop should come from
// the musician, so a noisy detection cannot cause a one-frame camera jump.
export function detailBox(frames, roi) {
  const [x,y,w,h]=roi
  const tips=frames.flatMap(row=>row.points?[4,8,12,16].map(i=>row.points[i]):[])
  if (!tips.length) return roi
  const bounds=(axis,origin,limit) => {
    const values=tips.map(point=>point[axis]).sort((a,b)=>a-b)
    return [Math.max(origin,values[0]),Math.min(origin+limit,values.at(-1))]
  }
  const [l,r]=bounds(0,x,w), [t,b]=bounds(1,y,h)
  if (r<=l || b<=t) return roi
  const scale=Math.max(96,r-l,b-t)
  const height=Math.min(h,Math.ceil(Math.max(b-t+.5*scale,(r-l+.55*scale)*.82)))
  const width=Math.min(w,Math.ceil(height*360/296))
  const u=Math.max(x,Math.min(x+w-width,Math.round((l+r-width)/2)))
  const v=Math.max(y,Math.min(y+h-height,Math.round((t+b-height)/2)))
  return [u,v,width,height]
}
