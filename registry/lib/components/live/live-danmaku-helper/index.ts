import { defineComponentMetadata } from '@/components/define'
import { getComponentSettings } from '@/core/settings'
import { getUID } from '@/core/utils'
import { liveUrls } from '@/core/utils/urls'
import { select } from '@/core/spin-query'
import { Toast } from '@/core/toast'
import { useScopedConsole } from '@/core/utils/log'
import { LiveDanmakuHelperOptions, liveDanmakuHelperOptions } from './options'
import {
  clearEmoticonPermissionCache,
  getCachedEmoticonPermission,
  getCachedEmoticonPermissionByUrl,
  loadRoomEmoticonPermissions,
  sendDanmaku,
  sendEmoticonDanmaku,
} from './sender'

const name = 'liveDanmakuHelper'
const console = useScopedConsole(name)

const playerLayerClass = 'live-danmaku-helper-layer'

const danmakuTrackSelector = '.danmaku-item-container'

const addFavoriteLocal = (text: string) => {
  const { options } = getComponentSettings<LiveDanmakuHelperOptions>(name)
  if (!options.favorites.includes(text)) {
    options.favorites = [...options.favorites, text]
    Toast.success('已收藏弹幕', '直播弹幕助手', 1000)
  }
}

const addFavorite = (text: string) => {
  addFavoriteLocal(text)
}

const plusOne = (text: string) => {
  const { options } = getComponentSettings<LiveDanmakuHelperOptions>(name)
  return sendDanmaku(text, options.compatibleSend)
}

const createActionBar = (onPlusOne: () => void, onFavorite?: () => void) => {
  const actionBar = document.createElement('div')
  actionBar.setAttribute('class', 'danmaku-action-bar')

  const plusOneBtn = document.createElement('button')
  plusOneBtn.setAttribute('class', 'danmaku-action-btn plus-one')
  plusOneBtn.setAttribute('title', '+1 发送')
  plusOneBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16">
      <path fill="currentColor" d="M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z" />
    </svg>
  `
  plusOneBtn.addEventListener('click', e => {
    e.stopPropagation()
    e.preventDefault()
    onPlusOne()
  })

  actionBar.appendChild(plusOneBtn)

  if (onFavorite) {
    const favoriteBtn = document.createElement('button')
    favoriteBtn.setAttribute('class', 'danmaku-action-btn favorite')
    favoriteBtn.setAttribute('title', '收藏')
    favoriteBtn.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16">
        <path fill="currentColor" d="M12,17.27L18.18,21L16.54,13.97L22,9.24L14.81,8.62L12,2L9.19,8.62L2,9.24L7.45,13.97L5.82,21L12,17.27Z" />
      </svg>
    `
    favoriteBtn.addEventListener('click', e => {
      e.stopPropagation()
      e.preventDefault()
      onFavorite()
    })
    actionBar.appendChild(favoriteBtn)
  }

  return actionBar
}

type DanmakuActionTarget =
  | {
      kind: 'text'
      text: string
    }
  | {
      kind: 'emoticon'
      emoticonUnique: string
      label: string
    }

const sidebarDanmakuSelector = '#chat-items .chat-item.danmaku-item'

const parseSidebarDanmakuItem = (chatItem: HTMLElement): DanmakuActionTarget | null => {
  const isEmoticon = chatItem.classList.contains('chat-emoticon') || chatItem.dataset.type === '1'
  if (isEmoticon) {
    const emoticonUnique = chatItem.dataset.fileId?.trim()
    if (!emoticonUnique) {
      return null
    }
    const label =
      String((chatItem as any).danmaku || chatItem.dataset.danmaku || '').trim() || emoticonUnique
    return {
      kind: 'emoticon',
      emoticonUnique,
      label,
    }
  }

  const dataText = (chatItem as any).danmaku || chatItem.dataset.danmaku
  if (dataText) {
    const trimmed = String(dataText).trim()
    if (trimmed) {
      return {
        kind: 'text',
        text: trimmed,
      }
    }
  }

  const content = chatItem
    .querySelector('.danmaku-item-right, .danmaku-content, .chat-item-content')
    ?.textContent?.trim()
  if (content) {
    return {
      kind: 'text',
      text: content,
    }
  }

  return null
}

