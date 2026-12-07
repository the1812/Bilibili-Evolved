import { defineComponentMetadata } from '@/components/define'
import { playerUrls } from '@/core/utils/urls'
import { startRestartNearEnd, stopRestartNearEnd } from './entry'
import { options } from './options'

export const component = defineComponentMetadata({
  name: 'restartNearEnd',
  displayName: '自动重头播放',
  author: [
    {
      name: 'Qiscard',
      link: 'https://github.com/Qiscard',
    },
  ],
  tags: [componentsTags.video],
  urlInclude: playerUrls,
  options,
  instantStyles: [
    {
      name: 'restart-near-end-toast',
      style: () => import('./toast-ui.scss'),
      important: true,
    },
  ],
  entry: startRestartNearEnd,
  reload: startRestartNearEnd,
  unload: stopRestartNearEnd,
})
