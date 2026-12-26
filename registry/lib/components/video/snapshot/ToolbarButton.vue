<template>
  <div
    title="查看预览图"
    class="video-toolbar-left-item view-snapshot"
    :disabled="disabled"
    @click="onClick"
  >
    <VIcon class="video-toolbar-item-icon icon" :size="28" icon="mdi-image-multiple"></VIcon>
    <span class="text">查看预览图</span>
  </div>
</template>

<script lang="ts">
import { VIcon } from '@/ui'
import { createSnapshotGrid, getOptions, openViewer, getConsole } from './handler'
import { videoChange } from '@/core/observer'
import { getFriendlyTitle } from '@/core/utils/title'

export default Vue.extend({
  components: {
    VIcon,
  },
  data() {
    return {
      disabled: false,
      canvas: <HTMLCanvasElement>null,
    }
  },
  mounted() {
    videoChange(() => {
      this.canvas = null
    })
  },
  methods: {
    async onClick() {
      if (this.disabled) {
        return
      }
      const viewer = await openViewer()
      this.disabled = true
      try {
        const { aid, cid } = unsafeWindow
        if (!this.canvas) {
          this.canvas = await createSnapshotGrid(parseInt(aid), parseInt(cid))
        }
        if ((await viewer.setCanvas(this.canvas)) && getOptions().enablePreviewDownload) {
          await viewer.setDownloadable(`${getFriendlyTitle(true)}_snapshot.jpg`)
        }
      } catch (error) {
        viewer.setLoadingMessage(error)
        getConsole().error(error)
      } finally {
        this.disabled = false
      }
    },
  },
})
</script>

<style lang="scss">
.view-snapshot {
  position: relative;
  margin-right: 8px;
  font-size: 13px;
  min-width: 92px;
  width: auto;

  &[disabled] {
    pointer-events: none;
    opacity: 0.5;
  }

  .icon {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    margin-right: 8px;
  }
}
</style>
