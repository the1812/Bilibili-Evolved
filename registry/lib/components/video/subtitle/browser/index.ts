import { defineComponentMetadata } from '@/components/define'
import { videoChange } from '@/core/observer'
import { select } from '@/core/spin-query'
import { mountVueComponent } from '@/core/utils'
import type { VideoSource } from './api'

const name = 'subtitleBrowser'
let options = { autoExpand: false }
let dispose: (() => void) | undefined

async function enable() {
  if (dispose) {
    return
  }
  const lifetime = new AbortController()
  let vm: (Vue & { changeVideo: (ids: VideoSource, autoExpand: boolean) => void }) | undefined
  dispose = () => {
    lifetime.abort()
    vm?.$destroy()
    vm?.$el.remove()
    dispose = undefined
  }
  const browser = await import('./SubtitleBrowser.vue')
  if (lifetime.signal.aborted) {
    return
  }
  vm = mountVueComponent(browser)
  const { signal } = lifetime
  let generation = 0
  await videoChange(
    async ids => {
      const current = ++generation
      const anchor = await select('#danmukuBox:has(.bpx-player-filter)')
      if (!anchor || signal.aborted || generation !== current) {
        return
      }
      anchor.after(vm.$el)
      vm.changeVideo(ids, options.autoExpand)
    },
    { signal },
  )
}

export const component = defineComponentMetadata({
  name,
  displayName: '字幕列表',
  author: { name: '863056768', link: 'https://github.com/863056768' },
  tags: [componentsTags.video],
  urlInclude: ['//www.bilibili.com/video/'],
  options: {
    autoExpand: { displayName: '自动展开字幕列表', defaultValue: false },
  },
  entry: ({ settings }) => {
    options = settings.options
    return enable()
  },
  reload: enable,
  unload: () => dispose?.(),
})
