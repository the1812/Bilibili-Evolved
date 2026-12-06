<template>
  <div class="column-gallery be-dark" @wheel="onWheel">
    <div
      ref="scroller"
      class="column-gallery-pages"
      :class="{ 'column-gallery-pages-reverse': reverse }"
      @scroll.passive="syncPage"
      @click="controls = !controls"
    >
      <div
        v-for="(viewSlice, i) in viewSlices"
        :key="viewSlice.start"
        class="column-gallery-view-slice"
      >
        <template v-if="i >= current - 1 && i <= current + 3">
          <img
            v-for="(url, j) in viewSlice.images"
            :key="viewSlice.start + j"
            class="column-gallery-page"
            :src="url"
          />
        </template>
      </div>
    </div>
    <transition name="column-gallery-controls" appear>
      <div v-if="controls" class="column-gallery-controls">
        <div class="column-gallery-header">
          <div class="column-gallery-options">
            <VDropdown v-model="pageMode" :items="pageModes"
              ><template #item="{ item }">{{ item }}</template></VDropdown
            >
            <VDropdown v-model="turnDirection" :items="turnDirections"
              ><template #item="{ item }">{{ item }}</template></VDropdown
            >
          </div>
          <div class="column-gallery-title">{{ title }}</div>
          <VButton
            class="column-gallery-close"
            type="transparent"
            no-effects
            icon
            title="关闭"
            @click="close"
          >
            <VIcon icon="mdi-close" />
          </VButton>
        </div>
        <VButton
          v-for="side in [-1, 1]"
          :key="side"
          class="column-gallery-turn"
          type="transparent"
          icon
          no-effects
          :class="side < 0 ? 'column-gallery-turn-left' : 'column-gallery-turn-right'"
          :disabled="
            (reverse ? -side : side) < 0 ? current === 0 : current === viewSlices.length - 1
          "
          @click="turn(reverse ? -side : side)"
        >
          <VIcon :icon="side < 0 ? 'mdi-chevron-left' : 'mdi-chevron-right'" />
        </VButton>
        <div class="column-gallery-footer">
          <div class="column-gallery-page-number" @click="edit">
            <input
              v-if="editing"
              ref="pageInput"
              v-model="draft"
              inputmode="numeric"
              :style="{ width: Math.max(draft.length, 1) + 'ch' }"
              @click.stop
              @keydown.enter="jump"
              @blur="jump"
            />
            <div v-else>
              {{ start + 1 }}{{ viewSlices[current].images.length === 2 ? '–' + (start + 2) : '' }}
            </div>
            <div>/ {{ images.length }}</div>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>
<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { PageMode, TurnDirection } from './options'
import { useComponentOption, VButton, VIcon, VDropdown } from '@/ui'
import { useWheelStep } from './use-wheel-step'

const pageModes = Object.values(PageMode)
const turnDirections = Object.values(TurnDirection)
const { proxy } = getCurrentInstance()
const close = () => proxy.$emit('close')
const props = defineProps<{ images: string[]; title: string }>()
const pageMode = useComponentOption<PageMode>('columnGalleryView.pageMode')
const turnDirection = useComponentOption<TurnDirection>('columnGalleryView.turnDirection')
const reverse = computed(() => turnDirection.value === TurnDirection.Left)
const index = ref(0)
const scroller = ref<HTMLDivElement>()
const viewSlices = computed(() => {
  const result: { start: number; images: string[] }[] = []
  for (let first = 0; first < props.images.length; ) {
    const count =
      pageMode.value === PageMode.Single ||
      (pageMode.value === PageMode.DoubleWithCover && first === 0)
        ? 1
        : 2
    result.push({ start: first, images: props.images.slice(first, first + count) })
    first += count
  }
  return result
})
const current = computed(() =>
  viewSlices.value.findIndex(viewSlice => index.value < viewSlice.start + viewSlice.images.length),
)
const start = computed(() => viewSlices.value[current.value].start)
const alignPage = () => {
  scroller.value.scrollLeft = (reverse.value ? -1 : 1) * current.value * scroller.value.clientWidth
}
const syncPage = () => {
  const page = Math.round(Math.abs(scroller.value.scrollLeft) / scroller.value.clientWidth)
  if (page !== current.value) {
    index.value = viewSlices.value[page].start
  }
}
watch([pageMode, reverse], alignPage, { flush: 'post' })
const controls = ref(true)
const editing = ref(false)
const draft = ref('')
const pageInput = ref<HTMLInputElement>()
const turn = (step: number) => {
  const target = lodash.clamp(current.value + step, 0, viewSlices.value.length - 1)
  index.value = viewSlices.value[target].start
  alignPage()
}
const keydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (editing.value || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return
  }
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    const side = event.key === 'ArrowLeft' ? -1 : 1
    turn(reverse.value ? -side : side)
  }
}
onMounted(() => window.addEventListener('keydown', keydown))
onBeforeUnmount(() => window.removeEventListener('keydown', keydown))

