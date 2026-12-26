<template>
  <div
    title="查看视频快照"
    class="video-toolbar-left-item view-snapshot"
    :class="displayMode"
    :disabled="disabled"
    @click="onClick"
  >
    <VIcon class="video-toolbar-item-icon icon" :size="28" icon="mdi-image-multiple"></VIcon>
    <span class="text">视频快照</span>
  </div>
</template>

<script lang="ts">
import { VIcon } from '@/ui'
import { currentVideoInstance, viewFromCurrentVideo } from '../handler'

export default Vue.extend({
  components: {
    VIcon,
  },
  props: {
    displayMode: {
      type: String,
      default: 'auto',
    },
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

<style lang="scss">
.view-snapshot {
  position: relative;
  margin-right: 8px;
  font-size: 14px;
  min-width: 92px;
  width: auto;

  &[disabled] {
    pointer-events: none;
    opacity: 0.5;
  }

  &.icon-only {
    .text {
      display: none;
    }
  }

  &.auto {
    @media screen and (max-width: 1340px), (max-height: 750px) {
      .text {
        display: none;
      }
    }
  }

  .icon {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    margin-right: 8px;
  }
}
</style>
