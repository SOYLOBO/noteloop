import {drawClef,drawHeads,staffStep} from './staff.js'
import { jsPDF } from 'jspdf'
import { pitch } from './music.js'

const ink = '#1b1925', purple = '#6c4ce7', muted = '#605e73', white = '#ffffff'
const border = '#cecbdc', lane = '#a49fb6'
const left = 32, right = 580, startX = 66, usable = right - startX
const bottom = 744, rowTop = 120
const strum = .055 // Match the simultaneous attack window used for assigning strings.
const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t) % 60).padStart(2, '0')
// jsPDF's built-in Helvetica is WinAnsi. Keep user-supplied names on one line.
const simple = s => String(s ?? '').replace(/♭/g,'b').replace(/♯/g,'#')
  .replace(/[–—]/g,'-').replace(/[‘’]/g,"'").normalize('NFC')
  .replace(/[^\x20-\x7E\xA0-\xFF]/g,' ').replace(/\s+/g,' ').trim()

function chordReader(chords) {
  const list = chords.map(c => ({t:c.t, name:simple(c.name).slice(0,24)}))
    .filter(c => Number.isFinite(c.t) && c.name).sort((a,b) => a.t - b.t)
  return t => {
    let a=0,b=list.length
    while (a<b) {
      const i=(a+b)>>>1
      if (list[i].t<=t) a=i+1
      else b=i
    }
    return list[a-1]?.name || ''
  }
}

// Tablature is spaced for readability. The one-second divisions keep it tied to
// the recording without quantizing arpeggios or assuming a meter or fixed tempo.
function tabLines(notes, chordAt, width) {
  const runs=[]
  for (const note of notes) {
    const last=runs.at(-1)
    if (last && note.t-last.t<=strum && Math.floor(note.t)===Math.floor(last.t)
        && !last.notes.some(n => n.s===note.s)) {
      last.notes.push(note)
    } else {
      runs.push({t:note.t, notes:[note]})
    }
  }
  const lines=[]
  let seconds=[], occupied=0, lastChord=''
  function finish() {
    if (seconds.length) lines.push({seconds, occupied})
    seconds=[]; occupied=0; lastChord=''
  }
  for (const group of runs) {
    const sec=Math.floor(group.t)
    const chord=chordAt(group.t+strum)
    const fretWidth=Math.max(17,...group.notes.map(n => Math.max(width(n.f,10.5)+7,width(pitch(n.p),7)+3)))
    const size=() => Math.max(fretWidth,chord && chord!==lastChord ? width(chord,9.5)+7 : 0)
    const previous=seconds.at(-1)
    const extra = previous?.sec===sec ?
      Math.max(0,previous.inner+size()-previous.w) : Math.max(55,size())
    // Prefer to wrap whole seconds. A fast run can fill a page by itself;
    // wrap inside the second only then, showing a more precise time.
    if (occupied+extra>usable) {
      if (previous?.sec===sec && seconds.length>1) {
        seconds.pop(); occupied-=previous.w
        finish()
        const first=previous.cols[0]
        first.chord=chordAt(first.t+strum)
        if (first.chord) {
          const w=Math.max(first.w,width(first.chord,9.5)+7)
          previous.inner+=w-first.w; first.w=w
          previous.w=Math.max(previous.w,previous.inner)
        }
        seconds.push(previous)
        occupied=previous.w
        lastChord=chordAt(previous.cols.at(-1).t+strum)
        if (occupied+size()>usable) finish()
      } else finish()
    }
    if (seconds.at(-1)?.sec!==sec) {
      const stamp=previous?.sec===sec ? clock(sec)+'.'+String(Math.floor(100*(group.t-sec))).padStart(2,'0') : clock(sec)
      seconds.push({stamp,sec,cols:[],inner:0,w:0})
    }
    const box=seconds.at(-1), w=size()
    box.cols.push({...group,w,chord:chord!==lastChord ? chord : ''})
    lastChord=chord
    occupied-=box.w
    box.inner+=w
    box.w=Math.max(55,box.inner)
    occupied+=box.w
  }
  finish()
  return lines
}

// Construct piano-roll rows only for the sounding pitches. Split sustained
// notes across eight-second windows. No note is truncated at a page break.
function rollSystems(notes, endTime) {
  const spans=new Map()
  for (const note of notes) {
    const end=note.t+note.d
    for(let from=Math.floor(note.t/8)*8;from<end;from+=8) {
      if (!spans.has(from)) spans.set(from,new Map())
      const pitches=spans.get(from)
      if (!pitches.has(note.p)) pitches.set(note.p,[])
      pitches.get(note.p).push(note)
    }
  }
  const systems=[]
  for(const [from,roll] of spans) {
    const rows=[...roll].sort(([a],[b])=>b-a)
    for(let i=0;i<rows.length;i+=30) {
      systems.push({from,stop:Math.min(from+8,Math.ceil(endTime)),rows:rows.slice(i,i+30)})
    }
  }
  return systems
}

