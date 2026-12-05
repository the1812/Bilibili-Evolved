import {
  BADGE_CLASS,
  IMG_BASE_H_VAR,
  IMG_BASE_W_VAR,
  IMG_H_SCALED_CLASS,
  IMG_W_SCALED_CLASS,
  INFLATED_IMG_SELECTOR,
  ROLL_DANMAKU_SELECTOR,
} from './types'

const IGNORED_CONTENT_CLASS_PARTS = ['medal', 'guard-icon', 'admin-icon', 'bili-danmaku-x-icon']
const IGNORED_CLASS_PARTS = [BADGE_CLASS, ...IGNORED_CONTENT_CLASS_PARTS]
const RICH_DANMAKU_SELECTOR = [
  'img',
  ...IGNORED_CONTENT_CLASS_PARTS.map(part => `[class*="${part}"]`),
].join(', ')

export const normalizeDanmakuText = (text: string): string => {
  if (!text) {
    return ''
  }
  return text.replace(/\s+/gu, '')
}

// 将表情占位符折算为 2 个视觉字符，避免长 URL 过度拉大入场位移补偿
export const estimateDisplayLength = (rawText: string): number =>
  rawText.replace(/\[emoji:[^\]]+\]/g, '表情').length

const getClassString = (el: Element): string => {
  const cls = el.className || ''
  return typeof cls === 'string' ? cls : (cls as unknown as SVGAnimatedString).baseVal || ''
}

const isPositivePx = (value: string): boolean => {
  const trimmed = value.trim()
  return trimmed.endsWith('px') && parseFloat(trimmed) > 0
}

const recordImageBaseDimension = (
  img: HTMLImageElement,
  prop: 'width' | 'height',
  cssVar: string,
  scaledClass: string,
) => {
  if (img.classList.contains(scaledClass)) {
    return
  }
  const inlineVal = img.style[prop]
  if (isPositivePx(inlineVal)) {
    img.style.setProperty(cssVar, inlineVal.trim())
    img.classList.add(scaledClass)
  }
}

// 记录表情图片原生内联像素基准（零布局回流），配合 --bili-dm-scale 等比放大
export const syncInflatedImages = (el: HTMLElement): void => {
  const imgs = el.querySelectorAll<HTMLImageElement>(INFLATED_IMG_SELECTOR)
  for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i]
    recordImageBaseDimension(img, 'width', IMG_BASE_W_VAR, IMG_W_SCALED_CLASS)
    recordImageBaseDimension(img, 'height', IMG_BASE_H_VAR, IMG_H_SCALED_CLASS)
  }
}

export const isRollDanmakuElement = (el: Node | null | undefined): boolean => {
  if (!el || el.nodeType !== Node.ELEMENT_NODE) {
    return false
  }
  const { classList } = el as HTMLElement
  if (classList.contains('bili-danmaku-x-top') || classList.contains('bili-danmaku-x-bottom')) {
    return false
  }
  return (
    classList.contains('bili-danmaku-x-dm') ||
    classList.contains('bili-dm') ||
    classList.contains('danmaku-item')
  )
}

export const filterNestedDanmaku = (
  elements: NodeListOf<HTMLElement> | HTMLElement[],
): HTMLElement[] =>
  Array.from(elements).filter(el => !el.parentElement?.closest?.(ROLL_DANMAKU_SELECTOR))

// 读取 B 站为自己发出的弹幕写入的内联边框色
export const extractSelfBorderColor = (el: HTMLElement): string | null => {
  const { borderStyle, borderWidth, borderColor } = el.style
  if (!borderStyle || borderStyle === 'none' || borderStyle === 'hidden') {
    return null
  }
  if (!borderWidth || parseFloat(borderWidth) <= 0) {
    return null
  }
  if (!borderColor || borderColor === 'transparent') {
    return null
  }
  return borderColor
}

const formatEmojiToken = (img: HTMLImageElement): string => {
  const alt = img.getAttribute('alt')
  if (alt) {
    return `[emoji:${alt}]`
  }
  const rawSrc = img.getAttribute('src') || 'emoji'
  const cleanSrc = rawSrc.split('?')[0].split('@')[0]
  return `[emoji:${cleanSrc}]`
}

const isIgnoredElement = (el: Element): boolean => {
  const classStr = getClassString(el)
  return IGNORED_CLASS_PARTS.some(part => classStr.includes(part))
}

const collectDanmakuText = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || ''
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return ''
  }
  const el = node as HTMLElement
  if (isIgnoredElement(el)) {
    return ''
  }
  if (el.tagName === 'IMG') {
    return formatEmojiToken(el as HTMLImageElement)
  }
  let text = ''
  for (const child of el.childNodes) {
    text += collectDanmakuText(child)
  }
  return text
}

export const extractDanmakuText = (el: HTMLElement): string => {
  if (!el) {
    return ''
  }
  if (!el.querySelector(RICH_DANMAKU_SELECTOR)) {
    return (el.textContent || '').trim()
  }
  let text = ''
  for (const child of el.childNodes) {
    text += collectDanmakuText(child)
  }
  return text.trim()
}
