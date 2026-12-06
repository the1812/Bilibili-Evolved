import { dq, dqa } from '@/core/utils'

const BADGE_TYPE_MAP: Record<string, string> = {
  直播: 'live',
  课堂: 'cheese',
  番剧: 'bangumi',
  国创: 'bangumi',
  电影: 'cinema',
  电视剧: 'cinema',
  影视: 'cinema',
  综艺: 'variety',
  纪录片: 'documentary',
  漫画: 'manga',
  专栏: 'column',
  赛事: 'activity',
  活动: 'activity',
}

const BADGE_SELECTOR = [
  '.badge',
  '.bili-cover-card__badge',
  '.bili-video-card__info--icon-text',
].join(', ')

const AD_SELECTOR = [
  '.bili-video-card__info--ad',
  '.bili-video-card__info--creative-ad',
  '.ad-feedback-entry',
].join(', ')

const getHrefs = (card: HTMLElement) =>
  (dqa(card, 'a[href]') as HTMLAnchorElement[]).map(link => link.href)

export const getCardType = (card: HTMLElement): string | null => {
  if (card.classList.contains('bili-live-card')) {
    return 'live'
  }
  const hrefs = getHrefs(card)
  const hasHref = (pattern: string) => hrefs.some(href => href.includes(pattern))
  if (hasHref('live.bilibili.com') || hasHref('live_from=')) {
    return 'live'
  }

  if (dq(card, AD_SELECTOR) !== null) {
    return 'ad'
  }

  const badge = dq(card, BADGE_SELECTOR)
  if (badge !== null) {
    const text = (badge.textContent ?? '').trim()
    const type = BADGE_TYPE_MAP[text]
    if (type !== undefined) {
      return type
    }
  }

  if (dq(card, '.pugv-tag') !== null || hasHref('/cheese/')) {
    return 'cheese'
  }
  if (hasHref('manga.bilibili.com')) {
    return 'manga'
  }
  if (hasHref('/bangumi/play/')) {
    return 'bangumi'
  }
  if (hasHref('/read/cv')) {
    return 'column'
  }
  if (hasHref('/festival/')) {
    return 'activity'
  }
  return null
}

const UP_NAME_SELECTORS = [
  '.bili-video-card__info--author',
  '.bili-live-card__info--uname',
  '.bili-cover-card__info--author',
  '[class*="uname"]',
  '[class*="up-name"]',
  '[class*="upname"]',
  '[class*="info-container"] a[href*="space.bilibili.com"]',
  'a[href*="space.bilibili.com"]',
]

export const getUpName = (card: HTMLElement): string => {
  for (const selector of UP_NAME_SELECTORS) {
    const element = dq(card, selector)
    const text = (element?.textContent ?? '').trim()
    if (text.length > 0) {
      return text
    }
  }
  return ''
}

const normalize = (text: string) => text.trim().toLowerCase()

export const isWhitelisted = (upName: string, whitelist: string[]): boolean => {
  const name = normalize(upName)
  if (name.length === 0) {
    return false
  }
  return whitelist.some(entry => {
    const target = normalize(entry)
    if (target.length === 0) {
      return false
    }
    if (name === target) {
      return true
    }
    return target.length >= 2 && name.includes(target)
  })
}

export const hasWhitelistedText = (card: HTMLElement, whitelist: string[]): boolean => {
  const text = normalize(card.textContent ?? '')
  if (text.length === 0) {
    return false
  }
  return whitelist.some(entry => {
    const target = normalize(entry)
    return target.length >= 2 && text.includes(target)
  })
}
