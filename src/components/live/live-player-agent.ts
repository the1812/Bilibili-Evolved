import { childListSubtree } from '@/core/observer'
import { select } from '@/core/spin-query'
import { liveUrls, matchCurrentPage } from '@/core/utils/urls'
import { showDanmakuStateTip, showPlayerTip } from '../video/player-agent/player-tip'
import type { CommonPlayerAgent, PlayerAgentDanmakuSwitchState } from '../video/player-agent/types'

export interface LivePlayerInfo {
  playerId?: string
  playerStatus: number
  playingStatus: boolean
  volume?: {
    value: number
    disabled: boolean
  }
  danmaku?: {
    display: boolean
  }
}

export interface LivePlayer {
  getPlayerInfo: () => LivePlayerInfo
  getVideoEl: () => HTMLVideoElement | null
  play: () => void
  pause: () => void
  refresh: () => void
  once: (event: 'webPlayerCreated', callback: () => void) => void
  volume: (value: number) => void
  mute: (muted: boolean) => void
  updateDMSetting: (settings: { display: boolean }) => void
  setFullscreenStatus: (status: 0 | 1 | 2) => void
  changeUIStatus: (status: { pipStatus: boolean }) => void
  getOperableElements: () => { mainElement: HTMLElement }
}

export class LivePlayerAgent implements CommonPlayerAgent {
  private getPlayer() {
    const player = unsafeWindow.livePlayer as LivePlayer | undefined
    const info = player?.getPlayerInfo?.()
    return info?.playerId ? { player, info } : null
  }

  private getPlayerMounter(): HTMLElement | null {
    const mainElement = this.getPlayer()?.player.getOperableElements?.().mainElement
    return (
      mainElement?.closest<HTMLElement>('.live-player-mounter') ??
      (dq('.live-player-mounter') as HTMLElement | null)
    )
  }

  private setFullscreenMode(mode: 1 | 2) {
    const current = this.getPlayer()
    if (!current || !current.player.setFullscreenStatus) {
      return null
    }
    const { player, info } = current
    if (mode === 1 && info.playerStatus !== mode) {
      const playerArea = dq('.live-player-bg .player') ?? dq('.player-ctnr .player-section')
      playerArea?.scrollIntoView({ block: 'center', behavior: 'instant' })
    }
    player.setFullscreenStatus(info.playerStatus === mode ? 0 : mode)
    return true
  }

  /** 刷新直播播放器并尽可能恢复之前的全屏状态 */
  refresh() {
    const current = this.getPlayer()
    if (!current?.player.refresh) {
      return null
    }
    const {
      player,
      info: { playerStatus },
    } = current
    if (playerStatus === 1) {
      // 避免重复进入网页全屏导致活动页播放器隐藏
      player.setFullscreenStatus(0)
      player.once('webPlayerCreated', () => {
        setTimeout(() => player.setFullscreenStatus(1), 0)
      })
    } else if (playerStatus === 2) {
      player.once('webPlayerCreated', () => {
        setTimeout(() => {
          if (
            !document.fullscreenElement &&
            !player.getOperableElements().mainElement.ownerDocument.fullscreenElement
          ) {
            return
          }
          player.setFullscreenStatus(2)
        }, 0)
      })
    }
    player.refresh()
    return true
  }

  fullscreen() {
    return this.setFullscreenMode(2)
  }

  webFullscreen() {
    return this.setFullscreenMode(1)
  }

  togglePlay() {
    const current = this.getPlayer()
    if (!current?.player.getVideoEl?.()) {
      return null
    }
    const { player, info } = current
    const action = info.playingStatus ? player.pause : player.play
    if (!action) {
      return null
    }
    action.call(player)
    return true
  }

  changeVolume(change: number) {
    const current = this.getPlayer()
    if (!current?.info.volume || !current.player.volume) {
      return null
    }
    const { player, info } = current
    const volume = Math.max(0, Math.min(100, info.volume.value + change))
    player.volume(volume)
    return volume
  }

  isMute() {
    const video = this.getPlayer()?.player.getVideoEl?.()
    return video ? video.muted : null
  }

  toggleMute() {
    const current = this.getPlayer()
    const video = current?.player.getVideoEl?.()
    if (!video || !current.player.mute) {
      return null
    }
    const muted = !video.muted
    current.player.mute(muted)
    return muted
  }

  toggleDanmaku(): 'on' | 'off' | null {
    const current = this.getPlayer()
    if (!current?.info.danmaku || !current.player.updateDMSetting) {
      return null
    }
    const display = !current.info.danmaku.display
    current.player.updateDMSetting({ display })
    return display ? 'on' : 'off'
  }

  togglePip() {
    const current = this.getPlayer()
    const video = current?.player.getVideoEl?.()
    if (!video || !current.player.changeUIStatus) {
      return null
    }
    const videoDocument = video.ownerDocument
    const isCurrentVideo = videoDocument.pictureInPictureElement === video
    if (
      !isCurrentVideo &&
      (!videoDocument.pictureInPictureEnabled ||
        video.disablePictureInPicture ||
        video.readyState === 0)
    ) {
      return null
    }
    current.player.changeUIStatus({ pipStatus: !isCurrentVideo })
    return true
  }

  openMenu() {
    const player = this.getPlayer()?.player.getOperableElements?.().mainElement
    if (!player) {
      return null
    }
    const rect = player.getBoundingClientRect()
    if (!rect.width || !rect.height) {
      return null
    }
    player.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        view: player.ownerDocument.defaultView,
        button: 2,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      }),
    )
    return true
  }

  async showTip(text: string, icon: string) {
    showPlayerTip(this.getPlayerMounter(), text, icon)
  }

  async showDanmakuStateTip(state: PlayerAgentDanmakuSwitchState) {
    showDanmakuStateTip(this.getPlayerMounter(), state)
  }

  /** 监听活动直播间播放器所在的同源 iframe 文档 */
  watchFrameDocuments(onDocument: (frameDocument: Document) => void) {
    if (!matchCurrentPage(liveUrls)) {
      return
    }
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
            onDocument(frameDocument)
          }
          frame.addEventListener('load', bindDocument)
          bindDocument()
        })
      })
    })
  }
}

export const livePlayerAgent = new LivePlayerAgent()
