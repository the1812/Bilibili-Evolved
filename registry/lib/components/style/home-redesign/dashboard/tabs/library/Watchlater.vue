<template>
  <div class="dashboard-home-card-view dashboard-home-library">
    <VEmpty v-if="!uid">登录后查看稍后再看</VEmpty>
    <template v-else>
      <LibraryToolbar
        search-label-id="dashboard-home-watchlater-search-label"
        :value="keyword"
        @input="keyword = $event"
      >
        <template #filters>
          <div class="dashboard-home-library-filter">
            <span id="dashboard-home-watchlater-status-label">观看状态</span>
            <VDropdown
              v-model="watchStatus"
              :items="watchStatusOptions"
              aria-labelledby="dashboard-home-watchlater-status-label"
            >
              <template #item="{ item }">{{ watchStatusLabels[item] }}</template>
            </VDropdown>
          </div>
        </template>
        <template #actions>
          <a :href="dashboardUrls.playWatchlater" target="_blank" rel="noopener">播放全部</a>
          <AsyncButton :disabled="busy || !hasWatched" @click="clearQueue(true)">
            移除已看完的视频
          </AsyncButton>
          <AsyncButton :disabled="busy || !queue.length" @click="clearQueue(false)">
            清空列表
          </AsyncButton>
        </template>
      </LibraryToolbar>
      <LibraryCards
        :entries="filteredEntries"
        :group-by-date="groupByDate"
        :watchlater-disabled="busy"
        :watchlater-action="removeVideo"
      >
        <div class="dashboard-home-card-list-end" role="status">
          <VLoading v-if="loading" role="progressbar" aria-label="正在加载" />
          <VEmpty v-else-if="failed">加载失败</VEmpty>
          <VEmpty v-else-if="emptyMessage">{{ emptyMessage }}</VEmpty>
        </div>
      </LibraryCards>
      <DashboardHomeOperations :refresh-disabled="busy" @refresh="refreshQueue" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  getWatchlaterList,
  toggleWatchlater,
  watchlaterList,
  type RawWatchlaterItem,
} from '@/components/video/watchlater'
import { getUID } from '@/core/utils'
import { formatDuration } from '@/core/utils/formatters'
import { logError, useScopedConsole } from '@/core/utils/log'
import { AsyncButton, VDropdown, VEmpty, VLoading } from '@/ui'
import { useDashboardOption } from '../../options'
import DashboardHomeOperations from '../../shared/DashboardHomeOperations.vue'
import { getDateFromUnixSeconds } from '../../shared/format-date'
import { dashboardUrls, getWatchlaterVideoUrl } from '../../shared/urls'
import LibraryCards from './LibraryCards.vue'
import LibraryToolbar from './LibraryToolbar.vue'
import {
  filterLibraryEntries,
  getLibraryEmptyMessage,
  getPlaybackProgress,
  isMarkedWatched,
  type LibraryEntry,
} from './library'
import { clearWatchlater } from './watchlater-api'

const uid = getUID()
const groupByDate = useDashboardOption('watchlaterGroupByDate')
const { error: logLoadError } = useScopedConsole('仪表盘首页稍后再看')
const queue = ref<RawWatchlaterItem[]>([])
const loading = ref(false)
const updating = ref(false)
const failed = ref(false)
const keyword = ref('')
const watchStatusLabels = { all: '全部', unwatched: '未看完', watched: '已看完' }
const watchStatusOptions = Object.keys(watchStatusLabels)
const watchStatus = ref<keyof typeof watchStatusLabels>('all')
const busy = computed(() => loading.value || updating.value)

const isWatched = (item: RawWatchlaterItem) => isMarkedWatched(item.progress)
const hasWatched = computed(() => queue.value.some(isWatched))
const filteredEntries = computed(() => {
  const cards = queue.value
    .filter(
      item => watchStatus.value === 'all' || (watchStatus.value === 'watched') === isWatched(item),
    )
    .map((item): LibraryEntry => {
      const page = item.pages?.find(part => part.cid === item.cid)
      const duration = page?.duration ?? item.duration
      return {
        id: item.aid,
        aid: item.aid,
        title: item.title,
        url: getWatchlaterVideoUrl(item.aid, item.bvid),
        coverUrl: item.bangumi?.cover || item.pic,
        durationText: duration > 0 ? formatDuration(duration) : undefined,
        upName: item.owner?.name,
        upID: item.owner?.mid,
        upFaceUrl: item.owner?.face,
        detail: isWatched(item) ? '已看完' : undefined,
        date: getDateFromUnixSeconds(item.add_at),
        progress: getPlaybackProgress(item.progress, duration),
      }
    })
  return filterLibraryEntries(cards, keyword.value)
})
const emptyMessage = computed(() =>
  getLibraryEmptyMessage({
    entries: queue.value,
    matches: filteredEntries.value,
    filtering: watchStatus.value !== 'all' || Boolean(keyword.value.trim()),
    empty: '暂无稍后再看的视频',
  }),
)

const refreshQueue = async () => {
  if (!uid || busy.value) {
    return
  }
  loading.value = true
  failed.value = false
  try {
    queue.value = await getWatchlaterList(true)
  } catch (error) {
    logLoadError(error)
    failed.value = true
  } finally {
    loading.value = false
  }
}

const updateQueue = async (applyUpdate: () => Promise<void>) => {
  if (!uid || busy.value) {
    return
  }
  updating.value = true
  try {
    await applyUpdate()
  } catch (error) {
    logError(error)
  } finally {
    updating.value = false
  }
}
const removeVideo = (aid: number) =>
  updateQueue(async () => {
    await toggleWatchlater(aid, false)
    if (!watchlaterList.includes(aid)) {
      queue.value = queue.value.filter(item => item.aid !== aid)
    }
  })
const clearQueue = async (watchedOnly: boolean) => {
  if (
    busy.value ||
    (watchedOnly ? !hasWatched.value : !queue.value.length) ||
    !window.confirm(watchedOnly ? '移除所有已看完的视频？' : '清空整个稍后再看列表？')
  ) {
    return
  }
  await updateQueue(async () => {
    await clearWatchlater(watchedOnly)
    queue.value = await getWatchlaterList(true)
  })
}

onMounted(refreshQueue)
</script>