let sidebarCleanup: (() => void) | null = null
const setupSidebarActions = () => {
  const chatHistoryPanel = document.querySelector('.chat-history-panel')
  if (!chatHistoryPanel) {
    return
  }

  let currentActionBar: HTMLElement | null = null
  let currentChatItem: HTMLElement | null = null

  const removeActionBar = () => {
    currentActionBar?.remove()
    currentActionBar = null
    currentChatItem = null
  }

  const handleMouseEnter = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null
    const chatItem = target?.closest<HTMLElement>(sidebarDanmakuSelector) ?? null
    if (!chatItem || chatItem === currentChatItem) {
      return
    }

    const parsed = parseSidebarDanmakuItem(chatItem)
    if (!parsed) {
      return
    }

    if (parsed.kind === 'emoticon') {
      const permission = getCachedEmoticonPermission(parsed.emoticonUnique)
      if (!permission || permission.perm !== 1) {
        return
      }
    }

    removeActionBar()
    currentChatItem = chatItem
    currentActionBar =
      parsed.kind === 'emoticon'
        ? createActionBar(() => sendEmoticonDanmaku(parsed.emoticonUnique, parsed.label))
        : createActionBar(
            () => plusOne(parsed.text),
            () => addFavorite(parsed.text),
          )
    chatItem.appendChild(currentActionBar)
  }

  const handleMouseLeave = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null
    const chatItem = target?.closest<HTMLElement>(sidebarDanmakuSelector) ?? null
    if (chatItem === currentChatItem && currentActionBar) {
      const relatedTarget = e.relatedTarget as HTMLElement | null
      if (
        !relatedTarget ||
        (!currentActionBar.contains(relatedTarget) && !chatItem.contains(relatedTarget))
      ) {
        removeActionBar()
      }
    }
  }

  chatHistoryPanel.addEventListener('mouseover', handleMouseEnter, true)
  chatHistoryPanel.addEventListener('mouseout', handleMouseLeave, true)

  sidebarCleanup = () => {
    chatHistoryPanel.removeEventListener('mouseover', handleMouseEnter, true)
    chatHistoryPanel.removeEventListener('mouseout', handleMouseLeave, true)
    removeActionBar()
  }
}

const freezeDanmaku = (el: HTMLElement) => {
  el.style.setProperty('animation-play-state', 'paused')
  el.style.setProperty('-webkit-animation-play-state', 'paused')
  el.style.setProperty('transition', 'none')
  el.style.zIndex = '99999'
}

const unfreezeDanmaku = (el: HTMLElement) => {
  el.style.removeProperty('animation-play-state')
  el.style.removeProperty('-webkit-animation-play-state')
  el.style.removeProperty('transition')
  el.style.zIndex = ''
}

