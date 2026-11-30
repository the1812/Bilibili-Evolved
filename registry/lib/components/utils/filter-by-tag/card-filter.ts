import { childListSubtree } from '@/core/observer'
import { Toast } from '@/core/toast'
import { dq, dqa } from '@/core/utils'
import { getCardType, getUpName, hasWhitelistedText, isWhitelisted } from './card-type'
import { matchTag } from './matcher'
import { getTags } from './tag-cache'

const HIDDEN_CLASS = 'be-filter-by-tag-hidden'
const SCAN_DEBOUNCE = 250

const CARD_SELECTOR = [
  '.bili-video-card',
  '.bili-cover-card',
  '.video-list-item',
  '.video-page-card-small',
  '.recommend-video-card',
  '.bili-live-card',
  '.floor-single-card',
  '[class^="RecommendItem_wrap"]',
  '[class^="recommend-list"] .video-page-card',
].join(', ')

const GRID_CONTAINER_SELECTOR = [
  '.container',
  '.bili-grid',
  '.bili-layout',
  '.bili-feed',
  '.feed2',
  '.feed-container',
  '.recommend-list',
  '.video-list',
  '.search-page',
  '.bili-dyn-list',
  '#reco_list',
].join(', ')

const FEED_ITEM_CLASSES = [
  'feed-card',
  'bili-feed-card',
  'video-list-item',
  'bili-live-card',
  'floor-single-card',
  'bili-video-card',
  'bili-cover-card',
  'video-page-card-small',
  'recommend-video-card',
]

const LINK_SELECTOR = [
  '.bili-video-card__info--tit a',
  '.bili-video-card__title a',
  '.pic a',
  '.pic-box a',
  '.info a',
  'a[href*="/video/BV"]',
].join(', ')

const BVID_REGEXP = /\/video\/(BV[0-9A-Za-z]{10})/

export interface FilterRules {
  blockedTags: string[]
  blockedTypes: string[]
  whitelist: string[]
}

const getBvid = (element: HTMLElement) => {
  const link = dq(element, LINK_SELECTOR) as HTMLAnchorElement | null
  if (link === null) {
    return null
  }
  const matched = link.href.match(BVID_REGEXP)
  return matched === null ? null : matched[1]
}

const hasCard = (element: Element) =>
  element.matches(CARD_SELECTOR) || dq(element, CARD_SELECTOR) !== null

const countCards = (element: HTMLElement) => dqa(element, CARD_SELECTOR).length

const hasCardSibling = (element: HTMLElement) => {
  const parent = element.parentElement
  if (parent === null) {
    return false
  }
  return Array.from(parent.children).some(sibling => sibling !== element && hasCard(sibling))
}

/** 往上找到网格容器的直接子元素作为隐藏目标, 避免只隐藏内层卡片留下空白格子 */
const resolveTarget = (card: HTMLElement) => {
  let target = card
  let node: HTMLElement | null = card.parentElement
  for (let depth = 0; node !== null && depth < 3; depth += 1) {
    if (node === document.body || node === document.documentElement) {
      break
    }
    if (node.matches(GRID_CONTAINER_SELECTOR)) {
      break
    }
    const current: HTMLElement = node
    const isKnownItem = FEED_ITEM_CLASSES.some(name => current.classList.contains(name))
    if (!isKnownItem && (countCards(current) > 1 || !hasCardSibling(current))) {
      break
    }
    target = current
    node = current.parentElement
  }
  return target
}

interface ScanState {
  signature: string
  hidden: boolean
}

export class TagFilterController {
  private observer: MutationObserver | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private epoch = 0
  private scanned = new WeakMap<HTMLElement, ScanState>()
  private targets = new WeakMap<HTMLElement, HTMLElement>()

  constructor(private readonly getRules: () => FilterRules) {}

  private getRulesSignature() {
    const rules = this.getRules()
    return JSON.stringify([rules.blockedTags, rules.blockedTypes, rules.whitelist])
  }

