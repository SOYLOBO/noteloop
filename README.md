# Noteloop

Turn an instrument recording into a practice lesson in your browser. Slow down a phrase, loop it, follow the notes on a fretboard or piano, and download a video, PDF or MIDI file.

**Your recording stays on your device.** The model, audio processing and encoders run locally. There is no account, API key or per-song fee. The same build works on a static website and in a self-contained HTML file.

![Noteloop playing Amber Skies with a synchronized guitar fretboard, waveform, staff and tablature](docs/studio.png)

## Run locally

Use Node.js 22 or 24 and npm. From the repository directory, run these commands.

```sh
npm ci
npm run build
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000/). The initial dependency install needs internet access. The local server listens on the loopback address by default. Set `PORT` to use another port.

The built-in **Amber Skies** study opens with its composed score. To hear how the recognizer handles the same music, select **Upload clip** and **Analyze the demo recording**. No personal recording is needed.

## Practice with a clip

1. Drop in a short solo recording, or choose **Upload clip**. Try an H.264 MP4 with AAC audio, WAV or MP3. Start with less than a minute on a phone.
2. Choose an instrument. For an unknown tuning, leave **Auto-detect** selected. Run **Analyze clip** and check the suggested tuning under **Review**. You can choose a preset or enter your own pitches.
3. For fretted video, start with **Auto-align neck**. If the camera moves or the nut is hidden, pause on a clear frame, choose **Align neck**, and adjust the four points at the nut and twelfth fret. Use **Track movement from here** when available.
4. Tap the waveform or a note to seek. Slow down or loop a difficult section. Correct pitches, timing or string assignments in **Edit notes**.
5. Choose **Download**. A vertical video puts the performance above the scrolling score. **Follow the fretting hand** places a marker with sounding pitches near the estimated hand position. Turn it off to see individual fret positions. Leave the tab open until encoding finishes, then use **Save video**. The video uses the original speed and full recording. Practice speed and loop settings only affect playback.

| Instrument | Practice view |
| --- | --- |
| Guitar, bass, ukulele, mandolin | Fretboard, staff and tab |
| Puerto Rican cuatro | Five paired courses on five tab lines. The standard reference is B2 E3 A3 D4 G4, using the lower pitch of each octave pair. |
| Violin and cello | Staff and positions in semitones from each open string |
| Piano | Timed piano roll |
| Custom strings | Two to eight open pitches in physical order from the bass edge. A reentrant ukulele can use G4 C4 E4 A4. |

**Optional picking-hand tool.** The [local command-line experiment](tools/picking/README.md) adds a close-up, tracked fingertip colors and editable P/I/M/A suggestions for fingerstyle guitar. It requires separate setup. The browser app estimates the fretting region and string positions. It does not automatically identify individual picking fingers.

## Offline use and hosting

The build creates two distributions.

- **Standalone** — Copy `offline/Noteloop.html` to a desktop and open it in a modern browser. It includes the model, fonts, demo and export code. If the browser limits local workers, codecs or storage, use the local server.
- **Static site** — Serve the contents of `dist/` over HTTPS. Keep its subfolders and `licenses.txt`. Use a trailing slash for a subdirectory. The host must support JavaScript modules, same-origin workers and WebAssembly with the `application/wasm` MIME type. Byte ranges improve seeking. No upload endpoint is needed.

A host can see ordinary requests for the app and its assets. Noteloop does not upload recordings. Bookmarking a lesson stores its clip and edits in the browser’s IndexedDB. Clearing that site’s storage deletes those copies. Download files you want to keep.

## What to check

The recognizer hears the whole mix. A clear solo instrument usually gives the best results. Backing parts, overtones and ringing notes can produce extra detections. Multiple fingerings can produce the same pitch. Review open strings, alternate tunings, capo positions and estimated chords before practicing.

The staff shows pitches against time. The PDF uses seconds and note positions without guessing a meter or quantized rhythm. Guitar and bass use octave-transposing clefs. Pitch labels show sounding notes. The hand tracker can lose the neck during cuts, occlusion or fast camera movement.

The file picker allows up to 300 MB and ten minutes. Phone memory and browser codec support may lower those limits. The app uses WebCodecs when available and can fall back to real-time recording. PDF and MIDI remain usable when the browser cannot encode video.

## Developer guide

Run `npm run check` to build both versions and run the tests. The tests include synthetic polyphony, tuning and string assignment, hand tracking, PDF and video export, and offline WebAssembly inference.

| Location | Responsibility |
| --- | --- |
| `src/audio.js` | Decode and mix to mono at 22,050 Hz |
| `src/worker.js`, `src/inference.js`, `src/dsp.js` | Run Spotify Basic Pitch through TensorFlow.js and check attacks, harmonics and sustain |
| `src/music.js` | Estimate tuning and chords, then choose playable string and fret assignments |
| `src/neck.js`, `src/motion.js`, `src/hand.js` | Detect the neck, track its movement and estimate the fretting region |
| `src/instrument.js`, `src/staff.js`, `src/visual.js` | Draw instruments, overlays and scores |
| `src/export-video.js`, `src/pdf.js` | Encode videos and generate practice sheets |
| `tools/evaluate.mjs` | Run all detection modes on local mono, little-endian float32 PCM at 22,050 Hz |
| `tools/picking/` | Track a picking hand, review finger suggestions and render an annotated video |

See [Contributing](CONTRIBUTING.md) for development and reporting guidelines.

## License

[MIT](LICENSE) for Noteloop’s own code, documentation and original demo. Keep the copyright and permission notice when reusing it. [Third-party software and assets](THIRD_PARTY.md) retain their respective licenses.
