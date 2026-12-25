import { defineComponentMetadata } from '@/components/define'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import {
  CommentArea,
  CommentItem,
  CommentReplyItem,
  forEachCommentItem,
  commentAreaManager,
} from '@/components/utils/comment-apis'
import { mountVueComponent } from '@/core/utils'
import { videoAndBangumiUrls } from '@/core/utils/urls'
import { CommentSortMode, SortCommentsOptions, sortCommentsOptions } from './options'

// ============ 辅助函数 ============

const getUserLevel = (item: CommentReplyItem): number => {
  const props = item.frameworkSpecificProps
  if (!props) {
    return 0
  }
  if (props.member?.level_info?.current_level !== undefined) {
    return props.member.level_info.current_level
  }
  return 0
}

const getTime = (item: CommentReplyItem): number => item.time ?? 0

type CompareFn = (a: CommentItem, b: CommentItem) => number

const compareFns: Record<CommentSortMode, CompareFn> = {
  [CommentSortMode.Default]: (a, b) => {
    const idA = parseInt(a.id)
    const idB = parseInt(b.id)
    if (!Number.isNaN(idA) && !Number.isNaN(idB)) {
      return idA - idB
    }
    return 0
  },
  [CommentSortMode.LikesDescending]: (a, b) => b.likes - a.likes || parseInt(a.id) - parseInt(b.id),
  [CommentSortMode.LikesAscending]: (a, b) => a.likes - b.likes || parseInt(a.id) - parseInt(b.id),
  [CommentSortMode.TimeDescending]: (a, b) =>
    getTime(b) - getTime(a) || parseInt(a.id) - parseInt(b.id),
  [CommentSortMode.TimeAscending]: (a, b) =>
    getTime(a) - getTime(b) || parseInt(a.id) - parseInt(b.id),
  [CommentSortMode.LevelDescending]: (a, b) =>
    getUserLevel(b) - getUserLevel(a) || parseInt(a.id) - parseInt(b.id),
  [CommentSortMode.LevelAscending]: (a, b) =>
    getUserLevel(a) - getUserLevel(b) || parseInt(a.id) - parseInt(b.id),
}

// ============ CSS order 排序（避免 DOM 移动导致 Lit 重渲染闪烁） ============

const trackedContainers = new Set<HTMLElement>()
let targetKey = ''
let targetDone = false
let pinnedAnchor: HTMLElement | null = null

const findTargetElement = (): HTMLElement | null => {
  const key = location.search + location.hash
  if (key !== targetKey) {
    targetKey = key
    targetDone = false
    pinnedAnchor = null
  }
  if (targetDone) {
    return null
  }
  const params = new URLSearchParams(location.search)
  const rootId = params.get('comment_root_id')
  const replyId = params.get('comment_secondary_id') || /^#reply(\d+)$/.exec(location.hash)?.[1]
  if (!rootId && !replyId) {
    targetDone = true
    return null
  }
  let rootEl: HTMLElement | null = null
  for (const area of commentAreaManager.commentAreas) {
    for (const item of area.items) {
      if (!item.element.isConnected) {
        continue
      }
      if (replyId) {
        if (item.id === replyId) {
          return item.element
        }
        const reply = item.replies?.find(r => r.id === replyId && r.element?.isConnected)
        if (reply) {
          return reply.element
        }
      }
      if (!rootEl && rootId && item.id === rootId) {
        rootEl = item.element
      }
    }
  }
  return rootEl
}

const isAnchorVisible = (el: HTMLElement) => {
  const rect = el.getBoundingClientRect()
  return el.isConnected && rect.height > 0 && rect.bottom > 20 && rect.top < window.innerHeight
}

