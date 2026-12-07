import { playbackSource, PlaybackSource } from './source'

export interface ProgressDrag extends PlaybackSource {
  pointerId: number
  startX: number
  target?: number
  landed?: number
  endTarget?: number
}

/** undefined: still dragging/seeking; null: discard; number: the last actual seeked sample. */
export const getProgressDragLanding = (
  drag: ProgressDrag,
  event: string,
  video: HTMLVideoElement | null,
) => {
  if (
    video !== drag.video ||
    video.currentSrc !== drag.src ||
    event === 'emptied' ||
    event === 'loadedmetadata'
  ) {
    return null
  }
  const time = video.currentTime
  if (event === 'seeking') {
    if (drag.endTarget !== undefined && Math.abs(time - drag.endTarget) > 2) {
      return null
    }
    drag.target = time
    drag.landed = undefined
  } else if (event === 'seeked') {
    drag.landed =
      drag.target !== undefined &&
      !video.seeking &&
      video.readyState >= 2 &&
      Math.abs(time - drag.target) <= 2
        ? time
        : undefined
    drag.target = undefined
    if (drag.endTarget !== undefined) {
      return Math.abs(time - drag.endTarget) <= 2 ? drag.landed ?? null : null
    }
  } else if (event === 'pointerup') {
    if (!video.seeking && drag.target === undefined) {
      return drag.landed ?? null
    }
    // Only the seek already in flight at release can still finish this drag.
    drag.endTarget = time
  }
  return undefined
}

interface StartupSeek {
  source: PlaybackSource
  from: number
  target?: number
  returnedDrag?: number
  afterData?: boolean
}

export interface StartupSeekState {
  startupSeek?: StartupSeek | false
}

/** 番剧同页切集可能不出定位提示, 而是在新媒体首帧之前从零点发起续播 seek. */
export const getStartupResumeTime = (
  state: StartupSeekState,
  event: string,
  video: HTMLVideoElement,
  returnedDrag?: number,
) => {
  const seek = state.startupSeek
  if (seek === false) {
    return null
  }
  if (!seek) {
    if (event === 'loadedmetadata') {
      state.startupSeek =
        video.currentSrc && !video.seeking && video.currentTime >= 0 && video.currentTime <= 2
          ? { source: playbackSource(video), from: video.currentTime, returnedDrag }
          : false
    } else if (event === 'loadeddata' || event === 'playing') {
      state.startupSeek = false
    }
    return null
  }
  if (
    video !== seek.source.video ||
    video.currentSrc !== seek.source.src ||
    event === 'emptied' ||
    event === 'loadedmetadata' ||
    (event === 'playing' && (seek.afterData || seek.target === undefined)) ||
    (seek.afterData && returnedDrag !== seek.returnedDrag)
  ) {
    state.startupSeek = false
  } else if (event === 'loadeddata' && seek.target === undefined) {
    // A cached first frame is only evidence on the return to an observed progress-bar landing.
    if (
      !seek.afterData &&
      returnedDrag !== undefined &&
      returnedDrag === seek.returnedDrag &&
      !video.seeking &&
      video.currentTime >= 0 &&
      video.currentTime <= 2
    ) {
      seek.afterData = true
    } else {
      state.startupSeek = false
    }
  } else if (event === 'seeking') {
    // 沿用旧 player-jump 的 4 秒门槛, 但第二次 seek 不再归给播放器的初始定位.
    if (
      seek.target === undefined &&
      video.currentTime - seek.from >= 4 &&
      (!seek.afterData || Math.abs(video.currentTime - returnedDrag) <= 2)
    ) {
      seek.target = video.currentTime
    } else {
      state.startupSeek = false
    }
  } else if (event === 'seeked') {
    state.startupSeek = false
    if (
      seek.target !== undefined &&
      !video.seeking &&
      video.readyState >= 2 &&
      Number.isFinite(video.duration) &&
      seek.target <= video.duration &&
      Math.abs(video.currentTime - seek.target) <= 2 &&
      (!seek.afterData || Math.abs(video.currentTime - returnedDrag) <= 2)
    ) {
      return seek.target
    }
  }
  return null
}
