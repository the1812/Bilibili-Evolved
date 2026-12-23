/**
 * B站直播「隐身观看」拦截核心 —— 自独立 userscript 版 (v2.3.0) 同步。
 * 仓库: https://github.com/xly2333/bili-live-invisible
 *
 * 两层能力：
 *  1. 上报拦截：屏蔽统计/埋点/追踪请求（支持协议相对 // 与相对路径归一化）
 *  2. 身份字段改写（语义对齐 lzghzr/BiliLiveInvisible Xposed 模块）：
 *     R1 集合含 is_anchor | hb | heart_beat → 删 access_key
 *     R2 集合含 not_mock_enter_effect → room_id → "273022"（replace 语义，仅当键已存在）
 *     R3 集合含 uid 且含 group        → uid → 0
 *
 * 覆盖 fetch / XMLHttpRequest / navigator.sendBeacon / WebSocket 四个通道
 * （含弹幕协议二进制帧），每个通道均有兜底安全网：改写逻辑异常时回落原生行为。
 */

const R1_TRIGGERS = ['is_anchor', 'hb', 'heart_beat']
const R2_TRIGGER = 'not_mock_enter_effect'
const R3_KEY = 'uid'
const R3_GATE = 'group'
const TARGET_ROOM_ID = '273022'
const BILI_HOST_RE = /(^|\.)bilibili\.com$|(^|\.)bilivideo\.com$/i
const REWRITE_KEY_RE =
  /"(?:access_key|room_id|uid|group|is_anchor|hb|heart_beat|not_mock_enter_effect)"/
const FORM_KEY_RE =
  /(?:^|[?&])(?:access_key|room_id|uid|group|is_anchor|hb|heart_beat|not_mock_enter_effect)=/

const resolveUrl = (rawUrl: string): string => {
  if (!rawUrl) {
    return ''
  }
  try {
    return new URL(rawUrl, location.href).href
  } catch (_) {
    return rawUrl
  }
}

/** 只对 B 站自有域名做身份字段改写，第三方请求原样放行 */
const isRewriteTarget = (rawUrl: string): boolean => {
  try {
    return BILI_HOST_RE.test(new URL(rawUrl, location.href).hostname)
  } catch (_) {
    return false
  }
}

const DEBUG = false
const log = (...args: unknown[]) => {
  if (DEBUG) {
    console.info('[bili-live-invisible]', ...args)
  }
}

interface RewriteOps {
  has: (k: string) => boolean
  del: (k: string) => void
  set: (k: string, v: unknown) => void
  tag: string
}

function applyRewrites({ has, del, set, tag }: RewriteOps): string[] {
  const hits: string[] = []

  const trigger = R1_TRIGGERS.find(k => has(k))
  if (trigger && has('access_key')) {
    del('access_key')
    hits.push(`R1(${trigger})`)
  }

  if (has(R2_TRIGGER) && has('room_id')) {
    set('room_id', TARGET_ROOM_ID)
    hits.push('R2')
  }

  if (has(R3_KEY) && has(R3_GATE)) {
    set(R3_KEY, 0)
    hits.push('R3')
  }

  if (hits.length) {
    log(tag, hits.join('+'))
  }
  return hits
}

function rewriteUrl(rawUrl: string): string {
  let u: URL
  try {
    u = new URL(rawUrl, location.href)
  } catch (_) {
    return rawUrl
  }
  if (!BILI_HOST_RE.test(u.hostname) || !u.search || !FORM_KEY_RE.test(u.search)) {
    return rawUrl
  }
  const sp = u.searchParams
  const hits = applyRewrites({
    has: k => sp.has(k),
    del: k => sp.delete(k),
    set: (k, v) => sp.set(k, String(v)),
    tag: `url ${u.pathname}`,
  })
  return hits.length ? u.toString() : rawUrl
}

