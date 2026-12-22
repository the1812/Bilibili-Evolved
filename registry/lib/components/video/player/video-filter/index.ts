import { defineComponent, reactive } from 'vue'
import { defineComponentMetadata } from '@/components/define'
import { addControlBarButton, removeControlBarButton } from '@/components/video/video-control-bar'
import { videoChange } from '@/core/observer'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { Toast } from '@/core/toast'
import { mountVueComponent } from '@/core/utils'
import { playerUrls } from '@/core/utils/urls'
import { addBpxMenuItem } from './context-menu'
import VideoFilterPanel from './VideoFilterPanel.vue'

enum FilterMode {
  HueCompensation = '色相补偿',
  Invert = '纯反色',
  Grayscale = '灰度',
  Custom = '自定义',
}

const legacyHueMode = '智能暗化'
type StoredMode = FilterMode | typeof legacyHueMode
type StoredFilter = StoredMode | true | { mode: StoredMode; enabled: boolean } | null | undefined

type Options = {
  mode: FilterMode
  brightness: number
  contrast: number
  enabledVideos: Record<string, FilterMode>
}

const componentName = 'videoFilter'
const displayName = '视频滤镜'
const modeNames: Record<FilterMode, string> = {
  [FilterMode.HueCompensation]: 'hue-compensation',
  [FilterMode.Invert]: 'invert',
  [FilterMode.Grayscale]: 'grayscale',
  [FilterMode.Custom]: 'custom',
}
const brightnessProperty = '--be-video-filter-brightness'
const contrastProperty = '--be-video-filter-contrast'
const optionNames = ['brightness', 'contrast', 'enabledVideos']
const getOptions = () => getComponentSettings<Options>(componentName).options
let videoKey: string | undefined
let lastMode: FilterMode | undefined
let videoListener: AbortController | undefined
const panelState = reactive({ selection: false as FilterMode | false, available: false })

const isValidMode = (mode: unknown): mode is FilterMode =>
  typeof mode === 'string' && Object.prototype.hasOwnProperty.call(modeNames, mode)

const normalizeMode = (mode: unknown): FilterMode => {
  if (mode === legacyHueMode) {
    return FilterMode.HueCompensation
  }
  return isValidMode(mode) ? mode : FilterMode.HueCompensation
}

const migrateOptions = () => {
  const options = getOptions()
  const mode = normalizeMode(options.mode)
  if (options.mode !== mode) {
    options.mode = mode
  }

  if (
    !options.enabledVideos ||
    typeof options.enabledVideos !== 'object' ||
    Array.isArray(options.enabledVideos)
  ) {
    options.enabledVideos = {}
    return
  }

  const entries = Object.entries<StoredFilter>(options.enabledVideos)
  if (entries.some(([, saved]) => !isValidMode(saved))) {
    const enabledVideos: Options['enabledVideos'] = {}
    for (const [key, saved] of entries) {
      if (saved === true) {
        enabledVideos[key] = mode
      } else if (typeof saved === 'string') {
        enabledVideos[key] = normalizeMode(saved)
      } else if (saved && typeof saved === 'object' && saved.enabled) {
        enabledVideos[key] = normalizeMode(saved.mode)
      }
    }
    options.enabledVideos = enabledVideos
  }
}

const setVideoFilter = (mode: FilterMode | false) => {
  if (!videoKey) {
    return
  }
  const options = getOptions()
  if (
    !options.enabledVideos ||
    typeof options.enabledVideos !== 'object' ||
    Array.isArray(options.enabledVideos)
  ) {
    options.enabledVideos = {}
  }
  const { enabledVideos } = options
  if (mode) {
    enabledVideos[videoKey] = mode
  } else if (enabledVideos[videoKey]) {
    lastMode = isValidMode(enabledVideos[videoKey]) ? enabledVideos[videoKey] : undefined
    delete enabledVideos[videoKey]
  }
}

const toggleButton = {
  name: componentName,
  displayName: '开启视频滤镜',
  icon: 'mdi-theme-light-dark',
  order: 0,
  action: () => {
    if (!videoKey) {
      return
    }
    const { mode, enabledVideos } = getOptions()
    const currentMode = enabledVideos?.[videoKey]
    const enabled = isValidMode(currentMode)
    setVideoFilter(enabled ? false : lastMode ?? normalizeMode(mode))
    Toast.info(enabled ? '已关闭当前视频的滤镜' : '已开启当前视频的滤镜', displayName, 2000)
  },
}

