import {decode} from './audio.js'
import {icon,initIcons} from './icons.js'
import {instruments,pitch,parsePitch,arrange,detectChords,detectTuning,resolveTuning} from './music.js'
import {active,clamp,stamp,waveform,drawWave,timeline,scene,rectFor,sizeCanvas,alignment,anchorsAt,movieOverlay,chordAt} from './visual.js'
import {demoNotes,demoChords} from './demo.js'
import {followNeck} from './motion.js'
import {locateNeck} from './neck.js'
const isFretted=kind=>['guitar','cuatro','bass','ukulele','mandolin','other'].includes(kind)

// Standalone downloads provide blob and data URLs. Hosted builds use sibling files.
const demoURL=globalThis.noteloopAssets?.demo||'./amber.mp3'
const workerURL=globalThis.noteloopAssets?.worker||'./worker.js'
const $=id=>document.getElementById(id)
const action=(id,cb)=>$(id).onclick=cb
const hide=(id,yes=true)=>$(id).hidden=yes
const escapeHTML=text=>String(text).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[m]))
const trackTitle=file=>file.name.replace(/\.[^.]*$/,'').slice(0,180)||'Untitled'
const choose=(id,items,value)=>$(id).innerHTML=Object.entries(items).map(([k,v])=>`<option ${k===value?'selected':''} value="${escapeHTML(k)}">${escapeHTML(v)}</option>`).join('')
let track={title:'Amber Skies',instrument:'guitar',preset:'Standard',tuning:instruments.guitar.presets.Standard,
  raw:demoNotes,duration:28.11,composed:true,demo:true,anchors:[],wave:[]}
