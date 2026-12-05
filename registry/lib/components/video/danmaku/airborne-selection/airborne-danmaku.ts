import { playerAgent } from '@/components/video/player-agent'
import { getDanmakuSegment, getDanmakuView } from '../converter/danmaku-segment'
import { parseAirborneTime } from './airborne-time'

export interface AirborneDanmakuItem {
  /** 弹幕出现时间, 单位秒 */
  time: number
  /** 原始弹幕文本 */
  text: string
  /** 从文本中预先解析出的空降时间 */
  airborneSeconds: number[]
}

export interface PlayerIds {
  aid: string | number
  cid: string | number
}

/** 读取当前视频的 aid 与 cid, cid 优先取播放器 manifest, 兼容旧布局的 unsafeWindow 全局变量 */
export const getPlayerIds = (): PlayerIds | null => {
  const manifest = playerAgent.nativeApi?.getManifest?.()
  const cid = manifest?.cid ?? unsafeWindow.cid
  const { aid } = unsafeWindow
  if (cid === undefined || cid === null || aid === undefined || aid === null) {
    return null
  }
  return { aid, cid }
}

/** 通过分段弹幕接口获取全量弹幕并筛选包含空降时间的弹幕 */
export const fetchAirborneDanmaku = async (
  aid: string | number,
  cid: string | number,
): Promise<AirborneDanmakuItem[]> => {
  const view = await getDanmakuView(aid, cid)
  const total = view.dmSge?.total
  if (typeof total !== 'number') {
    throw new Error('获取弹幕分片数失败')
  }
  const segments = await Promise.all(
    new Array(total).fill(0).map((_, index) => getDanmakuSegment(aid, cid, index)),
  )
  const items: AirborneDanmakuItem[] = []
  for (const segment of segments) {
    for (const entry of segment.elems ?? []) {
      const text = entry.content ?? ''
      if (!text) {
        continue
      }
      const airborneSeconds = parseAirborneTime(text)
      if (airborneSeconds.length > 0) {
        items.push({ time: (entry.progress ?? 0) / 1000, text, airborneSeconds })
      }
    }
  }
  return items
}
