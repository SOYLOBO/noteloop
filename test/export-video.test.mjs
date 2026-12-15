import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderVideo } from '../src/export-video.js'

test('export rejects a missing duration or a canceled job before allocating a player', async () => {
  await assert.rejects(renderVideo({ duration: NaN }), /no duration/)
  await assert.rejects(renderVideo({ duration: 10, signal: AbortSignal.abort() }), { name: 'AbortError' })
})

// Simulate a browser without WebCodecs. These fakes check the clock, track
// wiring and cleanup without introducing a native codec dependency in CI.
function setup(t) {
  const tracks = []
  const audio = {
    stop() {
      this.stopped = true
    }
  }
  const video = {
    stop() {
      this.stopped = true
    }
  }
  const stream = {
    getTracks: () => tracks,
    addTrack(track) {
      tracks.push(track)
    }
  }
  const player = {
    currentTime: 0,
    async play() {},
    pause() {
      this.paused = true
    },
    removeAttribute() {},
    load() {}
  }
  const canvas = {
    getContext() {
      return ctx
    },
    captureStream() {
      tracks.push(video)
      return stream
    }
  }
  const ctx = {
    canvas,
    save() {},
    restore() {},
    fillRect() {
      this.base = this.fillStyle
    },
    drawImage(img) {
      this.frame = img
    }
  }
  class Context {
    async resume() {}
    async close() {
      this.closed = true
    }
    createMediaStreamDestination() {
      return { stream: { getAudioTracks: () => [audio], getTracks: () => [audio] } }
    }
    createMediaElementSource() {
      return { connect() {}, disconnect() {} }
    }
  }
  class Recorder {
    static isTypeSupported(type) {
      return type === 'video/webm;codecs=vp8,opus'
    }
    start() {
      this.state = 'recording'
    }
    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['frames']) })
      this.onstop?.()
    }
  }
  const globals = {
    VideoEncoder: undefined,
    AudioContext: Context,
    MediaRecorder: Recorder,
    document: { createElement: (tag) => (tag === 'canvas' ? canvas : player) },
    requestAnimationFrame: (callback) =>
      setImmediate(() => {
        player.currentTime += 0.5
        callback()
      }),
    cancelAnimationFrame: clearImmediate
  }
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    t.after(() => (previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]))
    Object.defineProperty(globalThis, key, { value, configurable: true })
  }
  return { tracks, player, canvas }
}

test('real-time mode records audio and portrait frames without altering preview playback', async (t) => {
  const { tracks, player, canvas } = setup(t)
  const media = Object.freeze({ videoWidth: 1080, videoHeight: 1920, currentTime: 0.75 })
  const times = []
  const { blob, extension } = await renderVideo({
    media,
    file: new Blob(['source']),
    duration: 1,
    draw(ctx, time, w, h) {
      assert.equal(ctx.frame, player)
      assert.deepEqual([w, h], [720, 1280])
      times.push(time)
    }
  })
  assert.deepEqual(times, [0, 0.5, 1])
  assert.equal(blob.type, 'video/webm')
  assert.equal(extension, 'webm')
  assert.equal(tracks.length, 2)
  assert.ok(tracks.every((track) => track.stopped))
  assert.equal(canvas.width, 0)
  assert.ok(player.paused)
})

test('aborting an audio-only export frees the recorder and both tracks', async (t) => {
  const { tracks, player, canvas } = setup(t)
  const ctl = new AbortController()
  await assert.rejects(
    renderVideo({
      media: {},
      file: new Blob(['source']),
      duration: 1,
      signal: ctl.signal,
      draw(ctx, time, w, h) {
        assert.equal(ctx.base, '#181622')
        assert.deepEqual([w, h], [1280, 720])
        if (time >= 0.5) ctl.abort()
      }
    }),
    { name: 'AbortError' }
  )
  assert.ok(tracks.every((track) => track.stopped))
  assert.equal(canvas.width, 0)
  assert.ok(player.paused)
})

test('vertical lesson makes a 9:16 score and preserves the whole 4:3 performance above it',async t=>{
  setup(t)
  const times=[]
  await renderVideo({media:{videoWidth:480,videoHeight:360},file:new Blob(['video']),duration:1,dock:true,portrait:true,
    draw(ctx,t,w,h,ph,pw){assert.deepEqual([w,h,ph,pw],[1080,1920,810,1080]);times.push(t)}
  })
  assert.deepEqual(times,[0,.5,1])
})
