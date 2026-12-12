import { videoChange } from '@/core/observer'
import { matchUrlPattern, mountVueComponent } from '@/core/utils'
import { playerUrls } from '@/core/utils/urls'

export interface VideoControlBarItem {
  name: string
  displayName: string
  icon: string
  order: number
  action: (event: MouseEvent) => void | Promise<void>
}
const controlBarClass = '.be-video-control-bar-extend'
type ControlBarComponent = { items: VideoControlBarItem[] }
let controlBarInstance: Promise<ControlBarComponent | null> | null = null

const initControlBar = lodash.once(() => {
  if (!playerUrls.some(url => matchUrlPattern(url))) {
    return Promise.resolve(null)
  }
  return new Promise<ControlBarComponent>(resolve => {
    videoChange(async () => {
      const { playerAgent } = await import('@/components/video/player-agent')
      const time = await playerAgent.query.control.buttons.time()
      const VideoControlBar = await import('./VideoControlBar.vue').then(m => m.default)
      if (time === null || time.parentElement?.querySelector(controlBarClass) !== null) {
        return
      }
      const instance = mountVueComponent<ControlBarComponent>(VideoControlBar)
      time.insertAdjacentElement('afterend', instance.$el)
      resolve(instance)
    })
  })
})
/** 向视频控制栏添加按钮 */
export const addControlBarButton = async (button: VideoControlBarItem) => {
  if (!controlBarInstance) {
    controlBarInstance = initControlBar()
  }
  const created = await controlBarInstance
  if (!created || created.items.some(item => item.name === button.name)) {
    return
  }
  created.items.push(button)
}
/** 从视频控制栏移除按钮 */
export const removeControlBarButton = async (name: string) => {
  if (!controlBarInstance) {
    return
  }
  const created = await controlBarInstance
  if (!created) {
    return
  }
  const index = created.items.findIndex(item => item.name === name)
  if (index !== -1) {
    created.items.splice(index, 1)
  }
}
