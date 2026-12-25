import { defineComponentMetadata } from '@/components/define'
import { childList, videoChange } from '@/core/observer'
import { select } from '@/core/spin-query'
import { videoAndBangumiUrls } from '@/core/utils/urls'

const name = 'hideVideoAiMark'
const displayName = '隐藏 AI 合成标记'

const hiddenAttr = 'data-be-hide-video-ai-mark'
const videoAreaSelector = '.bpx-player-video-area'
const deliveryContainerSelector = '.bpx-player-dm-delivery-left-container'
const deliveryItemSelector = '.bpx-player-dm-delivery-wrap'
const aiMarkText = 'AI合成'

const observed = new WeakSet<Element>()

const markAiItems = (container: Element) => {
  container.querySelectorAll(deliveryItemSelector).forEach(item => {
    const isAiMark = item.querySelector('span')?.textContent?.trim() === aiMarkText
    item.toggleAttribute(hiddenAttr, isAiMark)
  })
}

const watchVideoArea = async () => {
  const videoArea = await select(videoAreaSelector)
  if (!videoArea || observed.has(videoArea)) {
    return
  }
  observed.add(videoArea)
  childList(videoArea, () => {
    const container = videoArea.querySelector(deliveryContainerSelector)
    if (!container || observed.has(container)) {
      return
    }
    observed.add(container)
    childList(container, () => markAiItems(container))
  })
}

export const component = defineComponentMetadata({
  name,
  displayName,
  author: { name: 'WhiteTeal55', link: 'https://github.com/WhiteTeal55' },
  entry: () => {
    videoChange(watchVideoArea)
  },
  instantStyles: [
    {
      name,
      style: () => import('./ai-mark.scss'),
    },
  ],
  tags: [componentsTags.style, componentsTags.video],
  urlInclude: videoAndBangumiUrls,
})
