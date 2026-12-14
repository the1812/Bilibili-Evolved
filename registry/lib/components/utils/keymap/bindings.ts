import { getActiveElement, isTyping, matchUrlPattern } from '@/core/utils'
import { liveUrls, matchCurrentPage, mediaListUrls, watchlaterUrls } from '@/core/utils/urls'
import { childListSubtree } from '@/core/observer'
import { select } from '@/core/spin-query'
import { shadowDomObserver } from '@/core/shadow-root'
import { clickElement, changeVideoTime, showTip } from './actions'
import { shouldBlockBilibiliPlayerShortcut } from './bilibili-player-shortcuts'

export interface KeyBindingActionContext {
  binding: KeyBinding
  event: KeyEvent
  isWatchlater: boolean
  isMediaList: boolean
  clickElement: typeof clickElement
  changeVideoTime: typeof changeVideoTime
  showTip: typeof showTip
}
export interface KeyBindingAction {
  displayName: string
  run: (context: KeyBindingActionContext) => unknown
  prevent?: boolean
  /** 默认打字时忽略快捷键, 将此属性设置为 false 可以在打字时允许触发快捷键 */
  ignoreTyping?: boolean
  /** 默认聚焦在可聚焦元素时不忽略快捷键, 将此属性设置为 false 可以在聚焦时禁止触发快捷键 */
  ignoreFocus?: boolean
  /** 默认忽略长按重复触发, 将此属性设置为 true 可以允许长按连续触发 */
  allowRepeat?: boolean | (() => boolean)
}
export interface KeyBinding {
  keys: string[]
  action: KeyBindingAction
}
export interface KeyReleaseEvent {
  sourceEvent: KeyboardEvent | MouseEvent | null
  cancelled: boolean
}
export interface KeyEvent {
  key: string
  code: string
  shiftKey: boolean
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  repeat: boolean
  sourceEvent: KeyboardEvent | MouseEvent
  onRelease: (listener: (event: KeyReleaseEvent) => void) => void
  preventDefault: () => void
  stopImmediatePropagation: () => void
}

const modifyKeys = ['shift', 'alt', 'ctrl', 'meta'] as const
const mouseButtonKeys: Record<number, string> = {
  1: 'mouseMiddle',
  3: 'mouseBack',
  4: 'mouseForward',
}
const isRepeatAllowed = (action: KeyBindingAction) =>
  typeof action.allowRepeat === 'function' ? action.allowRepeat() : Boolean(action.allowRepeat)
