<template>
  <VPopup
    v-model="open"
    fixed
    class="be-recommendation-filter-manager"
    :class="{ 'rf-peeking': peeking }"
    role="dialog"
    aria-label="推荐过滤设置"
    :aria-hidden="!open"
  >
    <header class="rf-header">
      <VIcon icon="mdi-filter-outline" :size="20" />
      <h2>推荐过滤设置</h2>
      <VButton
        type="transparent"
        icon
        title="透视"
        aria-label="透视"
        @mouseover="peeking = true"
        @mouseout="peeking = false"
      >
        <VIcon icon="eye" :size="18" />
      </VButton>
      <VButton type="transparent" icon title="关闭" aria-label="关闭推荐过滤设置" @click="close">
        <VIcon icon="close" :size="20" />
      </VButton>
    </header>
    <KeywordManager ref="keywords" />
    <footer class="rf-footer">
      <CheckBox :checked="state.showFiltered" @change="toggleShowFiltered">
        临时显示已过滤内容与原因
      </CheckBox>
    </footer>
  </VPopup>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { VPopup, VIcon, VButton, CheckBox } from '@/ui'
import KeywordManager from './KeywordManager.vue'
import { setShowFiltered, uiState } from './runtime'

const keywords = ref<Vue & { flush: () => void; beginCardImport: (title: string) => void }>()
const open = ref(false)
const peeking = ref(false)
const state = uiState

function close() {
  keywords.value?.flush()
  open.value = false
}

function toggleShowFiltered(show: boolean) {
  setShowFiltered(show)
}

function importTitle(title: string) {
  keywords.value?.beginCardImport(title)
}

watch(open, value => {
  if (!value) {
    keywords.value?.flush()
    peeking.value = false
  }
})

defineExpose({ open, close, importTitle })
</script>
