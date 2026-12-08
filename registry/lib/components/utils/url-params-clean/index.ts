import {
  defineComponentMetadata,
  defineOptionsMetadata,
  OptionsOfMetadata,
} from '@/components/define'
import { getComponentSettings } from '@/core/settings'
import { isIframe, isNotHtml, matchPattern } from '@/core/utils'
import { useScopedConsole } from '@/core/utils/log'
import { registerAndGetData } from '@/plugins/data'
import { cleanAnchors } from './anchor'

const displayName = '网址参数清理'
const name = 'urlParamsClean'
export const console = useScopedConsole(displayName)

const urlExclude = [
  /game\.bilibili\.com\/fgo/,
  /live\.bilibili\.com\/p\/html\/live-app-hotrank\//,
  /\/\/www\.bilibili\.com\/pc\/community\/copyright\//,
  /\/\/www\.bilibili\.com\/v\/copyright\//,
]

const bilibiliHostPattern =
  // spell-checker: disable-next-line
  /(^|\.)(bilibili\.com|bilibili\.cn|bilibili\.tv|biligame\.com|b23\.tv|bili2233\.cn)$/i
const isBilibiliUrl = (url: URL) =>
  (url.protocol === 'http:' || url.protocol === 'https:') && bilibiliHostPattern.test(url.hostname)