const captureAnchor = () => {
  if (pinnedAnchor) {
    if (isAnchorVisible(pinnedAnchor)) {
      return { el: pinnedAnchor, top: pinnedAnchor.getBoundingClientRect().top }
    }
    pinnedAnchor = null
  }
  let best: { el: HTMLElement; top: number } | null = null
  for (const area of commentAreaManager.commentAreas) {
    for (const { element } of area.items) {
      if (!isAnchorVisible(element)) {
        continue
      }
      const { top } = element.getBoundingClientRect()
      if (!best || Math.max(top, 0) < Math.max(best.top, 0)) {
        best = { el: element, top }
      }
    }
  }
  return best
}

const scrollToOffset = (el: HTMLElement, desiredTop: number) => {
  const rect = el.getBoundingClientRect()
  if (rect.height <= 0) {
    return false
  }
  const delta = rect.top - desiredTop
  if (Math.abs(delta) >= 0.5) {
    window.scrollBy({ top: delta, behavior: 'instant' })
  }
  return true
}

const restoreContainer = (parent: HTMLElement) => {
  trackedContainers.delete(parent)
  if (parent.isConnected && parent.dataset.sortCommentsFlex) {
    delete parent.dataset.sortCommentsFlex
    parent.style.display = ''
    parent.style.flexDirection = ''
    parent.style.overflowAnchor = ''
  }
}

const ensureFlexContainer = (area: CommentArea) => {
  const parent = area.items.find(item => item.element.isConnected)?.element.parentElement
  if (!parent) {
    return null
  }
  trackedContainers.add(parent)
  if (!parent.dataset.sortCommentsFlex) {
    parent.dataset.sortCommentsFlex = '1'
    parent.style.display = 'flex'
    parent.style.flexDirection = 'column'
    // 抑制原生 scroll anchoring 对 flex order 重排的误补偿
    parent.style.overflowAnchor = 'none'
  }
  return parent
}

const applySortByCssOrder = (area: CommentArea, mode: CommentSortMode) => {
  if (area.items.length === 0) {
    return
  }
  if (mode === CommentSortMode.Default) {
    area.items.forEach(item => {
      item.element.style.order = ''
    })
    const parent = area.items.find(item => item.element.isConnected)?.element.parentElement
    if (parent) {
      restoreContainer(parent)
    }
    return
  }
  const parent = ensureFlexContainer(area)
  if (!parent) {
    return
  }
  const sorted = [...area.items].sort(compareFns[mode])
  // 使用负数 order（-N..-1），让新插入评论（默认 0）天然停在列表末尾而非插顶
  sorted.forEach((item, index) => {
    const next = String(index - sorted.length)
    if (item.element.style.order !== next) {
      item.element.style.order = next
    }
  })
}

const sortAllAreas = (mode: CommentSortMode, allowTarget = true) => {
  const targetEl = allowTarget && mode !== CommentSortMode.Default ? findTargetElement() : null
  const anchor = targetEl ? null : captureAnchor()

  commentAreaManager.commentAreas.forEach(area => {
    applySortByCssOrder(area, mode)
  })

  if (targetEl) {
    const offset = Math.min(Math.max(80, window.innerHeight * 0.2), window.innerHeight / 3)
    if (scrollToOffset(targetEl, offset)) {
      targetDone = true
      pinnedAnchor = targetEl
    }
  } else if (anchor) {
    scrollToOffset(anchor.el, anchor.top)
  }
}

const cleanupAllStyles = () => {
  commentAreaManager.commentAreas.forEach(area => {
    area.items.forEach(item => {
      item.element.style.order = ''
    })
  })
  Array.from(trackedContainers).forEach(restoreContainer)
  trackedContainers.clear()
}

// ============ 状态 ============

type SortPanelInstance = Vue & {
  currentMode: CommentSortMode
  autoSort: boolean
  panelVisible: boolean
}

let currentMode = CommentSortMode.Default
let autoSort = true
let panelVisible = true
let panelInstance: SortPanelInstance | null = null
let panelContainer: HTMLElement | null = null
let sortFrame: number | null = null
let componentActive = false
let itemListenerRegistered = false

