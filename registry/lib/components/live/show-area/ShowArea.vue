<template>
  <div class="show-area-info">
    <template v-if="roomInfo">
      <span class="room-title" :title="roomInfo.title">{{ roomInfo.title }}</span>
      <span
        v-if="roomInfo.title && (roomInfo.parent_area_name || roomInfo.area_name)"
        class="title-separator"
        aria-hidden="true"
      ></span>
      <a
        v-if="roomInfo.parent_area_name"
        :href="`https://live.bilibili.com/p/eden/area-tags?parentAreaId=${roomInfo.parent_area_id}`"
        target="_blank"
        >{{ roomInfo.parent_area_name }}</a
      >
      <template v-if="roomInfo.area_name">
        <span v-if="roomInfo.parent_area_name" class="sep">·</span>
        <a
          :href="`https://live.bilibili.com/p/eden/area-tags?parentAreaId=${roomInfo.parent_area_id}&areaId=${roomInfo.area_id}`"
          target="_blank"
          >{{ roomInfo.area_name }}</a
        >
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { LiveSocket } from '@/components/live/live-socket'

interface RoomInfo {
  room_id: number
  title: string
  area_id: number
  area_name: string
  parent_area_id: number
  parent_area_name: string
}

const props = defineProps<{ roomId: string }>()
const roomInfo = ref<RoomInfo | null>(null)
let socket: LiveSocket | undefined
let disposed = false
let refreshing = false
let refreshRequested = false

const refreshRoomInfo = async () => {
  refreshRequested = true
  if (refreshing) {
    return
  }
  refreshing = true
  // 请求期间收到变更时再刷新一次。
  while (refreshRequested && !disposed) {
    refreshRequested = false
    try {
      const response = await fetch(
        `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${props.roomId}`,
      )
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      const { code, data, message } = await response.json()
      if (code !== 0 || !data) {
        throw new Error(message || '请求失败')
      }
      if (!disposed) {
        roomInfo.value = data
      }
    } catch (error) {
      console.error('[showArea] 获取直播间信息失败', error)
    }
  }
  refreshing = false
}

onMounted(async () => {
  await refreshRoomInfo()
  if (disposed || !roomInfo.value) {
    return
  }

  socket = new LiveSocket(roomInfo.value.room_id)
  socket.retryInterval = 30 * 1000
  socket.addEventListener('message', (event: CustomEvent<{ messages?: { cmd?: string }[] }>) => {
    if (
      event.detail.messages?.some(message =>
        ['ROOM_CHANGE', 'LIVE', 'PREPARING', 'ROUND'].includes(message.cmd),
      )
    ) {
      refreshRoomInfo()
    }
  })
  socket.addEventListener('restart', () => {
    socket?.addEventListener('open', refreshRoomInfo, { once: true })
  })
  try {
    await socket.start()
  } catch (error) {
    console.error('[showArea] 监听直播间信息失败', error)
  }
})

onBeforeUnmount(() => {
  disposed = true
  socket?.stop()
})
</script>

<style lang="scss">
.head-info-section {
  .left-ctnr .live-title + .show-area-info {
    color: #61666d;
  }

  .header-left .closedown-profile + .show-area-info,
  .left-ctnr .live-title + .show-area-info {
    .room-title {
      display: none;
    }
  }
}
</style>

<style lang="scss" scoped>
.show-area-info {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin-left: 8px;
  color: var(--text1, #18191c);
  font-size: 14px;
  white-space: nowrap;

  .room-title {
    max-width: 24em;
    overflow: hidden;
    font-weight: 500;
    text-overflow: ellipsis;
  }

  .title-separator {
    flex-shrink: 0;
    width: 1px;
    height: 1em;
    margin: 0 2px;
    background: currentColor;
    opacity: 0.35;
  }

  .sep {
    opacity: 0.65;
  }

  a {
    flex-shrink: 0;
    color: inherit;
    text-decoration: none;
    transition: color 0.15s;

    &:hover,
    &:focus-visible {
      color: #f69;
    }
  }
}
</style>
