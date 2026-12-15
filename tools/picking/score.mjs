import {execFileSync} from 'node:child_process'
import {readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {extract, sampleRate} from '../../src/inference.js'
import {arrange, detectChords, detectTuning, instruments} from '../../src/music.js'
import {recognizer} from '../recognize.mjs'
import {cuesFor} from './cues.mjs'

const [file, tracking, output, preset='Auto'] = process.argv.slice(2)
if (!output) throw new Error('Usage: node tools/picking/score.mjs VIDEO HANDS.json OUTPUT.lesson.json [Standard]')
if (preset !== 'Auto' && !Object.hasOwn(instruments.guitar.presets,preset)) throw new Error('Unknown guitar preset')
const {frames} = JSON.parse(await readFile(tracking))
const raw = execFileSync('ffmpeg', [
  '-nostdin', '-v', 'error', '-i', resolve(file), '-vn', '-ac', '1',
  '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1'
], {maxBuffer: 64*1024*1024})
const audio = new Float32Array(raw.buffer, raw.byteOffset, raw.length/4)
const engine = await recognizer()
try {
  const outputFrames = await engine.analyze(audio)
  const pitches = extract(outputFrames, 'balanced', 'guitar')
  if (!pitches.length) throw new Error('No guitar notes found. Check the audio track.')
  const {tuning, fit} = preset === 'Auto' ? detectTuning(pitches, 'guitar') :
    {tuning: instruments.guitar.presets[preset], fit:'manual'}
  const notes = arrange(pitches, tuning, 'guitar')
  const cues = cuesFor(notes, frames)
  const lesson = {
    title: 'Fingerstyle guitar', tuning, tuningFit: fit,
    chords: detectChords(notes.filter(n=>n.s!=null), audio.length/sampleRate), cues
  }
  await writeFile(output, JSON.stringify(lesson, null, 2)+'\n', {flag: 'wx'})
  console.log(cues.length+' estimated cues. Review the finger letters before rendering.')
} finally {
  engine.dispose()
}
