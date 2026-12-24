import { getJsonWithCredentials, bilibiliApi } from '@/core/ajax'
import { formatDuration } from '@/core/utils/formatters'

/** 历史项目类型, 值为 API 中的 `history.business` */
export enum HistoryType {
  All = 'all',
  Video = 'archive',
  Live = 'live',
  Article = 'article',
  Bangumi = 'pgc',
  Cheese = 'cheese',
}
export interface HistoryItem {
  key: string
  url: string
  title: string
  /** 视频/直播的封面 */
  cover: string
  /** 专栏封面 */
  covers: string[]
  type: HistoryType
  upName: string
  upID?: number
  upFaceUrl: string
  /** 观看时间戳 */
  viewAt: number
  /** 观看时间对象 */
  time: Date
  /** 观看时间展示文字 */
  timeText: string
  /** 进度, `-1`为已看完, 否则为已观看的秒数 */
  progress: number
  /** 进度展示文字 */
  progressText: string
  /** 时长 */
  duration: number
  /** 时长展示文字 */
  durationText: string
  /** 视频的分 P */
  page?: number
  /** 视频的分 P 数 */
  pages?: number
  /** 直播状态: 0 未开播 1 直播中 2 轮播中 (似乎新 API 不会返回 2) */
  liveStatus?: number
  /** 视频的tag/直播的分区名 */
  tagName?: string
}
/** 按类型过滤 */
export interface TypeFilter {
  name: HistoryType
  displayName: string
  icon: string
  checked: boolean
  apiType: string
}
/** 顶栏可筛选的历史记录类型 */
export const navbarFilterTypes = [
  {
    name: HistoryType.All,
    displayName: '全部',
    icon: '',
    checked: true,
    apiType: '',
  },
  {
    name: HistoryType.Video,
    displayName: '视频',
    icon: 'mdi-play-circle-outline',
    checked: false,
    apiType: 'archive',
  },
  {
    name: HistoryType.Bangumi,
    displayName: '番剧',
    icon: 'mdi-television-classic',
    checked: false,
    // b 站的历史不区分视频和番剧, 只能混着拿然后过滤
    apiType: 'archive',
  },
  {
    name: HistoryType.Live,
    displayName: '直播',
    icon: 'mdi-video-wireless-outline',
    checked: false,
    apiType: 'live',
  },
  {
    name: HistoryType.Article,
    displayName: '专栏',
    icon: 'mdi-newspaper-variant-outline',
    checked: false,
    apiType: 'article',
  },
] as TypeFilter[]

const getTimeData = () => {
  const now = new Date()
  const today = Number(new Date(now.getFullYear(), now.getMonth(), now.getDate()))
  const oneDay = 24 * 3600000
  const yesterday = today - oneDay
  const lastWeek = today - 7 * oneDay
  return {
    now,
    today,
    oneDay,
    yesterday,
    lastWeek,
  }
}
const formatTime = (date: Date) => {
  const { yesterday, today } = getTimeData()
  const timestamp = Number(date)
  if (timestamp >= yesterday) {
    return `${timestamp >= today ? '今天' : '昨天'} ${date
      .getHours()
      .toString()
      .padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`
  }
  return `${(date.getMonth() + 1).toString().padStart(2, '0')}-${date
    .getDate()
    .toString()
    .padStart(2, '0')} ${date.getHours().toString().padStart(2, '0')}:${date
    .getMinutes()
    .toString()
    .padStart(2, '0')}`
}

interface HistoryRecord {
  history: {
    business: string
    oid?: number
    epid?: number
    cid?: number
    bvid?: string
    page?: number
  }
  kid?: number
  view_at: number
  title: string
  show_title?: string
  cover?: string
  covers?: string[]
  uri?: string
  author_name?: string
  author_face?: string
  author_mid?: number
  duration?: number
  progress?: number
  videos?: number
  live_status?: number
}

// 无效 ID（如 0）不能用于拼接链接或去重，应回退到其他标识。
const getValidId = (id?: number) => (Number.isSafeInteger(id) && id > 0 ? id : undefined)

const https = (value?: string, image = false) => {
  if (!value || !/^(?:https?:\/\/|\/)/i.test(value)) {
    return ''
  }
  try {
    const url = new URL(value, 'https://www.bilibili.com')
    const allowed =
      /(^|\.)bilibili\.com$/.test(url.hostname) ||
      (image && /(^|\.)(hdslb|biliimg)\.com$/.test(url.hostname))
    if (!allowed || url.username || url.password || url.port) {
      return ''
    }
    url.protocol = 'https:'
    return url.href
  } catch {
    return ''
  }
}

