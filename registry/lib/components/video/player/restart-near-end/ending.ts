import { bilibiliApi, getJsonWithCredentials } from '@/core/ajax'
import { normalizeId } from './identity'

interface SeasonEpisode {
  ep_id?: number | string
  id?: number | string
  cid: number | string
  skip?: { ed?: { start: number; end: number } }
}
interface SeasonData {
  episodes?: SeasonEpisode[]
  section?: { episodes?: SeasonEpisode[] }[]
}

const episodeId = (episode?: SeasonEpisode) => normalizeId(episode?.ep_id ?? episode?.id)

/** 命中当前集的官方片尾时, 一并取同一分组的下一集. */
export const getOfficialEnding = async (url: URL, cid: string, time: number, duration: number) => {
  const match = url.pathname.match(/^\/bangumi\/play\/(ep|ss)([1-9]\d*)\/?$/)
  const currentCid = normalizeId(cid)
  if (!match || !currentCid || !Number.isFinite(time) || !Number.isFinite(duration)) {
    return null
  }
  const [, type, id] = match
  const param = type === 'ep' ? 'ep_id' : 'season_id'
  // BangumiInfo.fetchInfo 会弹出业务错误; 片尾信息是可选的, 失败和超时由调用方回退.
  const season = await bilibiliApi<SeasonData>(
    getJsonWithCredentials(`https://api.bilibili.com/pgc/view/web/season?${param}=${id}`),
    '获取番剧片尾信息失败',
    false,
  )
  const groups = [season.episodes ?? [], ...(season.section ?? []).map(s => s.episodes ?? [])]
  for (const episodes of groups) {
    const index = episodes.findIndex(
      episode =>
        normalizeId(episode.cid) === currentCid && (type === 'ss' || episodeId(episode) === id),
    )
    if (index === -1) {
      continue
    }
    const current = episodes[index]
    // skip.ed 的起止值已经是秒, 与原始剧集 duration 的毫秒单位不同.
    const ed = current.skip?.ed
    if (
      !ed ||
      !Number.isFinite(ed.start) ||
      !Number.isFinite(ed.end) ||
      ed.start <= 0 ||
      ed.end <= ed.start ||
      ed.end > Math.ceil(duration) ||
      time < ed.start ||
      time >= ed.end
    ) {
      return null
    }
    const next = episodes[index + 1]
    const nextId = episodeId(next)
    const nextCid = normalizeId(next?.cid)
    const currentId = episodeId(current)
    return {
      nextEpisodeId:
        currentId && nextId !== currentId && nextCid && nextCid !== currentCid ? nextId : undefined,
    }
  }
  return null
}
