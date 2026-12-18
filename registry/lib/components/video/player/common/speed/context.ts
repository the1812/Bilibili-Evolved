import { playerAgent } from '@/components/video/player-agent'
import { LifeCycleEventTypes } from '@/core/life-cycle'
import { childListSubtree, videoChange } from '@/core/observer'
import { isComponentEnabled } from '@/core/settings'
import { des } from '@/core/utils'
import { ascendingSort } from '@/core/utils/sort'
import { plugins } from '@/plugins/plugin'
import { bindCallback, firstValueFrom, fromEvent, subject, Subject } from '../mini-rxjs'
import { bufferSet } from '../mini-rxjs/operators/bufferSet'
import { combineLatest } from '../mini-rxjs/operators/combineLatest'
import { debounceTime } from '../mini-rxjs/operators/debounceTime'
import { distinctUntilChanged } from '../mini-rxjs/operators/distinctUntilChanged'
import { filter } from '../mini-rxjs/operators/filter'
import { map } from '../mini-rxjs/operators/map'
import { pairwise } from '../mini-rxjs/operators/pairwise'
import { startWith } from '../mini-rxjs/operators/startWith'
import type { EntrySpeedComponent } from '../speed'
import { convertToXPath, formatSpeedText, parseSpeedText, useShare } from './utils'

export const PLAYER_AGENT = playerAgent.provideCustomQuery({
  video: {
    speedMenuList: '.bilibili-player-video-btn-speed-menu, .bpx-player-ctrl-playbackrate-menu',
    speedMenuItem:
      '.bilibili-player-video-btn-speed-menu-list, .bpx-player-ctrl-playbackrate-menu-item',
    speedNameBtn: '.bilibili-player-video-btn-speed-name, .bpx-player-ctrl-playbackrate-result',
    speedContainer: '.bilibili-player-video-btn-speed, .bpx-player-ctrl-playbackrate',
    active: '.bilibili-player-active, .bpx-state-active',
    show: '.bilibili-player-speed-show, .bpx-state-show',
  },
  bangumi: {
    speedMenuList: '.squirtle-speed-select-list, .bpx-player-ctrl-playbackrate-menu',
    speedMenuItem: '.squirtle-select-item, .bpx-player-ctrl-playbackrate-menu-item',
    speedNameBtn: '.squirtle-speed-select-result, .bpx-player-ctrl-playbackrate-result',
    speedContainer: '.squirtle-speed-wrap, .bpx-player-ctrl-playbackrate',
    active: '.active, .bpx-state-active',
    // bangumi 那边没有这种 class, 随便填一个就行了
    show: '.bilibili-player-speed-show, .bpx-state-show',
  },
})

export type VideoIdObject = { aid: string; cid: string }

export enum SpeedSeekPosition {
  MIN,
  CURRENT,
  MAX,
}

export interface SpeedContext {
  readonly videoChange$: Subject<VideoIdObject>
  readonly speedContext$: Subject<SpeedContext>
  readonly videoIdObject: VideoIdObject
  /** 等待播放器就绪期间手选的档位。实际生效后才通知 videoSpeedChange$。 */
  readonly initialSelection?: number
  /** 捕获阶段的手选只取消旧还原，不能据此强制设速或写入记忆。 */
  readonly manualSelection$?: Subject<number>
  readonly containerElement: HTMLElement
  readonly videoElement: HTMLVideoElement
  readonly nameBtnElement: HTMLElement
  readonly menuListElement: HTMLElement
  readonly activeVideoSpeed$: Subject<number>
  readonly playbackRate$: Subject<number>
  readonly playbackRateChange$: Subject<number>
  readonly menuListElementClickSpeed$: Subject<number>
  readonly menuListElementClickSpeedChange$: Subject<number>
  readonly videoSpeedChange$: Subject<number>
  readonly menuListElementMutations$: Subject<{
    attributes: MutationRecord[]
    childList: MutationRecord[]
    characterData: MutationRecord[]
  }>

  getAvailableSpeedValues(): number[]
  getActiveVideoSpeed(): number
  getOldActiveVideoSpeed(): number | undefined
  getOldPlaybackRate(): number | undefined