let media,audioBuffer,srcURL,roll=false,zoom=1,video=false,loopRange=null,noticeTimer,animation,layout,undo=[],busy=null,version=0
const modal=$('modal')
const ctxTime=()=>media?.currentTime||0
function message(msg){
  $('notice').textContent=msg
  hide('notice',false)
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>hide('notice'),3500)
}
function dialog(title,html,wide=false){
  modal.classList.toggle('wide',wide)
  modal.innerHTML=`<div class="split"><h2 id="modal-title">${escapeHTML(title)}</h2><button class="close" id="close" aria-label="Close">${icon('x')}</button></div><div id="body">${html}</div><div id="error" class="err" role="alert"></div>`
  action('close',close)
  initIcons()
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function close(){
  busy?.abort()
  busy=null;modal.close()
}
modal.oncancel=e=>{e.preventDefault();close()}
modal.onclick=e=>{if(e.target!==modal||busy)return;const r=modal.getBoundingClientRect();if(e.clientX<r.x||e.clientX>r.right||e.clientY<r.y||e.clientY>r.bottom)close()}
function progressBox(title){
  media?.pause()
  const controller=new AbortController()
  busy=controller
  dialog(title,`<div class="split"><p id="phase">Preparing your clip…</p><strong id="percent">0%</strong></div><div class="progress" role="progressbar" aria-label="Processing" aria-valuemin="0" aria-valuemax="100"><div id="bar" style="width:1%"></div></div><p class="note">${icon('lock-keyhole')}Runs on this device. Keep this tab open until it finishes.</p><button class="border full" id="cancel">Cancel</button>`)
  action('cancel',close)
  return {signal:controller.signal,progress:(v,label)=>{
    if(controller.signal.aborted)return
    $('bar').style.width=$('percent').textContent=Math.round(v*100)+'%'
    $('bar').parentNode.setAttribute('aria-valuenow',Math.round(v*100))
    if(label)$('phase').textContent=label
  }}
}
function fail(title,msg){
  busy=null
  dialog(title,`<p>${escapeHTML(msg)}</p><button class="primary full" id="okay">Got it</button>`)
  action('okay',close)
}
function describe(){
  track.notes=arrange(track.raw,track.tuning,track.instrument)
  track.chords=track.composed ? demoChords : detectChords(track.notes,track.duration)
  const isTab=track.tuning.length>0
  if(!isTab)roll=true
  $('song').textContent=track.title
  $('song').title=track.title
  document.title=track.title+' · Noteloop'
  hide('demo',!track.demo)
  $('instrument').innerHTML=icon(track.instrument==='piano'?'piano':isTab?'guitar':'music')+'<span>'+instruments[track.instrument].name+'</span>'+icon('chevron-down')
  $('tuning').querySelector('span').textContent=track.preset==='Standard'?'Standard tuning':track.preset
  $('tuning').title=track.tuning.map(n=>pitch(n)).join(' ')
  hide('tuning',!isTab&&track.instrument!=='other')
  $('instrument').nextElementSibling.hidden=$('tuning').hidden
  $('total').textContent=track.notes.length+' notes'
  $('len').textContent=stamp(track.duration)
  $('seek').max=track.duration
  $('save').classList.toggle('on',!!track.key)
  $('save').title=track.key?'Update saved lesson':'Save to library'
  hide('tabs',!isTab)
  $('tabs').textContent=''
  $('tabs').innerHTML=icon('align-justify')+(['violin','cello'].includes(track.instrument)?'Notes + positions':'Notes + tab')
  const unplaced=isTab?track.notes.filter(n=>n.s==null).length:0
  hide('autoSummary',!track.autoTuning)
  if(track.autoTuning){
    const a=track.autoTuning
    const label=a.fit==='uncertain'?'Tuning unclear':a.fit==='likely'?'Estimated tuning':'Possible tuning'
    $('autoSummary').innerHTML=icon('audio-lines')+'<span><strong>'+label+' · '+escapeHTML(track.preset)+'</strong><small>'+
      track.tuning.map(n=>pitch(n)).join('  ')+(a.fit==='uncertain'?' · Check tuning':'')+'</small></span><b>Review</b>'
    $('autoSummary').setAttribute('aria-label',label+' '+track.preset+'. '+a.reason+' Review tuning')
  }
  const warnings=[]
  if(track.suggestion)warnings.push(track.suggestion)
  if(unplaced)warnings.push(`${unplaced} ${unplaced===1?'note has':'notes have'} no available string. See the piano roll or change tuning.`)
  $('warning').innerHTML=escapeHTML(warnings.join(' '))+(warnings.length?'<button id="warnTuning">Review tuning</button>':'')
  if(warnings.length)action('warnTuning',settings)
  hide('warning',!warnings.length)
  hide('viewbuttons',!track.video)
  $('switchview').textContent=video?(isTab?'Fretboard':'Keyboard'):'Video'
  hide('place',!video||!isTab)
  $('score').classList.toggle('withStaff',isTab&&!roll)
  $('neckStatus').textContent=track.neckMessage||''
  hide('neckReview',!video||!track.neckMessage||!isTab)
  $('stage').classList.toggle('video',video)
  $('tabs').classList.toggle('on',!roll)
  $('roll').classList.toggle('on',roll)
  initIcons()
  refresh()
}
function refresh(){
  if($('workspace').hidden||!track.notes)return
  const t=ctxTime()
  let [c,w,h]=sizeCanvas($('scene'))
  const hole=scene(c,w,h,track,t,video?media:null)
  const text=chordAt(track,t)
  if($('nowChord').textContent!==text)$('nowChord').textContent=text
  const el=$('now')
  if(hole && hole.r>37){
    el.style.cssText=`left:${hole.x}px;top:${hole.y}px;transform:translate(-50%,-50%);font-size:${clamp(hole.r*.28,16,30)}px;background:#110d12ea`
  }else el.style.cssText=''
  ;[c,w,h]=sizeCanvas($('score'))
  layout=timeline(c,w,h,track,t,roll,zoom)
  drawWave($('wave'),track,t,loopRange)
  $('cur').textContent=stamp(t)
  $('seek').value=t
}
function playState(){
  const paused=media.paused
  $('play').innerHTML=icon(paused?'play':'pause')
  $('play').setAttribute('aria-label',paused?'Play':'Pause')
  $('mute').innerHTML=icon(media.muted?'volume-x':'volume-2')
  $('mute').setAttribute('aria-label',media.muted?'Unmute':'Mute')
  $('mute').title=media.muted?'Unmute':'Mute'
  $('speed').querySelector('span').textContent=media.playbackRate+'×'
  initIcons()
}
function frame(){
  if(loopRange&&ctxTime()>=loopRange[1]-.014)media.currentTime=loopRange[0]
  refresh()
  if(!media.paused)animation=requestAnimationFrame(frame)
}
function seek(time){
  if(!media)return
  const target=clamp(time,0,track.duration)
  if(loopRange&&(target<loopRange[0]||target>loopRange[1]))setLoop(null)
  media.currentTime=target;refresh()
}
function toggle(){
  if(!media||busy)return
  if(!media.paused){media.pause();return}
  if(loopRange&&(ctxTime()<loopRange[0]||ctxTime()>=loopRange[1]))seek(loopRange[0])
  if(media.ended)seek(0)
  media.play().catch(()=>message('Playback failed. Try a browser-playable MP4 or MP3.'))
}
function connect(el){
  cancelAnimationFrame(animation)
  if(media){media.pause();media.removeAttribute('src');media.load()}
  if(srcURL)URL.revokeObjectURL(srcURL)
  media=el;srcURL=media.src.startsWith('blob:')?media.src:null
  $('media').replaceChildren(el)
  el.onplay=()=>{if(el!==media)return;playState();cancelAnimationFrame(animation);frame()}
  el.onpause=()=>{if(el!==media)return;playState();refresh()}
  el.onended=()=>{if(el!==media)return;if(loopRange){seek(loopRange[0]);toggle()}else refresh()}
  el.onseeked=el.onloadeddata=()=>{if(el===media)refresh()}
  el.onloadedmetadata=()=>{if(el===media&&Number.isFinite(media.duration)){track.duration=media.duration;$('len').textContent=stamp(track.duration);$('seek').max=track.duration}}
  setLoop(null)
  playState()
}
function mount(data,el,buffer){
  track=data;audioBuffer=buffer;video=track.video;roll=!track.tuning.length;undo=[]
  version++
  connect(el);studio();describe()
}
function setLoop(range){
  loopRange=range
  hide('loopbar',!range)
  $('loop').classList.toggle('on',!!range)
  $('loop').setAttribute('aria-pressed',!!range)
  if(!range){refresh();return}
  $('loopbar').innerHTML=`<label>From <input type="number" min="0" step=".1" id="in" value="${range[0].toFixed(2)}"></label>
    <label>to <input type="number" step=".1" id="out" value="${range[1].toFixed(2)}"> s</label>
    <button id="applyLoop" class="primary">Play loop</button><button id="stopLoop" aria-label="Clear loop">${icon('x')}</button>`
  initIcons()
  action('applyLoop',()=>{
    const a=+$('in').value,b=+$('out').value
    if(a<0||b-a<.15||b>track.duration+.01)return message('Choose a start and end inside this clip, at least 0.15 s apart.')
    loopRange=[a,Math.min(track.duration,b)];seek(a);if(media.paused)toggle()
  })
  action('stopLoop',()=>setLoop(null));refresh()
}
function expand(){
  const on=$('practice').classList.toggle('expanded')
  $('expand').innerHTML=icon(on?'minimize':'maximize')
  $('expand').title=on?'Exit expanded view':'Expand player'
  initIcons();refresh()
}
action('play',toggle)
action('back',()=>seek(ctxTime()-5));action('forward',()=>seek(ctxTime()+5))
$('seek').oninput=e=>seek(+e.target.value)
action('mute',()=>{media.muted=!media.muted;playState()})
action('loop',()=>{
  const a=Math.max(0,Math.min(ctxTime(),track.duration-4))
  setLoop(loopRange?null:[a,Math.min(a+4,track.duration)])
})
action('speed',()=>{
  dialog('Playback speed',`<p>Slow down the recording and keep its pitch.</p><div class="chips">
    ${[.25,.5,.6,.75,.85,.9,1,1.25,1.5].map(r=>`<button data-rate="${r}" class="${media.playbackRate===r?'selected':''}">${r}×</button>`).join('')}</div>`)
  document.querySelectorAll('[data-rate]').forEach(b=>b.onclick=()=>{media.preservesPitch=true;media.playbackRate=+b.dataset.rate;close();playState()})
})
action('expand',expand)
action('stage',e=>{if(!e.target.closest('button'))toggle()})
action('switchview',()=>{video=!video;describe()})
action('tabs',()=>{roll=false;describe()});action('roll',()=>{roll=true;describe()})
function magnify(by){
  zoom=clamp(zoom+by,.5,3)
  $('magnify').textContent=Math.round(zoom*100)+'%'
  $('less').disabled=zoom===.5;$('more').disabled=zoom===3;refresh()
}
action('more',()=>magnify(.25));action('less',()=>magnify(-.25))
$('score').onclick=e=>{
  if(!layout)return
  const x=e.offsetX,y=e.offsetY
  const hit=layout.hits.findLast(p=>Math.abs(p.y-y)<12&&x>=p.x-10&&x<=p.x+p.ww+10)
  if(hit){seek(hit.n.t);if(e.shiftKey)editor(hit.n.id)}
  else seek(layout.atX(x))
}
window.addEventListener('keydown',e=>{
  if(modal.open||$('workspace').hidden||e.target.matches('input,select,textarea'))return
  if(e.key==='Escape'&&$('practice').classList.contains('expanded'))expand()
  if(e.code==='Space'){e.preventDefault();toggle()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(ctxTime()+(e.key==='ArrowLeft'?-5:5))}
  if(e.key==='l')$('loop').click()
  if(e.key==='m')$('mute').click()
})
const ro=new ResizeObserver(refresh)
for(const id of ['scene','score','wave'])ro.observe($(id))
document.fonts.ready.then(refresh)



function setupFields(inst,preset,tuning,raw=null){
  const estimates=new Map()
  const estimate=key=>{
    if(!estimates.has(key))estimates.set(key,detectTuning(raw,key))
    return estimates.get(key)
  }
  const input=$('inst')
  choose('inst',Object.fromEntries(Object.entries(instruments).map(([k,v])=>[k,v.name])),inst)
  function presets(name,values){
    const spec=instruments[input.value]
    const options=spec.presets.Standard.length?{Auto:'Auto-detect'}:{}
    Object.keys(spec.presets).forEach(k=>options[k]=input.value==='other'?'Keyboard':k)
    if(input.value!=='piano')options.Custom='Custom'
    hide('presetField',input.value==='piano')
    choose('preset',options,name in options?name:'Standard')
    const update=custom=>{
      const p=$('preset').value
      const auto=p==='Auto'
      if($('neckOption'))hide('neckOption',!isFretted(input.value)||input.value==='other'&&p!=='Custom')
      const list=auto?[]:p==='Custom'?(custom?.length?custom:spec.presets.Standard.length?spec.presets.Standard:instruments.guitar.presets.Standard):spec.presets[p]
      $('strings').value=list.map(n=>pitch(n)).join(' ')
      hide('stringField',p!=='Custom')
      const preview=$('tonePreview')
      preview.classList.toggle('estimate',auto&&!!raw)
      preview.textContent=list.length&&p!=='Custom'?list.map(n=>pitch(n)).join('   ·   '):''
      if(auto&&!raw)preview.textContent='Unsure of the tuning? We’ll estimate it from the notes in your clip.'
      if(input.value==='cuatro'&&p!=='Custom'&&!raw)preview.textContent+=' Five pairs of strings. Each line of tab represents one course.'
      if(auto&&raw){
        const result=estimate(input.value)
        const headline=result.fit==='uncertain'?'Starting point':result.fit==='likely'?'Best match':'Possible match'
        preview.innerHTML='<strong>'+headline+' · '+escapeHTML(result.name)+'</strong><div class="stringList">'+
          result.tuning.map(n=>pitch(n)).join('  ')+'</div><div>'+escapeHTML(result.reason)+'</div>'
        if(result.alternatives.length){
          const other=document.createElement('div')
          other.className='alternatives'
          for(const a of result.alternatives){
            const option=document.createElement('button')
            option.innerHTML='<strong>'+escapeHTML(a.name)+'</strong><small>'+a.tuning.map(n=>pitch(n)).join(' ')+'</small>'
            option.onclick=()=>{$('preset').value=a.name;update()}
            other.append(option)
          }
          preview.insertAdjacentHTML('beforeend','<div class="altLabel">Try another tuning</div>')
          preview.append(other)
        }
      }
    }
    $('preset').onchange=()=>update()
    update(values)
  }
  input.onchange=()=>presets('Auto')
  presets(preset,tuning)
}
const fields=`<div class="row"><label class="field">Instrument<select id="inst"></select></label><label class="field" id="presetField">Tuning<select id="preset"></select></label></div>
  <div class="note" aria-live="polite" id="tonePreview"></div><label class="field" id="stringField" hidden>Strings in physical order, bass side first<input id="strings" placeholder="E2 A2 D3 G3 B3 E4"><span class="note">Use pitch and octave with spaces. Use 2 to 8 strings.</span></label>`
function getSetup(){
  const instrument=$('inst').value,preset=$('preset').value
  const tuning=preset==='Auto'?[]:preset==='Custom'?$('strings').value.trim().split(/[\s,]+/g).map(parsePitch):instruments[instrument].presets[preset]
  if(preset==='Custom'&&(tuning.length<2||tuning.length>8||tuning.some(n=>n==null||n<21||n>108))){
    $('error').textContent='Enter 2 to 8 pitches from A0 to C8, including the octave for each pitch.'
    return
  }
  return {instrument,preset,tuning}
}
function settings(){
  dialog('Instrument & tuning',`<p>Change the fingering without running the analysis again.</p>${fields}
    <p class="note">Pitch alone can’t tell which string was played. Choose the tuning you used if you know it. For violin and cello, numbers indicate semitones above the open string.</p>
    <button class="primary full" id="apply">Update lesson</button>`)
  setupFields(track.instrument,track.autoTuning?'Auto':track.preset,track.tuning,track.raw)
  action('apply',()=>{
    const selected=getSetup();if(!selected)return
    const setup=resolveTuning(selected,track.raw)
    const changed=String(setup.tuning)!==String(track.tuning)
    Object.assign(track,setup,{suggestion:null})
    if(changed){track.raw=track.raw.map(({lockS,...n})=>n);undo=[]}
    if(!track.tuning.length){track.anchors=[];track.neckMessage=''}
    roll=!track.tuning.length
    close();describe()
  })
}
action('instrument',settings);action('tuning',settings);action('autoSummary',settings)
async function exampleFile(){
  const r=await fetch(demoURL)
  if(!r.ok)throw Error('The bundled example could not be opened.')
  return new File([await r.blob()],'Amber Skies.mp3',{type:'audio/mpeg'})
}
function importDialog(file=null){
  media.pause()
  const videoFile=file&&(file.type.startsWith('video/')||/\.(mp4|webm|mov|m4v|mkv|ogv)$/i.test(file.name))
  dialog('Transcribe a clip',`<button class="zone" id="pick">${icon(file?'file-music':'upload-cloud')}<strong>${file?escapeHTML(file.name):'Choose a file or drop it here'}</strong><span>${file?(file.size/1048576).toFixed(1)+' MB · Choose another file':'Video or audio · MP4, MOV, WebM, MP3, WAV and more'}</span></button>
    ${fields}<label class="field">Note detection<select id="mode"><option value="balanced">Balanced</option><option value="precise">Fewer, clearer notes</option><option value="sensitive">Include quieter notes</option></select></label>
    ${videoFile?'<div id="neckOption"><label class="follow"><input id="autoNeck" type="checkbox" checked>Auto-align neck</label><p class="note">Find the nut and 12th fret, then follow movement when supported. Works best with a clear opening frame.</p></div>':''}
    <p class="note">A solo instrument works best. Up to 10 minutes and 300 MB, depending on device memory and codec support.</p>
    <button class="primary full" id="analyze">${icon('audio-lines')}${file?'Analyze clip':'Choose clip'}</button>
    ${file?'':'<button class="plain full" style="margin-top:6px" id="try">Analyze the demo recording</button>'}
    <p class="note">${icon('lock-keyhole')}Your recording stays on this device.</p>`)
  setupFields('guitar','Auto')
  const pick=()=>{$('file').value='';$('file').click()}
  action('pick',pick)
  const start=async example=>{
    const setup=getSetup();if(!setup)return
    if(!file&&!example)return pick()
    const mode=$('mode').value
    const align=!!$('autoNeck')?.checked&&!$('neckOption').hidden
    try{await analyze(example?await exampleFile():file,setup,mode,align)}catch(e){fail('Could not read file',e.message)}
  }
  action('analyze',()=>start(false))
  if(!file)action('try',()=>start(true))
}
action('upload',()=>importDialog())
$('file').onchange=()=>{
  const f=$('file').files[0]
  if(!f)return
  const old=$('inst')&&getSetup(),mode=$('mode')?.value
  importDialog(f)
  if(old)setupFields(old.instrument,old.preset,old.tuning)
  if(mode)$('mode').value=mode
}
window.addEventListener('dragover',e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  if(!busy&&!modal.open)hide('drop',false)
})
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)hide('drop')})
window.addEventListener('drop',e=>{
  e.preventDefault();hide('drop')
  if(!busy&&e.dataTransfer.files.length)importDialog(e.dataTransfer.files[0])
})
function loadMedia(file,signal){
  return new Promise((resolve,reject)=>{
    const el=document.createElement('video')
    const url=URL.createObjectURL(file)
    el.playsInline=true;el.preload='auto'
    const fail=()=>{
      clean()
      el.removeAttribute('src');URL.revokeObjectURL(url)
      reject(Error('This browser cannot play the file. Try an H.264 MP4 with AAC audio, an MP3, or a WAV.'))
    }
    const timeout=setTimeout(fail,30000)
    function clean(){
      clearTimeout(timeout)
      el.onerror=el.onloadedmetadata=null
      signal?.removeEventListener('abort',fail)
    }
    el.onloadedmetadata=()=>{clean();resolve(el)}
    el.onerror=fail
    signal?.addEventListener('abort',fail,{once:true})
    el.src=url
  })
}
function recognize(audio,setup,mode,signal,progress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(workerURL)
    const stop=()=>{worker.terminate();reject(new DOMException('Cancelled','AbortError'))}
    signal.addEventListener('abort',stop,{once:true})
    function finish(){worker.terminate();signal.removeEventListener('abort',stop)}
    worker.onmessage=({data})=>{
      if('progress'in data)progress(.12+data.progress*.84,data.progress>=.93?'Checking harmonics…':'Listening for notes…')
      else{
        finish()
        if(data.error)reject(Error('The local recognizer failed. '+data.error))
        else resolve(data.notes)
      }
    }
    worker.onerror=e=>{finish();reject(Error(e.message||'The local engine did not start. Reload the page or try a current browser.'))}
    worker.postMessage({audio,...setup,mode},[audio.buffer])
  })
}
function detectFrame(el,kind){
  if(el.readyState<2||!el.videoWidth)return null
  const scale=Math.min(1,720/Math.max(el.videoWidth,el.videoHeight))
  const surface=document.createElement('canvas')
  const w=surface.width=Math.round(el.videoWidth*scale),h=surface.height=Math.round(el.videoHeight*scale)
  try{
    const ctx=surface.getContext('2d',{alpha:false,willReadFrequently:true})
    ctx.drawImage(el,0,0,w,h)
    const rgba=ctx.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h)
    for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=(rgba[j]+2*rgba[j+1]+rgba[j+2])>>2
    return locateNeck(gray,w,h,kind)
  }catch{return null}
  finally{surface.width=surface.height=0}
}
async function autoAlign(data,el,signal,progress){
  progress(.96,'Locating the fretboard…')
  for(let i=0;i<25&&el.readyState<2;i++){
    signal.throwIfAborted()
    await new Promise(resolve=>setTimeout(resolve,60))
  }
  signal.throwIfAborted()
  const found=detectFrame(el,data.instrument)
  if(!found){
    data.neckMessage='No clear neck in the first frame. Pause at a clearer view to try again.'
    return
  }
  const {pts}=found
  data.anchors=[{t:0,pts}]
  data.neckMessage='Estimated the neck position on the first frame. Check the dots and correct any movement.'
  if(typeof VideoDecoder==='undefined')return
  try{
    const result=await followNeck({file:data.file,duration:data.duration,media:el,start:0,pts,signal,instrument:data.instrument,compact:!!found.approximate,
      progress:(n,label)=>progress(.96+.039*n,label)})
    data.anchors=result.keys
    data.neckMessage=result.partial?'Neck tracking was partial. Check later positions.':
      found.approximate?'Tracked the strings and estimated the fret spacing. Check the 12th fret.':
        'Tracked the neck. Review the hand marker and string positions.'
  }catch{
    signal.throwIfAborted()
    data.neckMessage='Found the neck, but could not follow its movement. Set more positions if needed.'
  }
}
async function analyze(file,setup,mode,align=false){
  const {signal,progress}=progressBox('Analyzing recording')
  let el
  try{
    if(!file?.size||file.size>300*1048576)throw Error('Select a non-empty audio or video clip up to 300 MB.')
    progress(.025,'Opening media…')
    el=await loadMedia(file,signal)
    if(el.duration>600&&isFinite(el.duration))throw Error('Choose a clip up to 10 minutes long.')
    progress(.065,'Decoding audio…')
    const buffer=await decode(file,signal)
    signal.throwIfAborted()
    if(buffer.duration>600||buffer.duration<.25)throw Error('Choose a clip between a quarter second and 10 minutes.')
    progress(.1,'Loading the local model…')
    const samples=buffer.getChannelData(0)
    const wave=waveform(samples)
    const raw=await recognize(samples.slice(),setup,mode,signal,progress)
    signal.throwIfAborted()
    if(!raw.length)throw Error('No clear notes found. Try the quieter notes setting or a cleaner solo recording.')
    progress(.96,'Finding fingerings…')
    const data={...resolveTuning(setup,raw),title:trackTitle(file),file,wave,anchors:[],video:!!el.videoWidth,
      duration:isFinite(el.duration)?el.duration:buffer.duration,raw:raw.map((n,i)=>({...n,id:i+1}))}
    if(align&&data.video&&data.tuning.length&&isFretted(data.instrument))await autoAlign(data,el,signal,progress)
    signal.throwIfAborted()
    mount(data,el,buffer);el=null
    busy=null;close()
    message('Found '+raw.length+' notes. Review the fingering before downloading.')
  }catch(e){
    if(el)URL.revokeObjectURL(el.src)
    if(!signal.aborted)fail('Could not transcribe this clip',e.message)
  }
}



