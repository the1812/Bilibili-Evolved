import { defineComponentMetadata } from '@/components/define'
import { mediaListUrls, videoUrls } from '@/core/utils/urls'
import { entry } from './entry'

export const componentName = 'favoritedDetail'
export const displayName = '收藏详情'

const author = [
  {
    name: 'LainIO24',
    link: 'https://github.com/LainIO24',
  },
  {
    name: 'WakelessSloth56',
    link: 'https://github.com/WakelessSloth56',
  },
]

export const component = defineComponentMetadata({
  name: componentName,
  displayName,
  author,
  tags: [componentsTags.video],
  entry,
  urlInclude: [videoUrls, mediaListUrls].flat(),
})
