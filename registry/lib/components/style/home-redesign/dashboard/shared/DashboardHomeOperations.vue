<template>
  <div ref="operations" class="dashboard-home-operations">
    <VButton
      icon
      class="dashboard-home-operations-refresh"
      title="刷新当前内容"
      aria-label="刷新当前内容"
      :disabled="refreshDisabled"
      @click="refresh"
    >
      <VIcon icon="mdi-refresh" :size="32" aria-hidden="true" />
    </VButton>
    <VButton
      icon
      class="dashboard-home-operations-scroll-start"
      :title="layout === 'vertical' ? '返回开头' : '返回顶部'"
      :aria-label="layout === 'vertical' ? '返回开头' : '返回顶部'"
      @click="scrollToStart"
    >
      <VIcon
        :icon="layout === 'vertical' ? 'mdi-arrow-right' : 'mdi-arrow-up'"
        :size="32"
        aria-hidden="true"
      />
    </VButton>
  </div>
</template>
<script setup lang="ts">
import { inject, ref } from 'vue'
import { VButton, VIcon } from '@/ui'
import { contentCardLayoutKey } from './cards/content-card'

const emit = defineEmits<{ (event: 'refresh'): void }>()
const props = defineProps<{ refreshDisabled?: boolean }>()
const layout = inject(contentCardLayoutKey)
const operations = ref<HTMLElement>()

const scrollToStart = () => {
  const panel = operations.value?.closest<HTMLElement>('[role="tabpanel"]')
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  panel?.querySelector('.dashboard-home-card-collection-vertical')?.scrollTo({ left: 0, behavior })
  window.scrollTo({ top: 0, behavior })
}

const refresh = () => {
  if (props.refreshDisabled) {
    return
  }
  scrollToStart()
  emit('refresh')
}
</script>