function editor(selected,add=false){
  media.pause()
  const all=track.notes
  const n=add?{p:60,d:.35,t:ctxTime(),id:null}:all.find(n=>n.id===selected)||all.reduce((a,n)=>!a||Math.abs(n.t-ctxTime())<Math.abs(a.t-ctxTime())?n:a,null)
  if(!n)return editor(null,true)
  dialog('Edit notes',`<div class="split"><p class="note">Select a note to correct its pitch, time or string.</p><button id="insert" class="border">${icon('plus')}Add</button></div>
    <div id="noteRows"></div>
    <div class="row"><label class="field">Note<input id="tone" value="${pitch(n.p)}" placeholder="C#4"></label>
    <label class="field">Start (s)<input type="number" id="at" min="0" max="${track.duration}" step=".01" value="${n.t.toFixed(3)}"></label>
    <label class="field">Length (s)<input type="number" id="dur" min=".02" step=".01" value="${n.d.toFixed(3)}"></label></div>
    <label id="pos" class="field">String<select id="string"></select></label>
    <div class="row" style="margin-top:19px"><button class="border square" title="Delete note" aria-label="Delete note" id="delete" ${add?'disabled':''}>${icon('trash-2')}</button>
    <button class="border" id="undo" ${undo.length?'':'disabled'}>${icon('undo-2')}Undo</button><div class="spacer"></div>
    <button class="primary" id="change">${add?'Add note':'Apply'}</button></div>`)
  const course=track.instrument==='cuatro'?'Course':'String'
  if(track.instrument==='cuatro')$('pos').firstChild.nodeValue=course
  const idx=Math.max(0,all.indexOf(n))
  function rows(from){
    const part=all.slice(from,from+200)
    const row=(v)=>`<button data-id="${v.id}" class="${v===n?'selected':''}"><span>${v.t.toFixed(2)} s</span><span>${pitch(v.p)}</span><small>${v.f==null?(track.tuning.length?'Unmapped':''):course+' '+(track.tuning.length-v.s)+' · '+(v.f===0?'Open':v.f)}</small></button>`
    $('noteRows').innerHTML=(from?'<button id="earlier">Earlier notes</button>':'')+part.map(row).join('')+(from+200<all.length?'<button id="later">Later notes</button>':'')
    if($('earlier'))action('earlier',()=>{rows(Math.max(0,from-200));$('noteRows').scrollTop=0})
    if($('later'))action('later',()=>{rows(from+200);$('noteRows').scrollTop=0})
    $('noteRows').querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{const id=+b.dataset.id;seek(all.find(x=>x.id===id).t);editor(id)})
  }
  rows(Math.max(0,idx-90))
  if(add)hide('noteRows')
  const target=$('noteRows').querySelector('.selected')
  if(target)$('noteRows').scrollTop=target.offsetTop-$('noteRows').offsetTop-$('noteRows').clientHeight/2+18
  const select=()=>{
    const midi=parsePitch($('tone').value.trim())
    let opts='<option value="">Automatic</option>'
    track.tuning.forEach((p,i)=>{
      const f=midi-p
      if(f>=0&&f<=instruments[track.instrument].frets)opts+=`<option value="${i}">${course} ${track.tuning.length-i} · ${pitch(p)} · ${f===0?'Open':'Position '+f}</option>`
    })
    $('string').innerHTML=opts
    if(n.lockS!=null&&midi===n.p)$('string').value=n.lockS
  }
  hide('pos',!track.tuning.length);select();$('tone').oninput=select
  function remember(){undo.push({raw:track.raw,composed:track.composed});if(undo.length>25)undo.shift();track.composed=false}
  action('change',()=>{
    const p=parsePitch($('tone').value.trim()),d=+$('dur').value,t=+$('at').value
    if(p==null||p<21||p>108||d<.02||t<0||t>=track.duration||!$('at').value){
      $('error').textContent='Use A0 to C8 and give a valid start and length in seconds.';return
    }
    remember()
    const id=add?track.raw.reduce((m,v)=>Math.max(m,v.id),0)+1:n.id
    const item={id,t,d:Math.min(d,track.duration-t),p,a:n.a??.7,score:1}
    if($('string').value!=='')item.lockS=+$('string').value
    track.raw=track.raw.filter(v=>v.id!==id).concat(item)
    seek(t);describe();editor(id)
  })
  action('insert',()=>editor(null,true))
  action('delete',()=>{
    if(track.raw.length<=1){$('error').textContent='A lesson needs at least one note.';return}
    remember();track.raw=track.raw.filter(v=>v.id!==n.id);describe();editor()
  })
  action('undo',()=>{Object.assign(track,undo.pop());describe();editor()})
}
action('edit',()=>editor())
function calibrate(){
  if(!media.videoWidth)return
  media.pause()
  const time=ctxTime(),w=media.videoWidth,h=media.videoHeight
  const other=track.anchors.filter(k=>Math.abs(k.t-time)>(k.auto ? .3 : .06))
  const manual=other.filter(k=>!k.auto)
  const until=manual.find(k=>k.t>time)?.t||track.duration
  let pts=track.anchors.length?structuredClone(anchorsAt(track.anchors,time)):[[.18,.37],[.18,.6],[.8,.34],[.8,.64]]
  dialog('Align the fretboard',`<p>Drag the dots onto the two outer strings at the nut and 12th fret. “Low” marks the bass edge. The nut is where the strings meet the headstock.</p>
    <canvas id="align"></canvas>
    <div id="neckTools" ${isFretted(track.instrument)?'':'hidden'}><button class="border" id="findNeck">${icon('scan')} Auto-align neck</button><span class="note" id="alignFeedback" role="status">Find the neck in this frame, then check all four points.</span></div>
    <label class="follow" ${typeof VideoDecoder==='undefined'||until-time<.2?'hidden':''}><input type="checkbox" id="trackMotion"> Track movement from here</label>
    <label class="follow handOption" ${track.anchors.some(k=>k.hand)?'':'hidden'}><input id="showHand" type="checkbox" ${track.guide===false?'':'checked'}> Follow the hand with one ring</label>
    <p class="note">For a moving camera, track forward or set another position later. Check for drift after sudden moves or cuts.</p>
    <div class="split alignActions"><span class="note">${time.toFixed(2)} s</span><button class="plain" id="clearPins" ${track.anchors.length?'':'disabled'}>Remove all</button><button class="primary" id="setPins">Set position</button></div>`,true)
  const el=$('align')
  el.style.height=Math.min(innerHeight*.48,el.clientWidth*h/w)+'px'
  let handle=-1,compact=false
  function paint(){
    const [c,cw,ch]=sizeCanvas(el)
    const [x,y,vw,vh]=rectFor(media,cw,ch)
    c.save();c.translate(x,y);c.drawImage(media,0,0,vw,vh);alignment(c,vw,vh,pts);c.restore()
  }
  const point=e=>{
    const [x,y,vw,vh]=rectFor(media,el.clientWidth,el.clientHeight)
    return [clamp((e.offsetX-x)/vw,0,1),clamp((e.offsetY-y)/vh,0,1)]
  }
  el.onpointerdown=e=>{
    const [x,y]=point(e),dist=pts.map(([u,v])=>Math.hypot((x-u)*w,(y-v)*h))
    handle=dist.indexOf(Math.min(...dist));el.setPointerCapture(e.pointerId)
    pts[handle]=[x,y];paint()
  }
  el.onpointermove=e=>{if(handle!==-1){pts[handle]=point(e);paint()}}
  el.onlostpointercapture=()=>handle=-1
  paint()
  action('findNeck',()=>{
    const found=detectFrame(media,track.instrument)
    if(found){pts=found.pts;compact=!!found.approximate;paint()}
    $('alignFeedback').textContent=found?
      (found.approximate?'Estimated the fret spacing. ':'Found the frets. ')+'Adjust the dots as needed, then select Set position.':
      'No clear neck here. Try another frame or drag the points by hand.'
  })
  $('showHand').onchange=()=>{track.guide=$('showHand').checked;refresh()}
  action('clearPins',()=>{track.anchors=[];track.neckMessage='';close();describe()})
  action('setPins',async()=>{
    track.neckMessage=''
    hide('neckReview')
    track.anchors=[...other,{t:time,pts}].sort((a,b)=>a.t-b.t)
    if(!$('trackMotion').checked){close();refresh();return}
    const {signal,progress}=progressBox('Tracking movement')
    try{
      const result=await followNeck({file:track.file,duration:until,media,start:time,pts,signal,progress,instrument:track.instrument,compact})
      signal.throwIfAborted()
      const rest=other.filter(k=>k.t<time||k.t>=until)
      track.anchors=[...rest,...result.keys].sort((a,b)=>a.t-b.t)
      busy=null;close()
      message(result.partial?'Lost the neck in part of the clip. Add another position there.':'Motion tracked. Check the alignment before export.')
    }catch(e){
      if(!signal.aborted)fail('Position saved',e.message+' You can still set positions by hand.')
    }finally{refresh()}
  })
}
action('place',calibrate);action('neckReview',calibrate)
function download(blob,name){
  const a=document.createElement('a'),url=URL.createObjectURL(blob)
  a.href=url;a.download=name.replace(/[/\\:*?"<>|]/g,'-')
  document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),120000)
}
function choice(id,ic,title,detail){
  return `<button class="choice" id="${id}">${icon(ic)}<span>${title}<small>${detail}</small></span></button>`
}
function downloads(){
  media.pause()
  const tab=!!track.tuning.length
  const hand=track.anchors.some(k=>k.hand)
  const layout=track.video?`<label class="field exportLayout">Video layout<select id="videoLayout"><option value="portrait">Vertical · 9:16 · Larger score</option><option value="fit">Fit score below video</option></select></label>
    ${hand?'<label class="follow handOption"><input type="checkbox" id="guideExport" '+(track.guide===false?'':'checked')+'> Follow the fretting hand</label><p class="note">A ring follows the hand with the sounding notes above it. Turn this off for individual fret dots.</p>':''}`:''
  dialog('Download lesson',layout+choice('videoFile','file-video','Practice video',`Animated ${tab?'staff and tab':'piano roll'} with the original audio · MP4 or WebM`)+
    choice('pdf','file-text',tab?'Printable staff + tab · PDF':'Printable piano roll · PDF','Timed notes and chord names')+
    choice('midi','file-music','MIDI file','Open the detected notes in music software')+
    '<p class="note">Downloads include your edits and the full recording at its original speed. Check the estimated notes and fingerings first.</p>')
  action('pdf',async()=>{
    try{
      const {lessonPDF}=await import('./pdf.js')
      download(lessonPDF(track),track.title+(tab?' - Tab':' - Piano roll')+'.pdf')
      close()
    }catch(e){fail('PDF could not be created',e.message)}
  })
  action('midi',async()=>{
    try{
      const module=await import('@tonejs/midi')
      const Midi=module.Midi||module.default.Midi
      const midi=new Midi(),part=midi.addTrack()
      part.name=track.title;part.instrument.number=({piano:0,bass:33,violin:40,cello:42})[track.instrument]??24
      for(const n of track.notes)part.addNote({midi:n.p,time:n.t,duration:Math.max(.03,n.end-n.t),velocity:clamp(n.a||.65,.24,1)})
      download(new Blob([midi.toArray()],{type:'audio/midi'}),track.title+'.mid')
      close()
    }catch(e){fail('MIDI could not be created',e.message)}
  })
  action('videoFile',async()=>{
    const portrait=$('videoLayout')?.value==='portrait'
    const guide=$('guideExport')?.checked??track.guide
    const {signal,progress}=progressBox('Rendering practice video')
    try {
      const {renderVideo}=await import('./export-video.js')
      const file=track.file||await exampleFile()
      signal.throwIfAborted()
      const result=await renderVideo({file,media,dock:!!track.video,portrait,audio:audioBuffer,draw:movieOverlay({...track,portrait,guide},track.video),duration:track.duration,signal,progress})
      signal.throwIfAborted()
      const filename=track.title+' - Noteloop.'+result.extension
      busy=null
      dialog('Your video is ready',`<p>${escapeHTML(filename)} · ${(result.blob.size/1048576).toFixed(1)} MB</p>
        <button id="videoSave" class="primary full">${icon('download')}Save video</button>`)
      action('videoSave',()=>download(result.blob,filename))
    }catch(e){
      if(!signal.aborted)fail('Could not render video',e.message+' You can still download a PDF or MIDI file.')
    }
  })
}
action('download',downloads)



