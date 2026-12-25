import { playerAgent } from '@/components/video/player-agent'
import type { PlayerAgentDanmakuSwitchState } from '@/components/video/player-agent'
import { addStyle } from '@/core/style'
import { liveUrls, matchCurrentPage } from '@/core/utils/urls'
import playerTipStyle from './player-tip.scss'

/** 提示框样式只需注入一次 */
const ensureStyle = lodash.once(() => addStyle(playerTipStyle, 'player-tip'))
/** 提示框用的 `setTimeout` 句柄 */
let tipTimeoutHandle: number

/**
 * 在播放器中央显示提示框
 * @param text 文字 (可以 HTML)
 * @param icon MDI 图标 class
 */
export const showPlayerTip = async (text: string, icon: string) => {
  ensureStyle()
  const livePlayerElement = (
    unsafeWindow.livePlayer as
      | { getOperableElements?: () => { mainElement: HTMLElement } }
      | undefined
  )?.getOperableElements?.().mainElement
  const player = matchCurrentPage(liveUrls)
    ? livePlayerElement?.closest('.live-player-mounter') ?? dq('.live-player-mounter')
    : await playerAgent.query.playerArea()
  if (!player) {
    return
  }
  // 活动直播间的播放器位于 iframe 中
  const playerDocument = player.ownerDocument
  if (playerDocument !== document) {
    for (const style of [ensureStyle(), dq('#be-mdi')]) {
      if (style && !playerDocument.getElementById(style.id)) {
        playerDocument.head.appendChild(style.cloneNode(true))
      }
    }
  }
  if (!dq(player, '.player-tip-container')) {
    player.insertAdjacentHTML(
      'afterbegin',
      /* html */ `
      <div class="player-tip-container">
        <i class="player-tip-icon mdi ${icon}"></i>
        <div class="player-tip">${text}</div>
      </div>
    `,
    )
  }
  const container = dq(player, '.player-tip-container')
  const tip = dq(container, '.player-tip')
  tip.innerHTML = text
  const iconElement = dq(container, '.mdi')
  iconElement.classList.remove(...iconElement.classList.values())
  iconElement.classList.add('mdi', icon)
  if (tipTimeoutHandle) {
    clearTimeout(tipTimeoutHandle)
  }
  container.classList.add('show')
  tipTimeoutHandle = window.setTimeout(() => {
    container.classList.remove('show')
  }, 2000)
}

/** 弹幕开关各状态对应的提示 */
const danmakuStateTips: Record<PlayerAgentDanmakuSwitchState, { text: string; icon: string }> = {
  on: { text: '开启弹幕', icon: 'mdi-comment-text' },
  concise: { text: '精简弹幕', icon: 'mdi-filter-variant' },
  off: { text: '关闭弹幕', icon: 'mdi-comment-remove' },
}
/** 显示弹幕开关状态提示 */
export const showDanmakuStateTip = (state: PlayerAgentDanmakuSwitchState) => {
  const { text, icon } = danmakuStateTips[state]
  return showPlayerTip(text, icon)
}
