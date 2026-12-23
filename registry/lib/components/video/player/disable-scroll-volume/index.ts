import { defineComponentMetadata } from '@/components/define'
import { playerAgent } from '@/components/video/player-agent'
import { preventEvent } from '@/core/utils'
import { allVideoUrls } from '@/core/utils/urls'

const fullscreenModeClasses = [
  'player-mode-full',
  'player-mode-web',
  'player-fullscreen-fix',
  'player-full-win',
]

const isUiScrollTarget = (target: Node, videoArea: HTMLElement) => {
  let element = target instanceof Element ? target : target.parentElement
  while (element && element !== videoArea) {
    if (element.matches(playerAgent.query.control.wrap.selector)) {
      return true
    }
    const { overflowY } = getComputedStyle(element)
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      element.scrollHeight > element.clientHeight
    ) {
      return true
    }
    element = element.parentElement
  }
  return false
}

export const shouldInterceptScrollVolume = (e: Event): boolean => {
  const { ctrlKey, metaKey } = e as MouseEvent
  if (
    ctrlKey ||
    metaKey ||
    !fullscreenModeClasses.some(token => document.body?.classList.contains(token))
  ) {
    return false
  }
  const videoArea = playerAgent.query.video.wrap.sync()
  if (!videoArea || !(e.target instanceof Node) || !videoArea.contains(e.target)) {
    return false
  }
  return !isUiScrollTarget(e.target, videoArea)
}

let cancel: () => void
export const disableScrollVolume = () => {
  const cancelFirefox = preventEvent(unsafeWindow, 'DOMMouseScroll', shouldInterceptScrollVolume)
  const cancelStandard = preventEvent(unsafeWindow, 'wheel', shouldInterceptScrollVolume)
  return () => {
    cancelFirefox()
    cancelStandard()
  }
}
const setup = () => {
  cancel?.()
  cancel = disableScrollVolume()
}
export const component = defineComponentMetadata({
  name: 'disableScrollVolume',
  displayName: '禁止滚轮调音量',
  tags: [componentsTags.video],
  entry: setup,
  reload: setup,
  unload: () => cancel?.(),
  urlInclude: allVideoUrls,
})
