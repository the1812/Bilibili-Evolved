import { bilibiliApi, postTextWithCredentials } from '@/core/ajax'
import { getCsrf } from '@/core/utils'
import { dashboardApiUrls } from '../../shared/urls'

const updateWatchlater = async (url: string, params?: Record<string, string>) => {
  const csrf = getCsrf()
  if (!csrf) {
    throw new Error('登录已失效')
  }
  const body = new URLSearchParams({ csrf, ...params })
  await bilibiliApi(
    postTextWithCredentials(url, body.toString()).then(JSON.parse),
    '更新稍后再看失败',
    false,
  )
}

export const clearWatchlater = (watchedOnly: boolean) =>
  watchedOnly
    ? updateWatchlater(dashboardApiUrls.removeWatchlater, { viewed: 'true' })
    : updateWatchlater(dashboardApiUrls.clearWatchlater)
