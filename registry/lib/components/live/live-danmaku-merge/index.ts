import { defineComponentMetadata } from '@/components/define'
import type { ComponentEntry } from '@/components/types'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { select } from '@/core/spin-query'
import { useScopedConsole } from '@/core/utils/log'
import { liveUrls } from '@/core/utils/urls'
import { applyScaleCssVars, initMergeManager } from './manager'
import { LiveDanmakuMergeOptions, liveDanmakuMergeOptions } from './options'
import { DANMAKU_CONTAINER_SELECTOR, MergeManagerInstance } from './types'

const name = 'liveDanmakuMerge'
const console = useScopedConsole(name)

const SCALE_CSS_OPTION_KEYS: (keyof LiveDanmakuMergeOptions)[] = [
  'badgeSymbolScaleRatio',
  'badgeNumScaleRatio',
]

let sessionToken = 0
let managerInstance: MergeManagerInstance | null = null

const getOptions = (): LiveDanmakuMergeOptions =>
  getComponentSettings<LiveDanmakuMergeOptions>(name).options

const handleScaleOptionChange = () => {
  if (!managerInstance) {
    return
  }
  applyScaleCssVars(getOptions())
  managerInstance.syncBadges()
}

const start = async () => {
  if (managerInstance) {
    return
  }
  const token = ++sessionToken
  const container = await select<HTMLElement>(DANMAKU_CONTAINER_SELECTOR)
  if (!container || token !== sessionToken) {
    return
  }
  managerInstance = initMergeManager(container, getOptions)
  SCALE_CSS_OPTION_KEYS.forEach(key => {
    addComponentListener(`${name}.${key}`, handleScaleOptionChange)
  })
  console.debug('直播重复弹幕合并膨胀组件已挂载运行')
}

const entry: ComponentEntry<LiveDanmakuMergeOptions> = () => {
  start()
}

const unload = () => {
  sessionToken++
  if (!managerInstance) {
    return
  }
  SCALE_CSS_OPTION_KEYS.forEach(key => {
    removeComponentListener(`${name}.${key}`, handleScaleOptionChange)
  })
  managerInstance.cleanup()
  managerInstance = null
  console.debug('直播重复弹幕合并膨胀组件已完全卸载并清理')
}

const reload = () => {
  unload()
  start()
}

export const component = defineComponentMetadata({
  name,
  displayName: '直播重复弹幕合并膨胀',
  tags: [componentsTags.live],
  author: {
    name: 'ysl',
    link: 'https://github.com/ysl-ovo',
  },
  entry,
  reload,
  unload,
  options: liveDanmakuMergeOptions,
  urlInclude: liveUrls,
  instantStyles: [
    {
      name,
      style: () => import('./style.scss'),
    },
  ],
})
