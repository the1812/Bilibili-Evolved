import { defineComponentMetadata } from '@/components/define'
import { mutationObserve, urlChange, videoChange } from '@/core/observer'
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

const validId = (id: unknown) =>
  (typeof id === 'string' || typeof id === 'number') && /^[1-9]\d*$/.test(String(id))

const videoPage = (url: string) => {
  const { pathname, searchParams } = new URL(url)
  const path = pathname.replace(/\/$/, '')
  const direct = /^\/(video|bangumi)\/(?:av([1-9]\d*)|(BV\w+))$/i.exec(path)
  return {
    route: direct?.[1] ?? path,
    part: searchParams.get('p') || '1',
    direct: Boolean(direct),
    aid: direct ? direct[2] : searchParams.get('oid') || searchParams.get('aid'),
    bvid: direct ? direct[3] : searchParams.get('bvid'),
  }
}

const createPageMatcher = () => {
  const entry = videoPage(document.URL)
  return (url: string) => {
    const page = videoPage(url)
    if (page.route !== entry.route || page.part !== entry.part) {
      return false
    }
    if (!entry.direct) {
      // 播放列表可能分步补全首个视频的参数，记住后不能再换成其他视频。
      entry.bvid ||= page.bvid
      entry.aid ||= page.aid
      return (!entry.bvid || entry.bvid === page.bvid) && (!entry.aid || entry.aid === page.aid)
    }
    // avUrl 会改写同一视频的网址。只在已知编号相符时补全另一种编号。
    const { aid, bvid } = unsafeWindow
    const playerAid = validId(aid) ? String(aid) : undefined
    const playerBvid = typeof bvid === 'string' && /^BV\w+$/i.test(bvid) ? bvid : undefined
    if (!entry.aid && (playerBvid ?? page.bvid) === entry.bvid) {
      entry.aid = playerAid
    }
    if (!entry.bvid && (playerAid ?? page.aid) === entry.aid) {
      entry.bvid = playerBvid
    }
    return page.aid ? page.aid === entry.aid : page.bvid === entry.bvid
  }
}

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

const watchPlayback = (
  ratio: number,
  signal: AbortSignal,
  isCurrent: () => boolean,
  onThreshold: () => void,
) => {
  const ranges: WatchedRange[] = []
  let previous: { media: HTMLMediaElement; time: number; clock: number; rate: number } | undefined
  const reset = (event: Event) => {
    if (event.target === previous?.media) {
      previous = undefined
    }
  }
  const events = { capture: true, signal }
  // 仅监听主播放器，切换清晰度时保留已看区间，但不跨媒体元素计算进度。
  const primary = () => document.querySelector<HTMLMediaElement>(primaryVideoSelector)
  for (const name of [
    'play',
    'playing',
    'pause',
    'seeking',
    'seeked',
    'ratechange',
    'emptied',
    'loadstart',
    'loadedmetadata',
  ]) {
    document.addEventListener(name, reset, events)
  }
  document.addEventListener(
    'timeupdate',
    e => {
      const media = primary()
      if (!media || e.target !== media) {
        return
      }
      const { currentTime: time, duration, playbackRate: rate } = media
      if (
        !isCurrent() ||
        media.paused !== false ||
        media.seeking !== false ||
        !Number.isFinite(duration) ||
        duration <= 0 ||
        !Number.isFinite(time) ||
        time < 0 ||
        time > duration ||
        !Number.isFinite(rate) ||
        rate <= 0
      ) {
        previous = undefined
        return
      }
      const clock = performance.now()
      const last = previous
      previous = { media, time, clock, rate }
      if (!last || last.media !== media || last.rate !== rate) {
        return
      }
      // 允许媒体时钟与事件派发有少量误差，跳转跨过的区间不计入。
      const elapsed = ((clock - last.clock) / 1000) * rate
      if (
        elapsed <= 0 ||
        time <= last.time ||
        time - last.time > elapsed + 0.05 * Math.max(1, rate)
      ) {
        return
      }
      const watched = addWatchedRange(ranges, last.time, time)
      if (watched * 100 >= duration * ratio) {
        onThreshold()
      }
    },
    events,
  )
}

const likeAfterWatching = async (ratio: number, videoEnabled: () => boolean) => {
  const controller = new AbortController()
  const { signal } = controller
  const disarm = () => controller.abort()
  const onToggle = (enabled: boolean) => {
    if (!enabled) {
      disarm()
    }
  }
  addComponentListener('autoLike', onToggle)
  addComponentListener('autoLike.video', onToggle)
  signal.addEventListener('abort', () => {
    removeComponentListener('autoLike', onToggle)
    removeComponentListener('autoLike.video', onToggle)
  })
  const matchesPage = createPageMatcher()
  urlChange(
    url => {
      if (!matchesPage(url)) {
        disarm()
      }
    },
    { signal },
  )
  let initialCid: string | undefined
  const checkVideo = ({ cid }: { cid: string }) => {
    // 播放器初始化时可能先写入占位值 "0"。
    if (signal.aborted || !validId(cid)) {
      return
    }
    if (!initialCid) {
      initialCid = String(cid)
    } else if (String(cid) !== initialCid) {
      disarm()
    }
  }
  const isCurrent = () => {
    const { cid } = unsafeWindow
    if (!matchesPage(document.URL) || (initialCid && validId(cid) && String(cid) !== initialCid)) {
      disarm()
    }
    return !signal.aborted && !!initialCid && validId(cid) && String(cid) === initialCid
  }
  try {
    const [listening] = await Promise.all([videoChange(checkVideo, { signal }), playerReady()])
    if (!listening || signal.aborted) {
      disarm()
      return
    }
    const button = await select<HTMLElement>('.video-like')
    if (signal.aborted || !button || button.classList.contains('on')) {
      disarm()
      return
    }
    button.addEventListener('click', disarm, { capture: true, once: true, signal })
    const [observer] = mutationObserve(
      [button],
      { attributeFilter: ['class'], attributeOldValue: true },
      records => {
        if (
          button.classList.contains('on') ||
          records.some(r => r.oldValue?.split(/\s+/).includes('on'))
        ) {
          disarm()
        }
      },
    )
    signal.addEventListener('abort', () => observer.disconnect())
    watchPlayback(ratio, signal, isCurrent, () => {
      const canLike =
        isCurrent() &&
        isComponentEnabled('autoLike') &&
        videoEnabled() &&
        button.isConnected &&
        button === document.querySelector('.video-like') &&
        !button.classList.contains('on')
      disarm()
      if (canLike) {
        button.click()
      }
    })
  } catch (error) {
    disarm()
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
