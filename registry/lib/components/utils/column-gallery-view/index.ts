import { defineComponentMetadata } from '@/components/define'
import { select } from '@/core/spin-query'
import { mountVueComponent, retrieveImageUrl } from '@/core/utils'
import { columnUrls } from '@/core/utils/urls'
import { addColumnToolbarButton } from '@/components/utils/column'
import { addData } from '@/plugins/data'
import bookIcon from './book-icon.svg'
import { options } from './options'

export const component = defineComponentMetadata({
  name: 'columnGalleryView',
  displayName: '专栏漫画模式',
  tags: [componentsTags.utils],
  options,
  urlInclude: columnUrls,
  entry: async () => {
    const selector = '.opus-module-content .opus-pic-view img, .article-holder figure img'
    if (!(await select(selector))) {
      return
    }
    addData('ui.icons', (icons: Record<string, string>) => {
      icons['column-gallery-book'] = bookIcon
    })
    await addColumnToolbarButton({
      icon: 'column-gallery-book',
      text: '漫画',
      title: '漫画模式',
      action: async () => {
        const images = Array.from(document.querySelectorAll<HTMLImageElement>(selector)).flatMap(
          img => retrieveImageUrl(img)?.url || [],
        )
        const title =
          document
            .querySelector('.opus-module-title__text, .article-detail .article-title')
            ?.textContent?.trim() || document.title
        const { default: Gallery } = await import('./Gallery.vue')
        const reader = mountVueComponent({ ...Gallery, propsData: { images, title } })
        reader.$once('close', () => {
          reader.$destroy()
          reader.$el.remove()
        })
        document.body.append(reader.$el)
      },
    })
  },
})
