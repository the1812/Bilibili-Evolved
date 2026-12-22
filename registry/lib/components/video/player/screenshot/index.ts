import {
  addControlBarButton,
  removeControlBarButton,
  VideoControlBarItem,
} from '@/components/video/video-control-bar'
import { mountVueComponent } from '@/core/utils'
import { playerUrls } from '@/core/utils/urls'
import { KeyBindingAction } from '../../../utils/keymap/bindings'
import {
  Screenshot,
  ScreenshotDisabledClass,
  takeScreenshot,
} from '../common/screenshot/screenshot'
import { defineComponentMetadata } from '@/components/define'
import ScreenshotContainer from '../common/screenshot/ScreenshotContainer.vue'
import { options } from '../common/screenshot/options'

let screenShotsList: Vue & {
  screenshots: Screenshot[]
}
const exitConfirmHandler = (e: BeforeUnloadEvent) => {
  if (screenShotsList?.screenshots.some(screenshot => !screenshot.saved)) {
    e.preventDefault()
  }
}

const takeScreenshotButton: VideoControlBarItem = {
  name: 'takeScreenshot',
  displayName: '截图',
  icon: 'mdi-camera',
  order: 0,
  action: async (e: MouseEvent) => {
    const { playerAgent } = await import('@/components/video/player-agent')
    const video = await playerAgent.query.video.element()
    if (video instanceof HTMLVideoElement) {
      const screenshot = takeScreenshot(video, e.shiftKey)
      if (!screenShotsList) {
        screenShotsList = mountVueComponent({
          ...ScreenshotContainer,
          propsData: { componentName: 'videoScreenshot' },
        })
        document.body.insertAdjacentElement('beforeend', screenShotsList.$el)
      }
      screenShotsList.screenshots.unshift(screenshot)
    } else {
      const { logError } = await import('@/core/utils/log')
      logError(
        '视频截图失败: 无法定位视频元素, 请尝试右击视频两次后另存为图片, 或将播放策略改为 AV1 或 AVC.',
      )
    }
  },
}

const enable = () => {
  document.body.classList.remove(ScreenshotDisabledClass)
  window.addEventListener('beforeunload', exitConfirmHandler)
  addControlBarButton(takeScreenshotButton)
}

export const component = defineComponentMetadata({
  name: 'videoScreenshot',
  displayName: '启用视频截图',
  tags: [componentsTags.video],
  options,
  entry: enable,
  urlInclude: playerUrls,
  reload: enable,
  unload: async () => {
    document.body.classList.add(ScreenshotDisabledClass)
    window.removeEventListener('beforeunload', exitConfirmHandler)
    await removeControlBarButton(takeScreenshotButton.name)
  },
  plugin: {
    displayName: '视频截图 - 快捷键支持',
    setup: ({ addData }) => {
      addData('keymap.actions', (actions: Record<string, KeyBindingAction>) => {
        actions.takeScreenshot = {
          displayName: '视频截图',
          run: context => {
            const { clickElement } = context
            return clickElement(
              '.be-video-control-bar-extend [data-name="takeScreenshot"]',
              context,
            )
          },
        }
      })
      addData('keymap.presets', (presetBase: Record<string, string>) => {
        presetBase.takeScreenshot = 'ctrl [shift] alt c'
      })
    },
  },
})
