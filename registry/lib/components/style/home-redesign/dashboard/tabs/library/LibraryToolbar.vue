<template>
  <div class="dashboard-home-library-toolbar">
    <slot name="filters" />
    <div class="dashboard-home-library-filter">
      <span :id="searchLabelId">搜索</span>
      <TextBox v-model="keyword" :placeholder="searchHint" :aria-labelledby="searchLabelId" />
    </div>
    <div v-if="$scopedSlots.actions" class="dashboard-home-library-actions">
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { TextBox } from '@/ui'

const props = withDefaults(
  defineProps<{ value: string; searchLabelId: string; searchByAuthor?: boolean }>(),
  { searchByAuthor: true },
)
const emit = defineEmits<{ (event: 'input', value: string): void }>()
const searchHint = computed(() => (props.searchByAuthor ? '标题或作者' : '标题'))
const keyword = computed({
  get: () => props.value,
  set: value => emit('input', value),
})
</script>
