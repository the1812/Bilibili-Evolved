import { fullscreenInputSelector, originalTextAreaSelector } from '../../live/common/danmaku-input'

interface LivePlayerInfo {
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

interface LivePlayer {
  getPlayerInfo: () => LivePlayerInfo
  getVideoEl: () => HTMLVideoElement | null
  play: () => void
  pause: () => void
  refresh: () => void
  volume: (value: number) => void
  mute: (muted: boolean) => void
  updateDMSetting: (settings: { display: boolean }) => void
  setFullscreenStatus: (status: 0 | 1 | 2) => void
  changeUIStatus: (status: { pipStatus: boolean }) => void
  getOperableElements: () => { mainElement: HTMLElement }
}

const getPlayer = () => {
  const player = unsafeWindow.livePlayer as LivePlayer | undefined
  const info = player?.getPlayerInfo?.()
  return info?.playerId ? { player, info } : null
}

export const livePlayer = {
  refresh: (repeat: boolean) => {
    const player = getPlayer()?.player
    if (!player?.refresh) {
      return null
    }
    if (!repeat) {
      player.refresh()
    }
    return true
  },
  fullscreen: (mode: 1 | 2, repeat: boolean) => {
    const current = getPlayer()
    if (!current || !current.player.setFullscreenStatus) {
      return null
    }
    if (!repeat) {
      const { player, info } = current
      if (mode === 1 && info.playerStatus !== mode) {
        const playerArea = dq('.live-player-bg .player') ?? dq('.player-ctnr .player-section')
        playerArea?.scrollIntoView({ block: 'center', behavior: 'instant' })
      }
      player.setFullscreenStatus(info.playerStatus === mode ? 0 : mode)
    }
    return true
  },
  togglePlay: (repeat: boolean) => {
    const current = getPlayer()
    if (!current?.player.getVideoEl?.()) {
      return null
    }
    const { player, info } = current
    const action = info.playingStatus ? player.pause : player.play
    if (!action) {
      return null
    }
    if (!repeat) {
      action.call(player)
    }
    return true
  },
  changeVolume: (change: number) => {
    const current = getPlayer()
    if (!current?.info.volume || !current.player.volume) {
      return null
    }
    const { player, info } = current
    const volume = Math.max(0, Math.min(100, info.volume.value + change))
    player.volume(volume)
    return volume
  },
  toggleMute: (repeat: boolean) => {
    const current = getPlayer()
    if (!current?.info.volume || !current.player.mute) {
      return null
    }
    const muted = repeat ? current.info.volume.disabled : !current.info.volume.disabled
    if (!repeat) {
      current.player.mute(muted)
    }
    return muted
  },
  toggleDanmaku: (repeat: boolean) => {
    const current = getPlayer()
    if (!current?.info.danmaku || !current.player.updateDMSetting) {
      return null
    }
    const display = repeat ? current.info.danmaku.display : !current.info.danmaku.display
    if (!repeat) {
      current.player.updateDMSetting({ display })
    }
    return display
  },
  focusDanmakuInput: () => {
    const selectors = [
      '.live-player-mounter .danmaku-send-bar.enabled input',
      fullscreenInputSelector,
      originalTextAreaSelector,
    ]
    for (const element of selectors.flatMap(selector => dqa(selector))) {
      if (
        !(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) ||
        element.disabled ||
        element.readOnly ||
        !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        (document.fullscreenElement && !document.fullscreenElement.contains(element))
      ) {
        continue
      }
      element.focus()
      if (document.activeElement === element) {
        return element
      }
    }
    return null
  },
  togglePip: (repeat: boolean) => {
    const current = getPlayer()
    const video = current?.player.getVideoEl?.()
    if (!video || !current.player.changeUIStatus) {
      return null
    }
    const isCurrentVideo = document.pictureInPictureElement === video
    if (
      !isCurrentVideo &&
      (!document.pictureInPictureEnabled || video.disablePictureInPicture || video.readyState === 0)
    ) {
      return null
    }
    if (!repeat) {
      current.player.changeUIStatus({ pipStatus: !isCurrentVideo })
    }
    return true
  },
  openMenu: (repeat: boolean) => {
    const player = getPlayer()?.player.getOperableElements?.().mainElement
    if (!player) {
      return null
    }
    const rect = player.getBoundingClientRect()
    if (!rect.width || !rect.height) {
      return null
    }
    if (!repeat) {
      player.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          view: unsafeWindow,
          button: 2,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      )
    }
    return true
  },
}
