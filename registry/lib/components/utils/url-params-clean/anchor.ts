import { CommentAreaV3, forEachCommentArea } from '@/components/utils/comment-apis'
import { contentLoaded } from '@/core/life-cycle'
import { mutationObserve } from '@/core/observer'
import { ShadowRootEvents } from '@/core/shadow-root'
import { console } from './index'

const isAnchor = (n: Node): n is HTMLAnchorElement => n.nodeName === 'A'

const observeChildListSubtreeHref: MutationObserverInit = {
  attributes: true,
  attributeFilter: ['href'],
  childList: true,
  subtree: true,
  characterData: false,
}

const findAnchor = (event: Event) => {
  for (const target of event.composedPath()) {
    if (target instanceof Node && isAnchor(target)) {
      return target
    }
  }
  return undefined
}

export const cleanAnchors = async (getCleanUrl: (u: string) => string) => {
  const clean = (node: Node) => {
    if (!isAnchor(node) || !node.href) {
      return
    }
    const newUrl = getCleanUrl(node.href)
    if (node.href === newUrl) {
      return
    }
    console.debug('清理A标签', node, node.href, newUrl)
    node.href = newUrl
  }

  const cleanAll = (nodes: Iterable<Node> | ArrayLike<Node>) => {
    Array.from(nodes).forEach(it => clean(it))
  }

  const cleanMutationAnchors = (r: MutationRecord) => {
    if (r.attributeName === 'href') {
      clean(r.target)
      return
    }
    r.addedNodes.forEach(node => {
      clean(node)
      if (node instanceof Element) {
        cleanAll(node.querySelectorAll('a'))
      }
    })
  }

  const observe = (
    target: Element | null,
    options: MutationObserverInit,
    callback: (r: MutationRecord) => void,
  ) => {
    if (!target) {
      return
    }
    mutationObserve([target], options, records => records.forEach(callback))
  }

  const cleanEventAnchor = (event: Event) => {
    const anchor = findAnchor(event)
    if (anchor) {
      clean(anchor)
    }
  }

  // 全站点击/中键/右键菜单前清理, 避免跳转后再通过 replaceState 清理产生重复历史记录
  const captureEvents = ['click', 'auxclick', 'contextmenu']
  captureEvents.forEach(type => document.addEventListener(type, cleanEventAnchor, true))
  // 兜底处理在点击或右键回调中才追加追踪参数的链接
  const bubbleEvents = ['click', 'auxclick', 'contextmenu']
  bubbleEvents.forEach(type => window.addEventListener(type, cleanEventAnchor))

  contentLoaded(() => {
    // DOMContentLoaded 时标签的垃圾参数在 HTML 中自带, 不会触发 MutationObserver
    cleanAll(dqa('.tag-panel .tag-link'))

    // 切换视频时的标签由 JS 添加，需要使用监听
    observe(dq('.tag-panel'), observeChildListSubtreeHref, cleanMutationAnchors)

    // 视频简介
    observe(dq('#v_desc'), { childList: true, subtree: true, characterData: false }, r => {
      if (r.addedNodes.length > 0 && r.target instanceof HTMLElement) {
        cleanAll(r.target.querySelectorAll('a'))
      }
    })

    // 视频推荐列表
    cleanAll(dqa('.recommend-list-container a'))
    observe(
      dq('.rcmd-tab,.recommend-list-container'),
      observeChildListSubtreeHref,
      cleanMutationAnchors,
    )

    // 评论区
    forEachCommentArea(async area => {
      if (area instanceof CommentAreaV3) {
        area.commentAreaEntry.addEventListener(
          ShadowRootEvents.Updated,
          (ev: CustomEvent<MutationRecord[]>) =>
            ev.detail.forEach(r => {
              r.addedNodes.forEach(node => clean(node))
            }),
        )
      }
    })
  })
}
