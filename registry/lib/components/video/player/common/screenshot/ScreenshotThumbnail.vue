<template>
  <div class="screenshot-thumbnail">
    <img v-if="screenshot.url" :src="screenshot.url" />
    <div v-if="screenshot.url" class="mask">
      <button class="save" title="保存" :disabled="saving" @click="save">
        <VIcon
          :size="28"
          :icon="saving ? 'mdi-loading' : 'mdi-content-save-outline'"
          :class="{ 'mdi-spin': saving }"
        ></VIcon>
      </button>
      <button class="copy" title="复制" @click="copy">
        <VIcon :size="24" :icon="showCopyTip ? 'mdi-check' : 'mdi-content-copy'"></VIcon>
      </button>
      <button class="discard" title="丢弃" @click="discard">
        <VIcon :size="28" icon="mdi-delete-forever-outline"></VIcon>
      </button>
      <span class="time">{{ screenshot.time }}</span>
    </div>
    <div v-else class="loading" @click="discard"></div>
    <span v-if="screenshot.saved" class="saved-badge">
      <VIcon :size="14" icon="mdi-check"></VIcon>已保存
    </span>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { VIcon } from '@/ui'
import { DownloadPackage } from '@/core/download'
import { getComponentSettings } from '@/core/settings'
import { logError } from '@/core/utils/log'
import { Screenshot } from './screenshot'
import type { ScreenshotOptions } from './options'

const props = defineProps({
  screenshot: {
    type: Screenshot,
    required: true,
  },
  componentName: {
    type: String,
    required: true,
  },
})
const emit = defineEmits(['discard', 'saved'])
const showCopyTip = ref(false)
const saving = ref(false)

const discard = () => emit('discard')

const copy = async () => {
  const { screenshot } = props
  await navigator.clipboard.write([new ClipboardItem({ [screenshot.mimeType]: screenshot.blob })])
  showCopyTip.value = true
  unsafeWindow.setTimeout(() => {
    showCopyTip.value = false
  }, 1000)
}

const save = async () => {
  saving.value = true
  try {
    const { format, quality } = getComponentSettings<ScreenshotOptions>(props.componentName).options
    const { filename, blob } = await props.screenshot.getFormattedFile(format, quality)
    await DownloadPackage.single(filename, blob)
    emit('saved')
  } catch (error) {
    logError(error instanceof Error ? error : String(error))
  } finally {
    saving.value = false
  }
}
</script>
<style lang="scss">
.screenshot-thumbnail {
  // 只设下边距，避免离场时 margin 折叠跳动
  margin: 0 var(--thumbnail-margin-horizontal) var(--thumbnail-margin-vertical);
  position: relative;
  width: var(--screenshot-width);
  height: var(--screenshot-height);
  background-color: black;
  display: flex;
  justify-content: center;
  align-items: center;

  @keyframes spinner {
    to {
      transform: translate(-50%, -50%) rotate(360deg);
    }
  }

  img {
    max-width: var(--screenshot-width);
    max-height: var(--screenshot-height);
    display: block;
    background-color: black;
  }
  .loading::before {
    content: '';
    box-sizing: border-box;
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%) rotate(0deg);
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 3px solid #8888;
    border-top-color: var(--theme-color);
    animation: spinner 0.6s linear infinite;
  }
  .mask {
    position: absolute;
    opacity: 0;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: #0008;
    display: flex;
    justify-content: space-around;
    align-items: center;
    transition: none;
    pointer-events: none;
    .time {
      color: #fff;
      position: absolute;
      bottom: 4px;
      left: 8px;
      font-size: 10pt;
    }
    button {
      display: flex;
      align-items: center;
      justify-content: center;
      background: #000a;
      color: #fff;
      border: none;
      border-radius: 50%;
      font-size: 24pt;
      cursor: pointer;
      width: 48px;
      height: 48px;
      pointer-events: initial;
      outline: none !important;
      &:disabled {
        cursor: not-allowed;
        opacity: 0.6;
      }
    }
  }
  &:hover .mask {
    opacity: 1;
  }
  .saved-badge {
    position: absolute;
    top: 6px;
    right: 6px;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px 7px;
    border-radius: 999px;
    background: #000a;
    color: #fff;
    font-size: 12px;
    line-height: 1;
  }
}
</style>
