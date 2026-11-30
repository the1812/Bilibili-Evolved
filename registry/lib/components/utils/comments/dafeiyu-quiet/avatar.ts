/**
 * 头像「鲸鱼蓝」占比分析
 *
 * 原实现来自 dafeiyu-cleaner/src/detector.js 的 blueRatio / avatarBlue。
 * 这里做了三件事：
 * - 把纯像素计算拆成可测试的 blueRatioFromPixels；
 * - 加并发队列与缓存，避免几百条评论同时打头像 CDN；
 * - CORS 失败时返回 null，不影响其它规则打分。
 */
import { DebugGetter } from './types'

/** 头像「鲸鱼蓝」占比分析器 */
export interface AvatarAnalyzer {
  analyze(url: string): Promise<number | null>
}

/** 并发队列中的一项 */
interface QueueJob {
  run: () => Promise<number | null>
  resolve: (value: number | null) => void
  reject: (reason?: unknown) => void
}

export const createAvatarAnalyzer = (options?: { debug?: DebugGetter }): AvatarAnalyzer => {
  const CACHE_MAX = 2000
  const CONCURRENCY = 4
  const TIMEOUT = 6000

  const cache = new Map<string, Promise<number | null>>()
  const queue: QueueJob[] = []
  let running = 0

  const log = (...args: unknown[]) => {
    if (options?.debug?.()) {
      console.debug('[dafeiyu-quiet/avatar]', ...args)
    }
  }

  /** 与 dafeiyu 原实现一致的像素判定：饱和、足够亮、色相在蓝色区间 */
  const blueRatioFromPixels = (data: Uint8ClampedArray): number => {
    let blue = 0
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255
      const g = data[i + 1] / 255
      const b = data[i + 2] / 255
      const mx = Math.max(r, g, b)
      const mn = Math.min(r, g, b)
      const v = mx
      const s = mx ? (mx - mn) / mx : 0
      if (s <= 0.35 || v <= 0.18 || mx !== b) {
        continue
      }
      let h = mx === mn ? 0 : 60 * (4 + (r - g) / (mx - mn))
      if (h < 0) {
        h += 360
      }
      if (h >= 205 && h <= 250) {
        blue++
      }
    }
    return blue / (data.length / 4)
  }

  const ratioFromDrawable = (drawable: CanvasImageSource): number | null => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 32
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      return null
    }
    ctx.drawImage(drawable, 0, 0, 32, 32)
    const imageData = ctx.getImageData(0, 0, 32, 32)
    return blueRatioFromPixels(imageData.data)
  }

  const normalizeKey = (url: string): string => {
    if (!url || typeof url !== 'string') {
      return ''
    }
    // 去掉 B 站头像的 @ 尺寸后缀，统一取 48x48 PNG
    let base = url.split('@')[0].replace(/^http:/, 'https:')
    if (base.startsWith('//')) {
      base = `https:${base}`
    }
    if (!/^https?:\/\//.test(base)) {
      return ''
    }
    return base
  }

  const loadViaImage = (src: string): Promise<number | null> =>
    new Promise<number | null>(resolve => {
      let settled = false
      let timer = 0
      const finish = (value: number | null) => {
        if (settled) {
          return
        }
        settled = true
        window.clearTimeout(timer)
        resolve(value)
      }
      timer = window.setTimeout(() => finish(null), TIMEOUT)
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.referrerPolicy = 'no-referrer'
      img.onload = () => {
        try {
          finish(ratioFromDrawable(img))
        } catch (error) {
          // CORS / canvas 污染：交给 fetch 兜底
          log('image canvas failed', error instanceof Error ? error.name : error)
          finish(null)
        }
      }
      img.onerror = () => finish(null)
      img.src = src
    })

  const loadViaFetch = (src: string): Promise<number | null> => {
    if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') {
      return Promise.resolve(null)
    }
    return fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(response =>
        response.ok ? response.blob() : Promise.reject(new Error(`HTTP ${response.status}`)),
      )
      .then(blob => createImageBitmap(blob))
      .then(bitmap => {
        try {
          return ratioFromDrawable(bitmap)
        } finally {
          bitmap.close()
        }
      })
      .catch(error => {
        log('fetch failed', error instanceof Error ? error.message : error)
        return null
      })
  }

  const load = async (src: string): Promise<number | null> => {
    const viaImage = await loadViaImage(src)
    if (viaImage != null) {
      return viaImage
    }
    return loadViaFetch(src)
  }

  const runNext = () => {
    if (running >= CONCURRENCY || queue.length === 0) {
      return
    }
    const job = queue.shift()
    running++
    job
      .run()
      .then(job.resolve, job.reject)
      .finally(() => {
        running--
        runNext()
      })
  }

  const enqueue = (run: () => Promise<number | null>) =>
    new Promise<number | null>((resolve, reject) => {
      queue.push({ run, resolve, reject })
      runNext()
    })

  const pruneCache = () => {
    while (cache.size > CACHE_MAX) {
      const [oldest] = cache.keys()
      cache.delete(oldest)
    }
  }

  /** 返回 0~1 的蓝色占比；无法分析时返回 null */
  const analyze = (url: string): Promise<number | null> => {
    const base = normalizeKey(url)
    if (!base) {
      return Promise.resolve(null)
    }
    if (cache.has(base)) {
      return cache.get(base)
    }
    const src = `${base}@48w_48h.png`
    const promise = enqueue(() => load(src))
      .then(ratio => {
        log('analyzed', base, ratio)
        return ratio
      })
      .catch(error => {
        cache.delete(base)
        throw error
      })
    cache.set(base, promise)
    pruneCache()
    return promise
  }

  return { analyze }
}
