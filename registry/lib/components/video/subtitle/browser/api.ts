import { bilibiliApi } from '@/core/ajax'
import type { VideoChangeCallback } from '@/core/observer'
import type { SubtitleInfo } from '../download/utils'
import type { SubtitleItem } from '../subtitle-converter'

export type Track = SubtitleInfo
export type Cue = SubtitleItem
type VideoIds = Parameters<VideoChangeCallback>[0]
export type VideoSource = VideoIds | { course: string; title: string }

interface Episode {
  id: number
  aid: number
  cid: number
  title: string
}

async function json(url: URL, signal: AbortSignal) {
  const response = await window.fetch(url, {
    credentials: url.hostname === 'api.bilibili.com' ? 'include' : 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  })
  if (!response.ok) {
    throw Error(`HTTP ${response.status}`)
  }
  return response.json()
}

// 课程页没有通用的 videoChange 事件, 展开时才解析当前课时.
async function resolveCourse(
  course: string,
  title: string,
  signal: AbortSignal,
): Promise<VideoIds> {
  const url = new URL('https://api.bilibili.com/pugv/view/web/season')
  const byEpisode = course.startsWith('ep')
  const id = course.slice(2)
  url.searchParams.set(byEpisode ? 'ep_id' : 'season_id', id)
  const { episodes } = await bilibiliApi<{ episodes: Episode[] }>(
    json(url, signal),
    '获取课程目录失败',
    false,
  )
  const matches = episodes?.filter(ep =>
    byEpisode ? String(ep.id) === id : ep.title.trim() === title,
  )
  if (matches?.length !== 1 || !matches[0].aid || !matches[0].cid) {
    throw new Error('无法确定当前课时')
  }
  return { aid: String(matches[0].aid), cid: String(matches[0].cid) }
}

export async function getTracks(source: VideoSource, signal: AbortSignal): Promise<Track[]> {
  const { aid, cid } =
    'course' in source ? await resolveCourse(source.course, source.title, signal) : source
  const url = new URL('https://api.bilibili.com/x/v2/dm/view')
  url.search = new URLSearchParams({ aid, oid: cid, type: '1' }).toString()
  const data = await bilibiliApi<{ subtitle?: { subtitles: Track[] } }>(
    json(url, signal),
    '获取字幕列表失败',
    false,
  )
  const subs = data.subtitle?.subtitles ?? []
  return subs.filter(track => {
    if (track.is_lock || !track.subtitle_url) {
      return false
    }
    const path = new URL(track.subtitle_url, location.href).pathname
    const prefix = path.match(/\/ai_subtitle\/prod\/(\d+)[a-f\d]{32}(?:\.json)?$/i)?.[1]
    return !prefix || prefix === String(aid) + cid
  })
}

export async function getCues(track: Track, signal: AbortSignal) {
  const url = new URL(track.subtitle_url, location.href)
  if (
    !/^https?:$/.test(url.protocol) ||
    !/\.(bilivideo\.(com|cn)|bilibili\.com|hdslb\.com)$/i.test(url.hostname)
  ) {
    throw Error(`未知字幕来源：${url.hostname}`)
  }
  url.protocol = 'https:'
  const { body }: { body: Cue[] } = await json(url, signal)

  return body
    .filter(c => Number.isFinite(c.from) && c.from >= 0 && c.content)
    .sort((a, b) => a.from - b.from)
}
