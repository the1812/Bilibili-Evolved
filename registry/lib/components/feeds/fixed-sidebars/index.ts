import { defineComponentMetadata } from '@/components/define'
import { feedsHomeUrlPattern, feedsUrlsWithoutDetail } from '@/core/utils/urls'

const id = 'fixed-sidebars-style'
const entry = async () => {
  const { disableProfilePopup } = await import('@/components/feeds/disable-profile-popup')
  disableProfilePopup()
}

export const component = defineComponentMetadata({
  name: 'fixedFeedsSidebars',
  instantStyles: [
    {
      name: id,
      style: () => import('./fixed-sidebars.scss'),
      important: true,
    },
  ],
  displayName: '强制固定动态侧栏',
  tags: [componentsTags.feeds],
  entry,
  urlInclude: [feedsHomeUrlPattern ?? feedsUrlsWithoutDetail[0]],
})
