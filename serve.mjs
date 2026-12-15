// Small local file server for the prebuilt app. Node 20+ with no npm install.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('./dist/',import.meta.url))
const types={
  '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2',
  '.mp3':'audio/mpeg','.wasm':'application/wasm','.json':'application/json',
  '.bin':'application/octet-stream','.txt':'text/plain; charset=utf-8'
}
export async function serve(req,res){
  function end(status){res.writeHead(status);res.end()}
  if(!['GET','HEAD'].includes(req.method))return end(405)
  try{
    const path=decodeURIComponent(req.url.split('?')[0])
    const file=resolve(root,path==='/'?'index.html':'.'+path)
    if(!file.startsWith(root)||path.includes('..')||path.includes('\\')||path.includes('\0'))return end(404)
    const type=types[extname(file)]
    if(!type)return end(404)
    const body=await readFile(file)
    let start=0,stop=body.length-1
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if(range){
      start=Number(range[1])
      if(range[2])stop=Math.min(stop,Number(range[2]))
      if(start>stop){res.setHeader('Content-Range','bytes */'+body.length);return end(416)}
      res.setHeader('Content-Range','bytes '+start+'-'+stop+'/'+body.length)
    }
    res.writeHead(range?206:200,{'Content-Type':type,'Accept-Ranges':'bytes',
      'Content-Length':stop-start+1,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
    res.end(req.method==='HEAD'?undefined:body.subarray(start,stop+1))
  }catch{end(404)}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3000)
  createServer(serve).listen(port,host,()=>console.log('Noteloop is ready at http://'+host+':'+port+'/'))
}
