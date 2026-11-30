/**
 * 本地存储: 遣返名单 / 白名单 / 跨页前科
 *
 * 只使用 localStorage, 数据不出浏览器. 写入做了 800ms 防抖;
 * 多标签页同时写时尽量合并「新增」条目, 不整体覆盖别人刚记下的前科.
 */
import { AccountSnapshot, DebugGetter } from './types'

/** 白名单条目 */
export interface WhiteEntry {
  /** 昵称 */
  n: string
  /** 记录时间 */
  t: number
}

/** 遣返名单条目 */
export interface BlockEntry extends WhiteEntry {
  /** 头像 */
  a: string
  /** 判定分数 */
  s: number
}

/** 跨页前科条目 */
export interface SeenEntry extends WhiteEntry {
  /** 被识别的页面数 */
  c: number
  /** 页面 key 列表 (最近的在前) */
  k: string[]
}

export interface StoreData {
  version: 1
  block: Record<string, BlockEntry>
  white: Record<string, WhiteEntry>
  seen: Record<string, SeenEntry>
}

export interface AccountStore {
  readonly key: string
  readonly data: StoreData
  pageKey: () => string
  read: () => StoreData
  save: () => void
  flush: () => void
  isWhite: (mid?: string) => boolean
  isBlocked: (mid?: string) => boolean
  addWhite: (account: Pick<AccountSnapshot, 'mid' | 'uname'>) => void
  removeWhite: (mid: string) => void
  addBlock: (account: AccountSnapshot, score: number) => boolean
  removeBlock: (mid: string) => boolean
  prior: (mid?: string) => number
  mark: (mid: string, name?: string) => void
}

export interface StoreOptions {
  /** 存储键名 */
  storageKey?: string
  /** 是否输出调试日志 */
  debug?: DebugGetter
  /** 自定义存储 (测试用) */
  storage?: Storage | null
  /** 获取当前页面路径 (测试用) */
  getPath?: () => string
}

const DEFAULT_STORAGE_KEY = 'dfy.quiet.v1'
const SAVE_DELAY = 800
const BLOCK_MAX = 3000
const WHITE_MAX = 2000
const SEEN_MAX = 6000

const empty = (): StoreData => ({ version: 1, block: {}, white: {}, seen: {} })

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const getDefaultStorage = (): Storage | null => {
  try {
    if (typeof unsafeWindow !== 'undefined' && unsafeWindow?.localStorage) {
      return unsafeWindow.localStorage
    }
  } catch (error) {
    // 跨域 / 隐私模式等情况下降级
  }
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage
    }
  } catch (error) {
    // 同上
  }
  return null
}

const getDefaultPath = () => (typeof location === 'undefined' ? '' : location.pathname)