let playerCleanup: (() => void) | null = null
const setupPlayerActions = () => {
  const danmakuContainer = document.querySelector<HTMLElement>(danmakuTrackSelector)
  if (!danmakuContainer) {
    if (document.querySelector('.live-player-ctnr canvas')) {
      Toast.info(
        '检测到当前直播间使用 Canvas/WebGL 弹幕渲染，「播放器弹幕悬停」仅支持 HTML/DOM 渲染模式。请在播放器设置中将弹幕渲染方式切换为 DOM 后刷新。',
        '直播弹幕助手',
        8000,
      )
    } else {
      console.warn('未找到 DOM 弹幕层，播放器弹幕悬停未启用')
    }
    return
  }

  let currentActionBar: HTMLElement | null = null
  let frozenDanmaku: HTMLElement | null = null

  const positionActionBar = (bar: HTMLElement, anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect()
    const barWidth = bar.offsetWidth || 60
    const barHeight = bar.offsetHeight || 28
    let left = rect.right - 4
    if (left + barWidth > window.innerWidth - 4) {
      left = Math.max(4, rect.left - barWidth + 4)
    }
    const top = Math.min(
      Math.max(rect.top + rect.height / 2, barHeight / 2 + 4),
      window.innerHeight - barHeight / 2 - 4,
    )
    bar.style.setProperty('top', `${top}px`, 'important')
    bar.style.setProperty('left', `${left}px`, 'important')
  }

  const restore = () => {
    if (frozenDanmaku) {
      unfreezeDanmaku(frozenDanmaku)
      frozenDanmaku = null
    }
    currentActionBar?.remove()
    currentActionBar = null
  }

  const getDanmakuItemFromTarget = (target: HTMLElement): HTMLElement | null => {
    if (!target || target === danmakuContainer) {
      return null
    }
    let cur: HTMLElement | null = target
    while (cur && cur.parentElement !== danmakuContainer) {
      cur = cur.parentElement as HTMLElement | null
    }
    if (!cur || cur === danmakuContainer || cur.classList.contains('bili-danmaku-x-dm-rotate')) {
      return null
    }
    return cur
  }

  const keepZoneMargin = 16
  const isInsideKeepZone = (x: number, y: number) => {
    if (!frozenDanmaku) {
      return false
    }
    const rect = frozenDanmaku.getBoundingClientRect()
    let { left, top, right, bottom } = rect
    if (currentActionBar) {
      const barRect = currentActionBar.getBoundingClientRect()
      left = Math.min(left, barRect.left)
      top = Math.min(top, barRect.top)
      right = Math.max(right, barRect.right)
      bottom = Math.max(bottom, barRect.bottom)
    }
    return (
      x >= left - keepZoneMargin &&
      x <= right + keepZoneMargin &&
      y >= top - keepZoneMargin &&
      y <= bottom + keepZoneMargin
    )
  }

  const parsePlayerDanmakuItem = (danmakuItem: HTMLElement): DanmakuActionTarget | null => {
    const text = danmakuItem.textContent?.trim()
    if (text) {
      return {
        kind: 'text',
        text,
      }
    }

    const emoticonImg = danmakuItem.querySelector<HTMLImageElement>('img:not(.bili-danmaku-x-icon)')
    const imageUrl = emoticonImg?.currentSrc || emoticonImg?.src
    if (!imageUrl) {
      return null
    }
    const permission = getCachedEmoticonPermissionByUrl(imageUrl)
    if (!permission || permission.perm !== 1) {
      return null
    }
    return {
      kind: 'emoticon',
      emoticonUnique: permission.unique,
      label: permission.emoji || permission.unique,
    }
  }

  const freezeAndShow = (danmakuItem: HTMLElement) => {
    const parsed = parsePlayerDanmakuItem(danmakuItem)
    if (!parsed) {
      return
    }

    restore()
    freezeDanmaku(danmakuItem)
    frozenDanmaku = danmakuItem

    currentActionBar =
      parsed.kind === 'emoticon'
        ? createActionBar(() => sendEmoticonDanmaku(parsed.emoticonUnique, parsed.label))
        : createActionBar(
            () => plusOne(parsed.text),
            () => addFavorite(parsed.text),
          )
    currentActionBar.classList.add('player-action-bar')

    const fullscreenElement = (document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement ||
      (document as any).msFullscreenElement) as HTMLElement | null

    const targetElement =
      fullscreenElement && fullscreenElement !== document.documentElement
        ? fullscreenElement
        : document.body

    targetElement.appendChild(currentActionBar)
    positionActionBar(currentActionBar, danmakuItem)
  }

  const handleMouseEnter = (e: MouseEvent) => {
    const target = e.target as HTMLElement
    if (!target || target.closest('.danmaku-action-bar')) {
      return
    }

    const danmakuItem = getDanmakuItemFromTarget(target)
    if (!danmakuItem || danmakuItem === frozenDanmaku) {
      return
    }

    if (frozenDanmaku && isInsideKeepZone(e.clientX, e.clientY)) {
      return
    }

    freezeAndShow(danmakuItem)
  }

  const handleDocPointerMove = (e: PointerEvent) => {
    if (!frozenDanmaku) {
      return
    }
    if (isInsideKeepZone(e.clientX, e.clientY)) {
      return
    }
    restore()
    const hovered = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null
    const next =
      hovered && !hovered.closest('.danmaku-action-bar') ? getDanmakuItemFromTarget(hovered) : null
    if (next) {
      freezeAndShow(next)
    }
  }

  danmakuContainer.classList.add(playerLayerClass)

  danmakuContainer.addEventListener('mouseover', handleMouseEnter, true)
  document.addEventListener('pointermove', handleDocPointerMove, { passive: true })

  playerCleanup = () => {
    danmakuContainer.classList.remove(playerLayerClass)
    danmakuContainer.removeEventListener('mouseover', handleMouseEnter, true)
    document.removeEventListener('pointermove', handleDocPointerMove)
    restore()
  }
}

let entryToken = 0
const entry = async () => {
  if (!getUID()) {
    return
  }
  const token = ++entryToken

  await select('.chat-history-panel')
  if (token !== entryToken) {
    return
  }
  loadRoomEmoticonPermissions()
  setupSidebarActions()

  await select(danmakuTrackSelector)
  if (token !== entryToken) {
    return
  }
  setupPlayerActions()
}

const unload = () => {
  entryToken++
  sidebarCleanup?.()
  sidebarCleanup = null
  playerCleanup?.()
  playerCleanup = null
  clearEmoticonPermissionCache()
}

const reload = async () => {
  await entry()
}

export const component = defineComponentMetadata({
  name,
  displayName: '直播弹幕助手 (+1 & 收藏)',
  tags: [componentsTags.live],
  author: {
    name: 'oooolcepsed',
    link: 'https://github.com/cccccccccooool',
  },
  entry,
  reload,
  unload,
  widget: {
    component: () => import('./FavoritePanel.vue').then(m => m.default),
    condition: () => Boolean(getUID()),
  },
  options: liveDanmakuHelperOptions,
  urlInclude: liveUrls,
  instantStyles: [
    {
      name,
      style: () => import('./style.scss'),
    },
  ],
})
