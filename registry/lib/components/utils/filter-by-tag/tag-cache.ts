import { bilibiliApi, getJsonWithCredentials } from '@/core/ajax'
import { useScopedConsole } from '@/core/utils/log'

interface TagCacheEntry {
  tags: string[]
  time: number
}

const CACHE_KEY = 'bilibili-evolved-filter-by-tag-cache'
const SUCCESS_TTL = 7 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 4000
const MAX_CONCURRENT = 2

type CacheMap = Record<string, TagCacheEntry>

const logger = useScopedConsole('filterByTag')

let cache: CacheMap | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let running = 0
const queue: (() => void)[] = []
const inFlight = new Map<string, Promise<string[] | null>>()

const loadCache = (): CacheMap => {
  if (cache !== null) {
    return cache
  }
  cache = {}
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, { tags?: unknown; time?: unknown }>
      if (parsed && typeof parsed === 'object') {
        Object.entries(parsed).forEach(([key, entry]) => {
          if (entry && Array.isArray(entry.tags) && typeof entry.time === 'number') {
            ;(cache as CacheMap)[key] = {
              tags: entry.tags.filter((tag): tag is string => typeof tag === 'string'),
              time: entry.time,
            }
          }
        })
      }
    }
  } catch (error) {
    logger.warn('读取标签缓存失败, 将重新建立缓存', error)
  }
  return cache as CacheMap
}

const scheduleSave = () => {
  if (saveTimer !== null) {
    return
  }
  saveTimer = setTimeout(() => {
    saveTimer = null
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(loadCache()))
    } catch (error) {
      logger.warn('写入标签缓存失败', error)
    }
  }, 1000)
}

const trimCache = (map: CacheMap) => {
  const keys = Object.keys(map)
  if (keys.length <= MAX_ENTRIES) {
    return
  }
  keys
    .sort((a, b) => map[a].time - map[b].time)
    .slice(0, keys.length - MAX_ENTRIES)
    .forEach(key => {
      delete map[key]
    })
}

const isFresh = (entry: TagCacheEntry) => Date.now() - entry.time < SUCCESS_TTL

const withSlot = async <T>(task: () => Promise<T>): Promise<T> => {
  if (running >= MAX_CONCURRENT) {
    await new Promise<void>(resolve => queue.push(() => resolve()))
  }
  running += 1
  try {
    return await task()
  } finally {
    running -= 1
    const next = queue.shift()
    if (next) {
      next()
    }
  }
}

const requestTags = async (bvid: string): Promise<string[] | null> => {
  try {
    const list = (await bilibiliApi(
      getJsonWithCredentials(
        `//api.bilibili.com/x/tag/archive/tags?bvid=${encodeURIComponent(bvid)}`,
      ),
    )) as { tag_name?: string }[]
    return list.map(tag => tag.tag_name?.trim()).filter((tag): tag is string => Boolean(tag))
  } catch (error) {
    logger.warn(`获取 ${bvid} 的标签失败`, error)
    return null
  }
}

const getCachedTags = (bvid: string): string[] | undefined => {
  const entry = loadCache()[bvid]
  if (!entry || !isFresh(entry)) {
    return undefined
  }
  return entry.tags
}

export const getTags = async (bvid: string): Promise<string[] | null> => {
  const cached = getCachedTags(bvid)
  if (cached !== undefined) {
    return cached
  }
  const existing = inFlight.get(bvid)
  if (existing !== undefined) {
    return existing
  }
  const task = withSlot(() => requestTags(bvid)).then(tags => {
    inFlight.delete(bvid)
    if (tags !== null) {
      const map = loadCache()
      map[bvid] = { tags, time: Date.now() }
      trimCache(map)
      scheduleSave()
    }
    return tags
  })
  inFlight.set(bvid, task)
  return task
}
