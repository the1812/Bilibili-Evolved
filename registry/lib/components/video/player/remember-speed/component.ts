import { Toast } from '@/core/toast'
import type { Subject } from '../common/mini-rxjs'
import {
  EntryContext,
  EntrySpeedComponent,
  NATIVE_SUPPORTED_VALUES,
  VideoIdObject,
} from '../common/speed'
import {
  NoSuchSpeedMenuItemElementError,
  PLAYER_AGENT,
  SpeedContext,
} from '../common/speed/context'
import { formatSpeedText } from '../common/speed/utils'
import {
  forgetLocalSpeed,
  isRememberSpeedUsingRbvp,
  readRememberSpeedGlobal,
  readRememberSpeedLocal,
  rememberGlobalSpeed,
  rememberLocalSpeed,
} from './api'

export type Options = {
  /** 全局倍速 */
  globalSpeed: number
  /** 固定全局倍速 */
  fixGlobalSpeed: boolean
  /** 独立记忆倍速 */
  individualRemember: boolean
  /** 使用 RBVP 接管策略 */
  useRbvp: boolean
  /** 独立记忆倍速记录 */
  individualRememberRecord: Record<string, (string | number)[]>
  /** 弹出还原倍速提示 */
  showRestoreTip: boolean
}

export class RememberSpeedComponent extends EntrySpeedComponent<Options> {
  static readonly getAid = (aid = unsafeWindow.aid) => {
    if (!aid) {
      throw new Error('aid is unknown')
    }
    return aid
  }

  protected static readonly aidComparator = (a: string | number, b: string | number) =>
    a.toString() === b.toString()

  // 播放器可能在首次 videoChange 回调前就允许用户选择倍速。
  private initialSelection?: { item: Element; cid: string }
  private readonly onInitialClick = (event: MouseEvent) => {
    if (event.isTrusted && event.target instanceof Element) {
      const item = event.target.closest(PLAYER_AGENT.custom.speedMenuItem.selector)
      if (item) {
        this.initialSelection = { item, cid: unsafeWindow.cid }
      }
    }
  }

  constructor(entryContext: EntryContext, enabled$: Subject<boolean>) {
    super(entryContext, enabled$)
    enabled$.subscribe(enabled => {
      this.initialSelection = undefined
      if (enabled) {
        document.addEventListener('click', this.onInitialClick, true)
      } else {
        document.removeEventListener('click', this.onInitialClick, true)
      }
    })
  }

  usesRbvp() {
    return isRememberSpeedUsingRbvp()
  }

  getSpeedContextMixin({
    videoIdObject,
    set,
    reset: originReset,
    toggle,
    getActiveVideoSpeed,
    getOldActiveVideoSpeed,
  }: SpeedContext): Partial<SpeedContext> {
    const reset = async () => {
      const restoredVideoSpeed = this.getRestoredVideoSpeed(videoIdObject)
      await set(restoredVideoSpeed ?? 1)
    }
    if (this.usesRbvp()) {
      return {}
    }
    return {
      reset,
      // 当固定全局倍速且不开启独立记忆的情况下，普通的切换操作是在全局倍速与上一次倍速之间切换
      // 否则，就是在 1.0x 倍速与上一次倍速之间切换
      toggle: async (...args) => {
        const [legacyOrOffset, ...restArgs] = args
        // seek 用法，使用原 toggle 实现
        if (legacyOrOffset != null && typeof legacyOrOffset !== 'boolean') {
          toggle(legacyOrOffset, ...restArgs)
          return
        }
        const { fixGlobalSpeed, individualRemember, globalSpeed } = this.options
        const individualFixGlobalSpeed = fixGlobalSpeed && !individualRemember

        if (
          legacyOrOffset ||
          getActiveVideoSpeed() === (individualFixGlobalSpeed ? globalSpeed : 1)
        ) {
          await set(getOldActiveVideoSpeed())
          return
        }

        await (individualFixGlobalSpeed ? reset() : originReset())
      },
    }
  }

  protected migrate() {
    type MinedOptions = Partial<Options> & {
      speed?: number
      individualRememberList?: Record<string, (number | string)[]>
      remember?: boolean
    }
    const { options }: { options: MinedOptions } = this.settings
    let flag = false
    if (options.speed) {
      options.globalSpeed = +options.speed || 1
      delete options.speed
      flag = true
    }
    if (options.individualRememberList) {
      options.individualRememberRecord = lodash.cloneDeep(options.individualRememberList)
      delete options.individualRememberList
      flag = true
    }
    if (flag) {
      options.fixGlobalSpeed = false
      options.showRestoreTip = true
      options.useRbvp = false
      delete options.remember
      Toast.show(
        '「扩展倍速」和倍速快捷键插件成为独立的组件或插件啦！详情请阅读组件描述.（此弹出提醒仅显示一次）',
        '【记忆倍速】迁移提醒',
        8e3,
      )
    }
  }

