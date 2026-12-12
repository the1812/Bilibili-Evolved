import { formatDuration } from '@/core/utils/formatters'
import { ToastPosition } from './options'

const positionClass: Record<ToastPosition, string> = {
  [ToastPosition.RightTop]: 'be-rne-pos-right-top',
  [ToastPosition.LeftTop]: 'be-rne-pos-left-top',
  [ToastPosition.RightBottom]: 'be-rne-pos-right-bottom',
  [ToastPosition.LeftBottom]: 'be-rne-pos-left-bottom',
  [ToastPosition.Center]: 'be-rne-pos-center',
}

const createCountdown = () => {
  const ns = 'http://www.w3.org/2000/svg'
  const ring = document.createElementNS(ns, 'svg')
  ring.setAttribute('viewBox', '0 0 36 36')
  ring.setAttribute('aria-hidden', 'true')
  ring.classList.add('be-rne-ring')
  for (const className of ['be-rne-ring-track', 'be-rne-ring-bar']) {
    const circle = document.createElementNS(ns, 'circle')
    circle.setAttribute('cx', '18')
    circle.setAttribute('cy', '18')
    circle.setAttribute('r', '15.5')
    circle.setAttribute('pathLength', '100')
    circle.classList.add(className)
    ring.append(circle)
  }
  return ring
}

/**
 * 项目 Toast 支持计时关闭和在消息中放置按钮, 但挂载在页面上.
 * 续播卡片单独挂载以便在播放器内定位; 开关反馈仍使用项目 Toast.
 */
export const showRestartToast = (
  player: HTMLElement,
  config: {
    ending: boolean
    time: number
    restarted: boolean
    durationSeconds: number
    position: ToastPosition
    onPrimary: () => void
    onNext?: () => void
  },
) => {
  const { ending, time, restarted, durationSeconds, position, onPrimary, onNext } = config
  const container = document.createElement('div')
  container.className = `be-rne-overlay ${positionClass[position]}`
  container.style.setProperty('--be-rne-duration', `${durationSeconds}s`)

  const header = document.createElement('div')
  header.className = 'be-rne-header'
  header.setAttribute('role', 'status')
  const title = document.createElement('span')
  title.textContent = ending ? '续播点在片尾' : '续播点接近片尾'
  if (restarted) {
    title.textContent = '已跳到开头'
  }
  header.append(createCountdown(), title)

  const interaction = { hover: false, focus: false }
  let remainingMs = durationSeconds * 1000
  let deadline: number
  let timer: number | undefined
  let closed = false
  const close = () => {
    if (closed) {
      return
    }
    closed = true
    window.clearTimeout(timer)
    container.remove()
  }
  const updateCountdown = (reason: keyof typeof interaction, inside: boolean) => {
    if (closed) {
      return
    }
    interaction[reason] = inside
    const paused = interaction.hover || interaction.focus
    container.classList.toggle('be-rne-paused', paused)
    if (paused && timer !== undefined) {
      window.clearTimeout(timer)
      timer = undefined
      remainingMs = Math.max(0, deadline - performance.now())
    } else if (!paused && timer === undefined) {
      deadline = performance.now() + remainingMs
      timer = window.setTimeout(close, remainingMs)
    }
  }
  container.addEventListener('mouseenter', () => updateCountdown('hover', true))
  container.addEventListener('mouseleave', () => updateCountdown('hover', false))
  container.addEventListener('focusin', () => updateCountdown('focus', true))
  container.addEventListener('focusout', ({ relatedTarget }) => {
    updateCountdown('focus', relatedTarget instanceof Node && container.contains(relatedTarget))
  })

  const actions = document.createElement('div')
  actions.className = 'be-rne-actions'
  const addButton = (label: string, action?: () => void) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'be-rne-action'
    button.textContent = label
    button.addEventListener('click', event => {
      event.stopPropagation()
      if (!closed && container.isConnected) {
        close()
        action?.()
      }
    })
    actions.append(button)
  }
  if (!restarted || !onNext) {
    addButton(restarted ? `回到 ${formatDuration(Math.floor(time))}` : '从头播放', onPrimary)
  }
  if (onNext) {
    addButton('下一集', onNext)
  }
  addButton('关闭')
  container.append(header, actions)
  player.append(container)
  updateCountdown('hover', container.matches(':hover'))
  return close
}
