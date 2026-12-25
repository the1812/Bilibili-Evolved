import { defineComponentMetadata } from '@/components/define'
import { childList } from '@/core/observer'
import { select } from '@/core/spin-query'
import { videoAndBangumiUrls } from '@/core/utils/urls'

const name = 'hideVideoAiMark'
const displayName = '隐藏 AI 合成标记'

const hiddenAttr = 'data-be-hide-video-ai-mark'
const aiMarkText = 'AI合成'

const markAiItems = (container: Element) => {
  container.querySelectorAll('.bpx-player-dm-delivery-wrap').forEach(item => {
    const isAiMark = item.querySelector('span')?.textContent?.trim() === aiMarkText
    item.toggleAttribute(hiddenAttr, isAiMark)
  })
}

export const component = defineComponentMetadata({
  name,
  displayName,
  author: { name: 'WhiteTeal55', link: 'https://github.com/WhiteTeal55' },
  entry: async () => {
    const videoArea = await select('.bpx-player-video-area')
    if (!videoArea) {
      return
    }
    let observedContainer: Element | null = null
    childList(videoArea, () => {
      const container = videoArea.querySelector('.bpx-player-dm-delivery-left-container')
      if (!container || container === observedContainer) {
        return
      }
      observedContainer = container
      childList(container, () => markAiItems(container))
    })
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
