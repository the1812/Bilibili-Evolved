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
let handledTargetHash = ''
let pinnedAnchor: HTMLElement | null = null

const findTargetElement = (): HTMLElement | null => {
  const { hash } = location
  if (hash === handledTargetHash) {
    return null
  }
  const replyId = /^#reply(\d+)$/.exec(hash)?.[1]
  if (!replyId) {
    handledTargetHash = hash
    return null
  }
  for (const area of commentAreaManager.commentAreas) {
    for (const item of area.items) {
      if (!item.element.isConnected) {
        continue
      }
      if (item.id === replyId) {
        return item.element
      }
      const reply = item.replies?.find(r => r.id === replyId && r.element?.isConnected)
      if (reply) {
        return reply.element
      }
    }
  }
  return null
}

const getVisibleTop = (el: HTMLElement): number | null => {
  if (!el.isConnected) {
    return null
  }
  const rect = el.getBoundingClientRect()
  return rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight ? rect.top : null
}

const captureAnchor = () => {
  if (pinnedAnchor) {
    const top = getVisibleTop(pinnedAnchor)
    if (top !== null) {
      return { el: pinnedAnchor, top }
    }
    pinnedAnchor = null
  }
  let best: { el: HTMLElement; top: number } | null = null
  for (const area of commentAreaManager.commentAreas) {
    for (const { element } of area.items) {
      const top = getVisibleTop(element)
      if (top === null) {
        continue
      }
      if (top <= 0) {
        return { el: element, top }
      }
      if (!best || top < best.top) {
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
  if (delta) {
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

const ensureFlexContainer = (parent: HTMLElement) => {
  trackedContainers.add(parent)
  if (!parent.dataset.sortCommentsFlex) {
    parent.dataset.sortCommentsFlex = '1'
    parent.style.display = 'flex'
    parent.style.flexDirection = 'column'
    // 抑制 scroll anchoring 误补偿
    parent.style.overflowAnchor = 'none'
  }
}

const applySortByCssOrder = (area: CommentArea, mode: CommentSortMode) => {
  const parent = area.items.find(item => item.element.isConnected)?.element.parentElement
  if (!parent) {
    return
  }
  if (mode === CommentSortMode.Default) {
    area.items.forEach(item => {
      item.element.style.order = ''
    })
    restoreContainer(parent)
    return
  }
  ensureFlexContainer(parent)
  const sorted = [...area.items].sort(compareFns[mode])
  // 负数 order 让新评论（默认 0）排在末尾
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
    // 与 bili-comments 定位偏移一致
    if (scrollToOffset(targetEl, 300)) {
      handledTargetHash = location.hash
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

const setup = async () => {
  const settings = getComponentSettings<SortCommentsOptions>('sortComments')
  currentMode = settings.options.sortMode
  autoSort = settings.options.autoSort
  panelVisible = settings.options.showPanel

  addComponentListener('sortComments.sortMode', onSortModeChange)
  addComponentListener('sortComments.autoSort', onAutoSortChange)
  addComponentListener('sortComments.showPanel', onShowPanelChange)

  await createPanel()
}

const entry = async () => {
  await setup()
  // 仅在 entry 注册一次，避免 reload 重复绑定
  forEachCommentItem({
    added: () => {
      if (
        getComponentSettings<SortCommentsOptions>('sortComments').enabled &&
        autoSort &&
        sortFrame === null
      ) {
        sortFrame = requestAnimationFrame(() => {
          sortFrame = null
          if (autoSort) {
            sortAllAreas(currentMode)
          }
        })
      }
    },
  })
}

const reload = async () => {
  await setup()
  if (autoSort) {
    sortAllAreas(currentMode)
  }
}

export const component = defineComponentMetadata({
  name: 'sortComments',
  displayName: '评论区评论排序',
  tags: [componentsTags.utils],
  options: sortCommentsOptions,
  entry,
  reload,
  unload: () => {
    if (sortFrame !== null) {
      cancelAnimationFrame(sortFrame)
      sortFrame = null
    }
    handledTargetHash = ''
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
