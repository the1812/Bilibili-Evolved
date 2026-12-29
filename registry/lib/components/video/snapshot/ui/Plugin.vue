<template>
  <div class="download-cover-config download-video-config-section" style="display: flex">
    <div class="download-video-config-title">视频快照：</div>
    <SwitchBox v-model="enabled" />
  </div>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { getComponentSettings } from '@/core/settings'
import { UnknownOptions } from '@/components/component'
import { SwitchBox } from '@/ui'

interface Options extends UnknownOptions {
  videoSnapshotGrid: boolean
}
const { options } = getComponentSettings<Options>('downloadVideo')

const enabled = ref(!!options.videoSnapshotGrid)

watch(enabled, value => {
  options.videoSnapshotGrid = value
})
</script>
