# Noteloop

<a href="https://soylobo.github.io/noteloop/"><img align="right" src="docs/open-noteloop.png" width="123" height="123" alt="Scan to open Noteloop on your phone"></a>

**[Open Noteloop on your phone or computer ↗](https://soylobo.github.io/noteloop/)**

Turn a performance video into a lesson you can play along with. Slow down a solo, loop a few bars and follow the notes on a fretboard, staff, tab or piano roll. Save a practice video, printable PDF or MIDI file.

**Your recording stays on your device.** The browser does the analysis and export. No installation, account, API key or per-song fee.

<br clear="right">

## Try it in a minute

1. [Open the studio](https://soylobo.github.io/noteloop/) or scan the QR code. Tap **Upload clip → Choose clip** and select a video from your phone. On a computer, you can also drop a file onto the page.
2. Select the instrument and tap **Analyze clip**. Unsure how the strings are tuned? Leave **Auto-detect** on. For fretted instruments, **Auto-align neck** works best when the neck is visible at the start.
3. Press **Play**. Tap a note to jump to it, slow down the recording or loop a difficult section. Use **Download** for a practice video, PDF or MIDI.

**No clip handy?** The studio opens with the original score for *Amber Skies*. Press **Play** to follow along. To try the recognizer on the same music, choose **Upload clip → Analyze the demo recording**.

[![Noteloop playing Amber Skies with a synchronized guitar fretboard, waveform, staff and tablature](docs/studio.png)](https://soylobo.github.io/noteloop/)

## Tips for recording and sharing

- **On a phone**, start with a 10–30 second solo. An H.264 MP4 with AAC audio is a good first choice. WAV and MP3 work for audio-only lessons. Keep the tab open while the browser analyzes or exports.
- **Check the fingering.** Tap **Review** to change the estimated tuning or enter open-string pitches. Use **Edit notes** to correct pitches, timing and string assignments.
- **If the marker drifts**, pause on a clear frame, choose **Align neck** and adjust the four points at the nut and twelfth fret. Use **Track movement from here** when available.
- **For a vertical video**, choose **Download → Vertical · 9:16**. The score scrolls below the performance. When available, **Follow the fretting hand** shows the sounding notes above a marker. Turn it off for individual fret dots. Choose **Practice video**, then **Save video** when rendering finishes. Exports use the full recording at its original speed.

## Instruments

| Instrument | Practice view |
| --- | --- |
| Guitar, bass, ukulele, mandolin | Fretboard, staff and tab |
| Puerto Rican cuatro | Five paired courses on five tab lines. The standard reference is B2 E3 A3 D4 G4, using the lower pitch of each octave pair. |
| Violin and cello | Staff and positions in semitones from each open string |
| Piano | Timed piano roll |
| Custom strings | Two to eight open pitches in physical order from the bass edge. A reentrant ukulele can use G4 C4 E4 A4. |

**Optional picking-hand tool.** The [local command-line experiment](tools/picking/README.md) adds a close-up, tracked fingertip colors and editable P/I/M/A suggestions for fingerstyle guitar. It requires separate setup. The browser app estimates the fretting region and string positions. It does not automatically identify individual picking fingers.

## Accuracy, device limits and privacy

The recognizer hears the whole mix. A clear solo instrument usually gives the best results. Backing parts, overtones and ringing notes can produce extra detections. Multiple fingerings can produce the same pitch. Review open strings, alternate tunings, capo positions and estimated chords before practicing.

The staff shows pitches against time. The PDF uses seconds and note positions without guessing a meter or quantized rhythm. Guitar and bass use octave-transposing clefs. Pitch labels show sounding notes. The hand tracker can lose the neck during cuts, occlusion or fast camera movement.

The file picker allows up to 300 MB and ten minutes. Phone memory and browser codec support may lower those limits. The app uses WebCodecs when available and can fall back to real-time recording. PDF and MIDI remain usable when the browser cannot encode video.

GitHub Pages serves the app, fonts and recognition model. Your clip stays in the browser. Bookmarking a lesson stores its clip and edits in that browser’s IndexedDB. Clearing site data deletes those copies. Download files you want to keep.

## Run locally

Use Node.js 22 or 24 and npm. From the repository directory, run these commands.

```sh
npm ci
npm run build
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000/). The initial dependency install needs internet access. The local server listens on the loopback address by default. Set `PORT` to use another port.

## Offline use and hosting

- **Standalone** — Copy `offline/Noteloop.html` to a desktop and open it in a modern browser. It includes the model, fonts, demo and export code. If the browser limits local workers, codecs or storage, use the local server.
- **Static site** — Serve the contents of `dist/` over HTTPS. Keep its subfolders and `licenses.txt`. Use a trailing slash for a subdirectory. The host must support JavaScript modules, same-origin workers and WebAssembly with the `application/wasm` MIME type. Byte ranges improve seeking. No upload endpoint is needed.
- **GitHub Pages** — Each push or merge to `main` triggers [Build, test and publish](https://github.com/SOYLOBO/noteloop/actions/workflows/check.yml). Once the tests pass on Node.js 22 and 24, the workflow publishes the tested `dist/` to the [live studio](https://soylobo.github.io/noteloop/) and checks the [live commit ID](https://soylobo.github.io/noteloop/revision.txt). Pull requests run the tests without changing the site.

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

[Report a problem](https://github.com/SOYLOBO/noteloop/issues/new) with the device, browser, instrument and steps to reproduce it. Leave private recordings out of public issues. See [Contributing](CONTRIBUTING.md) for development guidelines.

## License

[MIT](LICENSE) for Noteloop’s own code, documentation and original demo. Keep the copyright and permission notice when reusing it. [Third-party software and assets](THIRD_PARTY.md) retain their respective licenses.
