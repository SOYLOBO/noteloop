// P, I, M and A are thumb, index, middle and ring, from low to high strings.
export const fingers = 'PIMA'
export const colors = ['#ffcb60', '#62f1bc', '#70bfff', '#ff88b5']

function combinations(count, start = 0) {
  if (count === 0) return [[]]
  const options = []
  for (let i = start; i <= 4 - count; i++) {
    for (const rest of combinations(count - 1, i + 1)) options.push([i, ...rest])
  }
  return options
}

function suggest(notes, frames, t) {
  const unknown = {fingers: '?'.repeat(notes.length), basis: 'unassigned'}
  if (notes.length > 4 || notes.some(n => n.s == null)) return unknown
  const motion = [0, 0, 0, 0]
  for (const row of frames) {
    if (!row.motion || Math.abs(row.t - t) > .085) continue
    for (let i = 0; i < 4; i++) {
      const weight = Math.exp(-.5 * ((row.t - t) / .055) ** 2)
      motion[i] = Math.max(motion[i], weight * row.motion[i])
    }
  }
  // Favor conventional fingering when adjacent fingers move together.
  // Stronger independent motion can override that preference.
  const peak = Math.max(...motion)
  const basis = peak > .025 ? 'motion + strings' : 'strings'
  const score = choice => choice.reduce((sum, digit, i) => {
    const typical = Math.max(0, Math.min(3, notes[i].s - 2))
    const evidence = peak > .025 ? motion[digit] / peak : 0
    return sum + evidence - .25 * Math.abs(digit - typical)
  }, 0)
  const best = combinations(notes.length).sort((a, b) => score(b) - score(a))[0]
  return {fingers: best.map(i => fingers[i]).join(''), basis}
}

export function cuesFor(notes, frames) {
  const cues = []
  for (const {p, s, f, t} of [...notes].sort((a,b)=>a.t-b.t)) {
    if (!cues.length || t - cues.at(-1).t > .055) cues.push({t, notes: []})
    cues.at(-1).notes.push({p, s, f})
  }
  let left = 0
  for (const group of cues) {
    group.notes.sort((a, b) => a.s - b.s || a.p - b.p)
    while (left < frames.length && frames[left].t < group.t - .085) left++
    let right = left
    while (right < frames.length && frames[right].t <= group.t + .085) right++
    Object.assign(group, suggest(group.notes, frames.slice(left, right), group.t))
  }
  return cues
}

export function timedCues(cues) {
  return cues.map((cue,i) => {
    if (!Number.isFinite(cue.t) || cue.t < 0 || (i > 0 && cue.t <= cues[i-1].t)) {
      throw new Error('Keep cue times in ascending order, starting at or after zero.')
    }
    if (!/^[PIMA?]+$/.test(cue.fingers) || cue.fingers.length !== cue.notes.length) {
      throw new Error('Use one P, I, M, A or ? per note at '+cue.t)
    }
    return {...cue, end: Math.min(cue.t + .235, cues[i+1]?.t ?? Infinity)}
  })
}
