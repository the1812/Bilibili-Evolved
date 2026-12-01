import { mutationObserve } from '@/core/observer'
import {
  extractDanmakuText,
  extractSelfBorderColor,
  filterNestedDanmaku,
  isRollDanmakuElement,
  normalizeDanmakuText,
} from './dom'
import type { LiveDanmakuMergeOptions } from './options'
import {
  NodeStateManager,
  createDanmakuRenderer,
  createNodeStateManager,
  isBadgeVisible,
} from './renderer'
import {
  ActiveLeaderItem,
  BADGE_CLASS,
  BADGE_HIDDEN_CLASS,
  BADGE_NUM_HIDDEN_CLASS,
  BADGE_SYMBOL_HIDDEN_CLASS,
  DANMAKU_CONTAINER_SELECTOR,
  DanmakuNodeState,
  DanmakuRole,
  DanmakuRoleType,
  INFLATED_CLASS,
  MERGED_HIDDEN_CLASS,
  MergeManagerInstance,
  NUM_SCALE_VAR,
  ROLL_DANMAKU_SELECTOR,
  SELF_MERGED_CLASS,
  SYMBOL_SCALE_VAR,
} from './types'

const CONTAINER_OBSERVER_CONFIG: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['class'],
}

export const applyScaleCssVars = (options: LiveDanmakuMergeOptions) => {
  const docEl = document.documentElement
  if (!docEl) {
    return
  }
  const symbolScale = Number.isFinite(options.badgeSymbolScaleRatio)
    ? Math.max(0, options.badgeSymbolScaleRatio)
    : 0
  const numScale = Number.isFinite(options.badgeNumScaleRatio)
    ? Math.max(0, options.badgeNumScaleRatio)
    : 0
  docEl.style.setProperty(SYMBOL_SCALE_VAR, String(symbolScale / 100))
  docEl.style.setProperty(NUM_SCALE_VAR, String(numScale / 100))
  docEl.classList.toggle(BADGE_SYMBOL_HIDDEN_CLASS, symbolScale <= 0)
  docEl.classList.toggle(BADGE_NUM_HIDDEN_CLASS, numScale <= 0)
  docEl.classList.toggle(BADGE_HIDDEN_CLASS, symbolScale <= 0 && numScale <= 0)
}

const clearScaleCssVars = () => {
  const docEl = document.documentElement
  if (!docEl) {
    return
  }
  docEl.style.removeProperty(SYMBOL_SCALE_VAR)
  docEl.style.removeProperty(NUM_SCALE_VAR)
  docEl.classList.remove(BADGE_HIDDEN_CLASS, BADGE_SYMBOL_HIDDEN_CLASS, BADGE_NUM_HIDDEN_CLASS)
}

const isLeaderAlive = (
  nodeStateMgr: NodeStateManager,
  boundContainer: Element | null,
  normKey: string,
  item: ActiveLeaderItem,
  now: number,
): boolean => {
  const state = nodeStateMgr.get(item.el)
  return Boolean(
    boundContainer &&
      item.el &&
      item.el.isConnected &&
      item.el.parentNode === boundContainer &&
      item.el.classList.contains('bili-danmaku-x-show') &&
      now - item.birthTime <= item.maxMergeAgeMs &&
      state &&
      state.role === DanmakuRole.LEADER &&
      state.normKey === normKey,
  )
}

const buildNodeState = (
  role: DanmakuRoleType,
  normKey: string,
  rawText: string,
  now: number,
  durationMs: number,
  extra: Partial<DanmakuNodeState> = {},
): DanmakuNodeState => ({
  role,
  normKey,
  rawText,
  birthTime: now,
  durationMs,
  originalFontSize: null,
  appliedFontSize: null,
  originalCssVarFontSize: null,
  appliedCssVarFontSize: null,
  originalTranslateX: null,
  appliedTranslateX: null,
  translateCompensated: false,
  hasSelfBorder: false,
  selfBorderInherited: false,
  resetAbort: new AbortController(),
  ...extra,
})

