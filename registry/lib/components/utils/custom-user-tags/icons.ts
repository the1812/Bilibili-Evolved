import { CustomUserTagItem } from './options'
import { getCustomUserTags } from './storage'

export const tagContainerClass = 'be-custom-user-tags'
export const tagIconClass = 'be-custom-user-tags-icon'
const tagChipClass = 'be-custom-user-tags-chip'
/** 个人空间页头部的用户名元素 (新版空间 .nickname, 旧版空间 .h-name) */
export const spaceNameSelector = '.upinfo-detail__top .nickname, .h .h-name'

export const spaceMidPattern = /^\/(\d+)/

type TagIconMode = 'space' | 'blacklist'

interface TagIconUser {
  mid: string
  uname: string
}

/** 个人空间页同一时间只展示一个用户, 打开弹窗时从当前 URL 和页面重新获取, 避免切换空间后数据过期 */
const resolveSpaceUser = (): TagIconUser => ({
  mid: spaceMidPattern.exec(location.pathname)?.[1] ?? '',
  uname: document.querySelector(spaceNameSelector)?.textContent.trim() ?? '',
})

const openTagDialog = async ({ mid, uname }: TagIconUser) => {
  if (mid === '') {
    return
  }
  const { showDialog } = await import('@/core/dialog')
  showDialog({
    title: '自定义用户标签',
    content: () => import('./CustomUserTagDialog.vue'),
    contentProps: {
      mid,
      uname,
    },
  })
}

const createTagContainer = (mode: TagIconMode) => {
  const container = document.createElement('span')
  container.className = tagContainerClass
  container.dataset.mode = mode
  container.style.cursor = 'pointer'
  const icon = document.createElement('span')
  icon.className = 'be-icon mdi mdi-tag'
  icon.style.setProperty('--size', '16px')
  icon.setAttribute('aria-hidden', 'true')
  container.appendChild(icon)
  // 点击图标或任意标签都打开编辑弹窗
  container.addEventListener('click', event => {
    event.preventDefault()
    event.stopPropagation()
    const user =
      container.dataset.mode === 'space'
        ? resolveSpaceUser()
        : { mid: container.dataset.mid ?? '', uname: container.dataset.uname ?? '' }
    openTagDialog(user)
  })
  return container
}

const createTagChip = (tag: CustomUserTagItem) => {
  const chip = document.createElement('span')
  chip.className = tagChipClass
  chip.textContent = tag.text
  chip.title = tag.text
  chip.style.backgroundColor = tag.bgColor
  chip.style.color = tag.fgColor
  return chip
}

const updateTagContainer = (container: HTMLElement, mid: string) => {
  const tags = getCustomUserTags(mid)
  const icon = container.firstElementChild as HTMLElement
  const title = tags.length === 0 ? '添加自定义用户标签' : tags.map(tag => tag.text).join(', ')
  if (icon.title !== title) {
    icon.title = title
  }
  icon.classList.toggle('has-tags', tags.length > 0)
  const signature = JSON.stringify(tags)
  if (container.dataset.tags !== signature) {
    container.dataset.tags = signature
    container.querySelectorAll(`.${tagChipClass}`).forEach(it => it.remove())
    tags.forEach(tag => container.appendChild(createTagChip(tag)))
  }
}

/** 在用户名元素右侧附加标签图标与标签, 已存在时仅刷新数据与状态 */
export const attachTagIcon = (
  nameElement: HTMLElement,
  mid: string,
  uname: string,
  mode: TagIconMode,
) => {
  let container = nameElement.nextElementSibling as HTMLElement | null
  if (!container || !container.classList.contains(tagContainerClass)) {
    container = createTagContainer(mode)
    nameElement.after(container)
  }
  container.dataset.mid = mid
  container.dataset.uname = uname
  updateTagContainer(container, mid)
}

/** 保存标签后刷新页面上所有图标与标签的状态 */
export const refreshTagIcons = () => {
  document.querySelectorAll<HTMLElement>(`.${tagContainerClass}`).forEach(container => {
    const mid =
      container.dataset.mode === 'space' ? resolveSpaceUser().mid : container.dataset.mid ?? ''
    if (mid !== '') {
      updateTagContainer(container, mid)
    }
  })
}
