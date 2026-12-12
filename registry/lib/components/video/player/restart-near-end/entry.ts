import { playerAgent } from '@/components/video/player-agent'
import { addControlBarButton, removeControlBarButton } from '@/components/video/video-control-bar'
import { mutationObserve, videoChange } from '@/core/observer'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { Toast } from '@/core/toast'
import { delay, isEmbeddedPlayer } from '@/core/utils'
import { getOfficialEnding } from './ending'
import {
  getConfirmedResumeTime,
  getHistoryJumpTime,
  getPlayerContainer,
  hasUrlStartTime,
  HistoryHints,
  onHistoryJumpApplied,
  recordHistoryHints,
} from './history'
import {
  getManifestStatus,
  isStartupResumeVisit,
  matchVideoLocation,
  normalizeId,
  VideoIdentity,
} from './identity'
import { Options, ToastDefaultAction } from './options'
import { remainingWindow, ResumeWindow, updateResumeWindow } from './resume-window'
import {
  blocksEarlyInput,
  createVisitInputHandler,
  EarlyInput,
  matchesPlaybackSource,
  PlaybackSource,
  playbackSource,
} from './source'
import {
  getProgressDragLanding,
  getStartupResumeTime,
  ProgressDrag,
  StartupSeekState,
} from './startup-seek'
import { showRestartToast } from './toast-ui'

const componentName = 'restartNearEnd'
const controlName = 'restartNearEndControl'
const controlSetting = `${componentName}.enableControlButton`
const modifiers = ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const
const settings = () => getComponentSettings<Options>(componentName).options
const getVideo = () => playerAgent.query.video.element.sync() as HTMLVideoElement | null
const seenHints: HistoryHints = new WeakMap()

interface Session extends VideoIdentity, ResumeWindow, StartupSeekState {
  readonly visit: symbol
  status: 'enabled' | 'disabled' | 'awaitingJump' | 'handled' | PlaybackSource
  detection: AbortController
  source?: PlaybackSource
  originalTime?: number
  closeToast?: () => void
  returnedDrag?: number
  drag?: ProgressDrag
}

let lifecycle: AbortController | undefined
let active: Session | undefined
let earlyInput: EarlyInput | undefined
let lastDrag:
  | { aid: string; cid: string; key: string; time: number; visitedOther?: boolean }
  | undefined
let hints: { player: HTMLElement; observer: MutationObserver } | undefined
let controlUpdate = Promise.resolve()

const stopSession = () => {
  active?.detection.abort()
  active?.closeToast?.()
  if (earlyInput?.session) {
    earlyInput = undefined
  }
  active = undefined
}

const getPlayerManifest = () => playerAgent.nativeApi?.getManifest?.()
const isEpisodePage = (url: URL) => /^\/bangumi\/play\/(?:ep|ss)\d+\/?$/.test(url.pathname)
const hasCurrentManifest = (url: URL, session: Session) =>
  getManifestStatus(url, session.location, getPlayerManifest) === 'match'

const getCurrentUrl = (session: Session) => {
  if (active !== session) {
    return undefined
  }
  const url = new URL(document.URL)
  const { aid, cid, bvid } = unsafeWindow
  const location = matchVideoLocation(session, url, { aid, cid, bvid }, getPlayerManifest)
  if (location === undefined) {
    return undefined
  }
  if (!session.location && lastDrag) {
    if (lastDrag.cid === location.cid) {
      if (lastDrag.visitedOther && lastDrag.key === location.key && lastDrag.aid === location.aid) {
        session.returnedDrag = lastDrag.time
      }
      lastDrag = undefined
    } else if (isEpisodePage(url)) {
      lastDrag.visitedOther = true
    }
  }
  session.location = location
  return url
}

const getSession = () => {
  const cid = normalizeId(unsafeWindow.cid)
  if (!cid) {
    return undefined
  }
  if (active?.cid !== cid) {
    const previousLocation = active?.location ?? active?.previousLocation
    stopSession()
    active = {
      cid,
      visit: Symbol(cid),
      previousLocation,
      remainingMs: settings().historyWaitTimeout,
      status: 'enabled',
      detection: new AbortController(),
    }
  }
  return active
}

