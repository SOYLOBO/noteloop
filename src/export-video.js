/** Render an annotated lesson entirely on-device. No uploads or server jobs. */
const FPS = 30
const abortError = () => new DOMException('Export cancelled', 'AbortError')
function check(signal) {
  if (signal?.aborted) throw abortError()
}

function dimensions(media, dock) {
  if (!media?.videoWidth || !media?.videoHeight) return [1280, 720]
  const w = media.videoWidth,
    h = media.videoHeight
  // Honor rotation and keep even dimensions for YUV 4:2:0 encoders.
  const ratio = Math.min(dock ? Math.max(1, 960 / w) : 1, 1280 / Math.max(w, h))
  const even = (value) => Math.max(2, Math.round((value * ratio) / 2) * 2)
  return [even(w), even(h)]
}

function paint({ ctx, draw, signal, pictureHeight, pictureWidth }, time, frame) {
  check(signal)
  const { width, height } = ctx.canvas
  ctx.fillStyle = '#181622'
  ctx.fillRect(0, 0, width, height)
  const left=(width-pictureWidth)/2
  if (frame?.draw) frame.draw(ctx, left, 0, pictureWidth, pictureHeight)
  else if (frame) ctx.drawImage(frame, left, 0, pictureWidth, pictureHeight)
  ctx.save()
  try {
    draw(ctx, Math.max(0, time), width, height, pictureHeight, pictureWidth)
  } finally {
    ctx.restore()
  }
}

/**
 * draw(ctx, seconds, width, height) paints only the overlay. The caller owns
 * the paused preview player. Export does not change its time, volume or speed.
 */
export async function renderVideo({ file, media, audio, draw, duration, signal, dock = false, portrait = false, progress = () => {} }) {
  check(signal)
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('This clip has no duration.')
  const canvas = document.createElement('canvas')
  const vertical=portrait&&media?.videoWidth&&media?.videoHeight
  const [width,pictureHeight]=vertical
    ? [1080,Math.max(2,Math.min(1060,2*Math.round(540*media.videoHeight/media.videoWidth)))]
    : dimensions(media,dock)
  const pictureWidth=vertical?Math.min(width,2*Math.round(pictureHeight*media.videoWidth/media.videoHeight/2)):width
  // Reserve space below a performance so the score never obscures the neck.
  const scoreHeight=dock&&media?.videoWidth ? 2*Math.round(Math.min(514,width*.63)/2) : 0
  const height=vertical?1920:pictureHeight+scoreHeight
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('A drawing surface is unavailable on this device.')
  const job = {
    pictureHeight,pictureWidth,
    file,
    media,
    audio,
    draw,
    duration,
    signal,
    progress,
    ctx,
    video: Boolean(media?.videoWidth)
  }
  try {
    progress(0, 'Preparing video')
    let result
    if (typeof VideoEncoder !== 'undefined') {
      try {
        result = await offline(job)
      } catch (error) {
        check(signal)
        if (error?.name === 'AbortError') throw error
        // Codec probes can pass even if hardware initialization fails later.
        console.warn('Offline encoding unavailable. Trying real-time recording.', error)
      }
    }
    check(signal)
    result ??= await realtime(job)
    check(signal)
    progress(1, 'Video ready')
    return result
  } finally {
    canvas.width = canvas.height = 0
  }
}

