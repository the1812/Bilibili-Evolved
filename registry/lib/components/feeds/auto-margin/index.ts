import { addComponentListener, removeComponentListener } from '@/core/settings'
import { defineComponentMetadata, defineOptionsMetadata } from '@/components/define'
import { feedsUrls } from '@/core/utils/urls'
import { select } from '@/core/spin-query'

const name = 'autoMargin'
const ACTIVE_CLASS = 'be-auto-margin-active'

const options = defineOptionsMetadata({
  marginWidth: {
    displayName: '左右边距 (vw)',
    defaultValue: 6,
    slider: {
      min: 1,
      max: 24,
      step: 1,
    },
  },
})

const applyMarginWidth = (val: number) =>
  document.documentElement.style.setProperty('--be-margin', `${val}vw`)

let observer: ResizeObserver | null = null

const entry = async () => {
  removeComponentListener(`${name}.marginWidth`, applyMarginWidth)
  addComponentListener(`${name}.marginWidth`, applyMarginWidth, true)

  const [container, leftAside, rightAside] = (await Promise.all([
    select('.bili-dyn-home--member'),
    select('.bili-dyn-home--member aside.left'),
    select('.bili-dyn-home--member aside.right'),
  ])) as (HTMLElement | null)[]
  if (!container || !leftAside || !rightAside) {
    return
  }

  const updateLayout = () => {
    const rightRect = rightAside.getBoundingClientRect()
    const leftRect = leftAside.getBoundingClientRect()
    const isRightClosed = rightRect.height === 0
    container.classList.toggle(ACTIVE_CLASS, isRightClosed)

    // 动态读取当前视口下 leftAside 的实际宽度（自动适配 1320px 断点或任何自定义样式）
    const leftMargin = parseFloat(window.getComputedStyle(leftAside).marginRight) || 0
    container.style.setProperty('--be-left-width', `${leftRect.width}px`)
    container.style.setProperty('--be-gap', `${leftMargin}px`)
    if (!isRightClosed && rightRect.width > 0) {
      container.style.setProperty('--be-right-width', `${rightRect.width}px`)
    }
  }

  updateLayout()
  observer?.disconnect()
  observer = new ResizeObserver(updateLayout)
  observer.observe(rightAside)
  observer.observe(leftAside) // 窗口跨过 1320px 断点时也能自动更新
}

export const component = defineComponentMetadata({
  name,
  displayName: '自适应动态页内容宽度',
  author: {
    name: 'KingLou4329',
    link: 'https://github.com/KingLou4329',
  },
  options,
  tags: [componentsTags.style, componentsTags.feeds],
  urlInclude: feedsUrls,
  instantStyles: [
    {
      name,
      style: () => import('./auto-margin.scss'),
      important: true,
    },
  ],
  entry,
  reload: entry,
  unload: () => {
    observer?.disconnect()
    observer = null
    removeComponentListener(`${name}.marginWidth`, applyMarginWidth)
    document.documentElement.style.removeProperty('--be-margin')

    const container = document.querySelector('.bili-dyn-home--member') as HTMLElement | null
    if (container) {
      container.classList.remove(ACTIVE_CLASS)
      container.style.removeProperty('--be-left-width')
      container.style.removeProperty('--be-right-width')
      container.style.removeProperty('--be-gap')
    }
  },
})
