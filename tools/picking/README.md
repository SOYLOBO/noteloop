# Picking-hand experiment

Use this optional workflow for a short, continuous fingerstyle guitar performance with a clear picking hand. It runs on your computer, separately from the browser studio. You select the region that contains the hand. The program estimates movement around each audible attack and suggests which fingers played it.

| Finger | Letter | Color |
| --- | --- | --- |
| Thumb | P | Amber |
| Index | I | Mint |
| Middle | M | Blue |
| Ring | A | Pink |

The letters make the guide readable without color. Several letters at one time mean a simultaneous pluck. A question mark means the tool could not assign a finger. Always check the suggestions against the recording. Nearby fingers often move together, and optical flow cannot prove string contact.

## Set up

Install Node.js 22 or 24, Python 3.11 or 3.12 and FFmpeg with the `libx264` encoder. Run these commands from the repository root in a POSIX shell.

```sh
npm ci
npm run build
npm ci --prefix tools/picking
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/picking/requirements.txt
mkdir -p recordings
```

Get the [MediaPipe Hand Landmarker model](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker#models) from Google. Save it as `recordings/hand_landmarker.task`. The model is a separate download and is not relicensed by this project. Check its terms before redistribution. No remote inference or API key is required.

## Make a lesson

Place your own recording in `recordings/input.mp4`. The example below selects a rectangle starting at pixel (0, 1000) in a 1080 × 1920 video. Its width is 650 pixels and its height is 720. Change these four numbers to include just the picking hand, with space around the fingertips. Omit `--roi` to use the entire frame when only one hand is visible.

```sh
python tools/picking/track.py recordings/input.mp4 recordings/hand_landmarker.task recordings/take.hands.json --roi 0 1000 650 720
node tools/picking/score.mjs recordings/input.mp4 recordings/take.hands.json recordings/take.lesson.json
```

If you know the tuning, append a preset such as `Standard` or `"Drop D"` to the score command. Use a fresh output name when rerunning a step. The commands avoid overwriting existing work.

Open `take.lesson.json` in a text editor. Check `tuning` and `chords` and review the `cues` array. One cue might look like this.

```json
{
  "t": 1.25,
  "notes": [
    {"p": 45, "s": 1, "f": 0},
    {"p": 64, "s": 5, "f": 0}
  ],
  "fingers": "PA",
  "basis": "motion + strings"
}
```

This plays the open A with the thumb and the high E with the ring finger. Times are seconds. Each note has a sounding MIDI pitch `p`, a zero-based string index `s` from the bass edge and a fret number `f`. Use one letter or `?` for each note in order. Change a letter to correct a suggestion, or remove an extra cue caused by a ringing note. Keep the cues in increasing time order.

```sh
node tools/picking/render.mjs recordings/input.mp4 recordings/take.hands.json recordings/take.lesson.json recordings/lesson.mp4
```

The renderer makes a 1080 × 1920 MP4 at 30 fps. The original frame is fitted above a scrolling staff and tab. A selected region enables the close-up at the lower right. Append `--no-inset` if that corner covers the fretting hand. The color key and finger marks remain visible.

## Limits and privacy

Hand tracking uses local MediaPipe landmarks and optical flow. The score groups attacks within 55 ms, ranks feasible finger combinations by observed motion and typical string assignments, and limits the color flash to the next cue or 235 ms. The `basis` field distinguishes motion-assisted estimates from string-only guesses. A gesture with more than four notes or an unmapped string is left unassigned. This model assumes conventional finger order. Crossed fingers, strumming, muted strings, camera cuts and crowded frames require manual review.

Use the same source for all three steps. Use a single, constant-frame-rate, square-pixel recording with audio for the most reliable timing. The score step holds decoded audio in memory and caps it at 64 MiB. Filming a short passage reduces processing time and disk use.

Recordings, model files, lesson data and frame-by-frame hand coordinates are private working files. Keep them inside the ignored `recordings/` folder. Optional dependencies include MediaPipe, OpenCV, NumPy, FFmpeg and the MIT-licensed `@napi-rs/canvas`. They are separate from the browser build and retain their own licenses.
