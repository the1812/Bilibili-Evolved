<template>
  <div
    v-show="panelVisible"
    ref="panel"
    class="sort-comments-panel"
    :class="{ minimized, dragging: isDragging, initializing: !initialized }"
    :style="{
      right: displayedRight + 'px',
      bottom: displayedBottom + 'px',
      transform: 'scale(' + (minimized ? 1 : panelScale) + ')',
      transformOrigin: 'right bottom',
    }"
    @keydown.enter.stop
  >
    <button
      v-if="minimized"
      ref="restoreButton"
      type="button"
      class="panel-restore"
      title="展开评论排序"
      aria-label="展开评论排序"
      aria-expanded="false"
      @click="toggleMinimized"
    >
      <VIcon icon="mdi-sort" :size="24" aria-hidden="true" />
    </button>
    <template v-else>
      <div class="panel-header" @mousedown="startDrag">
        <span class="panel-title">评论排序</span>
        <button
          ref="minimizeButton"
          type="button"
          class="panel-minimize"
          title="最小化评论排序"
          aria-label="最小化评论排序"
          aria-expanded="true"
          @mousedown.stop
          @click="toggleMinimized"
        >
          <VIcon icon="mdi-minus" :size="18" aria-hidden="true" />
        </button>
      </div>
      <div class="panel-modes">
        <button
          v-for="group in modeGroups"
          :key="group.label"
          class="panel-btn"
          :class="{ active: isGroupActive(group) }"
          @click="handleModeClick(group)"
        >
          {{ getModeLabel(group) }}
        </button>
      </div>
      <div class="panel-toggle" @click="emit('auto-toggle', !autoSort)">
        <span class="dot" :class="{ manual: !autoSort }" />
        <span>{{ autoSort ? '自动排序' : '点击排序' }}</span>
      </div>
      <div class="resize-handle" @mousedown="startResize" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { VIcon } from '@/ui'
import { CommentSortMode } from './options'

interface ModeGroup {
  label: string
  modes: CommentSortMode[]
}

const modeGroups: ModeGroup[] = [
  { label: '默认', modes: [CommentSortMode.Default] },
  { label: '👍 点赞', modes: [CommentSortMode.LikesDescending, CommentSortMode.LikesAscending] },
  { label: '🕐 时间', modes: [CommentSortMode.TimeDescending, CommentSortMode.TimeAscending] },
  { label: '⭐ 等级', modes: [CommentSortMode.LevelDescending, CommentSortMode.LevelAscending] },
]

const STORAGE_KEY = 'sort-comments-panel'

const emit = defineEmits(['mode-change', 'auto-toggle'])
const currentMode = ref<CommentSortMode>(CommentSortMode.Default)
const autoSort = ref(true)
const panelVisible = ref(true)
const minimized = ref(false)
const initialized = ref(false)
const posRight = ref(20)
const posBottom = ref(120)
const panelScale = ref(1)
const isDragging = ref(false)
const panelWidth = ref(0)
const panelHeight = ref(0)
const viewportWidth = ref(window.innerWidth)
const viewportHeight = ref(window.innerHeight)
const panel = ref<HTMLElement | null>(null)
const restoreButton = ref<HTMLButtonElement | null>(null)
const minimizeButton = ref<HTMLButtonElement | null>(null)

defineExpose({ currentMode, autoSort, panelVisible })

const iconSize = 40
const getDisplayedPosition = (position: number, panelSize: number, viewportSize: number) => {
  if (!minimized.value) {
    return position
  }
  const opposite = viewportSize - position - panelSize
  const iconPosition = opposite < position ? position + panelSize - iconSize : position
  return Math.max(0, Math.min(viewportSize - iconSize, iconPosition))
}
const displayedRight = computed(() =>
  getDisplayedPosition(posRight.value, panelWidth.value, viewportWidth.value),
)
const displayedBottom = computed(() =>
  getDisplayedPosition(posBottom.value, panelHeight.value, viewportHeight.value),
)

let initiallyMinimized = false
const loadPanelState = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    if (!saved || typeof saved !== 'object') {
      return
    }
    if (Number.isFinite(saved.right)) {
      posRight.value = saved.right
    }
    if (Number.isFinite(saved.bottom)) {
      posBottom.value = saved.bottom
    }
    if (Number.isFinite(saved.scale)) {
      panelScale.value = Math.max(0.5, Math.min(2, saved.scale))
    }
    if (typeof saved.minimized === 'boolean') {
      initiallyMinimized = saved.minimized
    }
  } catch (error) {
    console.error('[评论区评论排序] 读取面板状态失败', error)
  }
}

const savePanelState = () => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        right: posRight.value,
        bottom: posBottom.value,
        scale: panelScale.value,
        minimized: minimized.value,
      }),
    )
  } catch (error) {
    console.error('[评论区评论排序] 保存面板状态失败', error)
  }
}

const clampPosition = () => {
  if (!panelVisible.value || !panel.value || minimized.value) {
    return
  }
  const { width, height } = panel.value.getBoundingClientRect()
  panelWidth.value = width
  panelHeight.value = height
  // Keep the header controls reachable even when the scaled panel exceeds the viewport.
  posRight.value = Math.max(0, Math.min(window.innerWidth - width, posRight.value))
  posBottom.value = Math.min(Math.max(0, posBottom.value), window.innerHeight - height)
}

const toggleMinimized = () => {
  if (!minimized.value && panel.value) {
    const { width, height } = panel.value.getBoundingClientRect()
    panelWidth.value = width
    panelHeight.value = height
  }
  minimized.value = !minimized.value
  nextTick(() => {
    if (!minimized.value) {
      clampPosition()
    }
    savePanelState()
    if (panelVisible.value) {
      const button = minimized.value ? restoreButton.value : minimizeButton.value
      button?.focus({ preventScroll: true })
    }
  })
}

