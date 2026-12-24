import { ref, type CreateElement } from 'vue'
import { defineComponentMetadata } from '@/components/define'
import { childList, childListSubtree } from '@/core/observer'
import { select } from '@/core/spin-query'
import { mountVueComponent } from '@/core/utils'
import { liveUrls } from '@/core/utils/urls'

const findHeaderAnchor = (header: Element) =>
  dq(header, '.header-left .live-profile') ||
  dq(header, '.header-left .closedown-profile') ||
  dq(header, '.left-ctnr .live-title')

export const component = defineComponentMetadata({
  name: 'showArea',
  displayName: '直播显示标题和分区',
  author: { name: 'WhiteTeal55', link: 'https://github.com/WhiteTeal55' },
  tags: [componentsTags.live],
  urlInclude: liveUrls,
  entry: async () => {
    const roomId = location.href.match(/live\.bilibili\.com\/(?:blanc\/)?(\d+)/)?.[1]
    if (!roomId) {
      console.warn('[showArea] 未检测到房间号')
      return
    }

    const headerContainer = await select(() => {
      const header = dq('.head-info-section')
      return header && findHeaderAnchor(header) && header.parentElement
    })
    if (!headerContainer) {
      console.warn('[showArea] 未找到可插入的锚点元素')
      return
    }

    const { default: ShowArea } = await import('./ShowArea.vue')
    const skinClass = ref('')
    const instance = mountVueComponent({
      render: (h: CreateElement) => h(ShowArea, { props: { roomId }, class: skinClass.value }),
    })

    let activeAnchor: Element | null = null
    let header: Element | null = null
    let headerObserver: MutationObserver | undefined
    const updateAnchor = () => {
      if (
        !header ||
        (activeAnchor && header.contains(activeAnchor) && activeAnchor.nextSibling === instance.$el)
      ) {
        return
      }
      const nextAnchor = findHeaderAnchor(header)
      if (nextAnchor) {
        activeAnchor = nextAnchor
        if (activeAnchor.matches('.live-profile')) {
          skinClass.value = 'live-skin-normal-text'
        } else if (activeAnchor.matches('.closedown-profile')) {
          skinClass.value = 'live-skin-main-text'
        } else {
          skinClass.value = ''
        }
        activeAnchor.after(instance.$el)
      }
    }
    childList(headerContainer, () => {
      const nextHeader = dq(headerContainer, ':scope > .head-info-section')
      if (header === nextHeader) {
        return
      }
      headerObserver?.disconnect()
      header = nextHeader
      if (header) {
        ;[headerObserver] = childListSubtree(header, updateAnchor)
      }
    })
  },
})