export const loadKeymap = lodash.once(() => {
  const isWatchlater = watchlaterUrls.some(url => matchUrlPattern(url))
  const isMediaList = mediaListUrls.some(url => matchUrlPattern(url))
  const keyReleaseListeners = new Map<string, ((event: KeyReleaseEvent) => void)[]>()
  const consumedMouseButtons = new Set<number>()
  const suppressedRepeatKeys = new Set<string>()
  const config = {
    enable: true,
    bindings: [] as KeyBinding[],
    blockedBilibiliPlayerShortcuts: new Set<string>(),
  }

  const addKeyReleaseListener = (code: string, listener: (event: KeyReleaseEvent) => void) => {
    let listeners = keyReleaseListeners.get(code)
    if (!listeners) {
      listeners = []
      keyReleaseListeners.set(code, listeners)
    }
    listeners.push(listener)
  }
  const createKeyEvent = (
    sourceEvent: KeyboardEvent | MouseEvent,
    key: string,
    code: string,
    repeat: boolean,
  ): KeyEvent => ({
    key,
    code,
    ...lodash.pick(sourceEvent, 'shiftKey', 'altKey', 'ctrlKey', 'metaKey'),
    repeat,
    sourceEvent,
    onRelease: listener => addKeyReleaseListener(code, listener),
    preventDefault: () => sourceEvent.preventDefault(),
    stopImmediatePropagation: () => sourceEvent.stopImmediatePropagation(),
  })
  const handleKeyUp = (
    code: string,
    sourceEvent: KeyboardEvent | MouseEvent | null,
    cancelled = false,
  ) => {
    suppressedRepeatKeys.delete(code)
    const listeners = keyReleaseListeners.get(code)
    if (!listeners) {
      return
    }
    keyReleaseListeners.delete(code)
    listeners.forEach(listener => listener({ sourceEvent, cancelled }))
  }
  const handleKeyDown = (e: KeyEvent) => {
    if (!config.enable) {
      return
    }
    if (e.repeat && suppressedRepeatKeys.has(e.code)) {
      e.stopImmediatePropagation()
      e.preventDefault()
      return
    }
    const eventDocument = e.sourceEvent.view?.document ?? document
    config.bindings.forEach(binding => {
      if (binding.keys.length === 0) {
        return
      }
      const allowRepeat = isRepeatAllowed(binding.action)
      if (e.repeat && !allowRepeat) {
        return
      }

      const isTypingNow = isTyping(eventDocument)

      // 打字时无视快捷键
      if (binding.action.ignoreTyping !== false && isTypingNow) {
        return
      }

      // 忽略其他可聚焦元素
      const hasElementFocus = (() => {
        if (isTypingNow) {
          return true
        }
        const activeElement = getActiveElement(eventDocument)
        if (([eventDocument.body, null] as (Element | null)[]).includes(activeElement)) {
          return false
        }
        const { HTMLMediaElement, HTMLDivElement, HTMLInputElement } = eventDocument.defaultView
        if (activeElement instanceof HTMLMediaElement) {
          return false
        }
        // 播放器内各种控制按钮的焦点
        if (
          activeElement instanceof HTMLDivElement &&
          activeElement.classList.contains('bpx-player-ctrl-btn')
        ) {
          return false
        }
        // 播放器内各种设置项按钮的焦点
        if (activeElement instanceof HTMLInputElement && activeElement.classList.contains('bui')) {
          return false
        }
        return true
      })()
      if (
        binding.action.ignoreFocus === false &&
        binding.action.ignoreTyping !== false &&
        hasElementFocus
      ) {
        return
      }

      const key = e.key.toLowerCase()

      // 全景视频禁用 WASD 快捷键
      const panoramaControl = dq('.bilibili-player-sphere-control') as HTMLElement
      if (
        panoramaControl !== null &&
        panoramaControl.style.display !== 'none' &&
        ['w', 'a', 's', 'd'].includes(key)
      ) {
        return
      }

      const modifyKeyNotMatch = modifyKeys.some(m => {
        const needModifyKey = binding.keys.includes(m)
        const optionalModifyKey = binding.keys.includes(`[${m}]`)
        if (optionalModifyKey) {
          return false
        }
        const isModifyKeyPressed = e[`${m}Key`]
        return needModifyKey !== isModifyKeyPressed
      })
      if (modifyKeyNotMatch) {
        return
      }
      const restKeys = binding.keys
        .filter(k => !modifyKeys.some(m => m === k.toLowerCase()))
        .map(k => k.toLowerCase())
      const keyMatch =
        restKeys.includes(e.key.toLowerCase()) || restKeys.includes(e.code.toLowerCase())
      if (!keyMatch) {
        return
      }

      const actionResult = binding.action.run({
        binding,
        isWatchlater,
        isMediaList,
        event: e,
        clickElement,
        changeVideoTime,
        showTip,
      })

      const actionSuccess = !lodash.isNil(actionResult) && actionResult !== false
      if (binding.action.prevent ?? actionSuccess) {
        if (!allowRepeat) {
          suppressedRepeatKeys.add(e.code)
        }
        e.stopImmediatePropagation()
        e.preventDefault()
      }
    })
  }

  const keyboardHandler = (event: KeyboardEvent) => {
    handleKeyDown(createKeyEvent(event, event.key, event.code, event.repeat))
    if (
      config.enable &&
      shouldBlockBilibiliPlayerShortcut(event, config.blockedBilibiliPlayerShortcuts)
    ) {
      event.stopImmediatePropagation()
      event.preventDefault()
    }
  }
  const keyboardUpHandler = (event: KeyboardEvent) => {
    handleKeyUp(event.code, event)
  }
  const mouseHandler = (event: MouseEvent) => {
    const key = mouseButtonKeys[event.button]
    if (!key) {
      return
    }
    handleKeyDown(createKeyEvent(event, key, key, false))
    if (!event.defaultPrevented) {
      return
    }
    consumedMouseButtons.add(event.button)
  }
  const mouseUpHandler = (event: MouseEvent) => {
    const key = mouseButtonKeys[event.button]
    if (!key) {
      return
    }
    handleKeyUp(key, event)
    if (!consumedMouseButtons.has(event.button)) {
      return
    }
    event.stopImmediatePropagation()
    event.preventDefault()
    window.setTimeout(() => consumedMouseButtons.delete(event.button))
  }
  const auxClickHandler = (event: MouseEvent) => {
    if (!consumedMouseButtons.delete(event.button)) {
      return
    }
    event.stopImmediatePropagation()
    event.preventDefault()
  }
  const blurHandler = () => {
    keyReleaseListeners.forEach((_, code) => handleKeyUp(code, null, true))
    suppressedRepeatKeys.clear()
    consumedMouseButtons.clear()
  }

  const bindEvents = (target: EventTarget) => {
    target.addEventListener('keydown', keyboardHandler, { capture: true })
    target.addEventListener('keyup', keyboardUpHandler, { capture: true })
    target.addEventListener('mousedown', mouseHandler, { capture: true })
    target.addEventListener('mouseup', mouseUpHandler, { capture: true })
    target.addEventListener('auxclick', auxClickHandler, { capture: true })
  }
  bindEvents(document.body)
  window.addEventListener('blur', blurHandler)
  if (matchCurrentPage(liveUrls)) {
    const boundFrames = new WeakSet<HTMLIFrameElement>()
    select('.live-player-bg .player').then(player => {
      if (!player) {
        return
      }
      childListSubtree(player, () => {
        player.querySelectorAll('iframe').forEach(frame => {
          if (boundFrames.has(frame)) {
            return
          }
          boundFrames.add(frame)
          const bindDocument = () => {
            const frameDocument = frame.contentDocument
            if (!frameDocument) {
              return
            }
            bindEvents(frameDocument)
            frameDocument.defaultView?.addEventListener('blur', blurHandler)
          }
          frame.addEventListener('load', bindDocument)
          bindDocument()
        })
      })
    })
  }
  shadowDomObserver.watchShadowDom({
    added: shadowDom => bindEvents(shadowDom.shadowRoot),
  })
  return config
})
export type KeymapConfig = ReturnType<typeof loadKeymap>
