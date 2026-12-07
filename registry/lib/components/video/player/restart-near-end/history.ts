import { parseDuration } from '@/core/utils/formatters'
import { claimPlaybackSource, PlaybackSource, playbackSource } from './source'

const historyToastSelector = [
  '.bpx-player-toast-wrap .bpx-player-toast-text',
  '.bilibili-player-video-toast-item-text',
].join(', ')

const historyText =
  /^(已为您定位至|定位至上次|上次看到)\s*(?:[:：]\s*)?((?:\d+:[0-5]\d|[0-5]?\d):[0-5]\d)$/

/**
 * 读取 URL 时间参数 (?t=118, 分享链接的显式跳转意图).
 * 仅认纯数字秒 (B 站分享链接格式), 命中时组件默认跳过判定 (respectUrlTimeParam).
 */
export const hasUrlStartTime = (url: URL) => {
  const time = url.searchParams.get('t')
  return time !== null && /^\d+(?:\.\d+)?$/.test(time) && Number.isFinite(Number(time))
}

/** 播放器根容器: bpx 新版 / 旧版, 提示与续播检测都限定在此范围内 (AGENTS 选择器规范) */
export const getPlayerContainer = (video: HTMLVideoElement) =>
  video.closest<HTMLElement>('.bpx-player-container, #bilibili-player, .bilibili-player')

// undefined: identity has not bound yet; null: this publication contradicted the native player.
type HintVisit = symbol | undefined | null
export type HistoryHints = WeakMap<
  Element,
  { visit: HintVisit; text: string; source: PlaybackSource }
>

const readHint = (
  element: Element,
  visit: HintVisit,
  seenHints: HistoryHints,
  video: HTMLVideoElement,
) => {
  const text = element.textContent.trim()
  let seen = seenHints.get(element)
  if (seen?.text !== text) {
    seen = { visit, text, source: playbackSource(video) }
    seenHints.set(element, seen)
  } else if (seen.source.video !== video) {
    return undefined
  } else if (visit === null) {
    seen.visit = null
  } else if (!claimPlaybackSource(seen.source, video)) {
    return undefined
  } else if (seen.visit === undefined) {
    seen.visit = visit
  }
  return visit && seen.visit === visit ? text : undefined
}

const matchHistoryHint = (
  element: Element,
  visit: HintVisit,
  seenHints: HistoryHints,
  video: HTMLVideoElement,
) => {
  const text = readHint(element, visit, seenHints, video)
  const match = text?.match(historyText)
  if (!match || element.getClientRects().length === 0) {
    return null
  }
  const time = parseDuration(match[2])
  return time > 0 && Number.isFinite(time) ? { time, invitation: match[1] === '上次看到' } : null
}

const touchesHistoryHint = ({ target, addedNodes }: MutationRecord) => {
  const element = target instanceof Element ? target : target.parentElement
  return (
    !!element?.closest(historyToastSelector) ||
    Array.from(addedNodes).some(
      node =>
        node instanceof Element &&
        (node.matches(historyToastSelector) ||
          (node.firstElementChild && node.querySelector(historyToastSelector))),
    )
  )
}

// 脱离 wrapper 的文字元素可能不再匹配选择器; 按节点身份清理, 只进入曾包含提示的分支.
const hintParents = new WeakSet<Element>()
const forgetHintBranch = (element: Element, seenHints: HistoryHints) => {
  seenHints.delete(element)
  if (hintParents.delete(element)) {
    for (const child of element.children) {
      forgetHintBranch(child, seenHints)
    }
  }
}

// 即使本集正在 seek 或已关闭检测, 也要记录提示归属, 防止下一集认领残留提示.
export const recordHistoryHints = (
  player: HTMLElement,
  records: MutationRecord[],
  currentVisit: () => HintVisit,
  seenHints: HistoryHints,
  currentVideo: () => HTMLVideoElement | null,
) => {
  for (const { removedNodes } of records) {
    for (const node of removedNodes) {
      // 同批移位 (包括换到新的播放器根) 不是卸载, 不能让下一集认领原提示.
      if (node instanceof Element && !node.isConnected && !player.contains(node)) {
        forgetHintBranch(node, seenHints)
      }
    }
  }
  if (records.length && !records.some(touchesHistoryHint)) {
    return false
  }
  const elements = player.querySelectorAll(historyToastSelector)
  if (!elements.length) {
    return false
  }
  const video = currentVideo()
  if (!video) {
    return false
  }
  const visit = currentVisit()
  let hasHint = false
  elements.forEach(element => {
    for (
      let parent = element.parentElement;
      parent && parent !== player;
      parent = parent.parentElement
    ) {
      hintParents.add(parent)
    }
    if (matchHistoryHint(element, visit, seenHints, video)) {
      hasHint = true
    }
  })
  return hasHint
}

const toastItemSelector = '.bpx-player-toast-item, .bilibili-player-video-toast-item'
const confirmSelector = '.bpx-player-toast-confirm, .bilibili-player-video-toast-item-jump'
const isJumpButton = (button: Element | null | undefined) =>
  button?.textContent.trim() === '跳转播放'
const isAtHistoryTime = (video: HTMLVideoElement, time: number) =>
  !video.seeking &&
  Number.isFinite(video.duration) &&
  time > 0 &&
  time <= video.duration &&
  Math.abs(video.currentTime - time) <= 2

export const getHistoryJumpTime = (
  target: Element,
  player: HTMLElement,
  visit: symbol,
  seenHints: HistoryHints,
  video: HTMLVideoElement,
) => {
  const button = target.closest(confirmSelector)
  const item = button?.closest(toastItemSelector)
  if (!item || !player.contains(item) || !isJumpButton(button)) {
    return null
  }
  for (const hint of item.querySelectorAll(historyToastSelector)) {
    if (hint.closest(toastItemSelector) !== item) {
      continue
    }
    const match = matchHistoryHint(hint, visit, seenHints, video)
    if (match?.invitation) {
      return match.time
    }
  }
  return null
}

export const onHistoryJumpApplied = (
  video: HTMLVideoElement,
  time: number,
  timeout: number,
  detection: AbortController,
  apply: () => void,
) => {
  // The native button may dismiss its toast before the media finishes seeking.
  const deadline = performance.now() + timeout
  const source = playbackSource(video)
  const once = { once: true, signal: detection.signal }
  let started = false
  const onSeeking = () => {
    // A replacement seek can finish within the rounding tolerance of the native jump.
    if (started || !claimPlaybackSource(source, video) || Math.abs(video.currentTime - time) > 2) {
      detection.abort()
      return
    }
    started = true
  }
  const onSeeked = () => {
    video.removeEventListener('seeking', onSeeking)
    if (
      started &&
      claimPlaybackSource(source, video) &&
      source.src &&
      performance.now() < deadline &&
      video.readyState >= 2 &&
      isAtHistoryTime(video, time)
    ) {
      apply()
    }
  }
  video.addEventListener('emptied', () => detection.abort(), once)
  video.addEventListener('seeking', onSeeking, { signal: detection.signal })
  video.addEventListener('seeked', onSeeked, once)
}

export const getConfirmedResumeTime = (
  video: HTMLVideoElement,
  player: HTMLElement,
  visit: symbol,
  seenHints: HistoryHints,
) => {
  for (const element of player.querySelectorAll(historyToastSelector)) {
    const match = matchHistoryHint(element, visit, seenHints, video)
    if (match && !match.invitation && isAtHistoryTime(video, match.time)) {
      return match.time
    }
  }
  return null
}
