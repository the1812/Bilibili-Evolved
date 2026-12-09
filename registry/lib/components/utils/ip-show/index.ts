/*
 * 部分实现（旧版评论区注入、专栏/opus 作者属地、IP 属地文本替换）移植自 BiliReveal:
 * https://github.com/maxchang3/BiliReveal
 *
 * MIT License
 *
 * Copyright (c) 2023-present MaxChang3
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/* eslint-disable no-underscore-dangle */
import {
  defineComponentMetadata,
  defineOptionsMetadata,
  OptionsOfMetadata,
} from '@/components/define'
import type { ComponentEntry } from '@/components/types'
import { CommentItem, CommentReplyItem, forEachCommentItem } from '@/components/utils/comment-apis'
import { getJsonWithCredentials } from '@/core/ajax'
import { childListSubtree } from '@/core/observer'
import { select } from '@/core/spin-query'
import { useScopedConsole } from '@/core/utils/log'

interface ReplyControl {
  location?: string
}

interface LegacyReply {
  reply_control?: ReplyControl
}

type LegacyRenderMethod = (...args: unknown[]) => unknown

interface LegacyComment {
  prototype: Record<'_createListCon' | '_createSubReplyItem', LegacyRenderMethod | undefined>
}

interface ArticleViewInfo {
  data?: {
    location?: string
  }
}

interface OpusInitialState {
  detail?: {
    basic?: {
      rid_str?: string
    }
  }
}

const options = defineOptionsMetadata({
  replacements: {
    defaultValue: '{}',
    displayName: 'IP 属地文本替换（修改后刷新页面生效）',
    multiline: true,
    validator: (value: string, oldValue: string) => {
      if (!value.trim()) {
        return '{}'
      }
      try {
        const parsed = JSON.parse(value)
        const valid =
          parsed !== null &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          Object.values(parsed).every(it => typeof it === 'string')
        return valid ? value : oldValue
      } catch {
        return oldValue
      }
    },
  },
})

type Options = OptionsOfMetadata<typeof options>

const logger = useScopedConsole('ipShow')
const marginLeft = 15
const legacyLocationClassName = 'reply-location ip-show-location'
const articleLocationClassName = 'ip-show-article-location'
const opusLocationClassName = 'ip-show-opus-location'

let getReplacementSource: () => string = () => '{}'
let replacementsSource: string | undefined
let replacements = new Map<string, string>()

const parseReplacements = (raw: string) => {
  const result = new Map<string, string>()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return result
    }
    Object.entries(parsed).forEach(([key, value]) => {
      if (typeof value === 'string') {
        result.set(key, value)
      }
    })
  } catch {
    // 非法内容已在选项校验中阻止, 这里忽略历史遗留的异常值
  }
  return result
}

const getReplacements = () => {
  const source = getReplacementSource()
  if (source !== replacementsSource) {
    replacementsSource = source
    replacements = parseReplacements(source)
  }
  return replacements
}

const applyReplacements = (location?: string) => {
  if (!location) {
    return location
  }
  const rules = getReplacements()
  if (rules.size === 0) {
    return location
  }
  let result = location
  for (const [target, replacement] of rules) {
    if (result.includes(target)) {
      result = result.replaceAll(target, () => replacement)
    }
  }
  return result
}

const getLocationString = (reply: unknown) => {
  const location =
    reply !== null && typeof reply === 'object'
      ? (reply as LegacyReply).reply_control?.location
      : undefined
  if (!location) {
    return undefined
  }
  return applyReplacements(location)
}

const injectLegacyLocation = (html: string, item: unknown) => {
  const location = getLocationString(item)
  if (!location) {
    return html
  }
  if (html.includes('class="reply-time"')) {
    return html.replace(
      /(<span class="reply-time">[\s\S]*?<\/span>)/,
      matched => `${matched}<span class="${legacyLocationClassName}">${location}</span>`,
    )
  }
  if (html.includes('class="time"')) {
    return html.replace(
      /(<span class="time">)([\s\S]*?)(<\/span>)/,
      (_, start, content, end) => `${start}${content}&nbsp;&nbsp;${location}${end}`,
    )
  }
  return html
}

const hookedComments = new WeakSet<LegacyComment>()

const hookLegacyComments = (bbComment: LegacyComment) => {
  if (hookedComments.has(bbComment)) {
    return
  }
  hookedComments.add(bbComment)
  const wrap = (method: '_createListCon' | '_createSubReplyItem') => {
    const original = bbComment.prototype[method]
    if (typeof original !== 'function') {
      return
    }
    bbComment.prototype[method] = new Proxy(original, {
      apply(target, thisArg, args) {
        const result = Reflect.apply(target, thisArg, args)
        if (typeof result !== 'string') {
          return result
        }
        return injectLegacyLocation(result, args[0])
      },
    })
  }
  wrap('_createListCon')
  wrap('_createSubReplyItem')
}

const setupLegacyCommentHook = () => {
  const existing = unsafeWindow.bbComment as LegacyComment | undefined
  if (existing) {
    hookLegacyComments(existing)
    return
  }
  let bbComment: LegacyComment | undefined
  Object.defineProperty(unsafeWindow, 'bbComment', {
    configurable: true,
    get: () => bbComment,
    set: (value: LegacyComment) => {
      bbComment = value
      hookLegacyComments(value)
    },
  })
}

