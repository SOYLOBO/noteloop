import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inflateSync} from 'node:zlib'
import {lessonPDF} from '../src/pdf.js'

// Read the printed text in draw order from jsPDF's compressed page streams.
// These sheets use vector shapes and standard fonts, so no PDF reader is needed.
async function printedPages(sheet) {
  const blob=lessonPDF(sheet)
  assert.equal(blob.type,'application/pdf')
  const raw=Buffer.from(await blob.arrayBuffer()).toString('latin1')
  assert.ok(raw.startsWith('%PDF-'))
  return [...raw.matchAll(/\bstream\n([\s\S]*?)\nendstream/g)].map(([,stream])=>{
    const page=inflateSync(Buffer.from(stream,'latin1')).toString('latin1')
    return [...page.matchAll(/\((.*?)\) Tj/g)].map(m=>m[1])
  })
}

test('rapid attacks on a single string keep every fret through line and page breaks',async()=>{
  const notes=Array.from({length:420},(_,i)=>({t:i/80,d:.01,p:40+i%25,f:i%25,s:0}))
  const pages=await printedPages({
    instrument:'guitar',tuning:[40,45,50,55,59,64],notes,chords:[{t:0,name:'E7'}]
  })
  assert.ok(pages.length>1)
  assert.ok(pages.every(page=>page.includes('E7')))
  assert.deepEqual(pages.flat().filter(x=>/^\d+$/.test(x)).map(Number),notes.map(n=>n.f))
})

test('ukulele preserves reentrant tuning and includes unmapped notes separately',async()=>{
  const pages=await printedPages({
    instrument:'ukulele',tuning:[67,60,64,69],
    notes:[{p:67,s:0,f:0,t:.3,d:.2},{p:37,s:null,f:null,t:4,d:.3}]
  })
  assert.equal(pages.length,2)
  assert.ok(pages[0].includes('G4   C4   E4   A4'))
  assert.ok(pages[0].includes('0'))
  assert.ok(pages[1].includes('UNASSIGNED PITCHES'))
  assert.ok(pages[1].includes('C#2'))
})

test('sustained piano pitches continue into the next window across eight seconds',async()=>{
  const [page]=await printedPages({instrument:'piano',notes:[{t:7.8,p:60,d:1.25}]})
  assert.ok(page.includes('PIANO ROLL'))
  assert.ok(page.includes('0:08'))
  assert.equal(page.filter(x=>x==='C4').length,2)
})
