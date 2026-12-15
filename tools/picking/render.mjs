import {Canvas, GlobalFonts} from '@napi-rs/canvas'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {timedCues} from './cues.mjs'
import {overlay} from './overlay.mjs'
import {detailBox} from './crop.mjs'

const [video,tracking,score,output,option]=process.argv.slice(2)
if(!output) throw new Error('Usage: node tools/picking/render.mjs VIDEO HANDS.json LESSON.json OUTPUT.mp4 [--no-inset]')
const {frames,width,height,roi}=JSON.parse(await readFile(tracking))
const lesson=JSON.parse(await readFile(score))
lesson.cues=timedCues(lesson.cues)
const [x,y,w,h]=roi
if(![x,y,w,h,width,height].every(Number.isInteger) || Math.min(x,y)<0 ||
  Math.min(w,h)<32 || x+w>width || y+h>height || !frames.length ||
  !Number.isFinite(frames.at(-1).t)) throw new Error('Invalid hand tracking data')
const font=fileURLToPath(new URL('../../dist/dm.woff2',import.meta.url))
if(!GlobalFonts.registerFromPath(font,'DM Sans')) throw new Error('Run npm run build first.')
function fit(source, maxW, maxH, left, top) {
  const scale=Math.min(maxW/source[2],maxH/source[3])
  const w=Math.max(2,Math.round(source[2]*scale/2)*2)
  const h=Math.max(2,Math.round(source[3]*scale/2)*2)
  const center=margin=>2*Math.round(margin/4)
  return {source,x:left+center(maxW-w),y:top+center(maxH-h),w,h}
}
const base=fit([0,0,width,height],1080,1280,0,0)
const show=option!=='--no-inset' && (w!==width || h!==height)
const zoom=show?fit(detailBox(frames,roi),360,296,700,968):null
const picture='scale='+base.w+':'+base.h+':flags=lanczos,pad=1080:1920:'+base.x+':'+base.y+':color=0x161623,setsar=1'
const media=zoom?
  '[0:v]fps=30,split[main][box];[main]'+picture+'[pad];'+
  '[box]crop='+[zoom.source[2],zoom.source[3],zoom.source[0],zoom.source[1]].join(':')+':exact=1,scale='+zoom.w+':'+zoom.h+':flags=lanczos,setsar=1[inset];'+
  '[pad][inset]overlay='+zoom.x+':'+zoom.y+'[base];':
  '[0:v]fps=30,'+picture+'[base];'
const canvas=new Canvas(1080,1920)
const ctx=canvas.getContext('2d')
const draw=overlay(ctx,lesson,frames,base,zoom)
const ff=spawn('ffmpeg',['-nostdin','-v','error','-n','-filter_complex_threads','2',
  '-i',resolve(video),'-f','rawvideo','-pix_fmt','rgba','-s','1080x1920','-framerate','30','-i','pipe:0',
  '-filter_complex',media+'[base][1:v]overlay=eof_action=pass:repeatlast=0:format=yuv420[out]',
  '-map','[out]','-map','0:a:0','-c:v','libx264','-threads','3','-preset','veryfast','-crf','19',
  '-c:a','aac','-b:a','160k','-movflags','+faststart',resolve(output)
],{stdio:['pipe','ignore','inherit']})
const done=once(ff,'close')
ff.stdin.on('error',err=>{ if(err.code!=='EPIPE') console.error(err.message) })
try {
  for(let i=0;i<=Math.round(frames.at(-1).t*30);i++) {
    draw(i/30)
    if(!ff.stdin.write(ctx.getImageData(0,0,1080,1920).data)) await once(ff.stdin,'drain')
  }
} finally {
  ff.stdin.end()
}
const [status]=await done
if(status!==0) throw new Error('Video export failed. Verify the input, FFmpeg installation and output path.')