const getCurrentVideo = (session: Session) => (getCurrentUrl(session) ? getVideo() : null)

const getActionVideo = (session: Session) => {
  const video = getCurrentVideo(session)
  return video && session.source && matchesPlaybackSource(session.source, video) ? video : null
}

const seekAndPlay = (session: Session, time: number) => {
  const video = getActionVideo(session)
  if (!video || !Number.isFinite(video.duration) || video.duration <= 0 || time > video.duration) {
    return false
  }
  if (document.hidden && video.paused) {
    // The native seek may also start playback. Leave a paused background tab paused.
    video.currentTime = time
    return true
  }
  let usedNativeSeek = false
  try {
    const { nativeApi } = playerAgent
    if (nativeApi?.seek) {
      // The legacy agent's seek also rewrites a toast later, possibly after the episode changes.
      nativeApi.seek(time)
      usedNativeSeek = true
    }
  } catch (error) {
    console.warn('[restartNearEnd] seek:', error)
  }
  const current = getActionVideo(session)
  if (!current) {
    return false
  }
  if (!usedNativeSeek) {
    current.currentTime = time
  }
  if (current.paused) {
    // Respect autoplay policy; don't change the user's mute state.
    current.play().catch(none)
  }
  return true
}

const restart = (session: Session, resumeTime: number) => {
  if (!seekAndPlay(session, 0)) {
    return false
  }
  session.originalTime = resumeTime
  return true
}

const restore = (session: Session) => {
  if (session.originalTime !== undefined && seekAndPlay(session, session.originalTime)) {
    session.originalTime = undefined
    session.closeToast?.()
  }
}

let probePlayer: (event?: Event) => void

// An ED lookup owns one exact media element and resource, not the entire visit.
const releaseReplacedConfirmation = (session: Session, video: HTMLVideoElement | null) => {
  const pending = session.status
  if (
    typeof pending === 'object' &&
    (pending.video !== video || pending.src !== video.currentSrc)
  ) {
    session.status = 'enabled'
  }
}

const handleResume = async (
  session: Session,
  sourceUrl: URL,
  video: HTMLVideoElement,
  time: number,
  requireManifest = false,
) => {
  if (session.status === 'awaitingJump') {
    // The jump has finished; its old element's emptied listener must not cancel a replacement.
    session.detection.abort()
    session.detection = new AbortController()
  }
  const { detection } = session
  const { signal } = detection
  const source = playbackSource(video)
  session.status = source
  const sampledAt = performance.now()
  const position = video.currentTime
  const onSeeking = () => {
    if (session.status === source && getVideo() === video && matchesPlaybackSource(source, video)) {
      detection.abort()
    }
  }
  try {
    video.addEventListener('seeking', onSeeking, { once: true, signal })
    const rate = video.playbackRate
    const officialEnding = settings().enableOfficialEnding
      ? await Promise.race([
          getOfficialEnding(sourceUrl, session.cid, time, video.duration).catch(() => null),
          delay(800).then(() => null),
        ])
      : null
    if (signal.aborted || session.status !== source) {
      return
    }
    const options = settings()
    const ending = options.enableOfficialEnding ? officialEnding : null
    const url = getCurrentUrl(session)
    if (
      (requireManifest || options.respectUrlTimeParam) &&
      hasUrlStartTime(url ?? new URL(document.URL))
    ) {
      detection.abort()
      return
    }
    if (
      !url ||
      getVideo() !== video ||
      !matchesPlaybackSource(source, video) ||
      (requireManifest && (session.returnedDrag === undefined || !hasCurrentManifest(url, session)))
    ) {
      // Record a manifest conflict or inspect a preloaded replacement for its own evidence.
      session.status = 'enabled'
      probePlayer()
      return
    }
    const elapsed = (performance.now() - sampledAt) / 1000
    const advance = video.currentTime - position
    if (
      !getPlayerContainer(video) ||
      blocksEarlyInput(earlyInput, session, video) ||
      video.seeking ||
      advance < -2 ||
      advance > elapsed * Math.max(rate, video.playbackRate) + 2 ||
      !Number.isFinite(video.duration) ||
      video.duration < options.minDuration ||
      time > video.duration ||
      (!ending && time * 100 < video.duration * options.thresholdPercent)
    ) {
      return
    }

    session.status = 'handled'
    session.source = source
    const restarted = options.defaultAction === ToastDefaultAction.Restart && restart(session, time)
    const currentVideo = getActionVideo(session)
    const player = currentVideo && getPlayerContainer(currentVideo)
    if (!player) {
      return
    }
    const nextEpisodeId = ending?.nextEpisodeId
    session.closeToast = showRestartToast(player, {
      ending: !!ending,
      time,
      restarted,
      durationSeconds: options.toastDurationSeconds,
      position: options.toastPosition,
      onPrimary: () => {
        if (restarted) {
          restore(session)
        } else {
          const current = getActionVideo(session)
          if (current) {
            restart(session, current.currentTime)
          }
        }
      },
      onNext: nextEpisodeId
        ? () => {
            if (getActionVideo(session)) {
              location.assign(`/bangumi/play/ep${nextEpisodeId}`)
            }
          }
        : undefined,
    })
  } catch (error) {
    console.warn('[restartNearEnd] resume detection:', error)
  } finally {
    video.removeEventListener('seeking', onSeeking)
  }
}

