import { defineOptionsMetadata, OptionsOfMetadata } from '@/components/define'

export const componentName = 'customUserTags'

export interface CustomUserTagColors {
  bgColor: string
  fgColor: string
}

export interface CustomUserTagItem extends CustomUserTagColors {
  text: string
}

export const customUserTagsOptions = defineOptionsMetadata({
  tags: {
    defaultValue: {} as Record<string, CustomUserTagItem[]>,
    hidden: true,
  },
  // 颜色的全局注册表, 相同文本的标签在所有用户间共用颜色
  tagColors: {
    defaultValue: {} as Record<string, CustomUserTagColors>,
    hidden: true,
  },
})

export type CustomUserTagsOptions = OptionsOfMetadata<typeof customUserTagsOptions>
