<template>
  <div class="side-toolbar__action be-column-tool" :title="button.title" @click="button.action">
    <VIcon :icon="button.icon" colored />
    <div class="side-toolbar__action__text">{{ button.text }}</div>
  </div>
</template>

<script setup lang="ts">
import VIcon from '@/ui/icon/VIcon.vue'
import type { ColumnToolbarButtonConfig } from '.'

defineProps<{ button: ColumnToolbarButtonConfig }>()
</script>

<style lang="scss">
.side-toolbar .be-column-tools {
  padding: 8px 6px;
  margin-top: 10px;
}
.be-column-tools .be-column-tool {
  height: 42px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  background: transparent;
  white-space: nowrap;
  .be-icon {
    color: var(--text2, #61666d);
  }
  &:hover .be-icon {
    color: var(--theme-color);
  }
}
</style>