const createDanmakuProcessor = (
  getOptions: () => LiveDanmakuMergeOptions,
  getBoundContainer: () => Element | null,
  nodeStateMgr: NodeStateManager,
  activeDanmakus: Map<string, ActiveLeaderItem>,
  rootAbortSignal: AbortSignal,
) => {
  const renderer = createDanmakuRenderer(getOptions)
  const endedNodes = new WeakSet<HTMLElement>()

  const resetNode = (node: HTMLElement) => {
    endedNodes.delete(node)
    nodeStateMgr.reset(node, activeDanmakus)
  }

  const cleanupActive = () => {
    const now = Date.now()
    const boundContainer = getBoundContainer()
    for (const [key, item] of activeDanmakus.entries()) {
      if (!isLeaderAlive(nodeStateMgr, boundContainer, key, item, now)) {
        activeDanmakus.delete(key)
      }
    }
  }

  const findTarget = (normKey: string): ActiveLeaderItem | null => {
    const item = activeDanmakus.get(normKey)
    if (!item) {
      return null
    }
    if (!isLeaderAlive(nodeStateMgr, getBoundContainer(), normKey, item, Date.now())) {
      activeDanmakus.delete(normKey)
      return null
    }
    return item
  }

  const bindAnimationReset = (node: HTMLElement, state: DanmakuNodeState) => {
    const onRootAbort = () => state.resetAbort.abort()
    rootAbortSignal.addEventListener('abort', onRootAbort, { once: true })
    state.detachRootAbort = () => {
      rootAbortSignal.removeEventListener('abort', onRootAbort)
    }

    node.addEventListener(
      'animationend',
      event => {
        if (event.target === node && nodeStateMgr.get(node) === state) {
          nodeStateMgr.reset(node, activeDanmakus)
          // 防止 reset 移除状态类引发的 class 变更在 show 类尚未移除时将已结束弹幕重新注册
          if (node.classList.contains('bili-danmaku-x-show')) {
            endedNodes.add(node)
          }
        }
      },
      { signal: state.resetAbort.signal },
    )
  }

  const shouldSkipExistingNode = (
    node: HTMLElement,
    state: DanmakuNodeState,
    now: number,
    fromContentMutation: boolean,
  ): boolean => {
    if (fromContentMutation) {
      return false
    }
    if (
      state.role === DanmakuRole.FOLLOWER &&
      node.classList.contains(MERGED_HIDDEN_CLASS) &&
      now - state.birthTime <= state.durationMs
    ) {
      return true
    }
    return state.role === DanmakuRole.LEADER && activeDanmakus.get(state.normKey)?.el === node
  }

  const processDanmakuNode = (node: HTMLElement, fromContentMutation = false) => {
    if (!isRollDanmakuElement(node)) {
      return
    }
    if (!node.classList.contains('bili-danmaku-x-show')) {
      endedNodes.delete(node)
      if (nodeStateMgr.has(node)) {
        nodeStateMgr.reset(node, activeDanmakus)
      }
      return
    }
    if (endedNodes.has(node)) {
      if (!fromContentMutation) {
        return
      }
      endedNodes.delete(node)
    }

    const existingState = nodeStateMgr.get(node)
    const now = Date.now()
    if (existingState && shouldSkipExistingNode(node, existingState, now, fromContentMutation)) {
      return
    }

    const rawText = extractDanmakuText(node)
    if (!rawText) {
      if (existingState) {
        nodeStateMgr.reset(node, activeDanmakus)
      }
      return
    }

    if (existingState) {
      const isExpired =
        existingState.birthTime > 0 && now - existingState.birthTime > existingState.durationMs
      if (existingState.rawText !== rawText || isExpired) {
        nodeStateMgr.reset(node, activeDanmakus)
      }
    }
    if (nodeStateMgr.has(node)) {
      return
    }

    const normKey = normalizeDanmakuText(rawText)
    if (!normKey) {
      return
    }

    const existingTarget = findTarget(normKey)
    if (existingTarget && existingTarget.el !== node && existingTarget.el.isConnected) {
      const durationMs = renderer.resolveDurationMs(node)
      const selfBorderColor = extractSelfBorderColor(node)
      const followerState = buildNodeState(
        DanmakuRole.FOLLOWER,
        normKey,
        rawText,
        now,
        durationMs,
        {
          hasSelfBorder: Boolean(selfBorderColor),
        },
      )
      nodeStateMgr.set(node, followerState)
      node.classList.add(MERGED_HIDDEN_CLASS)
      bindAnimationReset(node, followerState)

      existingTarget.count += 1
      const leaderState = nodeStateMgr.get(existingTarget.el)
      if (leaderState) {
        renderer.inflate(existingTarget, leaderState)
        if (selfBorderColor) {
          renderer.inheritSelfBorder(existingTarget.el, leaderState, selfBorderColor)
        }
      }
      return
    }

    const baseFontSize = renderer.resolveBaseFontSize(node)
    const durationMs = renderer.resolveDurationMs(node)
    const maxMergeAgeMs = Math.round(durationMs * (getOptions().mergeDistanceRatio / 100))
    const leaderState = buildNodeState(DanmakuRole.LEADER, normKey, rawText, now, durationMs, {
      originalFontSize: node.style.fontSize || null,
      originalCssVarFontSize: node.style.getPropertyValue('--fontSize') || null,
      hasSelfBorder: Boolean(extractSelfBorderColor(node)),
    })
    nodeStateMgr.set(node, leaderState)

    activeDanmakus.set(normKey, {
      el: node,
      count: 1,
      birthTime: now,
      durationMs,
      maxMergeAgeMs,
      rawText,
      baseFontSize,
    })
    bindAnimationReset(node, leaderState)
  }

  return {
    renderer,
    cleanupActive,
    processDanmakuNode,
    resetNode,
  }
}