export const createStore = (options: StoreOptions = {}): AccountStore => {
  const storageKey = options.storageKey ?? DEFAULT_STORAGE_KEY
  const debug = options.debug ?? (() => false)
  const storage = options.storage === undefined ? getDefaultStorage() : options.storage
  const getPath = options.getPath ?? getDefaultPath

  const log = (...args: unknown[]) => {
    if (debug()) {
      console.debug('[dafeiyu-quiet/store]', ...args)
    }
  }

  const normalize = (raw: unknown): StoreData => {
    const data = empty()
    if (!isPlainObject(raw)) {
      return data
    }
    if (isPlainObject(raw.block)) {
      data.block = raw.block as Record<string, BlockEntry>
    }
    if (isPlainObject(raw.white)) {
      data.white = raw.white as Record<string, WhiteEntry>
    }
    if (isPlainObject(raw.seen)) {
      data.seen = raw.seen as Record<string, SeenEntry>
    }
    return data
  }

  const read = (): StoreData => {
    if (!storage) {
      return empty()
    }
    try {
      const text = storage.getItem(storageKey)
      if (!text) {
        return empty()
      }
      return normalize(JSON.parse(text))
    } catch (error) {
      log('read failed', error instanceof Error ? error.message : error)
      return empty()
    }
  }

  let data = read()
  // 记录本次会话删除过的条目, 合并其它标签页数据时不要把它们复活
  const removedBlock = new Set<string>()
  const removedWhite = new Set<string>()
  let saveTimer = 0

  const prune = <T extends WhiteEntry>(entries: Record<string, T>, max: number) => {
    const keys = Object.keys(entries)
    if (keys.length <= max) {
      return entries
    }
    keys.sort((a, b) => (entries[a]?.t ?? 0) - (entries[b]?.t ?? 0))
    keys.slice(max).forEach(key => delete entries[key])
    return entries
  }

  const pageKey = () => {
    const path = getPath()
    const match = path.match(/BV\w{10}|av\d+|ep\d+|ss\d+|\/(\d{3,})/i)
    return match ? match[1] || match[0] : path
  }

  const mergeSeen = (current: SeenEntry | undefined, incoming: SeenEntry): SeenEntry => {
    if (!current) {
      return incoming
    }
    const pages = [...new Set([...(incoming.k || []), ...(current.k || [])])].slice(0, 6)
    return {
      n: incoming.n || current.n,
      c: Math.max(incoming.c || 0, current.c || 0, pages.length),
      k: pages,
      t: Math.max(incoming.t || 0, current.t || 0),
    }
  }

  const mergeIntoCurrent = () => {
    if (!storage) {
      return
    }
    const current = read()
    for (const [mid, entry] of Object.entries(data.block)) {
      if (removedBlock.has(mid)) {
        continue
      }
      if (!current.block[mid]) {
        current.block[mid] = entry
      }
    }
    for (const mid of removedBlock) {
      delete current.block[mid]
    }
    for (const [mid, entry] of Object.entries(data.white)) {
      if (removedWhite.has(mid)) {
        continue
      }
      if (!current.white[mid]) {
        current.white[mid] = entry
      }
    }
    for (const mid of removedWhite) {
      delete current.white[mid]
    }
    for (const [mid, entry] of Object.entries(data.seen)) {
      current.seen[mid] = mergeSeen(current.seen[mid], entry)
    }
    data = normalize(current)
    prune(data.block, BLOCK_MAX)
    prune(data.white, WHITE_MAX)
    prune(data.seen, SEEN_MAX)
  }

  const writeNow = () => {
    if (!storage) {
      return
    }
    try {
      mergeIntoCurrent()
      storage.setItem(storageKey, JSON.stringify(data))
    } catch (error) {
      log('save failed', error instanceof Error ? error.message : error)
    }
  }

  const save = () => {
    window.clearTimeout(saveTimer)
    saveTimer = window.setTimeout(writeNow, SAVE_DELAY)
  }

  const flush = () => {
    window.clearTimeout(saveTimer)
    writeNow()
  }

  const isWhite = (mid?: string) => Boolean(mid && data.white[String(mid)])

  const isBlocked = (mid?: string) => Boolean(mid && data.block[String(mid)])

  const removeBlock = (mid: string) => {
    const key = String(mid)
    if (data.block[key]) {
      delete data.block[key]
      removedBlock.add(key)
      save()
      return true
    }
    return false
  }

  const removeWhite = (mid: string) => {
    const key = String(mid)
    if (data.white[key]) {
      delete data.white[key]
      removedWhite.add(key)
      save()
    }
  }

  const addWhite = (account: Pick<AccountSnapshot, 'mid' | 'uname'>) => {
    if (!account?.mid) {
      return
    }
    const mid = String(account.mid)
    data.white[mid] = { n: account.uname || '', t: Date.now() }
    removedWhite.delete(mid)
    removeBlock(mid)
    save()
  }

  const addBlock = (account: AccountSnapshot, score: number) => {
    if (!account?.mid) {
      return false
    }
    const mid = String(account.mid)
    if (data.block[mid]) {
      return false
    }
    data.block[mid] = {
      n: account.uname || '',
      a: account.avatar || '',
      t: Date.now(),
      s: Number(score) || 0,
    }
    removedBlock.delete(mid)
    save()
    return true
  }

  const prior = (mid?: string) => {
    const entry = mid ? data.seen[String(mid)] : undefined
    if (!entry) {
      return 0
    }
    return Math.max(0, (entry.c || 0) - ((entry.k || []).includes(pageKey()) ? 1 : 0))
  }

  const mark = (mid: string, name?: string) => {
    if (!mid) {
      return
    }
    const key = String(mid)
    const page = pageKey()
    const current = data.seen[key] ?? { n: name || '', c: 0, k: [], t: 0 }
    if ((current.k || []).includes(page)) {
      return
    }
    current.c = (current.c || 0) + 1
    current.k = [page, ...(current.k || [])].slice(0, 6)
    current.n = name || current.n
    current.t = Date.now()
    data.seen[key] = current
    save()
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('storage', event => {
      if (event.key !== storageKey || !event.newValue) {
        return
      }
      try {
        data = normalize(JSON.parse(event.newValue))
      } catch (error) {
        log('storage event parse failed', error instanceof Error ? error.message : error)
      }
    })
  }

  return {
    get key() {
      return storageKey
    },
    get data() {
      return data
    },
    pageKey,
    read,
    save,
    flush,
    isWhite,
    isBlocked,
    addWhite,
    removeWhite,
    addBlock,
    removeBlock,
    prior,
    mark,
  }
}