const observeProgressDrag = (session: Session, video: HTMLVideoElement | null, type: string) => {
  const verified = video && hasCurrentManifest(new URL(document.URL), session)
  const time = getProgressDragLanding(session.drag, type, verified ? video : null)
  if (time === undefined) {
    return
  }
  session.drag = undefined
  const options = settings()
  if (
    time !== null &&
    Number.isFinite(video.duration) &&
    video.duration >= options.minDuration &&
    time > 0 &&
    time <= video.duration &&
    time * 100 >= video.duration * options.thresholdPercent
  ) {
    const { aid, cid, key } = session.location
    lastDrag = { aid, cid, key, time }
  }
}

const onProgressRelease = (event: PointerEvent) => {
  const session = active
  const drag = session?.drag
  if (!event.isTrusted || !drag || event.pointerId !== drag.pointerId) {
    return
  }
  if (event.type === 'pointercancel' || event.clientX === drag.startX) {
    session.drag = undefined
    return
  }
  // Native pointerup/change handlers can issue the final seek after document capture.
  window.setTimeout(() => {
    if (active === session && session.drag === drag) {
      observeProgressDrag(session, getCurrentVideo(session), 'pointerup')
    }
  }, 0)
}

const detectResume = (
  player: HTMLElement | null,
  records: MutationRecord[] = [],
  event?: Event,
) => {
  let sampledVideo: HTMLVideoElement | null | undefined
  const hasHint =
    player &&
    recordHistoryHints(
      player,
      records,
      () => {
        const session = getSession()
        if (session && getCurrentUrl(session)) {
          return session.visit
        }
        const status = getManifestStatus(new URL(document.URL), unsafeWindow, getPlayerManifest)
        return status === 'conflict' ? null : undefined
      },
      seenHints,
      () => {
        sampledVideo = getVideo()
        return sampledVideo && getPlayerContainer(sampledVideo) === player ? sampledVideo : null
      },
    )
  // Even a rejected native hint may reveal a conflict with an in-flight confirmation.
  if (records.length && sampledVideo === undefined) {
    return
  }
  const session = getSession()
  if (!session) {
    return
  }
  const url = getCurrentUrl(session)
  const video = sampledVideo ?? getVideo()
  if (session.drag && event?.isTrusted && event.target === video) {
    observeProgressDrag(session, url ? video : null, event.type)
  }
  releaseReplacedConfirmation(session, url ? video : null)
  const ready = updateResumeWindow(session, url && player ? video : null, document.hidden)
  const interrupted = url && video && blocksEarlyInput(earlyInput, session, video)
  const options = settings()
  if (url && options.respectUrlTimeParam && hasUrlStartTime(url)) {
    session.status = 'handled'
    session.detection.abort()
  }
  if (
    !url ||
    !video ||
    !player ||
    interrupted ||
    session.remainingMs <= 0 ||
    session.status !== 'enabled' ||
    session.detection.signal.aborted
  ) {
    return
  }
  const afterData = session.startupSeek && session.startupSeek.afterData
  const verifiedDrag =
    event?.isTrusted &&
    event.target === video &&
    session.returnedDrag !== undefined &&
    !hasUrlStartTime(url) &&
    hasCurrentManifest(url, session)
      ? session.returnedDrag
      : undefined
  const startupTime =
    event?.target === video && isStartupResumeVisit(session, url, getPlayerManifest)
      ? getStartupResumeTime(session, event.type, video, verifiedDrag)
      : null
  if (!ready || video.duration < options.minDuration) {
    return
  }
  if (hasHint) {
    const time = getConfirmedResumeTime(video, player, session.visit, seenHints)
    if (time !== null) {
      handleResume(session, url, video, time)
    }
  } else if (
    startupTime !== null &&
    startupTime * 100 >= video.duration * options.thresholdPercent
  ) {
    handleResume(session, url, video, startupTime, afterData)
  }
}

