import { getComponentSettings } from '@/core/settings'
import { Toast } from '@/core/toast'
import { PluginMinimalData } from '@/plugins/plugin'
import { componentName, displayName } from '.'
import { KeyBindingAction } from '../../utils/keymap/bindings'
import { DownloadVideoAssets } from '../download/types'
import { generateDownloadAssets, viewFromCurrentVideo } from './handler'

export const downloadVideoPlugin: PluginMinimalData['setup'] = ({ addData }) => {
  addData('downloadVideo.assets', async (assets: DownloadVideoAssets[]) => {
    assets.push({
      name: componentName,
      displayName,
      getAssets: async (
        infos,
        instance: {
          enabled: boolean
        },
      ) => {
        const { enabled } = instance
        if (!enabled) {
          return []
        }
        const toast = Toast.info('生成视频快照中...', displayName)
        return generateDownloadAssets(infos, toast)
      },
      component: () => import('./ui/Plugin.vue').then(m => m.default),
    })
  })
}

const keyBindingName = 'viewVideoSnapshot'

export const keymapPlugin: PluginMinimalData['setup'] = ({ addData }) => {
  addData('keymap.actions', (actions: Record<string, KeyBindingAction>) => {
    actions[keyBindingName] = {
      displayName: '查看视频快照',
      run: () => {
        if (getComponentSettings(componentName).enabled) {
          viewFromCurrentVideo()
        }
      },
    }
  })
  addData('keymap.presets', (presetBase: Record<string, string>) => {
    presetBase[keyBindingName] = 'shift p'
  })
}