const onWheel = useWheelStep(turn)
const edit = async () => {
  draft.value = String(start.value + 1)
  editing.value = true
  await nextTick()
  pageInput.value.select()
}
const jump = () => {
  const page = Number(draft.value)
  if (Number.isInteger(page) && page >= 1 && page <= props.images.length) {
    index.value = page - 1
    alignPage()
  }
  editing.value = false
}
</script>

<style lang="scss">
.column-gallery {
  font-size: 13px;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  background: rgba(0, 0, 0, 0.9);
  color-scheme: dark;
  color: var(--be-color-text-title, #eee);
  &-controls {
    &-enter-active,
    &-leave-active {
      transition: opacity 0.18s ease;
    }
    &-enter,
    &-leave-to {
      opacity: 0;
    }
  }
  &-pages,
  &-page {
    height: 100%;
  }
  &-pages {
    display: flex;
    overflow-x: auto;
    scrollbar-width: none;
    overscroll-behavior: contain;
    scroll-snap-type: x mandatory;
    &-reverse {
      direction: rtl;
    }
  }
  &-view-slice {
    display: flex;
    flex: 0 0 100%;
    min-width: 0;
    scroll-snap-align: start;
    scroll-snap-stop: always;
  }
  &-page {
    flex: 1 1 0;
    min-width: 0;
    width: 0;
    object-fit: contain;
    &:first-child:not(:only-child) {
      object-position: right center;
    }
    &:last-child:not(:only-child) {
      object-position: left center;
    }
  }
  &-pages-reverse &-page {
    &:first-child:not(:only-child) {
      object-position: left center;
    }
    &:last-child:not(:only-child) {
      object-position: right center;
    }
  }
  &-header,
  &-footer,
  &-turn.be-button.transparent {
    position: absolute;
    background: rgba(28, 28, 31, 0.95);
  }
  &-header {
    inset: 0 0 auto;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: 8px 16px;
    gap: 12px;
  }
  &-options {
    display: flex;
    gap: 8px;
    .be-dropdown {
      min-width: 116px;
    }
  }
  &-close.be-button,
  &-turn.be-button {
    transition: color 0.2s ease;
    &:not(.disabled):hover {
      color: var(--theme-color);
    }
  }
  &-title {
    font-size: 16px;
    max-width: 45vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  &-close {
    justify-self: end;
  }
  &-turn {
    top: 50%;
    transform: translateY(-50%);
    width: 44px;
    height: 44px;
    box-sizing: border-box;
    border-radius: 50%;
    &-left {
      left: 12px;
    }
    &-right {
      right: 12px;
    }
  }
  &-footer {
    bottom: 12px;
    left: 50%;
    transform: translateX(-50%);
    border-radius: 4px;
  }
  &-page-number {
    display: flex;
    align-items: baseline;
    gap: 0.35em;
    padding: 6px 12px;
    cursor: text;
    font-variant-numeric: tabular-nums;
    input {
      font: inherit;
      color: inherit;
      background: transparent;
      padding: 0;
      margin: 0;
      border: 0;
      outline: 0;
      text-align: right;
    }
  }
}
</style>