const getInputContext = () => {
  const session = getSession()
  const video = getVideo()
  return { session, video, player: video && getPlayerContainer(video) }
}

const onUserInput = (
  event: MouseEvent | KeyboardEvent,
  { session, video, player }: ReturnType<typeof getInputContext>,
) => {
  const url = session && getCurrentUrl(session)
  if (session) {
    session.returnedDrag = undefined
    if (event.type === 'pointerdown' || event.type === 'keydown') {
      session.drag = undefined
    }
  }
  if (!url) {
    if (video && event.target instanceof Element && player?.contains(event.target)) {
      earlyInput = playbackSource(video)
    }
    return
  }
  const pointer = event as PointerEvent
  if (
    event.type === 'pointerdown' &&
    pointer.isPrimary &&
    pointer.button === 0 &&
    !modifiers.some(key => event[key]) &&
    session.status !== 'disabled' &&
    video?.currentSrc &&
    !video.seeking &&
    isEpisodePage(url) &&
    event.target instanceof Element
  ) {
    const timeline = playerAgent.query.control?.progress?.sync?.()
    if (timeline && player?.contains(timeline) && timeline.contains(event.target)) {
      lastDrag = undefined
      if (hasCurrentManifest(url, session)) {
        session.drag = {
          ...playbackSource(video),
          pointerId: pointer.pointerId,
          startX: pointer.clientX,
        }
      }
    }
  }
  if (session.detection.signal.aborted || (video && blocksEarlyInput(earlyInput, session, video))) {
    return
  }
  releaseReplacedConfirmation(session, video)
  const activating = 'key' in event ? ['Enter', ' '].includes(event.key) : event.button === 0
  const options = settings()
  const time =
    activating &&
    !modifiers.some(key => event[key]) &&
    (session.status === 'enabled' || session.status === 'awaitingJump') &&
    player &&
    !video.seeking &&
    event.target instanceof Element &&
    !(options.respectUrlTimeParam && hasUrlStartTime(url))
      ? getHistoryJumpTime(event.target, player, session.visit, seenHints, video)
      : null
  if (time === null) {
    session.detection.abort()
    return
  }
  if (event.type !== 'click') {
    return
  }
  if (session.status === 'awaitingJump') {
    session.detection.abort()
    session.detection = new AbortController()
  }
  session.status = 'awaitingJump'
  onHistoryJumpApplied(video, time, options.historyWaitTimeout, session.detection, () => {
    if (
      !event.defaultPrevented &&
      getCurrentVideo(session) === video &&
      getPlayerContainer(video)
    ) {
      handleResume(session, url, video, time)
    }
  })
}

probePlayer = event => {
  const video = getVideo()
  const player = video && getPlayerContainer(video)
  if (hints && hints.player !== player) {
    hints.observer.disconnect()
    hints = undefined
  }
  if (player && !hints) {
    // mutationObserve also supplies the initial snapshot, even before the first CID is available.
    const [observer] = mutationObserve(
      [player],
      { childList: true, characterData: true, subtree: true },
      records => detectResume(player, records),
    )
    hints = { player, observer }
    if (!event) {
      return
    }
  }
  detectResume(player, [], event)
}

