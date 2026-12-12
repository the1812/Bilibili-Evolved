<template>
  <div
    id="be-video-filter-presets"
    ref="panel"
    class="be-video-filter-menu-presets"
    role="dialog"
    aria-labelledby="be-video-filter-title"
    @click.stop
    @contextmenu.stop
    @dblclick.stop
    @keydown.stop
  >
    <div class="be-video-filter-header">
      <strong id="be-video-filter-title">视频滤镜</strong>
      <button type="button" class="be-video-filter-dismiss" aria-label="关闭面板" @click="dismiss">
        <VIcon icon="mdi-close" :size="18" />
      </button>
    </div>
    <div class="be-video-filter-choices">
      <button
        v-for="choice in choices"
        :key="String(choice)"
        type="button"
        :aria-pressed="state.selection === choice ? 'true' : 'false'"
        :disabled="!state.available"
        @click="emit('select', choice)"
      >
        {{ choice || '关闭滤镜' }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { playerAgent } from '@/components/video/player-agent'
import { childListSubtree } from '@/core/observer'
import { VIcon } from '@/ui'

const props = defineProps<{
  trigger: HTMLElement
  modes: string[]
  state: { selection: string | false; available: boolean }
}>()
const emit = defineEmits<{ (event: 'select', choice: string | false): void }>()
const choices = [false as const, ...props.modes]
const panel = ref<HTMLElement>()
const listeners = new AbortController()
let openListeners: AbortController | undefined

const close = () => {
  openListeners?.abort()
  openListeners = undefined
  panel.value?.remove()
  props.trigger.setAttribute('aria-expanded', 'false')
}

const dismiss = () => {
  close()
  if (props.trigger.isConnected) {
    props.trigger.focus({ preventScroll: true })
  }
}

const toggle = () => {
  if (openListeners) {
    close()
    return
  }
  const element = panel.value
  const area = playerAgent.query.video.wrap.sync()
  if (!element || !area || !props.state.available) {
    return
  }
  area.appendChild(element)
  props.trigger.setAttribute('aria-expanded', 'true')
  element.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  openListeners = new AbortController()
  const { signal } = openListeners
  const [observer] = childListSubtree(document.body, () => {
    if (!element.isConnected) {
      close()
    }
  })
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
  document.addEventListener(
    'click',
    event => {
      const target = event.target as Node
      if (!element.contains(target) && !props.trigger.contains(target)) {
        close()
      }
    },
    { capture: true, signal },
  )
  document.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        dismiss()
      }
    },
    { capture: true, signal },
  )
}

watchEffect(() => props.trigger.setAttribute('aria-disabled', String(!props.state.available)))
onMounted(() => props.trigger.addEventListener('click', toggle, { signal: listeners.signal }))
onBeforeUnmount(() => {
  listeners.abort()
  close()
})
</script>
