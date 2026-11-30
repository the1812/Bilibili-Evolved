import { defineComponentMetadata } from '@/components/define'
import { wrapSwitchOptions } from '@/components/switch-options'
import { addComponentListener, removeComponentListener } from '@/core/settings'
import { select } from '@/core/spin-query'
import { videoUrls } from '@/core/utils/urls'
import { TagFilterController } from './card-filter'
import {
  BLOCK_CATEGORIES,
  CATEGORY_IDS,
  COMPONENT_NAME,
  getBlockedTags,
  getBlockedTypes,
  getWhitelist,
  options,
} from './common'

let controller: TagFilterController | null = null
let active = false

const optionNames = ['blockedTags', 'whitelist', ...CATEGORY_IDS.map(id => `switch-${id}`)]

const getRules = () => ({
  blockedTags: getBlockedTags(),
  blockedTypes: getBlockedTypes(),
  whitelist: getWhitelist(),
})

const onRulesChanged = () => {
  controller?.refresh()
}

const startFilter = async () => {
  active = true
  if (controller !== null) {
    return
  }
  await select(() => document.body ?? null)
  if (!active || controller !== null) {
    return
  }
  controller = new TagFilterController(getRules)
  controller.start()
  optionNames.forEach(name => {
    addComponentListener(`${COMPONENT_NAME}.${name}`, onRulesChanged)
  })
}

const stopFilter = () => {
  active = false
  optionNames.forEach(name => {
    removeComponentListener(`${COMPONENT_NAME}.${name}`, onRulesChanged)
  })
  controller?.stop()
  controller = null
}

export const component = wrapSwitchOptions({
  name: 'blockTypeOptions',
  dimAt: false,
  switchProps: {
    checkedIcon: 'mdi-checkbox-marked-circle',
    notCheckedIcon: 'mdi-checkbox-blank-circle-outline',
  },
  switches: BLOCK_CATEGORIES,
})(
  defineComponentMetadata({
    name: COMPONENT_NAME,
    displayName: '按标签屏蔽视频',
    tags: [componentsTags.utils],
    author: {
      name: 'caxwell',
      link: 'https://github.com/caxwell',
    },
    options,
    instantStyles: [
      {
        name: COMPONENT_NAME,
        style: () => import('./filter-by-tag.scss'),
      },
    ],
    extraOptions: () => import('./Settings.vue').then(m => m.default),
    entry: () => startFilter(),
    reload: () => startFilter(),
    unload: () => {
      stopFilter()
    },
    urlInclude: [
      /^https:\/\/www\.bilibili\.com\/(index\.html)?(#.*)?$/,
      /^https:\/\/search\.bilibili\.com\//,
      ...videoUrls,
    ],
  }),
)
