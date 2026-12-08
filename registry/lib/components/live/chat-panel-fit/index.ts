import { defineComponentMetadata } from '@/components/define'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { childListSubtree } from '@/core/observer'
import { select, sq } from '@/core/spin-query'
import { mountVueComponent } from '@/core/utils'
import { useScopedConsole } from '@/core/utils/log'
import { liveUrls } from '@/core/utils/urls'
import { ChatPanelFitOptions, ChatPanelFitOptionsMinWidth, chatPanelFitOptions } from './options'

const name = 'liveChatPanelFit'
const console = useScopedConsole(name)

const calcPanelWidth = () => {
  const { maxWidth, customWidth } = getComponentSettings<ChatPanelFitOptions>(name).options
  if (customWidth !== 0) {
    return
  }
  const video = dq('.live-player-ctnr video') as HTMLVideoElement
  if (!video) {
    return
  }
  const widthRatio = video.videoWidth
  const heightRatio = video.videoHeight
  if (widthRatio === 0 || heightRatio === 0) {
    return
  }
  const { innerWidth, innerHeight } = window
  const liveChatPanelWidth = innerWidth - (widthRatio * innerHeight) / heightRatio
  console.debug({ liveChatPanelWidth })
  document.documentElement.style.setProperty(
    '--live-chat-panel-width',
    `${lodash.clamp(liveChatPanelWidth, ChatPanelFitOptionsMinWidth, maxWidth)}px`,
  )
}
const scheduleCalcPanelWidth = () => {
  requestAnimationFrame(calcPanelWidth)
}

let draggerInstance: Vue
let videoObserver: MutationObserver
let observedVideo: HTMLVideoElement
const videoEvents = ['loadedmetadata', 'resize'] as const
const load = async () => {
  addComponentListener(`${name}.targetRatio`, calcPanelWidth)
  addComponentListener(`${name}.maxWidth`, calcPanelWidth)
  window.addEventListener('customWidthReset', calcPanelWidth)
  window.addEventListener('resize', scheduleCalcPanelWidth)
  const video = await sq(
    () => dq('.player-ctnr video') as HTMLVideoElement,
    v => v !== null && v.readyState !== HTMLMediaElement.HAVE_NOTHING,
  )
  if (!video) {
    console.warn('未找到 video 元素')
    return
  }
  calcPanelWidth()

  const player = video.closest('.player-ctnr')
  if (player) {
    videoObserver = childListSubtree(player, () => {
      const currentVideo = dq('.live-player-ctnr video') as HTMLVideoElement
      if (currentVideo === observedVideo) {
        return
      }
      videoEvents.forEach(event => observedVideo?.removeEventListener(event, calcPanelWidth))
      observedVideo = currentVideo
      videoEvents.forEach(event => observedVideo?.addEventListener(event, calcPanelWidth))
      calcPanelWidth()
    })[0]
  } else {
    console.warn('未找到播放器容器')
  }

  const aside = (await select('.aside-area')) as HTMLElement
  if (!aside) {
    console.warn('未找到侧边栏')
    return
  }
  const { default: ChatPanelFitDragger } = await import('./ChatPanelFitDragger.vue')
  draggerInstance = mountVueComponent(ChatPanelFitDragger)
  aside.insertAdjacentElement('afterend', draggerInstance.$el)
}
const unload = () => {
  removeComponentListener(`${name}.targetRatio`, calcPanelWidth)
  removeComponentListener(`${name}.maxWidth`, calcPanelWidth)
  window.removeEventListener('customWidthReset', calcPanelWidth)
  window.removeEventListener('resize', scheduleCalcPanelWidth)
  videoObserver?.disconnect()
  videoObserver = undefined
  videoEvents.forEach(event => observedVideo?.removeEventListener(event, calcPanelWidth))
  observedVideo = undefined
  document.documentElement.style.removeProperty('--live-chat-panel-width')
  if (draggerInstance) {
    draggerInstance.$el.remove()
    draggerInstance.$destroy()
    draggerInstance = undefined
  }
}

export const component = defineComponentMetadata({
  name,
  displayName: '直播间网页全屏自适应',
  tags: [componentsTags.live, componentsTags.style],
  urlInclude: [...liveUrls],
  entry: load,
  reload: load,
  unload,
  instantStyles: [
    {
      name,
      style: () => import('./chat-panel-fit.scss'),
      important: true,
    },
  ],
  options: chatPanelFitOptions,
})
