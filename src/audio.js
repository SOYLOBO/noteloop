// Some browsers can play an MP4 yet reject its video container in decodeAudioData.
// In those cases demux the primary audio track and decode its packets locally.
async function readPackets(file,signal){
  const m=await import('mediabunny')
  const input=new m.Input({source:new m.BlobSource(file),
    formats:[m.MP4,m.QTFF,m.WEBM,m.MATROSKA,m.WAVE,m.MP3,m.OGG,m.FLAC,m.ADTS,m.MPEG_TS]})
  try{
    const audio=await input.getPrimaryAudioTrack()
    if(!audio||!await audio.canDecode())throw Error('Unsupported audio codec')
    const sink=new m.AudioBufferSink(audio)
    const blocks=[]
    let rate=0,length=0
    for await (const {buffer,timestamp} of sink.buffers()){
      signal?.throwIfAborted()
      rate=buffer.sampleRate
      const at=Math.round(timestamp*rate)
      const mono=new Float32Array(buffer.length)
      for(let c=0;c<buffer.numberOfChannels;c++){
        const channel=buffer.getChannelData(c)
        for(let i=0;i<mono.length;i++)mono[i]+=channel[i]/buffer.numberOfChannels
      }
      length=Math.max(length,at+mono.length)
      if(length>rate*601)throw Error('Clip too long')
      blocks.push({at,mono})
    }
    const joined=new AudioBuffer({length,numberOfChannels:1,sampleRate:rate})
    for(const b of blocks){
      if(b.at+b.mono.length>0)joined.copyToChannel(b.mono.subarray(Math.max(0,-b.at)),0,Math.max(0,b.at))
    }
    return joined
  }finally{input.dispose()}
}
export async function decode(file,signal){
  const rate=22050
  let buffer
  try{
    const reader=new OfflineAudioContext(1,1,rate)
    buffer=await reader.decodeAudioData(await file.arrayBuffer())
  }catch{
    signal?.throwIfAborted()
    try{buffer=await readPackets(file,signal)}
    catch{
      signal?.throwIfAborted()
      throw Error('No readable audio track. Try a video with AAC audio, or select a WAV or MP3 file.')
    }
  }
  signal?.throwIfAborted()
  if(buffer.numberOfChannels===1&&buffer.sampleRate===rate)return buffer
  const mono=new OfflineAudioContext(1,Math.ceil(buffer.duration*rate),rate)
  const input=mono.createBufferSource()
  input.buffer=buffer;input.connect(mono.destination);input.start(0)
  return mono.startRendering()
}
