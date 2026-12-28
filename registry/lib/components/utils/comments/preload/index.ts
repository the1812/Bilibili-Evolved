import { defineComponentMetadata } from '@/components/define'
import { urlChange } from '@/core/observer'
import { isIframe, withoutLocaleSegment } from '@/core/utils'

interface VideoComments extends HTMLElement {
  type: number
  lazyLoad: boolean
  lazyLoadDP?: { promise: Promise<void>; resolve: () => void }
  isClosed: boolean
  seekRpid: string
  list: unknown[]
}

const videoPage = /^https?:\/\/www\.bilibili\.com\/video\/(BV[\da-z]+|av\d+)(?:[/?#]|$)/i
const handled = new WeakMap<object, string>()
let listener: AbortController | undefined
let timer: number | undefined

const entry = () => {
  if (listener || isIframe()) {
    return
  }
  listener = new AbortController()
  const { signal } = listener
  let videoId: string | undefined

  urlChange(
    url => {
      const id = videoPage.exec(withoutLocaleSegment(url))?.[1]
      if (id === videoId) {
        return
      }
      const switching = Boolean(videoId)
      videoId = id
      window.clearTimeout(timer)
      if (!id || new URL(url).searchParams.get('old_comment') === '1') {
        return
      }

      // 评论元素挂载后才会异步创建等待对象，后台标签页也需要继续检查。
      const deadline = Date.now() + 20000
      const check = () => {
        if (signal.aborted || Date.now() >= deadline || /^#reply\d+$/i.test(location.hash)) {
          return
        }
        const comments = unsafeWindow.document.querySelector<VideoComments>(
          '#commentapp bili-comments',
        )
        const pending = comments?.lazyLoadDP
        if (pending && handled.get(pending) === id) {
          return
        }
        // 同页换稿时 URL 可能先变化，旧评论区仍在等待进入视口。
        if (!pending || handled.has(pending)) {
          if (!switching && (comments?.list?.length || comments?.isClosed)) {
            return
          }
          timer = window.setTimeout(check, 250)
          return
        }
        if (
          comments.type !== 1 ||
          !comments.lazyLoad ||
          comments.isClosed ||
          comments.list?.length
        ) {
          return
        }
        if (comments.seekRpid || comments.getAttribute('seek-id')) {
          return
        }
        if (typeof pending.resolve !== 'function' || typeof pending.promise?.then !== 'function') {
          return
        }

        // 只放行原生首屏等待，保留 B 站自己的请求、分页和观察器清理逻辑。
        handled.set(pending, id)
        pending.resolve()
      }
      check()
    },
    { signal },
  )
}

const unload = () => {
  listener?.abort()
  listener = undefined
  window.clearTimeout(timer)
}

export const component = defineComponentMetadata({
  name: 'commentPreload',
  displayName: '评论首屏预加载',
  author: {
    name: 'Memorywzd',
    link: 'https://github.com/Memorywzd',
  },
  tags: [componentsTags.video, componentsTags.utils],
  urlInclude: [videoPage],
  entry,
  reload: entry,
  unload,
})
