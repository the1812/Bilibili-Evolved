<template>
  <div>
    <DefaultWidget
      :disabled="disabled"
      name="查看视频快照"
      icon="mdi-image-multiple-outline"
      class="view-video-snapshot-grid"
      @click="onClick"
    ></DefaultWidget>
  </div>
</template>

<script lang="ts">
import { DefaultWidget } from '@/ui'
import { currentVideoInstance, viewFromCurrentVideo } from '../handler'

export default Vue.extend({
  components: {
    DefaultWidget,
  },
  computed: {
    disabled() {
      return currentVideoInstance.loading
    },
  },
  methods: {
    onClick() {
      viewFromCurrentVideo()
    },
  },
})
</script>
