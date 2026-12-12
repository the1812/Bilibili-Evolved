export interface ResumeWindow {
  remainingMs: number
  runningSince?: number
}

export const remainingWindow = (window: ResumeWindow, now = performance.now()) =>
  Math.max(
    0,
    window.remainingMs - (window.runningSince === undefined ? 0 : now - window.runningSince),
  )

export const updateResumeWindow = (
  window: ResumeWindow,
  media: Pick<HTMLMediaElement, 'readyState' | 'duration' | 'paused' | 'seeking'> | null,
  hidden: boolean,
  now = performance.now(),
) => {
  // A finite duration and currentTime alone can still describe an unbuffered, pending seek.
  const ready =
    !!media &&
    (media.readyState ?? 2) >= 2 &&
    !media.seeking &&
    Number.isFinite(media.duration) &&
    media.duration > 0
  window.remainingMs = remainingWindow(window, now)
  // A native hint can be checked while paused in the background without starting the clock.
  window.runningSince = ready && (!hidden || !media.paused) ? now : undefined
  return ready
}
