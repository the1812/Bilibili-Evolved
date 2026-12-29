<template>
  <div>
    <DefaultWidget
      :disabled="currentVideoInstance.loading"
      name="查看视频快照"
      icon="mdi-image-multiple-outline"
      class="view-video-snapshot-grid"
      @click="viewFromCurrentVideo"
    ></DefaultWidget>
  </div>
</template>

<script setup lang="ts">
import { DefaultWidget } from '@/ui'
import { currentVideoInstance, viewFromCurrentVideo } from '../handler'
</script>
