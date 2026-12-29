import { defineComponentMetadata } from '@/components/define'
import { mutationObserve, urlChange, videoChange } from '@/core/observer'
import { select } from '@/core/spin-query'
import { mountVueComponent } from '@/core/utils'
import { cheeseUrls, matchCurrentPage, playerUrls } from '@/core/utils/urls'
import type { VideoSource } from './api'

const name = 'subtitleBrowser'
const sidebarQuery = { queryInterval: 250, maxRetry: 60 }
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
  if (matchCurrentPage(cheeseUrls)) {
    const [anchor, catalogue] = await Promise.all([
      select('.edu-play-right #playerDanmaku', sidebarQuery),
      select('.edu-play-right .season-catalogue', sidebarQuery),
    ])
    if (!anchor || !catalogue || signal.aborted) {
      return
    }
    let previous = ''
    const updateCourse = () => {
      const course = location.pathname.match(/\/(ss\d+|ep\d+)\/?$/)?.[1]
      const title = catalogue.querySelector('.season-title-ellipsis-active')?.textContent.trim()
      if (!course || !title || previous === `${course}:${title}`) {
        return
      }
      previous = `${course}:${title}`
      anchor.after(vm.$el)
      vm.changeVideo({ course, title }, options.autoExpand)
    }
    const [observer] = mutationObserve(
      [catalogue],
      { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] },
      updateCourse,
    )
    urlChange(updateCourse, { signal })
    signal.addEventListener('abort', () => observer.disconnect())
    return
  }
  let generation = 0
  await videoChange(
    async ids => {
      const current = ++generation
      const anchor = await select('#danmukuBox:has(.bpx-player-filter)', sidebarQuery)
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
  displayName: '字幕浏览器',
  author: { name: '863056768', link: 'https://github.com/863056768' },
  tags: [componentsTags.video],
  urlInclude: playerUrls,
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
