import { OptionsOfMetadata, defineOptionsMetadata } from '@/components/define'

export enum FeatureMode {
  Both = '+1 & 收藏',
  PlusOneOnly = '仅 +1',
  FavoriteOnly = '仅收藏',
}

export const liveDanmakuHelperOptions = defineOptionsMetadata({
  enabledFeatures: {
    displayName: '启用功能',
    defaultValue: FeatureMode.Both,
    dropdownEnum: FeatureMode,
  },
  compatibleSend: {
    displayName: '兼容发送',
    defaultValue: false,
  },
  favorites: {
    displayName: '收藏的弹幕',
    hidden: true,
    defaultValue: [] as string[],
  },
})

export type LiveDanmakuHelperOptions = OptionsOfMetadata<typeof liveDanmakuHelperOptions>
