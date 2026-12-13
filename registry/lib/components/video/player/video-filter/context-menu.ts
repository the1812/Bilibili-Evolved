import { childListSubtree, mutationObserve } from '@/core/observer'

export const addBpxMenuItem = (item: HTMLLIElement, signal: AbortSignal) => {
  let contextArea: Element | undefined
  let menuObserver: MutationObserver | undefined
  const [playerObserver] = childListSubtree(document.body, () => {
    if (contextArea?.isConnected) {
      return
    }
    menuObserver?.disconnect()
    menuObserver = undefined
    contextArea = undefined
    const area =
      document.querySelector(
        '#bilibili-player .bpx-player-context-area, #edu-player .bpx-player-context-area',
      ) ?? document.querySelector('.bpx-player-context-area')
    if (!area) {
      return
    }
    contextArea = area
    const [observer] = mutationObserve(
      [area],
      { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] },
      () => {
        const menu = area.querySelector('.bpx-player-contextmenu.bpx-player-active')
        if (menu?.querySelector(':scope > [data-action="keyboard"]')) {
          if (!menu.contains(item)) {
            const colorItem = menu.querySelector(':scope > [data-action="color"]')
            if (colorItem) {
              colorItem.after(item)
            } else {
              menu.prepend(item)
            }
          }
        } else {
          item.remove()
        }
      },
    )
    menuObserver = observer
  })
  signal.addEventListener(
    'abort',
    () => {
      playerObserver.disconnect()
      menuObserver?.disconnect()
      menuObserver = undefined
      contextArea = undefined
      item.remove()
    },
    { once: true },
  )
}
