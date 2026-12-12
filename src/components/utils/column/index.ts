import { select } from '@/core/spin-query'
import { mountVueComponent } from '@/core/utils'

export interface ColumnToolbarButtonConfig {
  icon: string
  text: string
  title?: string
  action: (event: MouseEvent) => void | Promise<void>
}

/** 向专栏侧栏添加按钮，返回移除该按钮的函数。 */
export const addColumnToolbarButton = async (config: ColumnToolbarButtonConfig) => {
  const [nativeToolbar, { default: ToolbarButton }] = await Promise.all([
    select('.right-sidebar-wrap .side-toolbar__box, .article-detail .article-action'),
    import('./ToolbarButton.vue'),
  ])
  if (!nativeToolbar) {
    return lodash.noop
  }
  let toolbar = nativeToolbar.parentElement.querySelector(':scope > .be-column-tools')
  if (!toolbar) {
    toolbar = document.createElement('div')
    toolbar.className = 'be-column-tools side-toolbar__box'
    nativeToolbar.after(toolbar)
  }
  const instance = mountVueComponent({ ...ToolbarButton, propsData: { button: config } })
  toolbar.append(instance.$el)
  return () => {
    instance.$destroy()
    instance.$el.remove()
    if (!toolbar.childElementCount) {
      toolbar.remove()
    }
  }
}