const isOnlyBadgeMutations = (list: NodeList): boolean => {
  if (list.length === 0) {
    return false
  }
  for (let i = 0; i < list.length; i++) {
    const n = list[i]
    if (n.nodeType !== Node.ELEMENT_NODE || !(n as Element).classList.contains(BADGE_CLASS)) {
      return false
    }
  }
  return true
}

const createContainerMutationHandler = (
  getBoundContainer: () => Element | null,
  nodeStateMgr: NodeStateManager,
  resetNode: (node: HTMLElement) => void,
  processDanmakuNode: (node: HTMLElement, fromContentMutation?: boolean) => void,
): MutationCallback => {
  const handleSubtreeMutation = (m: MutationRecord, boundContainer: Element | null) => {
    const targetEl = (
      m.target.nodeType === Node.ELEMENT_NODE ? m.target : m.target.parentNode
    ) as Element | null
    if (!targetEl || targetEl.closest?.(`.${BADGE_CLASS}`)) {
      return
    }
    if (
      (isOnlyBadgeMutations(m.addedNodes) && m.removedNodes.length === 0) ||
      (isOnlyBadgeMutations(m.removedNodes) && m.addedNodes.length === 0)
    ) {
      return
    }
    const dmEl = targetEl.closest?.(ROLL_DANMAKU_SELECTOR) as HTMLElement | null
    if (dmEl && isRollDanmakuElement(dmEl) && dmEl.parentNode === boundContainer) {
      processDanmakuNode(dmEl, true)
    }
  }

  const handleRemovedNodes = (nodes: NodeList) => {
    for (let i = 0; i < nodes.length; i++) {
      const removed = nodes[i]
      if (removed.nodeType !== Node.ELEMENT_NODE) {
        continue
      }
      const el = removed as HTMLElement
      if (isRollDanmakuElement(el)) {
        resetNode(el)
      } else {
        el.querySelectorAll<HTMLElement>(ROLL_DANMAKU_SELECTOR).forEach(dm => resetNode(dm))
      }
    }
  }

  const handleAddedNodes = (nodes: NodeList) => {
    for (let i = 0; i < nodes.length; i++) {
      const added = nodes[i]
      if (added.nodeType !== Node.ELEMENT_NODE) {
        continue
      }
      const el = added as HTMLElement
      if (isRollDanmakuElement(el)) {
        if (nodeStateMgr.has(el) && !el.classList.contains('bili-danmaku-x-show')) {
          resetNode(el)
        }
        processDanmakuNode(el)
      } else {
        const dms = filterNestedDanmaku(el.querySelectorAll<HTMLElement>(ROLL_DANMAKU_SELECTOR))
        for (let k = 0; k < dms.length; k++) {
          processDanmakuNode(dms[k])
        }
      }
    }
  }

  return mutations => {
    const boundContainer = getBoundContainer()
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i]
      if (m.type === 'attributes') {
        const targetEl = m.target as HTMLElement
        if (
          targetEl.nodeType === Node.ELEMENT_NODE &&
          isRollDanmakuElement(targetEl) &&
          (!boundContainer || targetEl.parentNode === boundContainer)
        ) {
          processDanmakuNode(targetEl)
        }
        continue
      }
      if (m.type !== 'childList') {
        continue
      }
      if (boundContainer && m.target !== boundContainer) {
        handleSubtreeMutation(m, boundContainer)
        continue
      }
      handleRemovedNodes(m.removedNodes)
      handleAddedNodes(m.addedNodes)
    }
  }
}