const processItems = (items: CommentReplyItem[]) => {
  items.forEach(async item => {
    const location = getLocationString(item.frameworkSpecificProps)
    const replyTime = await (() => {
      if (item.shadowDomEntry) {
        return select(() => item.shadowDomEntry.querySelector('#pubdate'), {
          queryInterval: 100,
          maxRetry: 30,
        })
      }
      return (
        item.element.querySelector('.reply-info>.reply-time') ??
        item.element.querySelector('.sub-reply-info>.sub-reply-time')
      )
    })()
    if (replyTime === null) {
      return
    }
    const existingLocation = replyTime.querySelector('.ip-location') as HTMLElement | null
    if (!location) {
      existingLocation?.remove()
      return
    }
    if (existingLocation !== null) {
      existingLocation.innerText = location
      return
    }
    const replyLocation = document.createElement('span')
    replyLocation.className = 'ip-location'
    replyLocation.style.marginLeft = `${marginLeft}px`
    replyLocation.innerText = location
    replyTime.appendChild(replyLocation)
  })
}

const fetchArticleLocation = async (cv: string) => {
  try {
    const response = await getJsonWithCredentials<ArticleViewInfo>(
      `https://api.bilibili.com/x/article/viewinfo?id=${cv}`,
    )
    return applyReplacements(response.data?.location)
  } catch (error) {
    logger.warn(`获取专栏 ${cv} 的作者 IP 属地失败`, error)
    return undefined
  }
}

const insertArticleLocation = async (cv: string) => {
  const location = await fetchArticleLocation(cv)
  if (!location) {
    return
  }
  const articleDetail = await select('.article-detail')
  const publishText = articleDetail?.querySelector('.publish-text')
  const container = publishText?.parentElement
  if (!publishText || !container) {
    return
  }
  if (container.querySelector(`.${articleLocationClassName}`)) {
    return
  }
  const locationElement = document.createElement('span')
  locationElement.className = articleLocationClassName
  locationElement.textContent = `${location} · `
  publishText.insertAdjacentElement('afterend', locationElement)
}

const insertOpusLocation = (location: string) => {
  const authorPub = document.querySelector('.opus-module-author__pub')
  if (!authorPub) {
    return
  }
  const text = `${location} ·\u00a0`
  const existingLocation = authorPub.querySelector<HTMLElement>(`.${opusLocationClassName}`)
  if (existingLocation) {
    if (existingLocation.textContent !== text) {
      existingLocation.textContent = text
    }
    return
  }
  const locationElement = document.createElement('span')
  locationElement.className = opusLocationClassName
  locationElement.textContent = text
  authorPub.insertAdjacentElement('afterbegin', locationElement)
}

let servedOpusRid: string | undefined

const serveOpusArticle = async (state?: OpusInitialState) => {
  const basic = state?.detail?.basic
  // 专栏形式的 opus 中 rid_str 为纯数字的 cv 号; 视频等类型的 rid_str 不是数字, 交给 API 判定即可
  if (!basic?.rid_str || !/^\d+$/.test(basic.rid_str) || servedOpusRid === basic.rid_str) {
    return
  }
  servedOpusRid = basic.rid_str
  const location = await fetchArticleLocation(basic.rid_str)
  if (!location) {
    servedOpusRid = undefined
    return
  }
  insertOpusLocation(location)
  // 页面 hydration 会替换作者区域, 复用已获取的属地并在其后恢复节点
  childListSubtree(document.body, () => insertOpusLocation(location))
}

const setupArticleAuthorLocation = async () => {
  const cvMatch = location.pathname.match(/^\/read\/cv(\d+)/)
  if (cvMatch) {
    await insertArticleLocation(cvMatch[1])
    return
  }
  if (!location.pathname.startsWith('/opus/')) {
    return
  }
  const initialState = unsafeWindow.__INITIAL_STATE__ as OpusInitialState | undefined
  if (initialState) {
    await serveOpusArticle(initialState)
    return
  }
  let opusState: OpusInitialState | undefined
  Object.defineProperty(unsafeWindow, '__INITIAL_STATE__', {
    configurable: true,
    get: () => opusState,
    set: (value: OpusInitialState) => {
      opusState = value
      serveOpusArticle(value)
    },
  })
}

const entry: ComponentEntry<Options> = async ({ settings }) => {
  getReplacementSource = () => settings.options.replacements
  setupLegacyCommentHook()
  // 组件需要在所有含评论区的页面运行, 因此不设置 urlInclude, 只按路径处理后缀页面
  setupArticleAuthorLocation().catch(error => logger.warn('处理专栏/动态作者 IP 属地失败', error))

  const addIpLocation = (comment: CommentItem) => {
    processItems([comment, ...comment.replies])
    comment.addEventListener('repliesUpdate', replies => processItems(replies.detail))
  }
  forEachCommentItem({ added: addIpLocation })
}

export const component = defineComponentMetadata({
  name: 'ipShow',
  author: {
    name: 'Light_Quanta',
    link: 'https://github.com/LightQuanta',
  },
  displayName: '评论区IP属地显示',
  tags: [componentsTags.utils],
  instantStyles: [
    {
      name: 'ipShow',
      style: () => import('./ip-show.scss'),
    },
  ],
  options,
  entry,
})