  query(speed: number): HTMLElement | null
  /**
   * 通过模拟点击倍速菜单项来设置倍速
   *
   * 若指定的倍速值不在倍速菜单里，或等待倍速菜单就绪后，最终设定的倍速值与指定的倍速值不相符，则会抛出异常
   *
   * @param value 欲设置的倍速值
   */
  set(value: number, timeout?: number): Promise<void>
  /**
   * 强行设置倍速
   *
   * 通过 {@link set} 或 {@link toggle} 方法设置的倍速，可能会因为指定的倍速值不在倍速菜单里而失败，如果想要强行设置倍速值，就需要使用此方法
   *
   * 【注意】谨慎使用此方法，这个方法不会更新倍速菜单的状态，有可能造成状态不一致的现象，而且还可能会影响上次倍速值，从而出现一些其他的副作用
   */
  force(value: number): Promise<void>
  /** 重置倍速为 1.0x */
  reset(): Promise<void>
  /**
   * 切换倍速
   *
   * 默认情况下，如果当前倍速不是 1.0x，则切换到 1.0x（即重置当前视频倍速），否则切换到上次倍速
   *
   * @param legacy 传统方式：无论当前倍速如何，均切换到上次倍速
   */
  toggle(legacy?: boolean): Promise<void>
  /**
   * 切换倍速
   *
   * 类似文件系统 API 提供的 `seek` 函数，将倍速菜单被视作可寻址的地址空间，想象一个「指针」指向当前激活的倍速菜单项，
   * 「指针」每次移动后所指向的倍速菜单项就成为新的被激活的倍速菜单项，通过给定参照和偏移量移动「指针」，就完成了切换倍速的操作.
   *
   * @param offset 「指针」偏移量
   * @param whence 可选，默认为当前倍速菜单项，给 offset 一个参照，表示从何处开始偏移量的计算
   */
  toggle(offset: number, whence?: SpeedSeekPosition): Promise<void>
  /**
   * 提高倍速
   *
   * 类似于：
   *
   * ```
   * toggle(1, SpeedSeekPosition.CURRENT)
   * ```
   *
   * 与之不同的是，如果当前倍速已经是倍速菜单里最高的倍速，不会产生作用，也不会抛出异常
   */
  increase(): Promise<void>
  /**
   * 降低倍速
   *
   * 类似于：
   *
   * ```
   * toggle(-1, SpeedSeekPosition.CURRENT)
   * ```
   *
   * 与之不同的是，如果当前倍速已经是倍速菜单里最低的倍速，不会产生作用，也不会抛出异常
   */
  decrease(): Promise<void>
}

export interface DisposableSpeedContext extends SpeedContext {
  dispose(): void
}

const useMutationObserver = (
  target: Node,
  mutationInit: MutationObserverInit,
  callback: MutationCallback,
) => {
  const observer = new MutationObserver(callback)
  observer.observe(target, mutationInit)
  return observer
}

