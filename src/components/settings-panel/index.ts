import { mountVueComponent } from '@/core/utils'
import { LoadingMode } from '@/core/loading-mode'
import { TextColor } from '@/core/text-color'
import { CdnTypes } from '@/core/cdn-types'
import { addComponentListener } from '@/core/settings'
import { DownloadPackageEmitMode } from '@/core/download-mode'
import { ComponentEntry, componentsTags } from '../types'
import { defineComponentMetadata, defineOptionsMetadata, OptionsOfMetadata } from '../define'
import { provideActions } from './external-actions'
import { SettingsPanelDockSide } from './dock'
import { invalidateComponentData } from './component-data'

export const WidgetsPlugin = 'widgets'

const options = defineOptionsMetadata({
  themeColor: {
    defaultValue: '#00AEEC',
    displayName: '主题颜色',
    color: true,
  },
  overridePageThemeColor: {
    defaultValue: true,
    displayName: '覆盖原生主题色',
    description: '将主题色覆盖到 b 站的颜色表, 可以让页面中更多元素匹配此处设置的主题色',
  },
  scriptLoadingMode: {
    defaultValue: LoadingMode.Delay,
    displayName: '功能加载模式',
    dropdownEnum: LoadingMode,
    description: '选择功能加载的时机, “延后” 会优先让 b 站的功能加载完, “同时” 会混在一起同时加载',
  },
  styleLoadingMode: {
    defaultValue: LoadingMode.Race,
    displayName: '样式加载模式',
    dropdownEnum: LoadingMode,
  },
  textColor: {
    defaultValue: TextColor.Auto,
    displayName: '文本颜色',
    dropdownEnum: TextColor,
    description:
      '设为自动时, 背景色为主题色的元素, 会根据背景色的亮度自动决定使用黑色还是白色的文字',
  },
  cdnRoot: {
    defaultValue: CdnTypes.AltCdn,
    displayName: '更新源',
    dropdownEnum: CdnTypes,
  },
  dockSide: {
    defaultValue: SettingsPanelDockSide.Left,
    displayName: '设置面板停靠',
    dropdownEnum: SettingsPanelDockSide,
  },
  filenameFormat: {
    defaultValue: '[title][ - ep]',
    displayName: '文件命名格式',
    multiline: true,
    description: '自定义下载单个文件的命名格式, 可用变量详见底部的说明',
  },
  batchFilenameFormat: {
    defaultValue: '[n - ][ep]',
    displayName: '批量命名格式',
    multiline: true,
    description: '自定义下载多个文件的命名格式, 可用变量详见底部的说明',
  },
  exportSettingsFormat: {
    defaultValue: '[n][_v] [y]-[M]-[d] [h]-[m]-[s]',
    displayName: '导出设置命名格式',
    multiline: true,
    description: '自定义导出设置时的命名格式, 可用变量详见底部的说明',
  },
  downloadPackageEmitMode: {
    defaultValue: DownloadPackageEmitMode.Packed,
    displayName: '文件下载模式',
    dropdownEnum: DownloadPackageEmitMode,
    description: '决定多个文件下载时是打包为单个 zip 文件还是触发多个下载请求.',
  },
  devMode: {
    defaultValue: false,
    displayName: '开发者模式',
    description: '在控制台输出更多详细信息, 并始终更新本地安装的功能',
  },
})

export type Options = OptionsOfMetadata<typeof options>

const entry: ComponentEntry<Options> = async ({ metadata }) => {
  const { isIframe } = await import('@/core/utils')
  if (isIframe()) {
    return
  }
  addComponentListener(
    `${metadata.name}.dockSide`,
    (value: SettingsPanelDockSide) => {
      document.body.classList.toggle(
        'settings-panel-dock-right',
        value === SettingsPanelDockSide.Right,
      )
    },
    true,
  )
  requestIdleCallback(async () => {
    const Container = await import('./SettingsContainer.vue')
    const instance = mountVueComponent(Container)
    document.body.insertAdjacentElement('beforeend', instance.$el)
  })
}

export const component = defineComponentMetadata({
  name: 'settingsPanel',
  displayName: '通用设置',
  configurable: false,
  entry,
  options,
  tags: [componentsTags.general],
  plugin: {
    displayName: '设置面板 - 功能扩展',
    setup: ({ addHook }) => {
      provideActions()
      addHook('userComponents.add', { after: invalidateComponentData })
      addHook('userComponents.remove', { after: invalidateComponentData })
      addHook('userPlugins.add', { after: invalidateComponentData })
      addHook('userPlugins.remove', { after: invalidateComponentData })
    },
  },
})