const entry = async () => {
  if (isNotHtml() || isIframe()) {
    return
  }
  /* spell-checker: disable */
  const builtInNoClean = ['videocard_series']
  const [noClean] = registerAndGetData('urlParamsClean.noClean', builtInNoClean)
  const builtInBlockParams = [
    'spm_id_from',
    'from_source',
    'from_spmid',
    'from',
    'seid',
    'share_source',
    'share_medium',
    'share_plat',
    'share_tag',
    'share_session_id',
    'share_from',
    'bbid',
    'ts',
    'timestamp',
    'unique_k',
    'rt',
    'tdsourcetag',
    'accept_quality',
    'broadcast_type',
    'current_qn',
    'current_quality',
    'playurl_h264',
    'playurl_h265',
    'quality_description',
    'network',
    'network_status',
    'platform_network_status',
    'p2p_type',
    'referfrom',
    'visit_id',
    'bsource',
    'spm',
    'hotRank',
    '-Arouter',
    'vd_source',
    'is_story_h5',
    'buvid',
    'plat_id',
    'goFrom',
    'jumpLinkType',
    'hasBack',
    'noTitleBar',
    'msource',
    'live_from',
    'extra_jump_from',
    'subarea_rank',
    'popular_rank',
    'launch_id',
    'spmid',
    'trackid',
    'from_avid',
    'from_comid',
  ]
  const [blockParams] = registerAndGetData('urlParamsClean.params', builtInBlockParams)
  const builtInSiteSpecifiedParams = [
    {
      match: /\/\/www\.bilibili\.com\/audio\/(au[\d]+|mycollection)/,
      param: 'type',
    },
    {
      match: /\/\/live\.bilibili\.com\//,
      param: 'session_id',
    },
    {
      match: /\/\/live\.bilibili\.com\//,
      param: 'is_room_feed',
    },
    {
      match: /\/\/www\.bilibili\.com\/bangumi\//,
      param: 'theme',
    },
    {
      match: /\/\/www\.bilibili\.com\/video\//,
      param: 'mid',
    },
    {
      match: /\/\/www\.bilibili\.com\/video\//,
      param: 'up_id',
    },
    {
      match: /\/\/mall\.bilibili\.com\//,
      param: 'noReffer',
    },
  ]
  /* spell-checker: enable */
  const [siteSpecifiedParams] = registerAndGetData(
    'urlParamsClean.siteSpecifiedParams',
    builtInSiteSpecifiedParams,
  )
  const builtInTailingSlash: { match: string | RegExp }[] = []
  const [tailingSlash] = registerAndGetData('urlParamsClean.tailingSlash', builtInTailingSlash)

  const getCleanUrl = (originalUrl: string) => {
    let url: URL
    try {
      url = new URL(originalUrl, location.href)
    } catch (error) {
      return originalUrl
    }
    if (!isBilibiliUrl(url)) {
      return originalUrl
    }
    const targetUrl = url.toString()
    if (urlExclude.some(it => matchPattern(targetUrl, it))) {
      return originalUrl
    }
    const urlParams = [...new URLSearchParams(url.search).entries()].map(
      ([key, value]) => `${key}=${encodeURIComponent(value)}`,
    )
    if (urlParams.some(param => noClean.some(it => param.includes(it)))) {
      return originalUrl
    }
    const filteredParams = urlParams.filter(p => {
      if (blockParams.some(b => p.startsWith(`${b}=`))) {
        return false
      }
      if (
        siteSpecifiedParams.some(
          ({ match, param }) => matchPattern(targetUrl, match) && p.startsWith(`${param}=`),
        )
      ) {
        return false
      }
      return true
    })
    let changed = filteredParams.length !== urlParams.length
    const filteredParamsString = filteredParams.join('&')
    tailingSlash.forEach(({ match }) => {
      const pathName = url.pathname
      if (matchPattern(pathName, match) && pathName.endsWith('/')) {
        url.pathname = pathName.slice(0, pathName.length - 1)
        changed = true
      }
    })
    if (!changed) {
      return originalUrl
    }
    const query = filteredParamsString ? `?${filteredParamsString}` : ''
    url.search = query
    return url.toString()
  }

  type HistoryMethod = (
    data: unknown,
    unused: string,
    url?: string | URL | null,
    ...restArgs: unknown[]
  ) => void

  const createHistoryHook = (original: HistoryMethod) => {
    return function historyHook(
      data: unknown,
      unused: string,
      url?: string | URL | null,
      ...restArgs: unknown[]
    ) {
      if (url === undefined || url === null) {
        return original.call(this, data, unused, url, ...restArgs)
      }
      const urlString = url.toString()
      const resolvedUrl = (() => {
        try {
          return new URL(urlString, location.href).toString()
        } catch (error) {
          console.warn('History API URL', `解析失败: ${urlString}`)
          return urlString
        }
      })()
      const newUrl = getCleanUrl(resolvedUrl)
      if (newUrl !== resolvedUrl) {
        console.log('History API 拦截', resolvedUrl, newUrl)
        return original.call(this, data, unused, newUrl, ...restArgs)
      }
      return original.call(this, data, unused, url, ...restArgs)
    }
  }
  const originalPushState = unsafeWindow.history.pushState
  unsafeWindow.history.pushState = createHistoryHook(originalPushState)
  const originalReplaceState = unsafeWindow.history.replaceState
  unsafeWindow.history.replaceState = createHistoryHook(originalReplaceState)

  const originalOpen = unsafeWindow.open
  unsafeWindow.open = function open(url?: string | URL, target?: string, features?: string) {
    return originalOpen.call(this, url ? getCleanUrl(url.toString()) : url, target, features)
  }

  const clean = () => {
    const newUrl = getCleanUrl(document.URL)
    if (newUrl !== document.URL) {
      console.log('直接清理', document.URL, newUrl)
      originalReplaceState.call(unsafeWindow.history, unsafeWindow.history.state, '', newUrl)
    }
  }

  if (getComponentSettings<Options>(name).options.cleanAnchors) {
    cleanAnchors(getCleanUrl)
  }

  const { contentLoaded } = await import('@/core/life-cycle')
  const { urlChange } = await import('@/core/observer')
  contentLoaded(() => {
    urlChange(() => clean())
  })
}

const options = defineOptionsMetadata({
  cleanAnchors: {
    defaultValue: true,
    displayName: '清理页面中的 A 标签',
  },
})

type Options = OptionsOfMetadata<typeof options>

export const component = defineComponentMetadata({
  name,
  displayName,
  entry,
  options,
  tags: [componentsTags.utils],
  urlExclude,
})