const buildElementPart = (observer: MutationObserver) => {
  const containerElement = PLAYER_AGENT.custom.speedContainer.sync()
  const videoElement = PLAYER_AGENT.query.video.element.sync() as HTMLVideoElement | null
  if (!containerElement || !videoElement) {
    return null
  }

  const nameBtnElement = containerElement.querySelector(
    PLAYER_AGENT.custom.speedNameBtn.selector,
  ) as HTMLButtonElement
  const menuListElement = containerElement.querySelector(
    PLAYER_AGENT.custom.speedMenuList.selector,
  ) as HTMLElement
  if (
    !nameBtnElement ||
    !menuListElement?.querySelector(PLAYER_AGENT.custom.speedMenuItem.selector)
  ) {
    return null
  }
  if (!nameBtnElement.textContent.trim()) {
    // 按钮可能只更新已有文本节点。复用本轮观察器，仅在按钮内监听文字变化。
    observer.observe(nameBtnElement, { characterData: true, subtree: true })
    return null
  }

  const query = (speed: number) =>
    des<HTMLElement | null>(
      `./*[(${convertToXPath(PLAYER_AGENT.custom.speedMenuItem.selector)})` +
        // 以前实现功能时发现一个 BUG，在用户点击 1.0x 倍速后，却错误选中 11.0x 倍速
        // 删掉 11.0x 倍速后，再选择 1.0x 倍速就没不会产生此问题，这是因为之前的实现使用 contains 函数判断，由于 11.0x 倍速文本包含 1.0x，所以被误判了
        // 原先使用 contains 而不直接比较的原因是，自定义的倍速菜单项，可能在创建时引入了多余的空白符，现在使用 normalize-space 代替之前的做法
        // see: https://developer.mozilla.org/en-US/docs/Web/XPath/Functions/normalize-space
        // 自定义的倍速菜单项，在创建时引入了多余的空白符，需要通过 normalize-space 函数排除掉
        ` and normalize-space()="${formatSpeedText(speed)}"]`,
      menuListElement,
    )

  let activeVideoSpeed: number
  let oldActiveVideoSpeed: number
  let availableSpeedValues: number[]
  const menuListElementMutations$ = subject()
  const activeVideoSpeed$ = subject<number>().pipe(distinctUntilChanged())

  activeVideoSpeed$
    .pipe<[number, number]>(startWith(undefined), pairwise())
    .subscribe(([oldValue, newValue]) => {
      oldActiveVideoSpeed = oldValue
      activeVideoSpeed = newValue
    })

  const updateActiveVideoSpeed = (target?: HTMLElement | CharacterData) => {
    if (!target) {
      return
    }
    switch (target.nodeType) {
      case Node.TEXT_NODE:
        activeVideoSpeed$.next(parseSpeedText((target as CharacterData).data))
        break
      case Node.ELEMENT_NODE:
        activeVideoSpeed$.next(parseSpeedText((target as HTMLElement).innerHTML))
        break
      default:
        console.warn(
          'The target parameter of updateActiveVideoSpeed must be a Node, and the node type must be one of TEXT_NODE and ELEMENT_NODE',
        )
        break
    }
  }

  const updateAvailableSpeedValues = () => {
    availableSpeedValues = lodash([...menuListElement.children])
      .map(element => lodash.attempt(() => parseSpeedText(element.textContent)))
      .reject(speed => lodash.isError(speed))
      .sort(ascendingSort())
      .value() as number[]
  }

  // 初始更新
  updateActiveVideoSpeed(nameBtnElement)
  updateAvailableSpeedValues()

  const menuListElementObserver = useMutationObserver(
    menuListElement,
    // 菜单项可能先挂载，再替换内部文本节点或写入已有文本节点。
    { childList: true, attributes: true, subtree: true, characterData: true },
    mutations => {
      const {
        attributes = [],
        childList = [],
        characterData = [],
      } = lodash.groupBy(mutations, 'type')
      if (childList.length || characterData.length) {
        updateAvailableSpeedValues()
      }
      menuListElementMutations$.next({ attributes, childList, characterData })
    },
  )

  const nameBtnElementObserver = useMutationObserver(
    nameBtnElement,
    { childList: true, subtree: true },
    mutations => {
      mutations.forEach(mutation => {
        const [newTextNode] = mutation.addedNodes
        updateActiveVideoSpeed(newTextNode as HTMLElement | CharacterData)
      })
    },
  )

  const dispose = () => {
    menuListElementObserver.disconnect()
    nameBtnElementObserver.disconnect()
  }

  return {
    containerElement,
    videoElement,
    nameBtnElement,
    menuListElement,
    query,
    dispose,
    activeVideoSpeed$,
    menuListElementMutations$,
    getActiveVideoSpeed: () => activeVideoSpeed,
    getOldActiveVideoSpeed: () => oldActiveVideoSpeed,
    getAvailableSpeedValues: () => availableSpeedValues,
  }
}

