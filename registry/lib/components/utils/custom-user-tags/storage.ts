import { getComponentSettings } from '@/core/settings'
import {
  componentName,
  CustomUserTagColors,
  CustomUserTagItem,
  CustomUserTagsOptions,
} from './options'

export const defaultTagBgColor = '#fb7299'
export const defaultTagFgColor = '#ffffff'

/** 解析用户输入的标签文本, 支持中英文逗号分隔 */
export const parseTagString = (text: string) =>
  lodash.uniq(
    text
      .split(/[,，]/)
      .map(tag => tag.trim())
      .filter(tag => tag !== ''),
  )

/** 解析标签文本的颜色: 相同文本的标签在所有用户间共用颜色, 未注册的文本使用默认颜色 */
const resolveTagColors = (text: string): CustomUserTagColors => {
  const { options } = getComponentSettings<CustomUserTagsOptions>(componentName)
  const { tagColors } = options
  if (tagColors && Object.hasOwn(tagColors, text)) {
    return { ...tagColors[text] }
  }
  return { bgColor: defaultTagBgColor, fgColor: defaultTagFgColor }
}

/** 读取用户的标签, 颜色按标签文本全局统一 */
export const getCustomUserTags = (mid: string): CustomUserTagItem[] => {
  const { options } = getComponentSettings<CustomUserTagsOptions>(componentName)
  return (options.tags[mid] ?? []).map(item => ({
    text: item.text,
    ...resolveTagColors(item.text),
  }))
}

export const createTagItem = (text: string): CustomUserTagItem => ({
  text,
  ...resolveTagColors(text),
})

/**
 * 保存用户的标签, 空数组表示清除; 同时把颜色写入全局注册表,
 * 使相同文本的标签在所有用户间颜色一致; 返回按文本去重后的标签
 */
export const saveCustomUserTags = (mid: string, tags: CustomUserTagItem[]): CustomUserTagItem[] => {
  const { options } = getComponentSettings<CustomUserTagsOptions>(componentName)
  const texts = new Set<string>()
  const normalized = tags.filter(tag => {
    if (tag.text.trim() === '' || texts.has(tag.text)) {
      return false
    }
    texts.add(tag.text)
    return true
  })
  if (normalized.length === 0) {
    delete options.tags[mid]
  } else {
    options.tags[mid] = normalized
  }
  const registry = options.tagColors ?? (options.tagColors = {})
  normalized.forEach(tag => {
    registry[tag.text] = { bgColor: tag.bgColor, fgColor: tag.fgColor }
  })
  return normalized
}
