import { defineComponentMetadata } from '@/components/define'
import { componentName, options } from './options'
import { activate, deactivate } from './runtime'

export const component = defineComponentMetadata({
  name: 'recommendationFilter',
  displayName: '过滤推荐内容',
  author: { name: 'Mario486', link: 'https://github.com/Mario486' },
  tags: [componentsTags.video, componentsTags.utils],
  urlInclude: [
    /^https:\/\/www\.bilibili\.com\/(?:index\.html)?(?:[?#].*)?$/,
    /^https:\/\/www\.bilibili\.com\/video\/(?:BV[\da-z]+|av\d+)/i,
  ],
  options,
  widget: {
    component: () => import('./Widget.vue').then(m => m.default),
  },
  instantStyles: [{ name: componentName, style: () => import('./index.scss') }],
  entry: activate,
  reload: activate,
  unload: deactivate,
})