// The conversion muxer preserves the input timeline including variable frame
// rates, phone rotation and audio offsets. Compatible soundtracks are copied.
async function offline(job) {
  const m = await import('mediabunny')
  const { file, video, signal, ctx, duration, progress } = job
  const { width, height } = ctx.canvas
  // Only local media containers. A playlist must never cause external requests.
  const input =
    file instanceof Blob
      ? new m.Input({
          source: new m.BlobSource(file),
          formats: [m.MP4, m.QTFF, m.WEBM, m.MATROSKA, m.WAVE, m.MP3, m.OGG, m.FLAC, m.ADTS, m.MPEG_TS]
        })
      : null
  try {
    if (video && !input) return
    const formats = [
      ['mp4', m.Mp4OutputFormat, 'avc', 'aac'],
      ['webm', m.WebMOutputFormat, 'vp8', 'opus']
    ]
    for (const [extension, Format, codec, audioCodec] of formats) {
      check(signal)
      if (!(await m.canEncodeVideo(codec, { width, height, frameRate: FPS, quality: m.QUALITY_HIGH })))
        continue
      const output = new m.Output({ format: new Format(), target: new m.BufferTarget() })
      const settings = { codec, quality: m.QUALITY_HIGH, keyFrameInterval: 2 }
      // An audio-only recording gets the same lesson visuals on a dark canvas.
      const slides = video ? null : new m.CanvasSource(ctx.canvas, settings)
      if (slides) output.addVideoTrack(slides, { frameRate: FPS })
      const conversion =
        input &&
        (await m.Conversion.init({
          input,
          output,
          tracks: 'primary',
          showWarnings: false,
          tags: video ? {} : undefined,
          composable: !video,
          video: video
            ? {
                ...settings,
                frameRate: FPS,
                processedWidth: width,
                processedHeight: height,
                allowTransformationMetadata: false,
                process(sample) {
                  paint(job, sample.timestamp, sample)
                  return ctx.canvas
                }
              }
            : { discard: true },
          audio: { codec: audioCodec, sampleRate: audioCodec === 'opus' ? 48000 : undefined }
        }))
      if (
        conversion &&
        (!conversion.isValid ||
          !conversion.utilizedTracks.some((t) => t.isAudioTrack()) ||
          (video && !conversion.utilizedTracks.some((t) => t.isVideoTrack())))
      ) {
        await output.cancel()
        continue
      }
      let bufferSource
      if (!conversion) {
        if (!job.audio || !(await m.canEncodeAudio(audioCodec))) {
          await output.cancel()
          continue
        }
        bufferSource = new m.AudioBufferSource({
          codec: audioCodec,
          quality: m.QUALITY_HIGH,
          transform: { sampleRate: 48000 }
        })
        output.addAudioTrack(bufferSource)
      }
      const update = (fraction) => progress(Math.min(0.99, fraction), 'Rendering video')
      if (video) conversion.onProgress = update
      let cancelling
      const cancel = () =>
        (cancelling ??= Promise.allSettled([conversion?.cancel(), !video && output.cancel()]))
      check(signal)
      signal?.addEventListener('abort', cancel, { once: true })
      try {
        if (video) {
          await conversion.execute()
        } else {
          await output.start()
          const videoTask = async () => {
            for (let i = 0; i < Math.ceil(duration * FPS); i++) {
              const time = i / FPS
              paint(job, time)
              await slides.add(time, Math.min(1 / FPS, duration - time))
              if (i % 4 === 0) update(time / duration)
            }
            slides.close()
          }
          const audioTask = conversion
            ? conversion.execute()
            : bufferSource.add(job.audio).then(() => bufferSource.close())
          await Promise.all([videoTask(), audioTask])
          await output.finalize()
        }
        if (!output.target.buffer?.byteLength) throw new Error('Empty output')
        return { blob: new Blob([output.target.buffer], { type: 'video/' + extension }), extension }
      } finally {
        signal?.removeEventListener('abort', cancel)
        if (output.state !== 'finalized') await cancel()
      }
    }
  } finally {
    input?.dispose()
  }
}