  start() {
    if (this.running) {
      return
    }
    this.running = true
    this.epoch += 1
    this.resetState()
    const [observer] = childListSubtree(document.body, records => {
      if (records.length === 0) {
        this.scan()
      } else {
        this.scheduleScan()
      }
    })
    this.observer = observer
    this.warnIfEmpty()
  }

  stop() {
    this.running = false
    this.epoch += 1
    this.observer?.disconnect()
    this.observer = null
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.restoreAll()
    this.resetState()
  }

  refresh() {
    if (!this.running) {
      return
    }
    this.epoch += 1
    this.resetState()
    this.scan()
  }

  private resetState() {
    this.scanned = new WeakMap<HTMLElement, ScanState>()
    this.targets = new WeakMap<HTMLElement, HTMLElement>()
  }

  private warnIfEmpty() {
    const rules = this.getRules()
    if (rules.blockedTags.length === 0 && rules.blockedTypes.length === 0) {
      Toast.info('还没有配置任何屏蔽规则, 前往 设置 → 按标签屏蔽视频 里配置', '按标签屏蔽视频')
    }
  }

  private scheduleScan() {
    if (this.timer !== null) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      this.scan()
    }, SCAN_DEBOUNCE)
  }

  private scan() {
    if (!this.running) {
      return
    }
    const rules = this.getRules()
    if (rules.blockedTags.length === 0 && rules.blockedTypes.length === 0) {
      this.restoreAll()
      return
    }
    const signature = this.getRulesSignature()
    const { epoch } = this
    const seen = new Set<HTMLElement>()
    ;(dqa(CARD_SELECTOR) as HTMLElement[]).forEach(card => {
      if (!card.isConnected) {
        return
      }
      const target = this.resolveTarget(card)
      if (seen.has(target)) {
        return
      }
      seen.add(target)
      this.processCard(target, epoch, signature, rules)
    })
  }

  private resolveTarget(card: HTMLElement) {
    const cached = this.targets.get(card)
    if (cached !== undefined && cached.isConnected) {
      return cached
    }
    const target = resolveTarget(card)
    this.targets.set(card, target)
    return target
  }

  private needsProcess(target: HTMLElement, signature: string) {
    const state = this.scanned.get(target)
    if (state === undefined || state.signature !== signature) {
      return true
    }
    if (!state.hidden) {
      return false
    }
    return !target.classList.contains(HIDDEN_CLASS)
  }

  private async processCard(
    target: HTMLElement,
    epoch: number,
    signature: string,
    rules: FilterRules,
  ) {
    if (!this.needsProcess(target, signature)) {
      return
    }
    const type = getCardType(target)
    if (type === 'live') {
      const whitelisted =
        isWhitelisted(getUpName(target), rules.whitelist) ||
        hasWhitelistedText(target, rules.whitelist)
      if (whitelisted || !rules.blockedTypes.includes('live')) {
        this.show(target, signature)
      } else {
        this.hide(target, signature)
      }
      return
    }

    if (type !== null && rules.blockedTypes.includes(type)) {
      this.hide(target, signature)
      return
    }

    if (rules.blockedTags.length === 0) {
      this.show(target, signature)
      return
    }
    const bvid = getBvid(target)
    if (bvid === null) {
      this.show(target, signature)
      return
    }
    const tags = await getTags(bvid)
    if (!this.running || epoch !== this.epoch) {
      return
    }
    if (tags === null) {
      this.show(target, signature)
      return
    }
    const result = matchTag(tags, rules.blockedTags)
    if (result.matched) {
      this.hide(target, signature)
    } else {
      this.show(target, signature)
    }
  }

  private hide(target: HTMLElement, signature: string) {
    target.classList.add(HIDDEN_CLASS)
    this.scanned.set(target, { signature, hidden: true })
  }

  private show(target: HTMLElement, signature: string) {
    target.classList.remove(HIDDEN_CLASS)
    this.scanned.set(target, { signature, hidden: false })
  }

  private restoreAll() {
    ;(dqa(`.${HIDDEN_CLASS}`) as HTMLElement[]).forEach(target => {
      target.classList.remove(HIDDEN_CLASS)
    })
  }
}
