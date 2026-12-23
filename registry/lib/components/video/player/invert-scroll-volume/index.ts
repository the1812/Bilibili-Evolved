import {
  OptionsOfMetadata,
  defineComponentMetadata,
  defineOptionsMetadata,
} from '@/components/define'
import { playerAgent } from '@/components/video/player-agent'
import { getComponentSettings, isComponentEnabled } from '@/core/settings'
import { preventEvent } from '@/core/utils'
import { allVideoUrls } from '@/core/utils/urls'
import { showPlayerTip } from '../common/player-tip/player-tip'
import { shouldInterceptScrollVolume } from '../disable-scroll-volume'

let cancel: () => void

const MaxDeltaFactor = 30
const options = defineOptionsMetadata({
  deltaFactor: {
    defaultValue: 15,
    slider: {
      min: 1,
      max: MaxDeltaFactor,
      step: 1,
    },
    displayName: '灵敏度',
  },
})
const setup = () => {
  cancel?.()
  const settings = getComponentSettings<OptionsOfMetadata<typeof options>>('invertScrollVolume')
  const shouldInvert = (e: Event) =>
    shouldInterceptScrollVolume(e) && !isComponentEnabled('disableScrollVolume')

  const handleWheel = (e: WheelEvent) => {
    if (e.deltaY === 0 || !shouldInvert(e)) {
      return
    }
    const volume = playerAgent.changeVolume(
      e.deltaY / ((MaxDeltaFactor - settings.options.deltaFactor + 1) / 2),
    )
    if (lodash.isNil(volume)) {
      return
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    if (volume === 0) {
      showPlayerTip('静音', 'mdi-volume-off')
    } else {
      showPlayerTip(`${volume}%`, 'mdi-volume-high')
    }
  }
  unsafeWindow.addEventListener('wheel', handleWheel, { capture: true, passive: false })
  const cancelFirefox = preventEvent(
    unsafeWindow,
    'DOMMouseScroll',
    e => shouldInvert(e) && Boolean(playerAgent.nativeApi),
  )
  cancel = () => {
    unsafeWindow.removeEventListener('wheel', handleWheel, { capture: true })
    cancelFirefox()
  }
}
export const component = defineComponentMetadata({
  name: 'invertScrollVolume',
  displayName: '反转滚轮调音量',
  tags: [componentsTags.video],
  options,
  entry: setup,
  reload: setup,
  unload: () => cancel?.(),
  urlInclude: allVideoUrls,
})
