<template>
  <div>
    <div class="custom-black-list-extra-options">
      <VButton ref="nameButton" @mouseover="loadNameSettings()" @click="toggleName()">
        精确匹配列表<VIcon icon="right-arrow" :size="16"></VIcon>
      </VButton>
    </div>
    <div class="custom-black-list-extra-options">
      <VButton ref="regexButton" @mouseover="loadRegexSettings()" @click="toggleRegex()">
        正则匹配列表<VIcon icon="right-arrow" :size="16"></VIcon>
      </VButton>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { VIcon, VButton } from '@/ui'
import { loadNameSettings, loadRegexSettings, toggleNameSettings, toggleRegexSettings } from './vm'

type VButtonInstance = InstanceType<typeof VButton>

const nameButton = ref<VButtonInstance>()
const regexButton = ref<VButtonInstance>()

const toggleName = () => {
  if (nameButton.value) {
    toggleNameSettings(nameButton.value.$el as HTMLElement)
  }
}

const toggleRegex = () => {
  if (regexButton.value) {
    toggleRegexSettings(regexButton.value.$el as HTMLElement)
  }
}
</script>
<style lang="scss">
.custom-black-list-extra-options {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
}
</style>
