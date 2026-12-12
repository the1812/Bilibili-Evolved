<template>
  <div class="dashboard-home-card-view dashboard-home-library">
    <VEmpty v-if="!uid">登录后查看历史记录</VEmpty>
    <template v-else>
      <LibraryToolbar
        search-label-id="dashboard-home-history-search-label"
        :value="keyword"
        @input="keyword = $event"
      >
        <template #filters>
          <div class="dashboard-home-library-filter">
            <span id="dashboard-home-history-type-label">历史记录类型</span>
            <VDropdown
              v-model="historyFilter"
              :items="historyFilters"
              aria-labelledby="dashboard-home-history-type-label"
            />
          </div>
        </template>
        <template #actions>
          <AsyncButton
            icon
            :title="recordingAction.label"
            :aria-label="recordingAction.label"
            :disabled="recordingBusy"
            @click="toggleRecording"
          >
            <VIcon :icon="recordingAction.icon" :size="14" aria-hidden="true" />
          </AsyncButton>
          <a :href="dashboardUrls.history" target="_blank" rel="noopener">查看完整历史记录</a>
        </template>
      </LibraryToolbar>
      <LibraryCards :entries="filteredEntries" :group-by-date="groupByDate">
        <div class="dashboard-home-card-list-end" role="status">
          <VLoading v-if="loading && keyword.trim()" role="progressbar" aria-label="正在加载" />
          <ScrollTrigger
            v-else-if="hasMore && !keyword.trim()"
            ref="scrollTrigger"
            detect-viewport
            @trigger="loadNext"
          >
            <template v-if="failed" #default>加载失败，重试</template>
          </ScrollTrigger>
          <VEmpty v-else-if="failed">加载失败</VEmpty>
          <VEmpty v-else-if="emptyMessage">{{ emptyMessage }}</VEmpty>
        </div>
      </LibraryCards>
      <DashboardHomeOperations :refresh-disabled="loading" @refresh="refreshHistory" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { getUID } from '@/core/utils'
import { AsyncButton, ScrollTrigger, VDropdown, VEmpty, VIcon, VLoading } from '@/ui'
import { useDashboardOption } from '../../options'
import DashboardHomeOperations from '../../shared/DashboardHomeOperations.vue'
import { dashboardUrls } from '../../shared/urls'
import { usePagedList } from '../../shared/use-paged-list'
import { getHistoryPage, historyFilters } from './history-api'
import LibraryCards from './LibraryCards.vue'
import LibraryToolbar from './LibraryToolbar.vue'
import { filterLibraryEntries, getLibraryEmptyMessage, type LibraryEntry } from './library'
import { useHistoryRecording } from './use-history-recording'

const uid = getUID()
const groupByDate = useDashboardOption('historyGroupByDate')
const historyFilter = ref(historyFilters[0])
const keyword = ref('')
const {
  action: recordingAction,
  busy: recordingBusy,
  refreshRecording,
  toggleRecording,
} = useHistoryRecording(uid)
const {
  entries,
  loading,
  failed,
  hasMore,
  scrollTrigger,
  loadNext,
  refresh: refreshEntries,
} = usePagedList<LibraryEntry, string>({
  source: () => (uid ? historyFilter.value.name : undefined),
  fetchPage: cursor => getHistoryPage(historyFilter.value.name, cursor),
  getKey: item => item.id,
  logName: '仪表盘首页历史',
})
const filteredEntries = computed(() => filterLibraryEntries(entries.value, keyword.value))
const emptyMessage = computed(() =>
  getLibraryEmptyMessage({
    entries: entries.value,
    matches: filteredEntries.value,
    filtering: Boolean(keyword.value.trim()),
    hasMore: hasMore.value,
    empty: '暂无历史记录',
  }),
)

const refreshHistory = () => {
  refreshEntries()
  refreshRecording()
}
</script>