async function database(mode,fn){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('noteloop',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('songs')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>resolve(req.result)
  })
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('songs',mode)
    const req=fn(tx.objectStore('songs'))
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error)
  })}finally{db.close()}
}
action('save',()=>{
  dialog('Save to library',`<label class="field">Lesson name<input id="name" maxlength="180" value="${escapeHTML(track.title)}"></label>
    <p class="note">Your clip, edits and alignment will be stored in this browser. Clearing site data removes saved lessons.</p>
    <button id="keep" class="primary full">${icon('bookmark')}${track.key?'Update lesson':'Save on this device'}</button>`)
  action('keep',async()=>{
    const title=$('name').value.trim()
    if(!title){$('error').textContent='Name this lesson.';return}
    try{
      const data={...track,title,key:track.key||Date.now(),modified:Date.now()}
      await database('readwrite',store=>store.put(data,data.key))
      Object.assign(track,{title,key:data.key});close();describe();message('Saved in this browser')
    }catch{fail('Could not save lesson','Check that browser storage is enabled and there is enough space on this device.')}
  })
})
function studio(){
  hide('workspace',false);hide('saved')
  $('studio').classList.add('on');$('library').classList.remove('on')
  refresh()
}
async function library(){
  media.pause()
  hide('saved',false);hide('workspace')
  $('studio').classList.remove('on');$('library').classList.add('on')
  const box=$('saves')
  box.innerHTML='<p>Loading lessons…</p>'
  try{
    const items=await database('readonly',s=>s.getAll())
    box.replaceChildren()
    items.sort((a,b)=>b.modified-a.modified)
    if(!items.length)box.innerHTML='<p>Use the bookmark in Studio to save a lesson here.</p>'
    for(const data of items){
      const row=document.createElement('div')
      row.className='row card'
      row.innerHTML=`<button class="load">${escapeHTML(data.title)}<small>${instruments[data.instrument].name} · ${stamp(data.duration)} · ${new Date(data.modified).toLocaleDateString()}</small></button><button class="remove" aria-label="Delete lesson">${icon('trash-2')}</button>`
      row.querySelector('.load').onclick=async()=>{
        try{
          const file=data.file||await exampleFile()
          const el=await loadMedia(file)
          mount(data,el,await decode(file))
        }catch(e){fail('Could not open lesson',e.message)}
      }
      row.querySelector('.remove').onclick=()=>{
        dialog('Remove this lesson?',`<p>This deletes “${escapeHTML(data.title)}” from this browser.</p><button id="remove" class="ink full">Remove from library</button>`)
        action('remove',async()=>{await database('readwrite',s=>s.delete(data.key));if(track.key===data.key){delete track.key;describe()}close();library()})
      }
      box.append(row)
    }
    box.insertAdjacentHTML('beforeend','<button id="backStudio" class="border" style="margin-top:20px">Back to studio</button>')
    action('backStudio',studio);initIcons()
  }catch{box.textContent='Local storage is unavailable in this browser. Open Studio to continue.'}
}
action('library',()=>{if(!$('saved').hidden)studio();else library()})
action('studio',studio)
document.querySelector('.brand').onclick=e=>{e.preventDefault();studio()}
action('help',()=>{
  dialog('How Noteloop works',`<p>Select the instrument and leave Auto-detect on if you don’t know its tuning. Review compares common tunings using the lowest notes, open-string pitches and playable chords. You can always choose a preset or enter your own. You can try the recognizer with the demo recording in the upload window.</p>
    <h3>Practice a passage</h3><p>Tap the waveform or a tab number to seek. Zero means an open string or paired course. For Puerto Rican cuatro, each of the five lines represents one pair of strings. The staff shows pitch and the playhead gives the timing. The note names show sounding pitch. Use the speed control to slow down, or repeat a section with the loop control.</p>
    <h3>Fine-tune the result</h3><p>We use Spotify’s Basic Pitch and local audio processing. Notes, chords and string positions are estimates. Backing tracks and fast playing can cause errors. Use Edit notes to fix them. The opening demo uses its composed score.</p>
    <h3>Put notes on the neck</h3><p>On a fretted instrument video, leave Auto-align neck on to find the nut and 12th fret in the opening frame and track movement where supported. You can pause on a clearer view and choose Align neck to try again or adjust the dots by hand. Check for drift after camera cuts. Motion tracking also estimates the hand region. Choose Vertical to put the score below the video. The ring marks the hand position. Use the score to check each note. Without alignment, the video shows pitch labels.</p>
    <h3>Your recording stays here</h3><p>Analysis and export run in your browser. Bookmark a lesson to keep it on this device. Download a video, PDF or MIDI file to share it.</p>`)
})
action('shortcuts',()=>dialog('Keyboard shortcuts',`<p>Space &nbsp; Play or pause</p><p>Left / Right &nbsp; Skip five seconds</p><p>L &nbsp; Toggle loop</p><p>M &nbsp; Mute or unmute</p><p>Shift + click a note &nbsp; Edit note</p><p>Esc &nbsp; Close dialog or expanded view</p>`))
async function start(){
  const el=new Audio(demoURL)
  el.preload='auto'
  track.video=false
  connect(el);describe()
  const old=version
  try{
    const audio=await decode(await exampleFile())
    if(old!==version)return
    audioBuffer=audio;track.wave=waveform(audio.getChannelData(0));refresh()
  }catch{if(old===version)message('The example could not load. Upload a clip to start.')}
}
start()
