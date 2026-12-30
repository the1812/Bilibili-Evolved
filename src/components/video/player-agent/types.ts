/** 元素查询函数, 调用时执行 `SpinQuery.select` 查询, 可访问 `selector` 获取选择器 */
export type ElementQuery<Target = HTMLElement> = {
  (): Promise<Target | null>
  sync: () => Target | null
  selector: string
}
export interface CustomNestedQuery<QueryResult> {
  [key: string]: QueryResult | CustomNestedQuery<QueryResult>
}
export interface CustomQuery<QueryResult> extends CustomNestedQuery<QueryResult> {
  [key: string]: QueryResult
}
export type AgentType = 'video' | 'bangumi' | 'live'
export type CustomQueryProvider<TargetType> = {
  [key in AgentType]?: TargetType
} & { video: TargetType }
export interface PlayerQuery<QueryResult> extends CustomNestedQuery<QueryResult> {
  playerWrap: QueryResult
  bilibiliPlayer: QueryResult
  playerArea: QueryResult
  video: {
    element: QueryResult
    wrap: QueryResult
    top: QueryResult
    state: QueryResult
    panel: QueryResult
    popup: QueryResult
    subtitle: QueryResult
    basDanmaku: QueryResult
    advDanmaku: QueryResult
    danmaku: QueryResult
    container: QueryResult
  }
  control: {
    element: QueryResult
    wrap: QueryResult
    mask: QueryResult
    top: QueryResult
    progress: QueryResult
    bottom: QueryResult
    bottomLeft: QueryResult
    bottomCenter: QueryResult
    bottomRight: QueryResult
    buttons: {
      start: QueryResult
      next: QueryResult
      time: QueryResult
      quality: QueryResult
      pageList: QueryResult
      speed: QueryResult
      subtitle: QueryResult
      volume: QueryResult
      settings: QueryResult
      pip: QueryResult
      widescreen: QueryResult
      webFullscreen: QueryResult
      fullscreen: QueryResult
    }
    settings: {
      wrap: QueryResult
      lightOff: QueryResult
    }
  }
  toastWrap: QueryResult
  danmakuTipLayer: QueryResult
  danmakuSwitch: QueryResult
}

export enum PlayerAgentEventTypes {
  Play = 'play',
  Pause = 'pause',
}

export type PlayerAgentToggleSubtitleResult = { element: HTMLElement | null } & (
  | { result: 'success' }
  | { result: 'no-subtitle-configured' }
)

/** 弹幕开关状态, 其中 `concise` 对应 B 站灰度中的「精简弹幕」 */
export type PlayerAgentDanmakuSwitchState = 'on' | 'concise' | 'off'

export interface CommonPlayerAgent {
  webFullscreen: () => unknown
  fullscreen: () => unknown
  togglePlay: () => unknown
  togglePip: () => unknown
  toggleMute: () => unknown
  isMute: () => boolean | null
  changeVolume: (change: number) => number | null
  toggleDanmaku: () => PlayerAgentDanmakuSwitchState | null
  openMenu: () => unknown
  showTip: (text: string, icon: string) => Promise<void>
  showDanmakuStateTip: (state: PlayerAgentDanmakuSwitchState) => Promise<void>
}
