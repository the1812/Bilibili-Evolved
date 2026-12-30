import { select } from '@/core/spin-query'
import { raiseEvent } from '@/core/utils'
import {
  ElementQuery,
  CustomNestedQuery,
  AgentType,
  PlayerQuery,
  CustomQuery,
  CustomQueryProvider,
  PlayerAgentEventTypes,
  PlayerAgentToggleSubtitleResult,
  PlayerAgentDanmakuSwitchState,
  CommonPlayerAgent,
} from './types'
import { showDanmakuStateTip, showPlayerTip } from './player-tip'

export const elementQuery = (selector: string): ElementQuery => {
  const func = () => select<HTMLElement>(selector)
  func.selector = selector
  func.sync = () => dq(selector) as HTMLElement
  return func
}
export const selectorWrap = (query: CustomNestedQuery<string>): CustomNestedQuery<ElementQuery> => {
  const map = (value: string | Record<string, any>): ElementQuery | Record<string, any> => {
    if (typeof value !== 'string') {
      return lodash.mapValues(value, map)
    }
    return elementQuery(value)
  }
  return lodash.mapValues(query, map) as CustomNestedQuery<ElementQuery>
}
export const click = (target: ElementQuery) => {
  const button = target.sync()
  button?.click()
  return button
}

export abstract class PlayerAgent
  extends EventTarget
  implements EnumEventTarget<`${PlayerAgentEventTypes}`>, CommonPlayerAgent
{
  isBpxPlayer = true

  abstract type: AgentType
  abstract query: PlayerQuery<ElementQuery>

  constructor() {
    super()
  }

  provideCustomQuery<CustomQueryType extends CustomQuery<string>>(
    config: CustomQueryProvider<CustomQueryType>,
  ) {
    const custom = selectorWrap(config[this.type] ?? config.video) as CustomQuery<ElementQuery>
    return {
      ...this,
      custom,
    } as this & { custom: { [key in keyof CustomQueryType]: ElementQuery } }
  }
  widescreen() {
    return click(this.query.control.buttons.widescreen)
  }
  webFullscreen() {
    return click(this.query.control.buttons.webFullscreen)
  }
  fullscreen() {
    return click(this.query.control.buttons.fullscreen)
  }
  togglePlay() {
    return click(this.query.control.buttons.start)
  }
  togglePip() {
    return click(this.query.control.buttons.pip)
  }
  toggleMute() {
    return click(this.query.control.buttons.volume)
  }
  getDanmakuState(): PlayerAgentDanmakuSwitchState | null {
    const checkbox = this.query.danmakuSwitch.sync() as HTMLInputElement
    if (!checkbox) {
      return null
    }
    if (checkbox.indeterminate) {
      return 'concise'
    }
    return checkbox.checked ? 'on' : 'off'
  }
  toggleDanmaku(): PlayerAgentDanmakuSwitchState | null {
    const checkbox = this.query.danmakuSwitch.sync() as HTMLInputElement
    if (!checkbox) {
      return null
    }
    checkbox.checked = !checkbox.checked
    raiseEvent(checkbox, 'change')
    return this.getDanmakuState()
  }
  getSupportedDanmakuStates(): PlayerAgentDanmakuSwitchState[] {
    const isThreeState = this.query.danmakuSwitch
      .sync()
      ?.closest('.bpx-player-dm-switch')
      ?.classList.contains('bui-danmaku-switch-new')
    return isThreeState ? ['on', 'concise', 'off'] : ['on', 'off']
  }
  /** 设置弹幕状态, 返回实际状态; 不支持目标状态时不进行切换. */
  setDanmakuState(target: PlayerAgentDanmakuSwitchState): PlayerAgentDanmakuSwitchState | null {
    const supported = this.getSupportedDanmakuStates()
    let state = this.getDanmakuState()
    if (!supported.includes(target)) {
      return state
    }
    for (let i = 0; i < supported.length && state !== null && state !== target; i++) {
      state = this.toggleDanmaku()
    }
    return state
  }
  toggleSubtitle(preferredLanguage?: string): PlayerAgentToggleSubtitleResult {
    const closeSwitch = dq('.bpx-player-ctrl-subtitle-close-switch') as HTMLDivElement | null

    const isNoSubtitleConfigured = !closeSwitch
    if (isNoSubtitleConfigured) {
      return {
        element: null,
        result: 'no-subtitle-configured',
      }
    }

    const isSubtitleDisabled = closeSwitch?.classList.contains('bpx-state-active')
    if (!isSubtitleDisabled) {
      closeSwitch?.click()
      return {
        element: closeSwitch,
        result: 'success',
      }
    }

    const subtitleOptions = dqa(
      '.bpx-player-ctrl-subtitle-major .bpx-player-ctrl-subtitle-language-item',
    ) as HTMLDivElement[]
    if ((subtitleOptions?.length ?? 0) === 0) {
      return {
        element: null,
        result: 'no-subtitle-configured',
      }
    }

    const storedSubtitleLanguage =
      this.getPlayerConfig<null, string>('subtitle.preferred_language', null) ??
      this.getPlayerConfig<null, string>('subtitle.lan', null)
    const subtitleLanguage = preferredLanguage?.trim() || storedSubtitleLanguage
    if (subtitleLanguage === null) {
      const firstOption = subtitleOptions.at(0)
      firstOption?.click()
      return {
        element: firstOption,
        result: 'success',
      }
    }

    const normalizedLanguage = subtitleLanguage.replace(/^ai-/, '')
    const baseLanguage = normalizedLanguage.split('-')[0]
    const matchers = [
      () => subtitleOptions.find(it => it.dataset.lan === normalizedLanguage),
      () =>
        subtitleOptions.find(
          it => !it.dataset.lan?.startsWith('ai-') && it.dataset.lan?.includes(baseLanguage),
        ),
      () => subtitleOptions.find(it => it.dataset.lan === `ai-${baseLanguage}`),
      () => subtitleOptions.at(0),
    ]

    const option = matchers.map(match => match()).find(Boolean)
    if (!option) {
      return {
        element: null,
        result: 'no-subtitle-configured',
      }
    }

    option.click()
    return {
      element: option,
      result: 'success',
    }
  }

  /** true 开灯，false 关灯 */
  async toggleLight(on?: boolean) {
    if (!this.nativeApi) {
      return null
    }
    const isLightOn = !this.nativeApi.getLightOff()
    const targetLightOn = on ?? !isLightOn
    const changed = targetLightOn !== isLightOn
    if (changed) {
      this.nativeApi.setLightOff(!targetLightOn)
      // 同步设置面板中的 "关灯模式" 勾选框 (原生 API 不会自动更新该 UI), 面板懒加载可能尚未完成
      this.query.control.settings.lightOff().then(checkbox => {
        if (checkbox instanceof HTMLInputElement) {
          checkbox.checked = !targetLightOn
        }
      })
    }
    window.dispatchEvent(
      new CustomEvent('playerLightChange', { detail: { lightOn: targetLightOn } }),
    )
    return changed ? targetLightOn : null
  }

  getPlayerConfig<DefaultValueType = unknown, ValueType = DefaultValueType>(
    target: string,
    defaultValue?: DefaultValueType,
  ): ValueType | DefaultValueType {
    const storageKey = this.isBpxPlayer ? 'bpx_player_profile' : 'bilibili_player_settings'
    return lodash.get(JSON.parse(localStorage.getItem(storageKey)), target, defaultValue)
  }

  isAutoPlay() {
    return this.getPlayerConfig('video_status.autoplay')
  }

  isAutoPlayNextVideo(): boolean {
    return this.nativeApi.getHandoff() !== this.nanoApi.HandoffKind.Abort
  }

  setAutoPlayNextVideo(enabled: boolean) {
    const { nativeApi, nanoApi } = this
    if (!nativeApi?.getHandoff || !nativeApi?.setHandoff || !nanoApi?.HandoffKind) {
      console.warn('[PlayerAgent] handoff API unavailable, skip autoplay setting')
      return
    }
    const target = enabled ? nanoApi.HandoffKind.Auto : nanoApi.HandoffKind.Abort
    if (nativeApi.getHandoff() !== target) {
      nativeApi.setHandoff(target)
    }
  }

  // https://github.com/the1812/Bilibili-Evolved/discussions/4341
  get nativeApi() {
    return unsafeWindow.player || unsafeWindow.playerRaw
  }

  get nanoApi() {
    return unsafeWindow.nano
  }

  get nanoTypeMap(): Record<PlayerAgentEventTypes, string> {
    return {
      [PlayerAgentEventTypes.Play]: this.nanoApi.EventType.Player_Play,
      [PlayerAgentEventTypes.Pause]: this.nanoApi.EventType.Player_Pause,
    }
  }

  private eventHandlerMap = new Map<
    EventListenerOrEventListenerObject,
    {
      handler: EventListener
      options: boolean | AddEventListenerOptions
    }
  >()

  addEventListener(
    type: `${PlayerAgentEventTypes}`,
    callback: EventListener,
    options?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, callback, options)
    const registerHandler = (nanoType: string) => {
      if (typeof options === 'object' && options.once) {
        this.nativeApi.once(nanoType, callback)
      } else {
        this.nativeApi.on(nanoType, callback)
      }
      this.eventHandlerMap.set(callback, {
        handler: callback,
        options,
      })
    }
    const nanoType = this.nanoTypeMap[type]
    if (!nanoType) {
      console.warn('[PlayerAgent] unknown event type', type)
      return
    }
    registerHandler(nanoType)
  }

  removeEventListener(
    type: `${PlayerAgentEventTypes}`,
    callback: EventListener,
    options?: boolean | EventListenerOptions,
  ): void {
    super.removeEventListener(type, callback, options)
    const unregisterHandler = (nanoType: string) => {
      const handlerData = this.eventHandlerMap.get(callback)
      if (!handlerData || lodash.isEqual(options, handlerData.options)) {
        return
      }
      this.nativeApi.off(nanoType, handlerData.handler)
    }
    const nanoType = this.nanoTypeMap[type]
    if (!nanoType) {
      return
    }
    unregisterHandler(nanoType)
  }

  /** 获取是否静音 */
  isMute() {
    if (!this.nativeApi) {
      return null
    }
    if (this.nativeApi.isMuted) {
      return this.nativeApi.isMuted()
    }
    return this.nativeApi.isMute()
  }
  /** 更改音量 (%) */
  changeVolume(change: number) {
    if (!this.nativeApi) {
      return null
    }
    if (this.nativeApi.getVolume) {
      const current = this.nativeApi.getVolume()
      this.nativeApi.setVolume(current + change / 100)
      return Math.round(this.nativeApi.getVolume() * 100)
    }
    const current = this.nativeApi.volume()
    this.nativeApi.volume(current + change / 100)
    return Math.round(this.nativeApi.volume() * 100)
  }
  /** 跳转到指定时间 */
  seek(time: number) {
    if (!this.nativeApi) {
      return null
    }
    this.nativeApi.seek(time)
    return this.nativeApi.getCurrentTime() as number
  }
  /** 更改时间 */
  changeTime(change: number) {
    if (!this.nativeApi) {
      return null
    }
    const video = this.query.video.element.sync() as HTMLVideoElement
    if (!video) {
      return null
    }
    this.nativeApi.seek(video.currentTime + change, video.paused)
    return this.nativeApi.getCurrentTime()
  }
  /** 切换到上一分 P */
  previousPart() {
    if (!this.nativeApi?.getManifest?.().hasPrev) {
      return null
    }
    return this.nativeApi.prev()
  }
  /** 切换到下一分 P */
  nextPart() {
    if (!this.nativeApi?.getManifest?.().hasNext) {
      return null
    }
    return this.nativeApi.next()
  }
  /** 打开播放器右键菜单 */
  openMenu() {
    // menu size: 386.6 x 311 (2020-03-29)
    // menu size: 176.65 x 194 (2020-06-09)
    const player = this.query.video.container.sync() as HTMLElement
    if (!player) {
      return null
    }
    const rect = player.getBoundingClientRect()
    player.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: false,
        view: unsafeWindow,
        button: 2,
        buttons: 0,
        clientX: rect.x + rect.width / 2 - 176.65 / 2,
        clientY: rect.y + rect.height / 2 - 194 / 2,
      }),
    )
    return true
  }
  /** 在播放器中央显示提示框 */
  async showTip(text: string, icon: string) {
    showPlayerTip(await this.query.playerArea(), text, icon)
  }
  /** 在播放器中央显示弹幕开关状态提示 */
  async showDanmakuStateTip(state: PlayerAgentDanmakuSwitchState) {
    showDanmakuStateTip(await this.query.playerArea(), state)
  }
}
