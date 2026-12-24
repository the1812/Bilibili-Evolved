<template>
  <div
    class="fresh-home-video-list"
    :class="{
      'not-empty': videos.length > 0,
      'scroll-top': isScrollTop,
      'scroll-bottom': isScrollBottom,
    }"
  >
    <div
      ref="content"
      class="fresh-home-video-list-content"
      @scroll="updateScrollMask()"
      @wheel.capture="prepareWheelScroll"
    >
      <div v-if="videos.length === 0" class="fresh-home-video-list-empty">
        <VLoading v-if="loading" />
        <VEmpty v-else />
      </div>
      <VideoCardWrapper v-for="video of videos" v-else :key="video.id" :data="video" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { VideoCard } from '@/components/feeds/video-card'
import { VEmpty, VLoading } from '@/ui'
import { enableHorizontalScroll } from '@/core/horizontal-scroll'
import { sizeChange } from '@/core/observer'
import { addComponentListener, removeComponentListener } from '@/core/settings'
import VideoCardWrapper from './VideoCardWrapper.vue'
import { freshHomeOptions } from './options'

const props = withDefaults(
  defineProps<{
    videos?: VideoCard[]
    loading?: boolean
  }>(),
  { videos: () => [], loading: true },
)
const content = ref<HTMLElement | null>(null)
const isScrollTop = ref(true)
const isScrollBottom = ref(true)
let resizeObserver: ResizeObserver
let cancelHorizontalScroll: (() => void) | undefined

const updateScrollMask = (offset = 0) => {
  const container = content.value
  if (!container) {
    return
  }
  const atStart = container.scrollLeft <= 0
  const atEnd = Math.ceil(container.scrollLeft + container.clientWidth) >= container.scrollWidth
  // 滚动前显示, 到达边界后隐藏.
  isScrollTop.value = atStart && (offset <= 0 || atEnd)
  isScrollBottom.value = atEnd && (offset >= 0 || atStart)
}

const prepareWheelScroll = (event: WheelEvent) => {
  updateScrollMask(event.deltaX || (freshHomeOptions.horizontalWheelScroll ? event.deltaY : 0))
}

const offsetPage = (offset: number) => {
  const container = content.value
  const style = getComputedStyle(container)
  const cardWidth =
    parseFloat(style.getPropertyValue('--card-width')) +
    parseFloat(style.getPropertyValue('--card-padding'))
  const scrollOffset = offset * Math.trunc(container.clientWidth / cardWidth) * cardWidth
  updateScrollMask(scrollOffset)
  container.scrollBy({ left: scrollOffset, behavior: 'smooth' })
}

const syncWheelScroll = (enabled: boolean) => {
  cancelHorizontalScroll?.()
  cancelHorizontalScroll = enabled ? enableHorizontalScroll(content.value) : undefined
}

watch(
  () => props.videos,
  async () => {
    // Vue 2.7 的 flush: 'post' 可能早于子组件渲染.
    await nextTick()
    updateScrollMask()
  },
)

onMounted(() => {
  const container = content.value
  updateScrollMask()
  resizeObserver = sizeChange(container, () => updateScrollMask())[0]
  addComponentListener('freshHome.horizontalWheelScroll', syncWheelScroll, true)
})

onBeforeUnmount(() => {
  resizeObserver.disconnect()
  cancelHorizontalScroll?.()
  removeComponentListener('freshHome.horizontalWheelScroll', syncWheelScroll)
})

defineExpose({ offsetPage })
</script>
<style lang="scss">
@import 'common';
@import 'effects';

.fresh-home-video-list {
  --card-height: var(--home-content-height);
  --card-width: 200px;
  --card-padding: 12px;
  position: relative;
  display: flex;
  flex: 1 0 0;
  width: 0;
  @include scroll-mask-x(36px, var(--home-base-color));

  &.not-empty::before,
  &.not-empty::after {
    transition: none;
  }
  &.scroll-top::before,
  &.scroll-bottom::after {
    transition: width 0.1s ease-out;
  }

  &-content {
    @include h-center();
    @include no-scrollbar();
    overscroll-behavior: initial;
    flex: 1;
    min-height: calc(var(--home-content-height) + var(--card-padding) * 2);
  }
  &-empty {
    margin: var(--card-padding);
    border: 2px dashed #8884;
    border-radius: var(--home-card-radius);
    flex-grow: 1;
    align-self: stretch;
    @include h-center();
  }
  &.not-empty &-content {
    scroll-snap-type: x mandatory;
  }
}
</style>