const buildSubjectPart = (
  elementContext: ReturnType<typeof buildElementPart>,
  videoIdObject: VideoIdObject,
  manualSelection$: Subject<number>,
  clearSelection: () => void,
  initialSelection?: number,
) => {
  const { videoElement, menuListElement } = elementContext
  const menuClicks = fromEvent(menuListElement, 'click')

  const menuListElementClickSpeed$ = menuClicks.pipe<number>(
    map(ev => {
      const { innerText, innerHTML } = ev.target as HTMLLIElement
      const speedText = innerText.trim() || innerHTML.trim()
      return lodash.attempt(() => parseSpeedText(speedText))
    }),
    filter(value => !lodash.isError(value)),
  )
  const playbackRate$ = subject(({ next }) => {
    // 沿着 videoElement 的原型链一路向上找，直到找到 hasOwnProperty playbackRate 的 prototype 或者 null
    let proto: { playbackRate: number } = videoElement

    do {
      proto = Object.getPrototypeOf(proto)
    } while (proto === null || !Object.prototype.hasOwnProperty.call(proto, 'playbackRate'))

    const descriptor = Object.getOwnPropertyDescriptor(proto, 'playbackRate')

    Object.defineProperty(proto, 'playbackRate', {
      set(v) {
        descriptor.set.call(this, v)
        next(v)
      },
    })

    return () => {
      Object.defineProperty(proto, 'playbackRate', descriptor)
    }
  })
  const menuListElementClickSpeedChange$ = menuListElementClickSpeed$.pipe(distinctUntilChanged())
  let oldSelectedVideoSpeed: number
  let selectedVideoSpeed: number

  // 播放器的临时加速可能只修改播放按钮文字，不会触发倍速菜单点击。
  // 只用按钮文字的变化记录历史，会把临时倍速误认为用户上次选择的倍速。
  const recordSelection = (speed: number) => {
    if (speed !== selectedVideoSpeed) {
      oldSelectedVideoSpeed = selectedVideoSpeed
      selectedVideoSpeed = speed
    }
  }
  menuListElementClickSpeedChange$.subscribe(recordSelection)

  const playbackRateChange$ = playbackRate$.pipe(distinctUntilChanged())

  // 选择和设速的先后顺序不固定。只确认当前播放器的最后一次选择，忽略临时加速。
  const videoSpeedChange$ = subject<number>().pipe(distinctUntilChanged())
  let pendingSpeed = initialSelection
  const confirm = () => {
    if (
      pendingSpeed !== undefined &&
      videoIdObject.cid === unsafeWindow.cid &&
      videoElement.playbackRate === pendingSpeed &&
      videoElement === PLAYER_AGENT.query.video.element.sync()
    ) {
      const speed = pendingSpeed
      pendingSpeed = undefined
      // 重复选择同一档时通知会被去重，仍须清掉重建时使用的待确认选择。
      clearSelection()
      recordSelection(speed)
      videoSpeedChange$.next(speed)
    }
  }
  const select = (speed: number) => {
    pendingSpeed = speed
    window.queueMicrotask(confirm)
  }
  manualSelection$.subscribe(select)
  menuListElementClickSpeed$.subscribe(select)
  videoElement.addEventListener('ratechange', confirm)
  if (initialSelection !== undefined) {
    window.queueMicrotask(confirm)
  }

  let oldPlaybackRate: number

  playbackRateChange$
    .pipe<[number, number]>(debounceTime(200), startWith(undefined), pairwise())
    .subscribe(([oldValue]) => {
      oldPlaybackRate = oldValue
    })

  const subjects = {
    manualSelection$,
    menuListElementClickSpeed$,
    menuListElementClickSpeedChange$,
    playbackRate$,
    playbackRateChange$,
    videoSpeedChange$,
  }

  const dispose = () => {
    pendingSpeed = undefined
    videoElement.removeEventListener('ratechange', confirm)
    lodash.values(subjects).forEach(subject$ => {
      subject$.complete()
    })
    menuClicks.complete()
    elementContext.dispose()
  }

  return {
    ...elementContext,
    ...subjects,
    videoIdObject,
    initialSelection,
    dispose,
    getOldActiveVideoSpeed: () => oldSelectedVideoSpeed ?? elementContext.getOldActiveVideoSpeed(),
    getOldPlaybackRate: () => oldPlaybackRate,
  }
}

export const [NoSuchSpeedMenuItemElementError] = useShare(
  'speed.NoSuchSpeedMenuItemElementError',
  () =>
    class InnerNoSuchSpeedMenuItemElementError extends Error {
      readonly formattedSpeed: string
      constructor(readonly speed: number) {
        const formattedSpeedMaybeError = lodash.attempt(() => formatSpeedText(speed))
        const formattedSpeed = lodash.isError(formattedSpeedMaybeError)
          ? String(speed)
          : String(formattedSpeedMaybeError)
        super(`There is no such speed menu item as ${formattedSpeed}`)
        this.formattedSpeed = formattedSpeed
      }
    },
)