const scheduleSort = () => {
  if (!componentActive || !autoSort || sortFrame !== null) {
    return
  }
  sortFrame = requestAnimationFrame(() => {
    sortFrame = null
    if (!componentActive || !autoSort) {
      return
    }
    sortAllAreas(currentMode)
  })
}

const updatePanelProps = () => {
  if (!panelInstance) {
    return
  }
  panelInstance.currentMode = currentMode
  panelInstance.autoSort = autoSort
  panelInstance.panelVisible = panelVisible
}

const setSortMode = (mode: CommentSortMode) => {
  currentMode = mode
  const settings = getComponentSettings<SortCommentsOptions>('sortComments')
  if (settings) {
    settings.options.sortMode = mode
  }
  sortAllAreas(mode, false)
  updatePanelProps()
}

const createPanel = async () => {
  if (panelInstance) {
    return
  }
  panelContainer = document.createElement('div')
  panelContainer.id = 'sort-comments-panel-container'
  document.body.appendChild(panelContainer)
  const SortPanel = await import('./SortPanel.vue')
  panelInstance = mountVueComponent(SortPanel)
  panelContainer.appendChild(panelInstance.$el)
  panelInstance.$on('mode-change', (mode: CommentSortMode) => {
    setSortMode(mode)
  })
  panelInstance.$on('auto-toggle', (value: boolean) => {
    autoSort = value
    const settings = getComponentSettings<SortCommentsOptions>('sortComments')
    if (settings) {
      settings.options.autoSort = value
    }
    updatePanelProps()
  })
  updatePanelProps()
}

const destroyPanel = () => {
  if (panelInstance) {
    panelInstance.$destroy()
    panelInstance = null
  }
  if (panelContainer) {
    panelContainer.remove()
    panelContainer = null
  }
}

// ============ 入口 ============

const onSortModeChange = (mode: CommentSortMode) => {
  currentMode = mode
  sortAllAreas(mode, false)
  updatePanelProps()
}

const onAutoSortChange = (value: boolean) => {
  autoSort = value
  updatePanelProps()
}

const onShowPanelChange = (value: boolean) => {
  panelVisible = value
  updatePanelProps()
}

const entry = async () => {
  componentActive = true
  const settings = getComponentSettings<SortCommentsOptions>('sortComments')
  currentMode = settings.options.sortMode
  autoSort = settings.options.autoSort
  panelVisible = settings.options.showPanel

  addComponentListener('sortComments.sortMode', onSortModeChange)
  addComponentListener('sortComments.autoSort', onAutoSortChange)
  addComponentListener('sortComments.showPanel', onShowPanelChange)

  // 始终创建面板，通过 hidden class 控制显示
  await createPanel()
  if (!componentActive) {
    return
  }

  // 排序已有评论区与后续新评论
  if (!itemListenerRegistered) {
    itemListenerRegistered = true
    forEachCommentItem({
      added: () => {
        scheduleSort()
      },
    })
  } else if (autoSort) {
    sortAllAreas(currentMode)
  }
}

export const component = defineComponentMetadata({
  name: 'sortComments',
  displayName: '评论区评论排序',
  tags: [componentsTags.utils],
  options: sortCommentsOptions,
  entry,
  reload: entry,
  unload: () => {
    componentActive = false
    if (sortFrame !== null) {
      cancelAnimationFrame(sortFrame)
      sortFrame = null
    }
    targetKey = ''
    targetDone = false
    pinnedAnchor = null
    removeComponentListener('sortComments.sortMode', onSortModeChange)
    removeComponentListener('sortComments.autoSort', onAutoSortChange)
    removeComponentListener('sortComments.showPanel', onShowPanelChange)
    destroyPanel()
    cleanupAllStyles()
  },
  author: {
    name: 'ChairKeter',
    link: 'https://github.com/ChairKeter',
  },
  urlInclude: [
    ...videoAndBangumiUrls,
    '//t.bilibili.com/',
    '//www.bilibili.com/read/',
    '//www.bilibili.com/audio/',
    '//www.bilibili.com/opus/',
  ],
})