let stopInteraction: (() => void) | undefined

const trackMouse = (onMove: (event: MouseEvent) => void, onEnd: () => void) => {
  const onMouseUp = () => {
    stopInteraction?.()
    onEnd()
  }
  stopInteraction = () => {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onMouseUp)
    stopInteraction = undefined
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onMouseUp)
}

const startDrag = (e: MouseEvent) => {
  stopInteraction?.()
  e.preventDefault()
  const startX = e.clientX
  const startY = e.clientY
  const startRight = posRight.value
  const startBottom = posBottom.value
  isDragging.value = true

  trackMouse(
    ev => {
      posRight.value = Math.max(
        0,
        Math.min(window.innerWidth - 50, startRight + startX - ev.clientX),
      )
      posBottom.value = Math.max(
        0,
        Math.min(window.innerHeight - 50, startBottom + startY - ev.clientY),
      )
    },
    () => {
      isDragging.value = false
      savePanelState()
    },
  )
}

const startResize = (e: MouseEvent) => {
  stopInteraction?.()
  isDragging.value = false
  e.stopPropagation()
  e.preventDefault()
  const startY = e.clientY
  const startScale = panelScale.value

  trackMouse(
    ev => {
      panelScale.value = Math.max(0.5, Math.min(2, startScale + (startY - ev.clientY) * 0.005))
    },
    () => {
      nextTick(() => {
        clampPosition()
        savePanelState()
      })
    },
  )
}

const getModeLabel = (group: ModeGroup): string => {
  if (group.modes.length === 1) {
    return group.label
  }
  const isAsc = currentMode.value === group.modes[1]
  return `${group.label} ${isAsc ? '▲' : '▼'}`
}

const isGroupActive = (group: ModeGroup) => group.modes.includes(currentMode.value)

const handleModeClick = (group: ModeGroup) => {
  if (isGroupActive(group)) {
    const currentIndex = group.modes.indexOf(currentMode.value)
    emit('mode-change', group.modes[(currentIndex + 1) % group.modes.length])
  } else {
    emit('mode-change', group.modes[0])
  }
}

const updateVisiblePanel = () => {
  if (!panelVisible.value) {
    return
  }
  nextTick(() => {
    if (!panelVisible.value) {
      return
    }
    clampPosition()
    if (!initialized.value) {
      minimized.value = initiallyMinimized
      initialized.value = true
    }
  })
}

const onWindowResize = () => {
  viewportWidth.value = window.innerWidth
  viewportHeight.value = window.innerHeight
  clampPosition()
}

watch(panelVisible, updateVisiblePanel)

onMounted(() => {
  loadPanelState()
  updateVisiblePanel()
  window.addEventListener('resize', onWindowResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onWindowResize)
  stopInteraction?.()
})
</script>

<style lang="scss" scoped>
.sort-comments-panel {
  position: fixed;
  z-index: 99999;
  --panel-btn-bg: rgba(0, 0, 0, 0.06);
  --panel-btn-bg-hover: rgba(0, 0, 0, 0.12);
  --panel-resize-color: rgba(0, 0, 0, 0.25);
  background: rgba(255, 255, 255, 0.9);
  color: #18191c;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
  border-radius: 12px;
  padding: 8px 10px;
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 140px;
  transition: opacity 0.2s;
  user-select: none;

  body.dark & {
    --panel-btn-bg: var(--be-color-button-bg, rgba(255, 255, 255, 0.1));
    --panel-btn-bg-hover: var(--be-color-button-bg-hover, rgba(255, 255, 255, 0.25));
    --panel-resize-color: rgba(255, 255, 255, 0.3);
    background: var(--be-color-popup-bg, rgba(0, 0, 0, 0.9));
    color: var(--be-color-text-title, #fff);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  }
}
.sort-comments-panel.dragging {
  transition: none;
}
.sort-comments-panel.initializing {
  visibility: hidden;
}
.sort-comments-panel.minimized {
  min-width: 0;
  padding: 0;
  gap: 0;
  border-radius: 50%;
}
.panel-header {
  display: flex;
  align-items: center;
  font-weight: 600;
  font-size: 12px;
  text-align: center;
  letter-spacing: 1px;
  cursor: move;
  padding: 2px 0;
}
.panel-title {
  flex: 1;
}
.panel-minimize,
.panel-restore {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: none;
  color: inherit;
  background: transparent;
  cursor: pointer;
  &:hover {
    background: var(--panel-btn-bg-hover);
  }
  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }
}
.panel-minimize {
  padding: 4px;
  border-radius: 4px;
}
.panel-restore {
  box-sizing: border-box;
  width: 40px;
  height: 40px;
  padding: 8px;
  border-radius: 50%;
}
.panel-modes {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.panel-btn {
  background: var(--panel-btn-bg);
  border: none;
  border-radius: 6px;
  color: inherit;
  padding: 6px 8px;
  cursor: pointer;
  font-size: 12px;
  transition: background 0.15s;
  text-align: center;
  width: 100%;
}
.panel-btn:hover {
  background: var(--panel-btn-bg-hover);
}
.panel-btn.active {
  background: rgba(0, 161, 214, 0.5);
}
.panel-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 11px;
  opacity: 0.8;
  cursor: pointer;
  padding: 3px 0;
}
.panel-toggle:hover {
  opacity: 1;
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #4caf50;
  transition: background 0.2s;
}
.dot.manual {
  background: #ff9800;
}
.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
  background: linear-gradient(135deg, transparent 50%, var(--panel-resize-color) 50%);
  border-radius: 0 0 12px 0;
}
</style>
