import { useClock } from './motion'
import { useStore } from './store'

// Drives the motion clock. Time is counted in beats, so changing the tempo mid-play never jumps the loops.
let raf = 0
let last = 0

function tick(now: number) {
  if (!useClock.getState().playing) return
  const dt = now - last
  last = now
  const bpm = useStore.getState().bpm
  useClock.setState((s) => ({ beats: s.beats + (dt / 60000) * bpm, secs: s.secs + dt / 1000 }))
  raf = requestAnimationFrame(tick)
}

export function play() {
  if (useClock.getState().playing) return
  // The write marker starts where the playhead was resting, and stays there while time runs.
  useClock.setState((s) => ({ playing: true, mark: s.beats }))
  last = performance.now()
  raf = requestAnimationFrame(tick)
}

export function stop() {
  cancelAnimationFrame(raf)
  useClock.setState({ playing: false })
}

export const toggle = () => (useClock.getState().playing ? stop() : play())
/** Moves the write marker; it only matters while playing. */
export const setMark = (beats: number) => useClock.setState({ mark: beats })
export const seek = (beats: number) => {
  const b = Math.max(0, beats)
  useClock.setState({ beats: b, secs: (b * 60) / useStore.getState().bpm })
}