function rewriteJsonText(text: string): string | null {
  if (!REWRITE_KEY_RE.test(text)) {
    return null
  }
  let obj: Record<string, unknown> | null = null
  try {
    obj = JSON.parse(text) as Record<string, unknown>
  } catch (_) {
    return null
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null
  }
  const target = obj
  const hits = applyRewrites({
    has: k => Object.prototype.hasOwnProperty.call(target, k),
    del: k => {
      delete target[k]
    },
    set: (k, v) => {
      target[k] = v
    },
    tag: 'json',
  })
  return hits.length ? JSON.stringify(target) : null
}

function rewriteFormText(text: string): string | null {
  if (!/^[^=&\s]+=/.test(text) || !FORM_KEY_RE.test(`?${text}`)) {
    return null
  }
  let sp: URLSearchParams
  try {
    sp = new unsafeWindow.URLSearchParams(text)
  } catch (_) {
    return null
  }
  const hits = applyRewrites({
    has: k => sp.has(k),
    del: k => sp.delete(k),
    set: (k, v) => sp.set(k, String(v)),
    tag: 'form',
  })
  return hits.length ? sp.toString() : null
}

/** 返回改写后的 body；无需改写则返回 null */
function rewriteBody(body: unknown, url: string): XMLHttpRequestBodyInit | null {
  if (body == null || !isRewriteTarget(url)) {
    return null
  }
  if (typeof body === 'string') {
    return rewriteJsonText(body) || rewriteFormText(body)
  }
  if (body instanceof unsafeWindow.URLSearchParams) {
    const hits = applyRewrites({
      has: k => body.has(k),
      del: k => body.delete(k),
      set: (k, v) => body.set(k, String(v)),
      tag: 'urlsearchparams',
    })
    return hits.length ? body : null
  }
  if (typeof unsafeWindow.FormData !== 'undefined' && body instanceof unsafeWindow.FormData) {
    const hits = applyRewrites({
      has: k => body.has(k),
      del: k => body.delete(k),
      set: (k, v) => body.set(k, String(v)),
      tag: 'formdata',
    })
    return hits.length ? body : null
  }
  return null
}

const getHeaderValue = (headers: HeadersInit | undefined, name: string): string => {
  if (!headers) {
    return ''
  }
  const low = name.toLowerCase()
  if (typeof (headers as Headers).get === 'function') {
    return String((headers as Headers).get(name) || '')
  }
  if (Array.isArray(headers)) {
    const hit = headers.find(p => Array.isArray(p) && String(p[0]).toLowerCase() === low)
    return hit ? String(hit[1] || '') : ''
  }
  if (typeof headers === 'object') {
    const rec = headers as Record<string, string>
    const key = Object.keys(rec).find(k => k.toLowerCase() === low)
    return key ? String(rec[key] || '') : ''
  }
  return ''
}