export const initMergeManager = (
  initialContainer: Element,
  getOptions: () => LiveDanmakuMergeOptions,
): MergeManagerInstance => {
  applyScaleCssVars(getOptions())

  const nodeStateMgr = createNodeStateManager()
  const activeDanmakus = new Map<string, ActiveLeaderItem>()
  const abortController = new AbortController()
  let boundContainer: Element | null = null
  let observer: MutationObserver | null = null
  let cleaned = false

  const { renderer, cleanupActive, processDanmakuNode, resetNode } = createDanmakuProcessor(
    getOptions,
    () => boundContainer,
    nodeStateMgr,
    activeDanmakus,
    abortController.signal,
  )

  const handleContainerMutations = createContainerMutationHandler(
    () => boundContainer,
    nodeStateMgr,
    resetNode,
    processDanmakuNode,
  )

  const resetManagedNodesIn = (root: ParentNode) => {
    root
      .querySelectorAll<HTMLElement>(
        `.${MERGED_HIDDEN_CLASS}, .${INFLATED_CLASS}, .${SELF_MERGED_CLASS}`,
      )
      .forEach(resetNode)
  }

  const detachBoundContainer = () => {
    observer?.disconnect()
    observer = null
    if (boundContainer) {
      resetManagedNodesIn(boundContainer)
      boundContainer = null
    }
    Array.from(activeDanmakus.values()).forEach(item => resetNode(item.el))
    activeDanmakus.clear()
  }

  const attachToContainer = (container: Element) => {
    detachBoundContainer()
    const [nextObserver] = mutationObserve(
      [container],
      CONTAINER_OBSERVER_CONFIG,
      handleContainerMutations,
    )
    observer = nextObserver
    boundContainer = container

    const dms = filterNestedDanmaku(container.querySelectorAll<HTMLElement>(ROLL_DANMAKU_SELECTOR))
    for (let i = 0; i < dms.length; i++) {
      processDanmakuNode(dms[i])
    }
  }

  const rebindContainer = () => {
    if (cleaned) {
      return
    }
    if (boundContainer && !boundContainer.isConnected) {
      detachBoundContainer()
    }
    const container = document.querySelector(DANMAKU_CONTAINER_SELECTOR)
    if (container && container !== boundContainer) {
      attachToContainer(container)
    }
  }

  let patrolTimer: number | null = null

  const cleanup = () => {
    if (cleaned) {
      return
    }
    cleaned = true

    abortController.abort()
    if (patrolTimer !== null) {
      window.clearInterval(patrolTimer)
      patrolTimer = null
    }
    detachBoundContainer()

    clearScaleCssVars()
    resetManagedNodesIn(document)
    document.querySelectorAll<HTMLElement>(`.${BADGE_CLASS}`).forEach(badge => badge.remove())
  }

  attachToContainer(initialContainer)

  // 监听全屏切换，实现瞬时重绑（消除巡检延迟）
  document.addEventListener('fullscreenchange', rebindContainer, {
    signal: abortController.signal,
  })
  document.addEventListener('webkitfullscreenchange', rebindContainer, {
    signal: abortController.signal,
  })

  patrolTimer = window.setInterval(() => {
    cleanupActive()
    rebindContainer()
  }, 2000)

  return {
    syncBadges: () => {
      if (!isBadgeVisible(getOptions())) {
        return
      }
      activeDanmakus.forEach(item => {
        if (item.count > 1 && item.el.isConnected) {
          renderer.ensureBadge(item.el, item.count)
        }
      })
    },
    cleanup,
  }
}
