<template>
  <div class="screenshot-container">
    <transition-group class="screenshot-list" name="screenshot-list" tag="div">
      <ScreenshotThumbnail
        v-for="screenshot of screenshots"
        :key="screenshot.id"
        :screenshot="screenshot"
        :component-name="componentName"
        @discard="discard(screenshot)"
      ></ScreenshotThumbnail>
    </transition-group>
    <div v-show="showBatch" class="screenshot-batch">
      <button :disabled="saving" @click="saveAll">
        <VIcon :size="18" icon="mdi-content-save"></VIcon>全部保存
      </button>
      <button @click="discardAll">
        <VIcon :size="18" icon="mdi-delete-forever"></VIcon>全部丢弃
      </button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { getFriendlyTitle } from '@/core/utils/title'
import { DownloadPackage } from '@/core/download'
import { getComponentSettings } from '@/core/settings'
import { logError } from '@/core/utils/log'
import { VIcon } from '@/ui'
import ScreenshotThumbnail from './ScreenshotThumbnail.vue'
import { Screenshot } from './screenshot'
import type { ScreenshotOptions } from './options'

const props = defineProps({
  componentName: {
    type: String,
    required: true,
  },
})
const screenshots = ref<Screenshot[]>([])
const saving = ref(false)
const showBatch = computed(() => screenshots.value.length >= 2)

defineExpose({ screenshots })

const discard = (screenshot: Screenshot) => {
  const index = screenshots.value.indexOf(screenshot)
  if (index !== -1) {
    screenshots.value.splice(index, 1)
    screenshot.revoke()
  }
}

const saveAll = async () => {
  saving.value = true
  const pending = screenshots.value.slice()
  try {
    const pack = new DownloadPackage()
    const { format, quality } = getComponentSettings<ScreenshotOptions>(props.componentName).options
    for (const screenshot of pending) {
      const { filename, blob } = await screenshot.getFormattedFile(format, quality)
      pack.add(filename, blob, { mtime: new Date(screenshot.timeStamp) })
    }
    await pack.emit(`${getFriendlyTitle()}.zip`)
    pending.forEach(discard)
  } catch (error) {
    logError(error instanceof Error ? error : String(error))
  } finally {
    saving.value = false
  }
}

const discardAll = () => {
  screenshots.value.forEach(screenshot => screenshot.revoke())
  screenshots.value = []
}
</script>
<style lang="scss">
@import 'common';

.screenshot-container {
  position: relative;
  --screenshot-width: 240px;
  --screenshot-width-negative: calc(0px - var(--screenshot-width));
  --screenshot-height: 135px;
  --thumbnail-margin-vertical: 12px;
  --thumbnail-margin-horizontal: 12px;
  --screenshot-list-width: calc(2 * var(--thumbnail-margin-horizontal) + var(--screenshot-width));
  .screenshot-disable & {
    display: none;
  }
  .screenshot-batch {
    position: fixed;
    bottom: var(--thumbnail-margin-vertical);
    right: var(--thumbnail-margin-horizontal);
    z-index: 20000;
    width: var(--screenshot-list-width);
    @include h-center(16px);
    justify-content: space-between;

    button {
      background: #000c;
      color: #fff;
      border: none;
      border-radius: 8px;
      font-size: 14px;
      cursor: pointer;
      outline: 0 !important;
      padding: 8px 12px;
      @include h-center(8px);
      justify-content: center;
      flex-grow: 1;
      .be-icon {
        margin-right: 4px;
      }
    }
  }
  .screenshot-list {
    position: fixed;
    top: 0;
    right: 0;
    z-index: 20000;
    margin: var(--thumbnail-margin-vertical) var(--thumbnail-margin-horizontal);
    max-height: calc(100% - 3 * var(--thumbnail-margin-vertical) - 37px);
    width: var(--screenshot-list-width);
    background-color: #000c;
    border-radius: 8px;
    @include no-scrollbar();

    > * {
      pointer-events: initial;
    }
    &-enter {
      opacity: 0;
      transform: translateX(var(--screenshot-width-negative));
    }
    &-leave-to {
      opacity: 0;
      transform: translateX(var(--screenshot-width));
    }
  }
}
</style>
