import { defineOptionsMetadata, OptionsOfMetadata } from '@/components/define'

export const dafeiyuQuietOptions = defineOptionsMetadata({
  threshold: {
    defaultValue: 60,
    displayName: '判定阈值（分数达到此值时隐藏）',
    slider: {
      min: 30,
      max: 99,
      step: 1,
    },
  },
  avatarCheck: {
    defaultValue: true,
    displayName: '分析头像的鲸鱼蓝占比',
  },
  debug: {
    defaultValue: false,
    displayName: '控制台调试日志',
  },
})

export type DafeiyuQuietOptions = OptionsOfMetadata<typeof dafeiyuQuietOptions>
