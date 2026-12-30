import { defineComponentMetadata } from '@/components/define'
import { videoChange } from '@/core/observer'
import { addComponentListener, isComponentEnabled, removeComponentListener } from '@/core/settings'
import { select } from '@/core/spin-query'
import { matchUrlPattern, playerReady } from '@/core/utils'
import { feedsUrls, videoAndBangumiUrls } from '@/core/utils/urls'
import { KeyBindingAction } from '../keymap/bindings'
import { forEachFeedsCard } from '@/components/feeds/api'
import { BlackListDataKey, loadlikeButton } from './vm'
import { getData, registerData } from '@/plugins/data'

const feedsLikeQueue = [] as HTMLElement[]

const primaryVideoSelector =
  '.bpx-player-video-wrap video, .bpx-player-video-area bwp-video, ' +
  '.bilibili-player-video video, .bilibili-player-video bwp-video'

type WatchedRange = [number, number]

const addWatchedRange = (ranges: WatchedRange[], start: number, end: number) => {
  let first = 0
  while (first < ranges.length && ranges[first][1] < start) {
    first++
  }
  let next = first
  while (next < ranges.length && ranges[next][0] <= end) {
    start = Math.min(start, ranges[next][0])
    end = Math.max(end, ranges[next][1])
    next++
  }
  ranges.splice(first, next - first, [start, end])
  return ranges.reduce((sum, [from, to]) => sum + (to - from), 0)
}

const createPlaybackTracker = (ratio: number) => {
  const ranges: WatchedRange[] = []
  let previous: { media: HTMLMediaElement; time: number } | undefined

  return (media: HTMLMediaElement, event?: string) => {
    const { currentTime: time, duration } = media
    const last = previous
    previous = undefined
    if (
      media.seeking ||
      event === 'seeking' ||
      event === 'emptied' ||
      event === 'loadstart' ||
      !Number.isFinite(time) ||
      time < 0
    ) {
      return false
    }
    // 暂停时最后一次 timeupdate 可能已处于 paused 状态，仍需结算刚播放的片段。
    if (!media.paused && !media.ended) {
      previous = { media, time }
    }
    if (
      !last ||
      last.media !== media ||
      event === 'seeked' ||
      event === 'play' ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      time <= last.time ||
      time > duration
    ) {
      return false
    }
    return addWatchedRange(ranges, last.time, time) * 100 >= duration * ratio
  }
}

const likeAfterWatching = async (ratio: number, videoEnabled: () => boolean) => {
  const controller = new AbortController()
  const { signal } = controller
  const onToggle = (enabled: boolean) => {
    if (!enabled) {
      controller.abort()
    }
  }
  addComponentListener('autoLike', onToggle)
  addComponentListener('autoLike.video', onToggle)
  signal.addEventListener('abort', () => {
    removeComponentListener('autoLike', onToggle)
    removeComponentListener('autoLike.video', onToggle)
  })

  const primary = () => document.querySelector<HTMLMediaElement>(primaryVideoSelector)
  let currentCid = ''
  let track: ReturnType<typeof createPlaybackTracker> | undefined
  let ready = false
  let reached = false
  const startVideo = ({ cid }: { cid: string }) => {
    const id = String(cid)
    // 播放器初始化时可能先写入占位值 "0"。
    if (signal.aborted || !/^[1-9]\d*$/.test(id) || id === currentCid) {
      return
    }
    currentCid = id
    reached = false
    track = createPlaybackTracker(ratio)
    const media = primary()
    if (media) {
      track(media)
    }
  }
  // 短视频可能在播放器初始化完成前就已达标。
  const likeIfReady = () => {
    if (!ready || !reached || !track || String(unsafeWindow.cid) !== currentCid) {
      return
    }
    track = undefined
    const button = document.querySelector<HTMLElement>('.video-like')
    if (
      button &&
      !button.classList.contains('on') &&
      isComponentEnabled('autoLike') &&
      videoEnabled()
    ) {
      button.click()
    }
  }
  const events = { capture: true, signal }
  document.addEventListener(
    'click',
    e => {
      if (track && e.target instanceof Element && e.target.closest('.video-like')) {
        track = undefined
      }
    },
    events,
  )
  const update = (event: Event) => {
    if (!track || reached || String(unsafeWindow.cid) !== currentCid) {
      return
    }
    const media = primary()
    if (media && event.target === media && track(media, event.type)) {
      reached = true
      likeIfReady()
    }
  }
  for (const name of [
    'play',
    'playing',
    'timeupdate',
    'pause',
    'ended',
    'seeking',
    'seeked',
    'emptied',
    'loadstart',
  ]) {
    document.addEventListener(name, update, events)
  }

  try {
    const [listening] = await Promise.all([videoChange(startVideo, { signal }), playerReady()])
    if (!listening || signal.aborted) {
      controller.abort()
      return
    }
    ready = true
    likeIfReady()
  } catch (error) {
    controller.abort()
    throw error
  }
}