const clearFilter = () => {
  const root = document.documentElement
  delete root.dataset.beVideoFilter
  root.style.removeProperty(brightnessProperty)
  root.style.removeProperty(contrastProperty)
}

const applyFilter = () => {
  const { brightness, contrast, enabledVideos } = getOptions()
  const rawMode = videoKey ? enabledVideos?.[videoKey] : undefined
  const mode = isValidMode(rawMode) ? rawMode : undefined
  toggleButton.displayName = mode ? `关闭视频滤镜（${mode}）` : '开启视频滤镜'
  panelState.selection = mode ?? false
  panelState.available = Boolean(videoKey)
  if (!mode) {
    clearFilter()
    return
  }
  const modeName = modeNames[mode]
  if (!modeName) {
    clearFilter()
    return
  }
  const root = document.documentElement
  root.dataset.beVideoFilter = modeName
  if (mode === FilterMode.Custom) {
    root.style.setProperty(brightnessProperty, `${brightness}%`)
    root.style.setProperty(contrastProperty, `${contrast}%`)
  } else {
    root.style.removeProperty(brightnessProperty)
    root.style.removeProperty(contrastProperty)
  }
}

const registerMenu = (signal: AbortSignal) => {
  const trigger = document.createElement('li')
  trigger.textContent = displayName
  trigger.tabIndex = 0
  trigger.setAttribute('role', 'menuitem')
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-expanded', 'false')

  const panel = mountVueComponent(
    defineComponent({
      render: create =>
        create(VideoFilterPanel, {
          props: { trigger, modes: Object.values(FilterMode), state: panelState },
          on: { select: setVideoFilter },
        }),
    }),
  )
  trigger.setAttribute('aria-controls', panel.$el.id)
  trigger.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        trigger.click()
      }
    },
    { signal },
  )
  signal.addEventListener('abort', () => panel.$destroy(), { once: true })

  addBpxMenuItem(trigger, signal)
}

const enable = () => {
  if (videoListener) {
    return
  }
  migrateOptions()
  videoListener = new AbortController()
  const { signal } = videoListener
  optionNames.forEach(name => addComponentListener(`${componentName}.${name}`, applyFilter))
  registerMenu(signal)
  videoChange(
    ({ cid }) => {
      if (signal.aborted) {
        return
      }
      const nextVideoKey = cid && !Array.isArray(cid) ? `cid:${cid}` : undefined
      if (videoKey !== nextVideoKey) {
        lastMode = undefined
        videoKey = nextVideoKey
      }
      applyFilter()
    },
    { signal },
  )
  addControlBarButton(toggleButton)
}

export const component = defineComponentMetadata<Options>({
  name: componentName,
  displayName,
  tags: [componentsTags.video],
  author: {
    name: 'LeonYew-Ley',
    link: 'https://github.com/LeonYew-Ley',
  },
  urlInclude: playerUrls,
  instantStyles: [{ name: componentName, style: () => import('./video-filter.scss') }],
  options: {
    mode: {
      displayName: '默认滤镜模式',
      defaultValue: FilterMode.HueCompensation,
      dropdownEnum: FilterMode,
    },
    brightness: {
      displayName: '自定义亮度 (%)',
      defaultValue: 65,
      slider: { min: 10, max: 200, step: 5 },
    },
    contrast: {
      displayName: '自定义对比度 (%)',
      defaultValue: 100,
      slider: { min: 10, max: 200, step: 5 },
    },
    enabledVideos: {
      defaultValue: {},
      hidden: true,
    },
  },
  entry: enable,
  reload: enable,
  unload: () => {
    videoListener?.abort()
    videoListener = undefined
    videoKey = undefined
    lastMode = undefined
    panelState.selection = false
    panelState.available = false
    optionNames.forEach(name => removeComponentListener(`${componentName}.${name}`, applyFilter))
    clearFilter()
    return removeControlBarButton(toggleButton.name)
  },
})