// MediaRecorder consumes a real-time stream. Use a separate local player and
// route its audio to the recorder only. Both tracks share one playback clock.
async function realtime(job) {
  const { file, media, audio, video, duration, signal, ctx, progress } = job
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
  if (!Audio || !ctx.canvas.captureStream || typeof MediaRecorder === 'undefined') {
    throw new Error('This browser cannot export video. Try a recent Chrome, Safari or Firefox.')
  }
  const mimeType = [
    'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
    'video/webm;codecs=vp8,opus',
    'video/mp4',
    'video/webm'
  ].find((type) => MediaRecorder.isTypeSupported(type))
  if (!mimeType) throw new Error('This browser cannot record MP4 or WebM with audio.')
  const clock = new Audio()
  let url, source, player, stream, recorder, dest, raf, timeout, cancel, visibility
  try {
    if (file instanceof Blob) url = URL.createObjectURL(file)
    const src = url || media?.currentSrc || media?.src
    if (src) {
      player = document.createElement(video ? 'video' : 'audio')
      player.playsInline = true
      player.preload = 'auto'
      player.src = src
      source = clock.createMediaElementSource(player)
    } else if (!video && audio) {
      source = clock.createBufferSource()
      source.buffer = audio
    } else throw new Error('The source clip is unavailable. Reopen it and try again.')
    dest = clock.createMediaStreamDestination()
    source.connect(dest)
    stream = ctx.canvas.captureStream(FPS)
    stream.addTrack(dest.stream.getAudioTracks()[0])
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 4000000,
      audioBitsPerSecond: 160000
    })
    const chunks = []
    const status = 'Recording in real time. Keep this tab visible.'
    progress(0, status)
    await new Promise((resolve, reject) => {
      let start,
        last = -1
      cancel = () => reject(abortError())
      signal?.addEventListener('abort', cancel, { once: true })
      check(signal)
      // A hidden tab may keep playing audio while suspending frame callbacks.
      // Refuse a partial export instead of delivering frozen or blank video.
      visibility = () => {
        if (document.hidden)
          reject(new Error('Recording paused in the background. Keep this tab visible and retry.'))
      }
      document.addEventListener?.('visibilitychange', visibility)
      if (document.hidden) return visibility()
      const watch = () => {
        clearTimeout(timeout)
        timeout = setTimeout(
          () => reject(new Error('Recording stalled. Keep this tab visible and retry.')),
          20000
        )
      }
      const finish = () => {
        cancelAnimationFrame(raf)
        if (recorder.state === 'recording') recorder.stop()
      }
      const tick = () => {
        try {
          const time = player ? player.currentTime : clock.currentTime - start
          if (time - last >= 1 / FPS - 0.001) {
            paint(job, time, video ? player : null)
            progress(Math.min(0.99, time / duration), status)
            last = time
            watch()
          }
          if (time >= duration) finish()
          else raf = requestAnimationFrame(tick)
        } catch (error) {
          reject(error)
        }
      }
      recorder.ondataavailable = (e) => {
        if (e.data?.size) chunks.push(e.data)
      }
      recorder.onstop = resolve
      recorder.onerror = (e) => reject(e.error || new Error('Video recording failed.'))
      if (player) {
        player.onerror = () => reject(new Error('This clip could not be played for export.'))
        player.onended = finish
      } else source.onended = finish
      watch()
      Promise.all([clock.resume(), player?.play()])
        .then(() => {
          if (recorder.onstop !== resolve) return
          check(signal)
          start = clock.currentTime
          recorder.start(1000)
          if (!player) source.start()
          tick()
        })
        .catch(reject)
    })
    if (!chunks.length) throw new Error('No frames recorded. Keep this tab visible and try again.')
    const extension = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'
    return { blob: new Blob(chunks, { type: 'video/' + extension }), extension }
  } finally {
    if (cancel) signal?.removeEventListener('abort', cancel)
    if (visibility) document.removeEventListener?.('visibilitychange', visibility)
    clearTimeout(timeout)
    cancelAnimationFrame(raf)
    if (recorder) {
      recorder.onstop = recorder.ondataavailable = recorder.onerror = null
      if (recorder.state !== 'inactive') recorder.stop()
    }
    if (player) {
      player.onerror = player.onended = null
      player.pause()
      player.removeAttribute('src')
      player.load()
    } else if (source) source.onended = null
    source?.disconnect()
    stream?.getTracks().forEach((t) => t.stop())
    dest?.stream.getTracks().forEach((t) => t.stop())
    if (url) URL.revokeObjectURL(url)
    await clock.close().catch(() => {})
  }
}
