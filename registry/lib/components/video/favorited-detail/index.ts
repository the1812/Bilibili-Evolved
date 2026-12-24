import { defineComponentMetadata } from '@/components/define'
import { getComponentSettings } from '@/core/settings'
import { addStyle, removeStyle } from '@/core/style'
import { useScopedConsole } from '@/core/utils/log'
import { mediaListUrls, videoUrls } from '@/core/utils/urls'
import { run } from './entry'
import style from './favorited-detail.scss'
import { Options, options } from './options'

const componentName = 'favoritedDetail'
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

let scopedConsole: ReturnType<typeof useScopedConsole>

export function getConsole() {
  return scopedConsole ?? (scopedConsole = useScopedConsole(displayName))
}

export function getOptions() {
  return getComponentSettings<Options>(componentName).options
}

export const component = defineComponentMetadata({
  name: componentName,
  displayName,
  author,
  tags: [componentsTags.video],
  entry: async () => {
    addStyle(style, componentName)
    await run()
  },
  reload: () => {
    addStyle(style, componentName)
  },
  unload: () => {
    removeStyle(componentName)
  },
  options,
  urlInclude: [videoUrls, mediaListUrls].flat(),
})