const buildMethodPart = (speedContext: ReturnType<typeof buildSubjectPart>) => {
  const {
    query,
    videoElement,
    videoSpeedChange$,
    getOldActiveVideoSpeed,
    getAvailableSpeedValues,
    getActiveVideoSpeed,
  } = speedContext

  const set = async (value: number, timeoutArg = 200) => {
    const speedMenuItemElement = query(value)

    if (speedMenuItemElement == null) {
      throw new NoSuchSpeedMenuItemElementError(value)
    }

    speedMenuItemElement.click()

    const check = result => {
      if ((result ?? videoElement.playbackRate) !== value) {
        throw new Error(`failed to set ${formatSpeedText(value)} video speed.`)
      }
    }

    const promises = [
      firstValueFrom(videoSpeedChange$.pipe(debounceTime(Math.max(0, timeoutArg || 0)))),
    ]

    if (timeoutArg > 0) {
      promises.push(
        new Promise((resolve, reject) => setTimeout(() => setTimeout(reject, timeoutArg))),
      )
    }

    await Promise.all(promises).then(check).catch(check)
  }

  const force = async (value: number) => {
    videoElement.playbackRate = value
  }

  const reset = async () => {
    await set(1)
  }

  const toggle = async (legacyOrOffset?: boolean | number, whence?: SpeedSeekPosition) => {
    if (lodash.isNil(legacyOrOffset)) {
      legacyOrOffset = false
    }

    if (typeof legacyOrOffset === 'boolean') {
      if (!legacyOrOffset && videoElement.playbackRate !== 1) {
        await reset()
      } else {
        await set(getOldActiveVideoSpeed())
      }
    } else {
      const availableSpeedValues = getAvailableSpeedValues()
      switch (whence) {
        case SpeedSeekPosition.MIN:
          await set(availableSpeedValues[legacyOrOffset])
          break
        case SpeedSeekPosition.MAX:
          await set(availableSpeedValues[availableSpeedValues.length - 1 + legacyOrOffset])
          break
        case SpeedSeekPosition.CURRENT:
        default:
          {
            const index = availableSpeedValues.indexOf(getActiveVideoSpeed())
            if (index === -1) {
              throw new Error(
                'Unexpected Error: The available speed values do not include the active speed value, this should be a bug, please report the issue on github!',
              )
            }
            await set(availableSpeedValues[index + legacyOrOffset])
          }
          break
      }
    }
  }

  const step = async (direction: number) => {
    try {
      await toggle(direction, SpeedSeekPosition.CURRENT)
    } catch (error) {
      console.warn(error)
      if (!(error instanceof NoSuchSpeedMenuItemElementError)) {
        throw error
      }
    }
  }

  const increase = async () => {
    await step(1)
  }

  const decrease = async () => {
    await step(-1)
  }

  return Object.assign(speedContext, {
    set,
    force,
    reset,
    toggle,
    step,
    increase,
    decrease,
  })
}

const useShareSpeedContext = () => useShare<DisposableSpeedContext>('speed.speedContext')

export const useShareBuildArgument$ = () =>
  useShare<Subject<unknown>>('speed.buildArguments$', () =>
    subject().pipe(bufferSet((component: EntrySpeedComponent) => component.settings.enabled)),
  )