  onSpeedContext(context: SpeedContext) {
    document.removeEventListener('click', this.onInitialClick, true)
    const { initialSelection } = this
    this.initialSelection = undefined
    const { videoSpeedChange$, videoIdObject, menuListElementClickSpeed$, set } = context
    if (this.usesRbvp()) {
      videoSpeedChange$.subscribe(value => {
        if (!this.settings.enabled) {
          return
        }
        rememberGlobalSpeed(value)
      })
      return
    }
    // 如果开启「独立记忆倍速」，则同时开启「固定全局倍速」
    this.options.individualRemember$.subscribe(value => {
      if (value) {
        this.options.fixGlobalSpeed = true
      }
    })
    // 如果关闭「固定全局倍速」，则同时关闭「独立记忆倍速」
    this.options.fixGlobalSpeed$.subscribe(value => {
      if (!value) {
        this.options.individualRemember = false
      }
    })
    const selectedBeforeReady =
      initialSelection &&
      initialSelection.cid === videoIdObject.cid &&
      context.menuListElement.contains(initialSelection.item)
    const restoredVideoSpeed = this.getRestoredVideoSpeed(videoIdObject)
    // 在用户第一次使用倍速记忆功能时，restoredVideoSpeed 可能为空
    if (restoredVideoSpeed && !selectedBeforeReady) {
      // 还原本身也会点击菜单。用户另选倍速或切换视频后，取消还原和过期的结果提示。
      let cancelled = false
      const unsubscribe = menuListElementClickSpeed$.subscribe({
        next: value => {
          if (value !== restoredVideoSpeed) {
            cancelled = true
          }
        },
        complete: () => {
          cancelled = true
        },
      })
      const restore = async () => {
        try {
          if (
            cancelled ||
            !this.settings.enabled ||
            this.usesRbvp() ||
            videoIdObject.cid !== unsafeWindow.cid
          ) {
            return
          }
          await set(restoredVideoSpeed, 1000)
          if (!cancelled && this.options.showRestoreTip) {
            let msg = `已还原到 ${formatSpeedText(restoredVideoSpeed)} 倍速`
            if (this.options.individualRemember && this.matchRememberSpeed() != null) {
              msg = `【独立倍速视频】${msg}`
            }
            Toast.info(msg, this.metadata.displayName, 3000)
          }
        } catch (err) {
          if (cancelled) {
            return
          }
          const toastTitle = `${this.metadata.displayName} - 倍速还原操作失败`
          const toastContent =
            err instanceof NoSuchSpeedMenuItemElementError
              ? `没有 ${err.formattedSpeed} 这样的倍速项`
              : String(err)
          Toast.error(toastContent, toastTitle, 5000)
          console.error(err)
        } finally {
          unsubscribe()
        }
      }
      // 等同轮的扩展倍速初始化后，再判断是否还需等待原生菜单项的文字。
      window.queueMicrotask(() => {
        if (
          cancelled ||
          !NATIVE_SUPPORTED_VALUES.includes(restoredVideoSpeed) ||
          context.query(restoredVideoSpeed)
        ) {
          restore()
          return
        }
        const stopWaiting = context.menuListElementMutations$.subscribe(() => {
          if (cancelled || context.query(restoredVideoSpeed)) {
            stopWaiting()
            restore()
          }
        })
      })
    }

    const remember = (value: number) => {
      if (!this.settings.enabled) {
        return
      }
      // 记忆倍速值
      if (this.options.individualRemember) {
        // 仅当被设定的倍速不等于全局记忆倍速时，才作为新的视频级别倍速记忆
        if (value !== +this.options.globalSpeed) {
          this.rememberSpeed(value)
        }
      } else if (!this.options.fixGlobalSpeed) {
        this.rememberSpeed(value, null)
      }
    }
    videoSpeedChange$.subscribe({
      next: remember,
      complete: () => {
        // 换片后新按钮也可能尚未就绪，等待期间仍要保留用户的手选。
        if (this.settings.enabled) {
          document.addEventListener('click', this.onInitialClick, true)
        }
      },
    })
    const { playbackRate } = context.videoElement
    if (selectedBeforeReady && context.query(playbackRate) === initialSelection.item) {
      remember(playbackRate)
    }
  }

  protected getRestoredVideoSpeed(videoIdObject: VideoIdObject) {
    if (this.usesRbvp()) {
      return readRememberSpeedLocal(videoIdObject.aid) ?? readRememberSpeedGlobal()
    }
    // 按以下优先级尝试获取需要还原的倍速值
    // - 如果启用了“分视频记忆（individualRemember）”，则使用当前视频相应的记忆倍速值（如果有）
    // - 使用“全局记忆值（speed）”
    return (
      (this.options.individualRemember && this.matchRememberSpeed(videoIdObject.aid)) ||
      this.readGlobalVideoSpeed()
    )
  }

  /**
   * 读取全局记忆的倍速值
   *
   * @returns 全局记忆的倍速值
   */
  readGlobalVideoSpeed() {
    return readRememberSpeedGlobal()
  }

  /**
   * 根据 aid 匹配记忆的倍速（用于区分视频记忆倍速的情形）
   *
   * @param aid 欲匹配的 aid，缺省情况下取当前页面视频的 aid
   * @returns 匹配的相应记忆倍速
   */
  matchRememberSpeed(aid?: string) {
    return readRememberSpeedLocal(aid)
  }

  /**
   * 记忆指定倍速
   *
   * @param speed 要记忆的倍速
   * @param aid 要针对性记忆的 aid 或 aid 数组，若不指定则从页面中自动获取，若指定为 `null`，则将 `speed` 参数以全局倍速值记忆
   */
  rememberSpeed(speed: number, aid?: string | string[] | null) {
    // 全局记忆
    if (lodash.isNull(aid)) {
      rememberGlobalSpeed(speed)
      return
    }
    // 针对特定视频/当前视频记忆
    rememberLocalSpeed(speed, aid)
  }

  /**
   * 忘记对指定 aid 记忆的倍速，返回值表示指定的 aid 之前是否被记忆
   *
   * @param aid 要忘记的 aid 或 aid 数组，若不指定则从页面中自动获取
   */
  forgetSpeed(aid?: string | string[]) {
    forgetLocalSpeed(aid)
  }
}
