import Vue from 'vue'
import { ComponentEntry } from '@/components/types'
import { getJsonWithCredentials } from '@/core/ajax'
import { getComponentSettings } from '@/core/settings'
import { sq } from '@/core/spin-query'
import { addStyle } from '@/core/style'
import { Toast } from '@/core/toast'
import { getUID, getVue2Data, playerReady } from '@/core/utils'
import { useScopedConsole } from '@/core/utils/log'
import { componentName, displayName } from '.'
import style from './favorited-detail.scss'
import { Options } from './options'

interface FavoriteListItem {
  title: string
  fav_state: 0 | 1
}

interface VideoToolbarVue extends Vue {
  dialogType: string
  dialogVisible: boolean
  videoData: {
    aid: number
  }
}

export function getOptions() {
  return getComponentSettings<Options>(componentName).options
}

let scopedConsole: ReturnType<typeof useScopedConsole>

export function getConsole() {
  return scopedConsole ?? (scopedConsole = useScopedConsole(displayName))
}

async function fetchFavorited(aid: number) {
  const json = await getJsonWithCredentials(
    `//api.bilibili.com/x/v3/fav/folder/created/list-all?type=2&rid=${aid}&up_mid=${getUID()}`,
  )
  console.debug(json)
  if (json.code !== 0 || !json.data) {
    throw new Error(`获取收藏状态失败: ${json.message}`)
  }

  const list: FavoriteListItem[] = json.data.list ?? []

  const faved = list.filter(x => x.fav_state === 1).map(x => x.title)

  return faved
}

function favedText(faved: string[]) {
  if (getOptions().showAll) {
    return faved.join(', ')
  }
  if (faved.length === 1) {
    return faved[0]
  }
  return `${faved[0]} 等${faved.length - 1}个`
}

const toolbarSelector = '.video-toolbar-container'
const toolbarFavItemSelector = `${toolbarSelector} .video-fav`

async function run() {
  const toolbarVue = await sq(
    () => {
      const toolbarEl = dq(toolbarSelector)
      if (toolbarEl) {
        return getVue2Data(toolbarEl) as VideoToolbarVue
      }
      return undefined
    },
    x => {
      if (!!x && x.videoData && x.videoData.aid) {
        return true
      }
      return false
    },
  )
  if (!toolbarVue) {
    console.warn('未能获取视频工具栏 Vue 实例')
    return
  }

  const favItemEl = dq(toolbarFavItemSelector) as HTMLElement
  if (!favItemEl) {
    return
  }

  const updateFavedInfo = async () => {
    const { aid } = toolbarVue.videoData
    const faved = await fetchFavorited(aid)
    getConsole().info(`更新收藏信息 AV${aid}`, faved)
    if (faved.length > 0) {
      favItemEl.dataset.faved = `(${favedText(faved)})`
    } else {
      delete favItemEl.dataset.faved
    }
  }

  await updateFavedInfo()

  // 关闭收藏夹选择弹窗时更新
  let lastDialog = ''
  toolbarVue.$watch('dialogType', type => {
    if (lastDialog === 'collection' && type === '') {
      setTimeout(() => {
        updateFavedInfo()
      }, 200)
    }
    lastDialog = type
  })

  // 视频切换时更新
  toolbarVue.$watch('videoData', () => {
    updateFavedInfo()
  })
}

export const entry: ComponentEntry = async () => {
  addStyle(style, componentName)
  await playerReady()
  try {
    await run()
  } catch (error) {
    getConsole().error(error)
    Toast.error(String(error), displayName)
  }
}
