import { defineOptionsMetadata, OptionsOfMetadata } from '@/components/define'
import { SwitchItemNames } from '@/components/switch-options'
import { getComponentSettings } from '@/core/settings'

export const COMPONENT_NAME = 'filterByTag'

export const BLOCK_CATEGORIES = {
  live: { displayName: '直播', defaultValue: false },
  cheese: { displayName: '课堂', defaultValue: false },
  bangumi: { displayName: '番剧', defaultValue: false },
  cinema: { displayName: '影视', defaultValue: false },
  variety: { displayName: '综艺', defaultValue: false },
  documentary: { displayName: '纪录片', defaultValue: false },
  manga: { displayName: '漫画', defaultValue: false },
  column: { displayName: '专栏', defaultValue: false },
  activity: { displayName: '活动/赛事', defaultValue: false },
  ad: { displayName: '广告', defaultValue: false },
}

export type BlockCategoryId = keyof typeof BLOCK_CATEGORIES

export const CATEGORY_IDS = Object.keys(BLOCK_CATEGORIES) as BlockCategoryId[]

export const options = defineOptionsMetadata({
  blockedTags: {
    displayName: '屏蔽的标签',
    defaultValue: [] as string[],
    hidden: true,
  },
  whitelist: {
    displayName: 'UP 主白名单',
    defaultValue: [] as string[],
    hidden: true,
  },
})

export type FilterByTagOptions = OptionsOfMetadata<typeof options> &
  Record<SwitchItemNames<BlockCategoryId>, boolean>

export const getFilterOptions = () =>
  getComponentSettings<FilterByTagOptions>(COMPONENT_NAME).options

const toStringArray = (value: unknown) =>
  Array.isArray(value) ? value.filter((it): it is string => typeof it === 'string') : []

export const getBlockedTags = () => toStringArray(getFilterOptions().blockedTags)

export const getBlockedTypes = (): BlockCategoryId[] => {
  const current = getFilterOptions()
  return CATEGORY_IDS.filter(id => Boolean(current[`switch-${id}`]))
}

export const getWhitelist = () => toStringArray(getFilterOptions().whitelist)
