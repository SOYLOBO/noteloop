import {build} from 'esbuild'
import {mkdir,copyFile,writeFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {notices} from './tools/notices.mjs'
const out='dist'
await mkdir(out+'/engine',{recursive:true})
for (const filename of ['index.html','style.css','logo.svg'])await copyFile('src/'+filename,out+'/'+filename)
await copyFile('assets/amber.mp3',out+'/amber.mp3')
for (const [file,family] of [['dm','dm-sans'],['manrope','manrope']])await copyFile('node_modules/@fontsource-variable/'+family+'/files/'+family+'-latin-wght-normal.woff2',out+'/'+file+'.woff2')
for(const filename of ['group1-shard1of1.bin','model.json'])await copyFile('node_modules/@spotify/basic-pitch/model/'+filename,out+'/engine/'+filename)
const wasm='node_modules/@tensorflow/tfjs-backend-wasm/dist'
for(const name of await readdir(wasm))if(name.endsWith('.wasm'))await copyFile(join(wasm,name),out+'/engine/'+name)
const shared={bundle:true,minify:true,target:'es2022',outdir:out,legalComments:'eof',logLevel:'info',platform:'browser'}
await build({...shared,entryPoints:['src/worker.js'],format:'iife'})
await build({...shared,entryPoints:['src/app.js'],format:'esm',splitting:true,chunkNames:'parts/[name]-[hash]'})
await writeFile(out+'/licenses.txt',await notices())

await import('./portable.mjs')
