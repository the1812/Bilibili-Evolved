import { defineComponentMetadata } from '@/components/define'
import { getJsonWithCredentials } from '@/core/ajax'
import { attributesSubtree, mutationObserve, urlChange } from '@/core/observer'
import { select } from '@/core/spin-query'
import {
  attachTagIcon,
  spaceMidPattern,
  spaceNameSelector,
  tagContainerClass,
  tagIconClass,
} from './icons'
import { componentName, customUserTagsOptions } from './options'

const blacklistPageUrl = /^https:\/\/account\.bilibili\.com\/account\/blacklist/
const spacePageUrl = /^https:\/\/space\.bilibili\.com\//

/** 黑名单管理页每页展示的数量, 与页面自身的分页大小保持一致 */
const blacklistPageSize = 20

interface BlacklistResponse {
  code: number
  data?: {
    list?: {
      mid: number
      uname: string
    }[]
  }
}

let stopped = false

// ---- 黑名单管理页: 列表里只有用户名, 通过黑名单接口按 uname 匹配 mid ----

let blacklistObserver: MutationObserver | undefined
let blacklistPagerObserver: MutationObserver | undefined
let blacklistPassFrame = 0
let blacklistPassBusy = false
/** pass 进行期间列表又发生变化时置位, 表示 busy 结束前需要重跑一遍 */
let blacklistPassDirty = false
/** blacklistNameToMid 当前对应的列表签名, 与新签名不一致时视为过期数据 */
let blacklistMapSignature = ''
let blacklistNameToMid = new Map<string, string>()

const fetchBlacklistNameToMid = async (pn: number) => {
  const response = await getJsonWithCredentials<BlacklistResponse>(
    `https://api.bilibili.com/x/relation/blacks?re_version=0&pn=${pn}&ps=${blacklistPageSize}`,
  )
  if (response.code !== 0 || !response.data?.list) {
    throw new Error(`接口返回异常: code ${response.code}`)
  }
  return new Map(response.data.list.map(({ mid, uname }) => [uname, String(mid)]))
}

/** 执行一遍黑名单列表的图标附加 */
const runBlacklistPass = async () => {
  const nameElements = [...document.querySelectorAll<HTMLElement>('.black-list-warp .black-name')]
  if (nameElements.length === 0) {
    return
  }
  const unames = nameElements.map(it => it.textContent.trim())
  const pn = parseInt(document.querySelector('.el-pager li.active')?.textContent ?? '') || 1
  const signature = `${pn}:${unames.join('\u0001')}`
  if (signature !== blacklistMapSignature) {
    const nameToMid = await fetchBlacklistNameToMid(pn).catch(error => {
      console.warn('[自定义用户标签] 获取黑名单数据失败', error)
      return undefined
    })
    // 获取失败时沿用其他页面的映射会附加错误数据, 保持签名未记录, 下次触发时重试
    if (nameToMid === undefined) {
      return
    }
    blacklistNameToMid = nameToMid
    blacklistMapSignature = signature
  }
  // 等待接口期间组件可能已被停用
  if (stopped) {
    return
  }
  nameElements.forEach((nameElement, index) => {
    const uname = unames[index]
    // 切页时 Vue 会原位复用 .black-name 元素, 捕获的 uname 可能已过期, 附加前重新校验
    if (!nameElement.isConnected || nameElement.textContent.trim() !== uname) {
      return
    }
    const mid = blacklistNameToMid.get(uname)
    if (mid !== undefined) {
      attachTagIcon(nameElement, mid, uname, 'blacklist')
    }
  })
}

const attachBlacklistTagIcons = async () => {
  if (blacklistPassBusy) {
    blacklistPassDirty = true
    return
  }
  blacklistPassBusy = true
  try {
    do {
      blacklistPassDirty = false
      await runBlacklistPass()
    } while (blacklistPassDirty && !stopped)
  } finally {
    blacklistPassBusy = false
  }
}

const scheduleBlacklistPass = () => {
  if (blacklistPassFrame !== 0) {
    return
  }
  blacklistPassFrame = window.requestAnimationFrame(() => {
    blacklistPassFrame = 0
    attachBlacklistTagIcons()
  })
}

const entryBlacklist = async () => {
  const container = await select('.black-list-warp')
  if (stopped || !container) {
    return
  }
  // 注册后立即触发一次回调, 完成首屏的图标附加.
  // 切页时表格行会被 Vue 原位复用, 用户名只发生文本变化 (characterData),
  // 仅监听 childList 会漏掉切页, 因此同时监听文本变化
  const [observer] = mutationObserve(
    [container],
    {
      childList: true,
      characterData: true,
      subtree: true,
    },
    scheduleBlacklistPass,
  )
  blacklistObserver = observer
  // 同时监听分页器的 active 页切换, 切页后立即强制刷新,
  // 即使新页面的用户名与旧页面完全相同也能更新映射
  const pager = await select('.el-pager')
  if (stopped || !pager) {
    return
  }
  const [pagerObserver] = attributesSubtree(pager, scheduleBlacklistPass)
  blacklistPagerObserver = pagerObserver
}

// ---- 个人空间页: 用户名在页头, mid 从当前 URL 获取 ----

let spacePassTimer = 0

const attachSpaceTagIcon = async () => {
  const nameElement = await select<HTMLElement>(spaceNameSelector)
  if (stopped || !nameElement?.isConnected) {
    return
  }
  // 等待元素期间 URL 可能已变化, mid 从当前 URL 获取
  const mid = spaceMidPattern.exec(location.pathname)?.[1]
  if (mid === undefined) {
    return
  }
  attachTagIcon(nameElement, mid, nameElement.textContent.trim(), 'space')
}

const scheduleSpacePass = () => {
  window.clearTimeout(spacePassTimer)
  // 等待空间页 Vue 渲染完成后再查询用户名元素
  spacePassTimer = window.setTimeout(() => {
    attachSpaceTagIcon()
  }, 300)
}

const entrySpace = () => {
  urlChange(() => {
    if (stopped) {
      return
    }
    scheduleSpacePass()
  })
}

const entry = async () => {
  stopped = false
  if (blacklistPageUrl.test(document.URL)) {
    await entryBlacklist()
  } else {
    entrySpace()
  }
}

const unload = () => {
  stopped = true
  blacklistObserver?.disconnect()
  blacklistObserver = undefined
  blacklistPagerObserver?.disconnect()
  blacklistPagerObserver = undefined
  window.cancelAnimationFrame(blacklistPassFrame)
  blacklistPassFrame = 0
  blacklistPassDirty = false
  window.clearTimeout(spacePassTimer)
  spacePassTimer = 0
  document.querySelectorAll(`.${tagContainerClass}, .${tagIconClass}`).forEach(it => it.remove())
}

export const component = defineComponentMetadata({
  name: 'customUserTags',
  displayName: '自定义用户标签',
  author: {
    name: 'mjysci',
    link: 'https://github.com/mjysci',
  },
  tags: [componentsTags.utils],
  entry,
  reload: entry,
  unload,
  options: customUserTagsOptions,
  urlInclude: [blacklistPageUrl, spacePageUrl],
  instantStyles: [
    {
      name: componentName,
      style: () => import('./custom-user-tags.scss'),
    },
  ],
})
