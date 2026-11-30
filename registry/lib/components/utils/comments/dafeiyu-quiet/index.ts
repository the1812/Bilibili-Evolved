import { defineComponentMetadata } from '@/components/define'
import type { ComponentEntryContext } from '@/components/types'
import { allVideoUrls } from '@/core/utils/urls'
import { createAvatarAnalyzer } from './avatar'
import { createDetector } from './detector'
import { createEngine } from './engine'
import type { CommentEngine } from './engine'
import { dafeiyuQuietOptions } from './options'
import type { DafeiyuQuietOptions } from './options'
import { createStore } from './store'

const name = 'dafeiyuQuiet'

let engine: CommentEngine | undefined

const entry = ({ settings: { options } }: ComponentEntryContext<DafeiyuQuietOptions>) => {
  if (engine === undefined) {
    engine = createEngine({
      componentName: name,
      options,
      detector: createDetector(),
      avatar: createAvatarAnalyzer({ debug: () => options.debug }),
      store: createStore({ debug: () => options.debug }),
    })
    engine.attach()
  }
  engine.start()
}

export const component = defineComponentMetadata<DafeiyuQuietOptions>({
  name,
  displayName: '大肥鱼极简屏蔽',
  author: {
    name: 'SherUnlocked-4869',
    link: 'https://github.com/SherUnlocked-4869',
  },
  tags: [componentsTags.utils],
  options: dafeiyuQuietOptions,
  entry,
  reload: () => engine?.start(),
  unload: () => engine?.stop(),
  instantStyles: [
    {
      name: `${name}-note`,
      style: () => import('./dafeiyu-quiet.scss'),
    },
    {
      name: `${name}-shadow`,
      style: () => import('./dafeiyu-quiet-shadow.scss'),
      shadowDom: true,
    },
  ],
  urlInclude: [
    ...allVideoUrls,
    /^https:\/\/www\.bilibili\.com\/opus\//,
    /^https:\/\/t\.bilibili\.com\//,
  ],
})