const onControlButton = () => {
  const session = active
  if (!session || !getCurrentUrl(session) || !settings().enableControlButton) {
    return
  }
  if (session.originalTime !== undefined) {
    restore(session)
    return
  }
  if (session.status === 'handled' || remainingWindow(session) <= 0) {
    Toast.info('本次续播判定已结束', '近结尾自动重头', 2500)
    return
  }
  const enable = session.status === 'disabled'
  if (enable) {
    earlyInput = undefined
    session.status = 'enabled'
    session.detection = new AbortController()
    probePlayer()
  } else {
    lastDrag = undefined
    session.drag = undefined
    session.returnedDrag = undefined
    session.status = 'disabled'
    session.detection.abort()
    session.closeToast?.()
  }
  Toast.info(enable ? '已开启本集自动重头' : '已关闭本集自动重头', '近结尾自动重头', 2500)
}

const syncControlBar = () => {
  // The shared control bar mounts asynchronously. Apply changes in order on fast toggles.
  controlUpdate = controlUpdate
    .then(async () => {
      if (!lifecycle || !settings().enableControlButton) {
        await removeControlBarButton(controlName)
        return
      }
      await addControlBarButton({
        name: controlName,
        displayName: '近结尾重头 / 还原进度',
        icon: 'mdi-replay',
        order: 4,
        action: onControlButton,
      })
    })
    .catch(error => console.warn('[restartNearEnd] control bar:', error))
}

export const stopRestartNearEnd = () => {
  if (!lifecycle) {
    return
  }
  lifecycle.abort()
  lifecycle = undefined
  lastDrag = undefined
  earlyInput = undefined
  hints?.observer.disconnect()
  hints = undefined
  stopSession()
  syncControlBar()
}

export const startRestartNearEnd = () => {
  if (lifecycle || isEmbeddedPlayer()) {
    return
  }
  const controller = new AbortController()
  lifecycle = controller
  const { signal } = controller
  // The core can receive a disable before its first async component load has settled.
  let stoppedByListener = false
  const onEnabled = (enabled: boolean) => {
    if (!enabled && !signal.aborted) {
      stoppedByListener = true
      stopRestartNearEnd()
    }
  }
  addComponentListener(componentName, onEnabled)
  addComponentListener(controlSetting, syncControlBar)
  signal.addEventListener('abort', () => {
    removeComponentListener(controlSetting, syncControlBar)
    const unwatch = () => removeComponentListener(componentName, onEnabled)
    if (stoppedByListener) {
      // Removing the running listener would skip the next subscriber in the live array.
      queueMicrotask(unwatch)
    } else {
      // On uninstall, the component's settings path only exists until unload returns.
      unwatch()
    }
  })
  syncControlBar()
  const capture = { capture: true, signal }
  const onInput = createVisitInputHandler(getInputContext, onUserInput)
  document.addEventListener('pointerup', onProgressRelease, capture)
  document.addEventListener('pointercancel', onProgressRelease, capture)
  for (const type of ['pointerdown', 'pointercancel', 'click', 'keydown'] as const) {
    document.addEventListener(type, onInput, capture)
  }
  // Media events do not bubble. Capture them across player replacements, but ignore other media.
  const onMedia = (event: Event) => {
    if (event.target === getVideo()) {
      probePlayer(event)
    }
  }
  for (const type of [
    'loadedmetadata',
    'loadeddata',
    'durationchange',
    'emptied',
    'waiting',
    'canplay',
    'play',
    'playing',
    'pause',
    'seeking',
    'seeked',
  ]) {
    document.addEventListener(type, onMedia, capture)
  }
  document.addEventListener('visibilitychange', probePlayer, { signal })
  probePlayer()
  videoChange(
    () => {
      if (!signal.aborted) {
        probePlayer()
      }
    },
    { signal },
  ).catch(error => console.warn('[restartNearEnd] videoChange:', error))
}