const STATIC_ASSET =
  /\.(js|css|png|jpe?g|gif|webp|svg|ico|ttf|woff2?|eot|svga|mp4|m4s|m3u8|wasm|map)(\?|#|$)/i

interface BlockRule {
  name: string
  test: (u: string) => boolean
}

const RULES: BlockRule[] = [
  { name: 'bili-data-log', test: u => /^https?:\/\/data\.bilibili\.com\//.test(u) },
  { name: 'bilivideo-data-log', test: u => /^https?:\/\/data\.bilivideo\.com\//.test(u) },
  { name: 'live-trace', test: u => /^https?:\/\/live-trace\.bilibili\.com\//.test(u) },
  {
    name: 'tracker-conf',
    test: u =>
      /^https?:\/\/api\.live\.bilibili\.com\/xlive\/open-interface\/v2\/tracker\//.test(u) ||
      /^https?:\/\/live\.bilibili\.com\/xlive\/open-interface\/v2\/tracker\//.test(u),
  },
  { name: 'rum-collect', test: u => /^https?:\/\/rumt-zh\.com\/collect\//.test(u) },
  { name: 'third-party-log', test: u => /^https?:\/\/nlog\.daxuesoutijiang\.com\//.test(u) },
  {
    name: 'hdslb-log',
    test: u => /^https?:\/\/[^/]*hdslb\.com\/.*\/log\//i.test(u) && !STATIC_ASSET.test(u),
  },
  { name: 'x-report', test: u => /^https?:\/\/api\.live\.bilibili\.com\/.*\/report/i.test(u) },
  { name: 'msg-report', test: u => /MsgReport/i.test(u) },
  { name: 'heartbeat-http', test: u => /\/heart[_/]?beat/i.test(u) },
]

const blockedRule = (url: string): BlockRule | undefined => {
  const u = resolveUrl(String(url))
  if (!u) {
    return undefined
  }
  const r = RULES.find(x => x.test(u))
  if (r) {
    log('blocked', r.name, u)
  }
  return r
}

const emptyOk = (): Response =>
  new unsafeWindow.Response('{"code":0}', {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })

const xhrRawUrls = new WeakMap<XMLHttpRequest, string>()
let restore: (() => void) | undefined

/** 安装四通道拦截（幂等安全：所有改写均有 try/catch 回落） */
export function installBiliLiveInvisible(): void {
  if (restore) {
    return
  }
  let active = true
  const restorers: (() => void)[] = []

  // ── fetch ──
  const { fetch: rawFetch } = unsafeWindow
  const callFetch = rawFetch.bind(unsafeWindow)
  unsafeWindow.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (!active) {
      return callFetch(input, init)
    }
    try {
      let url = ''
      let body: unknown = null
      let isRequest = false
      const hasInitBody = Boolean(init && init.body !== undefined)

      if (typeof input === 'string') {
        url = input
        body = init && init.body
      } else if (input instanceof unsafeWindow.URL) {
        url = input.href
        body = init && init.body
      } else if (input && typeof input === 'object') {
        url = (input as Request).url || ''
        isRequest = input instanceof unsafeWindow.Request
        body = init && init.body
      }

      if (blockedRule(url)) {
        return emptyOk()
      }
      if (!isRewriteTarget(url)) {
        return callFetch(input, init)
      }

      const newUrl = rewriteUrl(url)
      const newBody = rewriteBody(body, url)
      const urlChanged = newUrl !== url
      const bodyChanged = newBody !== null

      if (!urlChanged && !bodyChanged && !isRequest) {
        return callFetch(input, init)
      }

      if (isRequest && !hasInitBody) {
        const req = input as Request
        const method = String((init && init.method) || req.method || 'GET').toUpperCase()
        if (method === 'GET' || method === 'HEAD') {
          if (!urlChanged) {
            return callFetch(req, init)
          }
          const cloned = new unsafeWindow.Request(newUrl, {
            method: req.method,
            headers: req.headers,
            mode: req.mode,
            credentials: req.credentials,
            cache: req.cache,
            redirect: req.redirect,
            referrer: req.referrer,
            integrity: req.integrity,
          })
          return callFetch(cloned, init)
        }
        let bodyText: string | null = null
        let readFailed = false
        try {
          bodyText = await req.clone().text()
        } catch (_) {
          readFailed = true
        }
        if (readFailed) {
          return callFetch(req, init)
        }
        const ct = getHeaderValue(
          (init && init.headers) || req.headers,
          'content-type',
        ).toLowerCase()
        const isJsonText = Boolean(bodyText && /^\s*[[{]/.test(bodyText))
        const isFormText = Boolean(
          bodyText &&
            (ct.includes('application/x-www-form-urlencoded') ||
              (!ct && /^[^=&\s]+=/.test(bodyText) && FORM_KEY_RE.test(`?${bodyText}`))),
        )
        let rewritten: string | null = null
        if (bodyText && isJsonText) {
          rewritten = rewriteJsonText(bodyText)
        } else if (bodyText && isFormText) {
          rewritten = rewriteFormText(bodyText)
        }
        if (!urlChanged && rewritten === null) {
          return callFetch(req, init)
        }
        if (!isJsonText && !isFormText) {
          return callFetch(req, init)
        }
        const cloned = new unsafeWindow.Request(newUrl, {
          method: req.method,
          headers: req.headers,
          body: rewritten !== null ? rewritten : bodyText,
          mode: req.mode,
          credentials: req.credentials,
          cache: req.cache,
          redirect: req.redirect,
          referrer: req.referrer,
          integrity: req.integrity,
        })
        return callFetch(cloned, init)
      }

      if (isRequest && hasInitBody) {
        if (!urlChanged && !bodyChanged) {
          return callFetch(input, init)
        }
        const req = input as Request
        const mergedInit: RequestInit = {
          method: req.method,
          headers: req.headers,
          mode: req.mode,
          credentials: req.credentials,
          cache: req.cache,
          redirect: req.redirect,
          referrer: req.referrer,
          integrity: req.integrity,
          ...(init || {}),
        }
        if (bodyChanged) {
          mergedInit.body = newBody as BodyInit
        }
        return callFetch(newUrl, mergedInit)
      }

      const nextInit: RequestInit = { ...(init || {}) }
      if (bodyChanged) {
        nextInit.body = newBody as BodyInit
      }
      return callFetch(newUrl, nextInit)
    } catch (e) {
      log('fetch fallback', e)
      return callFetch(input, init)
    }
  }

  restorers.push(() => {
    unsafeWindow.fetch = rawFetch
  })

  // ── XMLHttpRequest ──
  const { XMLHttpRequest: XHR } = unsafeWindow
  if (XHR) {
    const { open: rawOpen, send: rawSend } = XHR.prototype

    XHR.prototype.open = function open(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      if (!active) {
        return rawOpen.apply(this, [method, url, ...rest] as Parameters<typeof rawOpen>)
      }
      try {
        xhrRawUrls.set(this, String(url))
        const args = [method, rewriteUrl(String(url)), ...rest] as Parameters<typeof rawOpen>
        return rawOpen.apply(this, args)
      } catch (e) {
        log('xhr.open fallback', e)
        return rawOpen.apply(this, [method, url, ...rest] as Parameters<typeof rawOpen>)
      }
    }

    XHR.prototype.send = function send(
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ) {
      if (!active) {
        rawSend.call(this, body)
        return
      }
      try {
        const rawUrl = xhrRawUrls.get(this) || ''
        if (blockedRule(rawUrl)) {
          const resolvedUrl = resolveUrl(rawUrl)
          setTimeout(() => {
            const text = '{"code":0}'
            const { responseType } = this
            let response: unknown = text
            if (responseType === 'json') {
              response = { code: 0 }
            } else if (responseType === 'arraybuffer') {
              response = new ArrayBuffer(0)
            } else if (responseType === 'blob' && typeof Blob !== 'undefined') {
              response = new Blob([text], { type: 'application/json' })
            }
            const props: PropertyDescriptorMap = {
              readyState: { value: 4, configurable: true },
              status: { value: 200, configurable: true },
              statusText: { value: 'OK', configurable: true },
              responseURL: { value: resolvedUrl, configurable: true },
              response: { value: response, configurable: true },
              getResponseHeader: {
                value: (name: string) =>
                  String(name || '').toLowerCase() === 'content-type'
                    ? 'application/json; charset=utf-8'
                    : null,
                configurable: true,
              },
              getAllResponseHeaders: {
                value: () => 'content-type: application/json; charset=utf-8\r\n',
                configurable: true,
              },
            }
            if (responseType === '' || responseType === 'text') {
              props.responseText = { value: text, configurable: true }
            }
            Object.defineProperties(this, props)
            this.dispatchEvent(new unsafeWindow.Event('readystatechange'))
            this.dispatchEvent(new unsafeWindow.Event('load'))
            this.dispatchEvent(new unsafeWindow.Event('loadend'))
          }, 0)
          return
        }
        let newBody: XMLHttpRequestBodyInit | null = null
        try {
          newBody = rewriteBody(body, rawUrl)
        } catch (_) {
          newBody = null
        }
        if (newBody === null) {
          rawSend.call(this, body)
          return
        }
        rawSend.call(this, newBody)
      } catch (e) {
        log('xhr.send fallback', e)
        rawSend.call(this, body)
      }
    }

    restorers.push(() => {
      XHR.prototype.open = rawOpen
      XHR.prototype.send = rawSend
    })
  }

  // ── navigator.sendBeacon ──
  if (unsafeWindow.navigator.sendBeacon) {
    const { sendBeacon: rawBeacon } = unsafeWindow.navigator
    const callBeacon = rawBeacon.bind(unsafeWindow.navigator)
    unsafeWindow.navigator.sendBeacon = (url: string | URL, data?: BodyInit | null): boolean => {
      if (!active) {
        return callBeacon(url, data)
      }
      try {
        const rawUrl = String(url)
        if (blockedRule(rawUrl)) {
          return true
        }
        const newUrl = rewriteUrl(rawUrl)
        let newBody: XMLHttpRequestBodyInit | null = null
        try {
          newBody = rewriteBody(data, rawUrl)
        } catch (_) {
          newBody = null
        }
        return callBeacon(newUrl, newBody === null ? data : newBody)
      } catch (e) {
        log('beacon fallback', e)
        return callBeacon(url, data)
      }
    }

    restorers.push(() => {
      unsafeWindow.navigator.sendBeacon = rawBeacon
    })
  }

  // ── WebSocket：改写鉴权/心跳帧 ──
  const { WebSocket: RawWS } = unsafeWindow
  if (RawWS) {
    const strToBytes = (s: string): Uint8Array | null => {
      const out = new Uint8Array(s.length)
      for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i)
        if (c > 0xff) {
          return null
        }
        out[i] = c
      }
      return out
    }

    const rewriteFrame = (data: unknown, wsUrl: string): string | Uint8Array | null => {
      if (!active || !isRewriteTarget(wsUrl)) {
        return null
      }
      try {
        if (typeof data === 'string') {
          const asJson = rewriteJsonText(data)
          if (asJson !== null) {
            return asJson
          }
        }

        let bytes: Uint8Array | null = null
        if (typeof data === 'string') {
          if (data.length > 16) {
            bytes = strToBytes(data)
          }
        } else if (
          data &&
          typeof (data as ArrayBuffer).byteLength === 'number' &&
          typeof (data as ArrayBuffer).slice === 'function'
        ) {
          bytes = new Uint8Array(data as ArrayBuffer)
        } else if (ArrayBuffer.isView(data)) {
          const v = data as ArrayBufferView
          bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
        }
        if (!bytes || bytes.length <= 16) {
          return null
        }

        const td = new TextDecoder('utf-8')
        const enc = new TextEncoder()

        const newBody = rewriteJsonText(td.decode(bytes.subarray(16)))
        if (newBody !== null) {
          const bodyBytes = enc.encode(newBody)
          const out = new Uint8Array(16 + bodyBytes.length)
          out.set(bytes.subarray(0, 16))
          new DataView(out.buffer).setUint32(0, out.length, false)
          out.set(bodyBytes, 16)
          log('ws danmu frame rewritten', newBody.slice(0, 80))
          return out
        }

        const wholeNew = rewriteJsonText(td.decode(bytes))
        if (wholeNew !== null) {
          return enc.encode(wholeNew)
        }
        return null
      } catch (e) {
        log('ws frame error', e)
        return null
      }
    }

    const Wrapped = function WrappedWebSocket(
      this: unknown,
      url: string | URL,
      protocols?: string | string[],
    ) {
      const ws = protocols === undefined ? new RawWS(url) : new RawWS(url, protocols)
      const rawSend = ws.send.bind(ws)
      const wsUrl = String(url)
      ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView): void => {
        if (!active) {
          rawSend(data)
          return
        }
        let next: string | Uint8Array | null = null
        try {
          next = rewriteFrame(data, wsUrl)
        } catch (_) {
          next = null
        }
        rawSend((next === null ? data : next) as string)
      }
      return ws
    } as unknown as typeof WebSocket
    Wrapped.prototype = RawWS.prototype
    Object.assign(Wrapped, {
      CONNECTING: RawWS.CONNECTING,
      OPEN: RawWS.OPEN,
      CLOSING: RawWS.CLOSING,
      CLOSED: RawWS.CLOSED,
    })
    unsafeWindow.WebSocket = Wrapped

    restorers.push(() => {
      unsafeWindow.WebSocket = RawWS
    })
  }

  restore = () => {
    active = false
    restorers.reverse().forEach(fn => fn())
    restore = undefined
  }
}

export function uninstallBiliLiveInvisible(): void {
  restore?.()
}