const parseHistoryItem = (item: HistoryRecord): HistoryItem | null => {
  if (!item?.history || item.view_at <= 0) {
    return null
  }
  const time = new Date(item.view_at * 1000)
  if (!Number.isFinite(time.getTime())) {
    return null
  }
  const { business, bvid } = item.history
  const duration = item.duration > 0 ? item.duration : 0
  const watched = Number.isFinite(item.progress) ? item.progress : 0
  const progress = duration ? lodash.clamp(watched / duration, 0, 1) : 0
  const progressParam = `t=${Math.max(0, watched)}`
  const covers = Array.isArray(item.covers)
    ? item.covers.map(url => https(url, true)).filter(Boolean)
    : []
  const common = {
    title: item.title ?? '',
    viewAt: time.getTime(),
    time,
    timeText: formatTime(time),
    cover: https(item.cover, true) || covers[0] || '',
    covers,
    progress: watched === -1 ? 1 : progress,
    progressText: duration
      ? `${formatDuration(Math.max(0, watched))} / ${formatDuration(duration)}`
      : '',
    duration,
    durationText: duration ? formatDuration(duration) : '',
    upName: item.author_name ?? '',
    upFaceUrl: https(item.author_face, true),
    upID: getValidId(item.author_mid),
  }
  // 同一视频的分 P 共用一条历史记录，课程和普通视频则可能共用展示类型。
  const kid = getValidId(item.kid)
  const oid = getValidId(item.history.oid)
  const uri = https(item.uri)
  switch (business) {
    case HistoryType.Video: {
      if (!/^BV[a-zA-Z0-9]{10}$/.test(bvid)) {
        return null
      }
      const pages = Number.isSafeInteger(item.videos) && item.videos > 0 ? item.videos : undefined
      const { page: part } = item.history
      const page =
        Number.isSafeInteger(part) && part > 0 && (!pages || part <= pages) ? part : undefined
      const pageParam = page ? `p=${page}&` : ''
      return {
        ...common,
        key: `${business}:${kid ?? oid ?? bvid}`,
        url: `https://www.bilibili.com/video/${bvid}?${pageParam}${progressParam}`,
        type: HistoryType.Video,
        page,
        pages,
      }
    }
    case HistoryType.Bangumi:
    case HistoryType.Cheese: {
      const series = business === HistoryType.Bangumi
      const section = series ? 'bangumi' : 'cheese'
      const epid = getValidId(item.history.epid)
      const episodeUrl = epid
        ? `https://www.bilibili.com/${section}/play/ep${epid}?${progressParam}`
        : ''
      const url = series ? episodeUrl || uri : uri || episodeUrl
      if (!url) {
        return null
      }
      return {
        ...common,
        key: `${business}:${kid ?? epid ?? oid ?? url}`,
        title: item.show_title || common.title,
        upName: common.title,
        url,
        type: series ? HistoryType.Bangumi : HistoryType.Video,
      }
    }
    case HistoryType.Live:
      if (!oid && !uri) {
        return null
      }
      return {
        ...common,
        key: `${business}:${kid ?? oid ?? uri}`,
        url: oid ? `https://live.bilibili.com/${oid}` : uri,
        liveStatus: item.live_status,
        type: HistoryType.Live,
      }
    case HistoryType.Article:
    case 'article-list': {
      const articleId = business === HistoryType.Article ? oid : getValidId(item.history.cid)
      const url = uri || (articleId ? `https://www.bilibili.com/read/cv${articleId}` : '')
      if (!url) {
        return null
      }
      return {
        ...common,
        key: `${business}:${kid ?? oid ?? articleId ?? url}`,
        url,
        type: HistoryType.Article,
      }
    }
    default:
      return null
  }
}

export interface HistoryCursor {
  max: number
  view_at: number
  business: string
}

interface HistoryResponse {
  list: HistoryRecord[] | null
  cursor?: HistoryCursor
  has_more?: boolean
}

interface HistoryQuery {
  type: TypeFilter
  keyword: string
  pn: number
  cursor?: HistoryCursor
}

export const getHistoryItems = async ({ type, keyword, pn, cursor }: HistoryQuery) => {
  const params = new URLSearchParams()
  if (keyword) {
    params.set('keyword', keyword)
    params.set('pn', String(pn))
    params.set('business', type.apiType || 'all')
  } else {
    params.set('type', type.apiType)
    if (cursor) {
      params.set('max', String(cursor.max))
      params.set('view_at', String(cursor.view_at))
      params.set('business', cursor.business)
    }
  }
  const api = `https://api.bilibili.com/x/web-interface/history/${keyword ? 'search' : 'cursor'}`
  const data = await bilibiliApi<HistoryResponse>(
    getJsonWithCredentials(`${api}?${params}`),
    '获取历史记录失败',
    false,
  )
  const list = data.list === null ? [] : data.list
  if (!Array.isArray(list)) {
    throw new Error('历史记录列表格式错误')
  }
  const items = list
    .map(parseHistoryItem)
    .filter(
      (it): it is HistoryItem =>
        it !== null && (type.name === HistoryType.All || it.type === type.name),
    )
  let nextCursor: HistoryCursor
  if (keyword) {
    if (typeof data.has_more !== 'boolean') {
      throw new Error('历史搜索分页信息格式错误')
    }
    return { items, hasMore: data.has_more, nextCursor }
  }
  if (list.length) {
    const { max, view_at, business } = data.cursor ?? {}
    if (![max, view_at].every(Number.isSafeInteger) || typeof business !== 'string') {
      throw new Error('历史记录游标格式错误')
    }
    if (max > 0 || view_at > 0) {
      nextCursor = { max, view_at, business }
    }
  }
  return { items, hasMore: Boolean(nextCursor), nextCursor }
}
/**
 * 为历史记录项目分组, 包含`今天`, `昨天`, `本周`, `更早`
 * @param historyItems 历史记录项目
 */
export const group = (historyItems: HistoryItem[]) => {
  if (historyItems.length === 0) {
    return []
  }
  const { today, yesterday, lastWeek } = getTimeData()
  const groups = lodash.groupBy(historyItems, h => {
    if (h.viewAt >= today) {
      return '今天'
    }
    if (h.viewAt >= yesterday) {
      return '昨天'
    }
    if (h.viewAt >= lastWeek) {
      return '本周'
    }
    return '更早'
  })
  return Object.entries(groups).map(([key, value]) => ({
    name: key,
    items: value,
  }))
}
