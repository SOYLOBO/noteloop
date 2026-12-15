// Assemble a double-clickable edition from the local build. No server or CDN required.
import {build} from 'esbuild'
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises'
const string=file=>readFile('dist/'+file,'utf8')
const base64=async file=>(await readFile('dist/'+file)).toString('base64')
const engine={graph:JSON.parse(await string('engine/model.json')),weights:await base64('engine/group1-shard1of1.bin'),wasm:{}}
for(const file of await readdir('dist/engine')){
  if(file.endsWith('.wasm'))engine.wasm[file]=await base64('engine/'+file)
}
const worker='self.noteloopModel='+JSON.stringify(engine)+';\n'+await string('worker.js')
const js=await build({entryPoints:['src/app.js'],bundle:true,write:false,minify:true,format:'iife',target:'es2022',platform:'browser',legalComments:'eof'})
const main=js.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')
const preload="globalThis.noteloopAssets={demo:'data:audio/mpeg;base64,"+await base64('amber.mp3')+"',worker:URL.createObjectURL(new Blob([Uint8Array.from(atob('"+Buffer.from(worker).toString('base64')+"'),x=>x.charCodeAt(0))],{type:'text/javascript'}))};"
let css=await string('style.css')
for(const font of ['dm.woff2','manrope.woff2'])css=css.replace('./'+font,'data:font/woff2;base64,'+await base64(font))
const license=(await string('licenses.txt')).replace(/<\/script/gi,'<\\/script')
const page=(await string('index.html')).replace(/<link rel="preload".*?>/,'')
  .replaceAll('./logo.svg','data:image/svg+xml;base64,'+await base64('logo.svg'))
  .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="./app.js"></script>',()=>'<script type="text/plain" id="licenses">'+license+'</script>\n<script>'+preload+'\n'+main+'\n</script>')
await mkdir('offline',{recursive:true})
await writeFile('offline/Noteloop.html',page)
console.log('Built standalone offline/Noteloop.html')
