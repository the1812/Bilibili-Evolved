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
  forEachCommentArea,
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

const ensureFlexContainer = (area: CommentArea) => {
  if (area.items.length === 0) {
    return null
  }
  const parent = area.items[0].element.parentElement
  if (!parent) {
    return null
  }
  if (!parent.dataset.sortCommentsFlex) {
    parent.dataset.sortCommentsFlex = '1'
    parent.style.display = 'flex'
    parent.style.flexDirection = 'column'
  }
  return parent
}

const applySortByCssOrder = (area: CommentArea, mode: CommentSortMode) => {
  if (area.items.length === 0) {
    return
  }
  const parent = ensureFlexContainer(area)
  if (!parent) {
    return
  }
  area.items.forEach(item => {
    item.element.style.order = ''
  })
  if (mode === CommentSortMode.Default) {
    return
  }
  const sorted = [...area.items].sort(compareFns[mode])
  sorted.forEach((item, index) => {
    item.element.style.order = String(index)
  })
}

const sortAllAreas = (mode: CommentSortMode) => {
  commentAreaManager.commentAreas.forEach(area => {
    applySortByCssOrder(area, mode)
  })
}

type ScrollAnchor = {
  element: HTMLElement
  top: number
  scrollContainer: HTMLElement | null
}

const getParentElement = (element: HTMLElement): HTMLElement | null => {
  const parent = element.parentNode
  if (parent instanceof HTMLElement) {
    return parent
  }
  if (parent instanceof ShadowRoot) {
    return parent.host as HTMLElement
  }
  return null
}

const getScrollableParent = (element: HTMLElement): HTMLElement | null => {
  let parent = getParentElement(element)
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = getComputedStyle(parent)
    if (
      /(auto|scroll|overlay)/.test(style.overflowY) &&
      parent.scrollHeight > parent.clientHeight
    ) {
      return parent
    }
    parent = getParentElement(parent)
  }
  return null
}

const getVisibleBounds = (element: HTMLElement) => {
  let top = 0
  let bottom = window.innerHeight
  let parent = getParentElement(element)
  while (parent) {
    const style = getComputedStyle(parent)
    if (style.overflowY !== 'visible') {
      const rect = parent.getBoundingClientRect()
      top = Math.max(top, rect.top)
      bottom = Math.min(bottom, rect.bottom)
    }
    parent = getParentElement(parent)
  }
  return { top, bottom }
}

const getScrollAnchor = (): ScrollAnchor | null => {
  let anchor: ScrollAnchor | null = null
  let anchorDistance = Number.POSITIVE_INFINITY

  commentAreaManager.commentAreas.forEach(area => {
    area.items.forEach(item => {
      const { element } = item
      if (!element.isConnected) {
        return
      }
      const { top, bottom } = element.getBoundingClientRect()
      const visibleBounds = getVisibleBounds(element)
      if (
        visibleBounds.bottom <= visibleBounds.top ||
        bottom <= visibleBounds.top ||
        top >= visibleBounds.bottom
      ) {
        return
      }
      const distance = top < visibleBounds.top ? visibleBounds.top - top : top - visibleBounds.top
      if (distance >= anchorDistance) {
        return
      }
      anchor = {
        element,
        top,
        scrollContainer: getScrollableParent(element),
      }
      anchorDistance = distance
    })
  })

  return anchor
}

// 保留视口内的评论位置，避免新评论批量排序导致页面跳动。
const sortAllAreasPreservingScroll = (mode: CommentSortMode) => {
  const anchor = getScrollAnchor()
  sortAllAreas(mode)
  if (!anchor || !anchor.element.isConnected) {
    return
  }
  const delta = anchor.element.getBoundingClientRect().top - anchor.top
  if (Math.abs(delta) < 1) {
    return
  }
  if (anchor.scrollContainer) {
    anchor.scrollContainer.scrollTop += delta
  } else {
    window.scrollBy(0, delta)
  }
}

const cleanupAllStyles = () => {
  commentAreaManager.commentAreas.forEach(area => {
    area.items.forEach(item => {
      item.element.style.order = ''
    })
    if (area.items.length > 0) {
      const parent = area.items[0].element.parentElement
      if (parent?.dataset.sortCommentsFlex) {
        delete parent.dataset.sortCommentsFlex
        parent.style.display = ''
        parent.style.flexDirection = ''
      }
    }
  })
}

// ============ 状态 ============

let currentMode = CommentSortMode.Default
let autoSort = true
let panelVisible = true
let panelInstance: Vue | null = null
let panelContainer: HTMLElement | null = null
let sortScheduled = false
let sortFrame: number | null = null
let componentActive = false
let itemListenerRegistered = false

// 新评论在排序前先放到已有评论之后，避免默认 order=0 造成瞬时跳动。
const reserveNewCommentOrder = () => {
  if (!autoSort || currentMode === CommentSortMode.Default) {
    return
  }
  commentAreaManager.commentAreas.forEach(area => {
    let nextOrder = 0
    area.items.forEach(item => {
      const order = Number.parseInt(item.element.style.order)
      if (!Number.isNaN(order)) {
        nextOrder = Math.max(nextOrder, order + 1)
      }
    })
    area.items.forEach(item => {
      if (item.element.style.order === '') {
        item.element.style.order = String(nextOrder)
        nextOrder += 1
      }
    })
  })
}

const scheduleSort = () => {
  if (!componentActive || !autoSort) {
    return
  }
  reserveNewCommentOrder()
  if (sortScheduled) {
    return
  }
  sortScheduled = true
  sortFrame = requestAnimationFrame(() => {
    sortFrame = null
    sortScheduled = false
    if (!componentActive || !autoSort) {
      return
    }
    sortAllAreasPreservingScroll(currentMode)
  })
}

const updatePanelProps = () => {
  if (!panelInstance) {
    return
  }
  const vm = panelInstance as any
  vm.currentMode = currentMode
  vm.autoSort = autoSort
  vm.panelVisible = panelVisible
}

const setSortMode = (mode: CommentSortMode) => {
  currentMode = mode
  const settings = getComponentSettings<SortCommentsOptions>('sortComments')
  if (settings) {
    settings.options.sortMode = mode
  }
  sortAllAreasPreservingScroll(mode)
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
  const vm = panelInstance as any
  vm.$on('mode-change', (mode: CommentSortMode) => {
    setSortMode(mode)
  })
  vm.$on('auto-toggle', (value: boolean) => {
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
  sortAllAreasPreservingScroll(mode)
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

  addComponentListener('sortComments.sortMode', onSortModeChange, true)
  addComponentListener('sortComments.autoSort', onAutoSortChange, true)
  addComponentListener('sortComments.showPanel', onShowPanelChange, true)

  // 始终创建面板，通过 hidden class 控制显示
  await createPanel()

  // 排序已有评论区
  forEachCommentArea(area => {
    if (componentActive && autoSort) {
      applySortByCssOrder(area, currentMode)
    }
  })

  // 新评论加载时触发排序
  if (!itemListenerRegistered) {
    forEachCommentItem({
      added: () => {
        scheduleSort()
      },
    })
    itemListenerRegistered = true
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
    sortScheduled = false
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
