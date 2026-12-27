import { defineComponentMetadata } from '@/components/define'
import { playerAgent } from '@/components/video/player-agent'
import { videoChange } from '@/core/observer'
import { select } from '@/core/spin-query'

type Track = { lan: string; lan_doc: string; subtitle_url: string }
type Cue = { from: number; to: number; content: string; row?: HTMLElement | null }
const name = 'subtitleBrowser'
let options = { autoExpand: false }
let dispose: (() => void) | undefined
function enable() {
  if (dispose) {
    return
  }
  const lifetime = new AbortController()
  const root = document.createElement('div')
  root.id = 'bili-subtitle-browser'
  root.innerHTML = `<details>
            <summary>字幕列表<small></small></summary>
            <header hidden><input type="search" placeholder="搜索字幕" aria-label="搜索字幕">
                <select aria-label="字幕语言"></select></header>
            <main></main>
            <p role="status"><span></span> <button>重试</button></p>
            <footer hidden>双击字幕跳转<button>跟随播放中</button></footer>
        </details>`
  const $ = (selector: string) => root.querySelector(selector) as HTMLElement
  const panel = $('details') as HTMLDetailsElement
  const list = $('main')
  const search = $('input') as HTMLInputElement
  const language = $('select') as HTMLSelectElement
  let aid = ''
  let cid = ''
  let request: AbortController | undefined
  let tracks: Track[] = []
  let cues: Cue[] = []
  let current: HTMLElement | null | undefined
  let following = true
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

  async function getTracks(signal: AbortSignal): Promise<Track[]> {
    const url = new URL('https://api.bilibili.com/x/v2/dm/view')
    url.search = new URLSearchParams({ aid, oid: cid, type: '1' }).toString()
    const result = await json(url, signal)
    if (result.code !== 0) {
      throw new Error(result.message || String(result.code))
    }
    const subs: Track[] = result.data?.subtitle?.subtitles ?? []
    return subs.filter(track => {
      if (!track.subtitle_url) {
        return false
      }
      const path = new URL(track.subtitle_url, location.href).pathname
      const prefix = path.match(/\/ai_subtitle\/prod\/(\d+)[a-f\d]{32}(?:\.json)?$/i)?.[1]
      return !prefix || prefix === aid + cid
    })
  }
  function status(message: string, retry = false) {
    $('p').hidden = !message
    $('span').textContent = message
    $('p button').hidden = !retry
  }

  function reset() {
    request?.abort()
    cues = []
    current = null
    list.replaceChildren()
    $('header').hidden = true
    $('footer').hidden = true
    $('small').textContent = ''
    search.value = ''
    status('正在加载字幕…')
  }

  function stamp(seconds: number) {
    const parts = [Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)]
    if (seconds >= 3600) {
      parts.unshift(Math.floor(seconds / 3600))
    }
    return parts.map(n => String(n).padStart(2, '0')).join(':')
  }

  function media() {
    return playerAgent.query.video.element.sync() as HTMLVideoElement | null
  }

  function sync(force = false) {
    if (!panel.open || !cues.length) {
      return
    }
    const t = media()?.currentTime
    if (t === undefined || !Number.isFinite(t)) {
      return
    }
    let lo = 0
    let hi = cues.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (cues[mid].from <= t) {
        lo = mid + 1
      } else {
        hi = mid
      }
    }
    const cue = cues[lo - 1]
    const row = cue && t < cue.to ? cue.row : null
    if (!force && row === current) {
      return
    }
    current?.classList.remove('active')
    current = row
    row?.classList.add('active')
    if (following && row && !search.value.trim()) {
      list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2
    }
  }

  function follow(enabled: boolean) {
    following = enabled
    $('footer button').textContent = enabled ? '跟随播放中' : '恢复跟随'
    if (enabled) {
      sync(true)
    }
  }

  function render() {
    const query = search.value.trim().toLowerCase()
    const fragment = document.createDocumentFragment()
    for (const cue of cues) {
      cue.row = null
      if (!cue.content.toLowerCase().includes(query)) {
        continue
      }
      const row = document.createElement('article')
      const time = document.createElement('time')
      time.textContent = stamp(cue.from)
      row.append(time, cue.content)
      row.ondblclick = () => {
        const video = media()
        if (video) {
          video.currentTime = cue.from
        }
      }
      cue.row = row
      fragment.append(row)
    }
    const count = fragment.childElementCount
    $('small').textContent = query ? `${count} / ${cues.length}` : `${cues.length} 条`
    status(count ? '' : '没有匹配的字幕')
    list.replaceChildren(fragment)
    list.scrollTop = 0
    sync(true)
  }

  async function load(refresh = true) {
    reset()
    request = new AbortController()
    const { signal } = request
    try {
      if (refresh) {
        tracks = []
        const data = await getTracks(signal)
        if (signal.aborted) {
          return
        }
        tracks = data
        if (!tracks.length) {
          $('small').textContent = '暂无可用字幕'
          status('当前视频暂无可用字幕', true)
          return
        }
        language.replaceChildren(
          ...tracks.map((item, i) => new Option(item.lan_doc || item.lan, String(i))),
        )
        language.selectedIndex = Math.max(
          0,
          tracks.findIndex(item => /^zh/i.test(item.lan)),
        )
      }
      const url = new URL(tracks[language.selectedIndex].subtitle_url, location.href)
      if (
        !/^https?:$/.test(url.protocol) ||
        !/\.(bilivideo\.(com|cn)|bilibili\.com|hdslb\.com)$/i.test(url.hostname)
      ) {
        throw Error(`未知字幕来源：${url.hostname}`)
      }
      url.protocol = 'https:'
      const { body }: { body: Cue[] } = await json(url, signal)
      if (signal.aborted) {
        return
      }
      cues = body
        .filter(c => Number.isFinite(c.from) && c.from >= 0 && c.content)
        .sort((a, b) => a.from - b.from)
      $('header').hidden = false
      $('footer').hidden = !cues.length
      if (!cues.length) {
        status('该字幕轨为空', true)
        return
      }
      follow(true)
      render()
    } catch (error) {
      if (signal.aborted) {
        return
      }

      $('small').textContent = '加载失败'
      status(`字幕加载失败：${String(error)}`, true)
      if (tracks.length > 1) {
        $('header').hidden = false
      }
    }
  }

  list.onwheel = () => follow(false)
  list.ontouchmove = () => follow(false)
  list.onpointerdown = e => {
    if (e.target === list) {
      follow(false)
    }
  }
  $('footer button').onclick = () => follow(!following)
  $('p button').onclick = () => load()
  search.oninput = render
  language.onchange = () => load(false)
  root.addEventListener('keydown', e => e.stopPropagation())

  const onTime = (event: Event) => {
    if (event.target === media()) {
      sync()
    }
  }
  const stop = () => {
    document.removeEventListener('timeupdate', onTime, true)
    document.removeEventListener('seeked', onTime, true)
  }
  panel.ontoggle = () => {
    if (panel.open) {
      if (!request && cid) {
        load()
      }
      document.addEventListener('timeupdate', onTime, true)
      document.addEventListener('seeked', onTime, true)
      sync(true)
    } else {
      stop()
      if (!cues.length) {
        request?.abort()
        request = undefined
      }
    }
  }
  dispose = () => {
    lifetime.abort()
    request?.abort()
    stop()
    root.remove()
    dispose = undefined
  }
  videoChange(
    async ids => {
      if (lifetime.signal.aborted) {
        return
      }
      aid = String(ids.aid)
      cid = String(ids.cid)
      reset()
      request = undefined
      const filter = await select('#danmukuBox .bpx-player-filter')
      const anchor = filter?.closest('#danmukuBox')
      if (!anchor || lifetime.signal.aborted || cid !== String(ids.cid)) {
        return
      }
      const existing = document.getElementById(root.id)
      if (existing && existing !== root) {
        return
      }
      anchor.after(root)
      if (options.autoExpand) {
        panel.open = true
      }
      if (panel.open && !request) {
        load()
      }
    },
    { signal: lifetime.signal },
  )
}
export const component = defineComponentMetadata({
  name,
  displayName: '字幕列表',
  author: { name: '字幕列表贡献者', link: 'https://github.com/the1812/Bilibili-Evolved' },
  tags: [componentsTags.video],
  urlInclude: ['//www.bilibili.com/video/'],
  instantStyles: [{ name, style: () => import('./browser.scss') }],
  options: {
    autoExpand: { displayName: '自动展开字幕列表', defaultValue: false },
  },
  entry: ({ settings }) => {
    options = settings.options
    enable()
  },
  reload: enable,
  unload: () => dispose?.(),
})
