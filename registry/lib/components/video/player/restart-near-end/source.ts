export const playbackSource = (video: HTMLVideoElement) => ({ video, src: video.currentSrc })
export type PlaybackSource = ReturnType<typeof playbackSource>

// Only a known, identical resource can establish continuity across two media elements.
export const matchesPlaybackSource = (source: PlaybackSource, video: HTMLVideoElement) =>
  source.src === video.currentSrc && (source.video === video || !!source.src)

// Hints and input can arrive before resource selection; bind the first source on that node only.
export const claimPlaybackSource = (source: PlaybackSource, video: HTMLVideoElement) => {
  if (!source.src && source.video === video) {
    source.src = video.currentSrc
  }
  return matchesPlaybackSource(source, video)
}

export interface EarlyInput extends PlaybackSource {
  session?: { cid: string }
}

export const blocksEarlyInput = (
  input: EarlyInput | undefined,
  session: { cid: string },
  video: HTMLVideoElement,
) => {
  if (!input) {
    return false
  }
  input.session ??= session
  return input.session === session && claimPlaybackSource(input, video)
}

interface VisitInputContext {
  session: object | undefined
  player: Element | null
}

export const createVisitInputHandler = <T extends VisitInputContext>(
  getContext: () => T,
  handle: (event: MouseEvent | KeyboardEvent, context: T) => void,
) => {
  let press: { session: object; pointerId?: number; path: EventTarget[] } | undefined
  return (event: MouseEvent | KeyboardEvent) => {
    if (!event.isTrusted) {
      return
    }
    const previous = press
    press = undefined
    if (event.type === 'pointercancel') {
      return
    }
    const context = getContext()
    const { session, player } = context
    if (session && 'button' in event && event.button === 0) {
      const path = event.composedPath()
      const { pointerId, isPrimary } = event as PointerEvent
      if (!player || !path.includes(player)) {
        if (event.type === 'pointerdown' && player && isPrimary !== false) {
          press = { session, pointerId, path }
        } else if (
          event.type === 'click' &&
          previous &&
          previous.session !== session &&
          event.detail > 0 &&
          (pointerId === undefined || pointerId === previous.pointerId) &&
          previous.path.includes(event.target)
        ) {
          // An external episode selector can navigate on press. Its click belongs to the old visit.
          return
        }
      }
    }
    handle(event, context)
  }
}