export const getSpeedContext = async (
  build: (args) => (context: DisposableSpeedContext) => DisposableSpeedContext = lodash.identity,
) => {
  const [speedContext, setSpeedContext] = useShareSpeedContext()

  if (speedContext) {
    return speedContext
  }

  // 首次 videoChange 之前菜单也可能可用。先取出档位，避免播放器重绘后丢失点击目标。
  let selection: { cid: string; speed: number }
  const onClick = (event: MouseEvent, menu?: HTMLElement, select?: (speed: number) => void) => {
    if (
      !event.isTrusted ||
      !(event.target instanceof Element) ||
      event.target.closest('[data-ref="close-btn"]')
    ) {
      return
    }
    const item = event.target.closest(PLAYER_AGENT.custom.speedMenuItem.selector)
    const container = PLAYER_AGENT.custom.speedContainer.sync()
    if (
      !item ||
      (menu && menu !== item.parentElement) ||
      item.parentElement !== container?.querySelector(PLAYER_AGENT.custom.speedMenuList.selector)
    ) {
      return
    }
    const speed = lodash.attempt(() => parseSpeedText(item.textContent.trim()))
    if (!lodash.isError(speed)) {
      selection = { cid: unsafeWindow.cid, speed }
      select?.(speed)
    }
  }
  let cancelWaiting: () => void
  let buildId = 0

  const [lifeCycleComponentLoaded$] = useShare('lifeCycleComponentLoaded$', () =>
    fromEvent(unsafeWindow, LifeCycleEventTypes.ComponentsLoaded),
  )
  const [shareBuildArgument$] = useShareBuildArgument$()
  // 合并同一轮注册的倍速组件。仅使用快捷键插件时，才需要等全部组件加载后以空列表初始化。
  const buildArgs$ = subject(({ next }) => {
    const cancelFallback = lifeCycleComponentLoaded$.subscribe(() => next([]))
    return shareBuildArgument$.subscribe((components: EntrySpeedComponent[]) => {
      cancelFallback()
      // 组件注册会合并到下一轮。先取消旧等待，防止此时补字触发已停用的组件。
      cancelWaiting?.()
      buildId++
      if (components.length) {
        document.addEventListener('click', onClick, true)
      } else {
        document.removeEventListener('click', onClick, true)
        selection = undefined
      }
      next(components)
    })
  }).pipe(debounceTime(0))
  const [videoChange$] = useShare('speed.videoChange$', () =>
    bindCallback<VideoIdObject>(videoChange).pipe(filter(({ aid, cid }) => aid || cid)),
  )
  const [speedContext$] = useShare('speed.speedContext$', () =>
    subject<DisposableSpeedContext>(({ next }) =>
      combineLatest(videoChange$, buildArgs$).subscribe(async ([videoIdObject, components]) => {
        const id = ++buildId
        cancelWaiting?.()
        const [oldSpeedContext] = useShareSpeedContext()
        oldSpeedContext?.dispose()
        setSpeedContext(undefined)
        // 扩展倍速在销毁时异步点击原生菜单，等这次点击结束再绑定新的监听。
        await Promise.resolve()
        if (id !== buildId || components.some(component => !component.settings.enabled)) {
          return
        }

        // 最后一个倍速组件停用后，只有快捷键和 RBVP 仍可能需要上下文。
        if (
          !components.length &&
          !plugins.some(plugin => plugin.name === 'speed.keymap') &&
          !isComponentEnabled('rbvp')
        ) {
          return
        }

        // 播放器可能分批挂载。只在视频和倍速菜单同时就绪时初始化，换视频时停止上一次等待。
        if (selection?.cid !== videoIdObject.cid) {
          selection = undefined
        }
        const stop = (observer: MutationObserver) => {
          observer.disconnect()
          document.removeEventListener('click', onClick, true)
        }
        const [observer] = childListSubtree(document.body, (_, current) => {
          try {
            current.disconnect()
            const elements = buildElementPart(current)
            if (!elements) {
              document.addEventListener('click', onClick, true)
              // 播放器出现后缩小监听范围。祖先只看直接子节点，避免错过播放器整体替换。
              const player = PLAYER_AGENT.query.bilibiliPlayer.sync() ?? document.body
              current.observe(player, { childList: true, subtree: true })
              for (let parent = player.parentElement; parent; parent = parent.parentElement) {
                current.observe(parent, { childList: true })
              }
              return
            }
            stop(current)
            const pending = selection?.cid === videoIdObject.cid ? selection : undefined
            // 站点处理点击时可能补齐其他档位的文字，观察器会在菜单冒泡之前触发还原。
            const manualSelection$ = subject<number>(({ next: select }) => {
              const capture = (event: MouseEvent) => {
                if (videoIdObject.cid === unsafeWindow.cid) {
                  onClick(event, elements.menuListElement, select)
                }
              }
              elements.containerElement.addEventListener('click', capture, true)
              return () => elements.containerElement.removeEventListener('click', capture, true)
            })
            const clearSelection = () => {
              if (selection?.cid === videoIdObject.cid) {
                selection = undefined
              }
            }
            const context = buildMethodPart(
              buildSubjectPart(
                elements,
                videoIdObject,
                manualSelection$,
                clearSelection,
                pending?.speed,
              ),
            )
            next(build(components)({ ...context, speedContext$, videoChange$ }))
          } catch (err) {
            stop(current)
            console.error(err)
          }
        })
        cancelWaiting = () => stop(observer)
      }),
    ),
  )

  speedContext$.subscribe(setSpeedContext)

  return firstValueFrom(speedContext$)
}
