import { defineComponentMetadata } from '@/components/define'
import { hasVideo } from '@/core/spin-query'
import {
  feedsUrls,
  spaceFavoriteListUrls,
  spaceUploadVideosUrls,
  videoAndBangumiUrls,
} from '@/core/utils/urls'
import { entry } from './entry'
import { options } from './options'
import { downloadVideoPlugin, keymapPlugin } from './plugin.ts'

export const componentName = 'videoSnapshot'
export const displayName = '视频快照'

const author = [
  {
    name: 'WakelessSloth56',
    link: 'https://github.com/WakelessSloth56',
  },
  {
    name: 'LainIO24',
    link: 'https://github.com/LainIO24',
  },
]

export const component = defineComponentMetadata({
  name: componentName,
  displayName,
  author,
  tags: [componentsTags.utils, componentsTags.video],
  entry,
  urlInclude: [videoAndBangumiUrls, spaceFavoriteListUrls, spaceUploadVideosUrls, feedsUrls].flat(),
  options,
  widget: {
    condition: hasVideo,
    component: () => import('./Widget.vue').then(m => m.default),
  },
  plugin: [
    {
      name: `downloadVideo.assets.${componentName}`,
      displayName: `下载视频 - ${displayName}支持`,
      author,
      setup: downloadVideoPlugin,
    },
    {
      name: `${componentName}.keymap`,
      displayName: `${displayName} - 快捷键支持`,
      setup: keymapPlugin,
    },
  ],
})
