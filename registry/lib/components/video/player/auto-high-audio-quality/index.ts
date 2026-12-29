import { defineComponentMetadata } from '@/components/define'
import { playerAgent } from '@/components/video/player-agent'
import { videoChange } from '@/core/observer'
import { sq } from '@/core/spin-query'
import { getUserInfo } from '@/core/user-info'
import { playerReady } from '@/core/utils'
import { videoAndBangumiUrls } from '@/core/utils/urls'

/** 音频清晰度枚举 (与 player.getQuality / requestQuality 一致) */
const AudioQuality = {
  Default: 0,
  Dolby: 1,
  Flac: 2,
} as const

interface AudioQualityPlayerApi {
  getManifest?: () => { cid?: number | string } | null
  getQuality?: () => { nowA: number; newA: number } | null
  requestQuality?: (quality: number | null, audioQuality: number) => Promise<void>
}

const DOLBY_CLASS = 'bpx-player-ctrl-dolby'
const FLAC_CLASS = 'bpx-player-ctrl-flac'
const AUDIO_BUTTON_SELECTOR = `.bpx-player-control-bottom-right :is(.${DOLBY_CLASS}, .${FLAC_CLASS})`

let taskId = 0

const applyAutoAudioQuality = async (cid: string, id: number) => {
  const isCancelled = () => id !== taskId
  const ready = await sq(
    () => {
      const button = dq(AUDIO_BUTTON_SELECTOR)
      const api = playerAgent.nativeApi as AudioQualityPlayerApi | undefined
      if (!button || !api?.requestQuality || String(api.getManifest?.()?.cid) !== cid) {
        return null
      }
      const quality = api.getQuality?.()
      return quality && !Number.isNaN(quality.nowA) ? { api, quality, button } : null
    },
    (result, stop) => {
      if (isCancelled()) {
        stop()
        return false
      }
      return Boolean(result)
    },
    { queryInterval: 200, maxRetry: 50 },
  )
  if (!ready || isCancelled()) {
    return
  }

  const target = ready.button.classList.contains(DOLBY_CLASS)
    ? AudioQuality.Dolby
    : AudioQuality.Flac
  if (ready.quality.nowA !== ready.quality.newA || ready.quality.nowA === target) {
    return
  }

  await ready.api.requestQuality(null, target)
}

export const component = defineComponentMetadata({
  name: 'autoHighAudioQuality',
  displayName: '视频自动开启高音质',
  author: { name: 'WhiteTeal55', link: 'https://github.com/WhiteTeal55' },
  tags: [componentsTags.video],
  urlInclude: videoAndBangumiUrls,
  entry: async () => {
    await playerReady()
    const userInfo = await getUserInfo()
    if (userInfo?.vipStatus !== 1) {
      return
    }
    await videoChange(({ cid }) => {
      applyAutoAudioQuality(String(cid), ++taskId)
    })
  },
})
