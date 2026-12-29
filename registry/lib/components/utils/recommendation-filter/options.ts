import { defineOptionsMetadata } from '@/components/define'
import { getNumberValidator } from '@/core/utils'
import { FilterOptions } from './rules'

export const componentName = 'recommendationFilter'

export const options = defineOptionsMetadata<FilterOptions & Record<string, unknown>>({
  keywordGroups: { defaultValue: [], hidden: true },
  followedExempt: {
    defaultValue: true,
    displayName: '已关注豁免',
    description: '仅首页生效，已关注 UP 主的推荐不会被过滤',
  },
  durationEnabled: {
    defaultValue: false,
    displayName: '按时长过滤',
    description: '过滤时长低于下方阈值的视频',
  },
  minimumMinutes: {
    defaultValue: 0,
    displayName: '时长下限（分钟）',
    validator: getNumberValidator(0, 600),
  },
  minimumSeconds: {
    defaultValue: 0,
    displayName: '时长下限（秒）',
    validator: getNumberValidator(0, 59),
  },
  viewsEnabled: {
    defaultValue: false,
    displayName: '按播放量过滤',
    description: '过滤播放量低于下方阈值的视频',
  },
  minimumViews: {
    defaultValue: 0,
    displayName: '播放量下限',
    validator: getNumberValidator(0),
  },
  ageEnabled: {
    defaultValue: false,
    displayName: '按发布时间过滤',
    description: '仅首页生效，过滤发布超过下方天数的视频',
  },
  maximumAgeDays: {
    defaultValue: 30,
    displayName: '最大发布天数',
    validator: getNumberValidator(1),
  },
})