export const component = defineComponentMetadata({
  name: 'autoLike',
  displayName: '自动点赞',
  tags: [componentsTags.utils, componentsTags.feeds, componentsTags.video],
  urlInclude: [...videoAndBangumiUrls, ...feedsUrls],
  author: {
    name: 'CrazyboyQCD',
    link: 'https://github.com/CrazyboyQCD',
  },
  options: {
    video: {
      defaultValue: true,
      displayName: '对视频点赞',
    },
    videoWatchRatio: {
      defaultValue: 0,
      displayName: '视频观看进度达到 (%) 后点赞',
      slider: { min: 0, max: 95, step: 5 },
    },
    feed: {
      defaultValue: true,
      displayName: '对动态点赞',
    },
    manualFeed: {
      defaultValue: true,
      displayName: '手动对动态点赞',
    },
    users: {
      displayName: '黑名单',
      defaultValue: [] as string[],
      hidden: true,
    },
  },
  extraOptions: () => import('./settings.vue').then(m => m.default),
  entry: async ({ settings }) => {
    const { options } = settings
    if (options.video && videoAndBangumiUrls.some(url => matchUrlPattern(url))) {
      const raw = options.videoWatchRatio
      const ratio = Number.isFinite(raw) ? lodash.clamp(raw, 0, 95) : 0
      if (ratio > 0) {
        await likeAfterWatching(ratio, () => settings.options.video)
        return
      }
      await playerReady()
      const likeButton = (await select('.video-like')) as HTMLSpanElement
      if (!likeButton || likeButton.classList.contains('on')) {
        return
      }
      likeButton.click()
    }
    if (options.feed && feedsUrls.some(url => matchUrlPattern(url))) {
      const blackListData = {
        users: options.users,
      }
      registerData(BlackListDataKey, blackListData)
      if (options.manualFeed) {
        loadlikeButton()
      } else {
        window.setInterval(() => {
          if (feedsLikeQueue.length === 0) {
            return
          }
          const button = feedsLikeQueue.shift()
          button?.click()
        }, 1000)
        const blackList = getData(BlackListDataKey)
        forEachFeedsCard({
          added: card => {
            if (blackList[0].users.includes(card.username)) {
              return
            }
            const likeButtons = dq(card.element, '.bili-dyn-action.like') as HTMLElement
            if (!likeButtons || likeButtons.classList.contains('active')) {
              return
            }
            feedsLikeQueue.push(likeButtons)
          },
        })
      }
    }
  },
  plugin: {
    displayName: '点赞 - 手动',
    setup: ({ addData }) => {
      addData('keymap.actions', (actions: Record<string, KeyBindingAction>) => {
        actions.manuallike = {
          displayName: '手动触发对动态点赞',
          run: context => {
            const { clickElement } = context
            return clickElement('.manual-like', context)
          },
        }
      })
      addData('keymap.presets', (presetBase: Record<string, string>) => {
        presetBase.manuallike = 'l L'
      })
    },
  },
})