/**
 * Build the printable score entirely in memory. The caller owns the Blob URL.
 * String indices follow the physical order of the tuning array, including
 * reentrant instruments. A missing fingering never discards a recognized pitch.
 */
export function lessonPDF({title='',notes=[],tuning=[],instrument='other',chords=[],duration=0}) {
  const doc=new jsPDF({unit:'pt',format:'letter',compress:true,putOnlyUsedFonts:true,floatPrecision:3})
  const track=simple(title)||'Untitled recording'
  const kind=simple(instrument).toUpperCase()
  const fretless=kind==='VIOLIN'||kind==='CELLO'
  const valid=notes.filter(n=>Number.isFinite(n.t)&&n.t>=0&&Number.isInteger(n.p)&&n.p>=0&&n.p<=127)
    .map(n=>({...n,d:Number.isFinite(n.d)&&n.d>0 ? n.d : 0.1})).sort((a,b)=>a.t-b.t||a.p-b.p)
  const endTime=valid.reduce((t,n)=>Math.max(t,n.t+n.d),Number.isFinite(duration)?duration:0)
  const mapped=[], other=[]
  for(const n of valid) {
    const known=Number.isInteger(n.s) && n.s>=0 && n.s<tuning.length && Number.isInteger(n.f) && n.f>=0
    if (known) mapped.push(n)
    else other.push(n)
  }
  const chordAt=chordReader(chords)
  doc.setProperties({title:track+' | Noteloop',creator:'Noteloop',subject:'Timed practice sheet'})
  function width(str,z,bold=true) {
    doc.setFont('helvetica',bold?'bold':'normal').setFontSize(z)
    return doc.getTextWidth(String(str))
  }
  function text(str,x,y,z=10,color=ink,bold=false,align='left') {
    doc.setFont('helvetica',bold?'bold':'normal').setTextColor(color).setFontSize(z)
    doc.text(String(str),x,y,{align})
  }
  function line(x1,y1,x2,y2,color=border,w=.55) {
    doc.setDrawColor(color).setLineWidth(w).line(x1,y1,x2,y2)
  }
  function rect(x,y,w,h,c) {doc.setFillColor(c).rect(x,y,w,h,'F')}
  function dot(x,y,r,c=purple) {doc.setFillColor(c).circle(x,y,r,'F')}
  function limit(s,z,w) {
    let v=s
    if(width(v,z)<=w) return v
    while(v.length && width(v+'...',z)>w)v=v.slice(0,-1)
    return v+'...'
  }
  let y, pages=0
  function newPage(tab) {
    if (pages>0) doc.addPage()
    pages++
    // Vector version of logo.svg for print.
    doc.setDrawColor(purple).setLineWidth(2.75).setLineCap('round').setLineJoin('round')
    doc.lines([
      [0,4,-3.7,7,-7.4,7],[-3.7,0,-6.6,-2.3,-6.6,-5.7],[0,-3.4,3.3,-6.9,7.5,-6.9],
      [7.9,0,14.4,10.6,21.3,10.6],[4.7,0,8.2,-3.4,8.2,-7],[0,-3.6,-2.9,-6.1,-6.5,-6.1],
      [-4.2,0,-7,2.9,-10.8,6.9],[-4.7,4.7]
    ],left+8.5,34.25,[.5,.5])
    doc.lines([[0,-19.5],[20,-5],[0,10]],left+8.5,34.25,[.5,.5])
    doc.setLineCap('butt').setLineJoin('miter')
    text('Noteloop',58,35,15,ink,true)
    const label=tab && kind==='CUATRO'?'PUERTO RICAN CUATRO TAB':tab ? kind+(fretless?' POSITIONS':' TAB') : mapped.length ? 'UNASSIGNED PITCHES' : kind==='PIANO'?'PIANO ROLL':'PITCH ROLL'
    text(label,right,33,9.5,purple,true,'right')
    text(limit(track,21,373),left,66,21,ink,true)
    const count=(tab?mapped:other).length
    text(clock(Math.round(endTime))+'   /   '+count+' note'+(count===1?'':'s'),right,65,10,muted,true,'right')
    if(tab) {
      const strings=tuning.map(p=>pitch(p)).join('   ')
      text('Tuning',left,87,9.5,muted,true)
      text(strings,72,87,9.5,ink,true)
      const hint=kind==='CUATRO'?'Each line is one pair of strings. 0 = open course.':fretless ? 'Numbers count semitones above the open string.' :
        width(strings,9.5)<206 ? '0 = open string. Play stacked frets together.' : '0 = open string.'
      text(hint,right,87,9.5,muted,false,'right')
    } else {
      text(mapped.length ? 'These pitches have no assigned string. Bars show how long each note sounds.' :
        'Read left to right. Dots mark note starts. Bars show duration. Only sounding pitches appear.',left,87,9.5,muted)
    }
    line(left,100,right,100,ink,.9)
    y=rowTop
  }

  if(mapped.length) {
    const pen={
      line,
      path(commands,color){doc.setFillColor(color).path(commands).fill()},
      head(x,y,z,color){
        const at=(a,b)=>[x+z*a,y+z*b]
        doc.setFillColor(color).path([
          {op:'m',c:at(-.62,.2)},
          {op:'c',c:[...at(-.77,-.36),...at(.42,-.8),...at(.62,-.2)]},
          {op:'c',c:[...at(.77,.36),...at(-.42,.8),...at(-.62,.2)]},{op:'h',c:[]}
        ]).fill()
      }
    }
    newPage(true)
    const lines=tabLines(mapped,chordAt,width)
    const gap=17, labels=chords.length?14:0
    for(const system of lines) {
      const heads=system.seconds.flatMap(b=>b.cols.flatMap(c=>c.notes.map(n=>staffStep(n.p,instrument))))
      const space=5.9
      const above=space*Math.max(2,(Math.max(...heads)-8)/2+.85)
      const below=space*Math.max(2.15,-Math.min(...heads)/2+.85)
      const height=8+labels+above+space*4+below+9+gap*(tuning.length-1)+31
      if(y+height-14>bottom)newPage(true)
      const staffTop=y+8+labels+above
      const top=staffTop+space*4+below+9, low=top+gap*(tuning.length-1)
      const at=s=>low-s*gap
      // Last short system stays compact and aligned with the other rows.
      const scale=Math.min(1.5,usable/system.occupied)
      const end=startX+system.occupied*scale
      for(let i=0;i<5;i++)line(left+3,staffTop+i*space,end,staffTop+i*space,lane,.52)
      drawClef(pen,instrument,47,staffTop,space,ink)
      for(let s=0;s<tuning.length;s++){
        text(pitch(tuning[s]),startX-9,at(s)+2.9,8.6,muted,true,'right')
        line(startX,at(s),end,at(s),lane,0.4+s*0.035)
      }
      let x=startX
      for(const box of system.seconds) {
        const w=box.w*scale
        text(box.stamp,x,y,8.4,muted,true)
        line(x,staffTop,x,low,lane,.6)
        let cx=x
        for(const col of box.cols) {
          const size=w*col.w/box.inner
          const mid=cx+size/2
          if(col.chord)text(col.chord,mid,y+13,9.5,purple,true,'center')
          drawHeads(pen,instrument,col.notes,mid,staffTop,space,ink,purple,()=>false)
          for(const n of col.notes) {
            const pad=width(n.f,10.5)+4
            rect(mid-pad/2,at(n.s)-4.7,pad,9.4,white)
            text(n.f,mid,at(n.s)+3.6,10.5,n.f===0?purple:ink,true,'center')
            text(pitch(n.p),mid,at(n.s)+10.4,6.9,muted,true,'center')
          }
          cx+=size
        }
        x+=w
      }
      line(x,staffTop,x,low,lane,.6)
      y+=height
    }
  }

  if(other.length) {
    newPage(false)
    const gap=14, labels=chords.length?14:0
    for(const {from,stop,rows} of rollSystems(other,endTime)) {
      const height=12+labels+gap*rows.length+21
      if(y+height-10>bottom) newPage(false)
      const top=y+12+labels, low=top+gap*rows.length
      const sx=sec=>startX+usable*(sec-from)/8
      const end=sx(stop)
      let lastChord='',prevEdge=startX-1
      for(let t=from;t<stop;t++) {
        const x=sx(t)
        text(clock(t),x,y,8.4,muted,true)
        for(let h=0;h<4;h++) {
          const chord=chordAt(t+h/4)
          const cx=sx(t+h/4)
          const cw=width(chord,9.5)
          if(chord && chord!==lastChord && cx>=prevEdge && cx+cw<=right) {
            text(chord,cx,top-8,9.5,purple,true)
            prevEdge=cx+cw+6
            lastChord=chord
          }
        }
      }
      for(let j=0;j<rows.length;j++) {
        const p=rows[j][0], yy=top+j*gap
        if(pitch(p).includes('#'))rect(startX-26,yy,end-startX+26,gap,'#f4f3fa')
        text(pitch(p),startX-7,yy+10,8.7,muted,true,'right')
        line(startX,yy,end,yy,border,.4)
      }
      line(startX,low,end,low,border,.4)
      for(let t=from;t<=stop;t++)line(sx(t),top,sx(t),low,lane,.55)
      rows.forEach(([,events],j)=>{
        const cy=top+(j+.5)*gap
        for(const n of events){
          const a=sx(Math.max(n.t,from)),b=sx(Math.min(n.t+n.d,stop))
          rect(a,cy-2.5,b-a,5,'#ad9af6')
        }
        for(const n of events) if(n.t>=from) dot(sx(n.t),cy,2.85)
      })
      y+=height
    }
  }
  if(!valid.length){
    newPage(false)
    text('No notes were detected in this recording.',left,y+18,12,muted)
  }
  for(let page=1;page<=pages;page++) {
    doc.setPage(page)
    line(left,750,right,750)
    text('Estimated transcription. Timings follow the recording. Staff shows pitch without metered rhythm.',left,766,8.8,muted)
    text(page+' / '+pages,right,766,9,ink,true,'right')
  }
  return doc.output('blob')
}
