<template>
  <div class="dashboard-home-card-view dashboard-home-library">
    <VEmpty v-if="!uid">登录后查看收藏</VEmpty>
    <template v-else>
      <LibraryToolbar
        search-label-id="dashboard-home-favorites-search-label"
        :value="keyword"
        :search-by-author="!isFollowedShowKind"
        @input="keyword = $event"
      >
        <template #filters>
          <div class="dashboard-home-library-filter">
            <span id="dashboard-home-favorite-kind-label">收藏类型</span>
            <VDropdown
              v-model="favoriteKind"
              :items="favoriteKindOptions"
              aria-labelledby="dashboard-home-favorite-kind-label"
            >
              <template #item="{ item }">{{ favoriteKinds[item] }}</template>
            </VDropdown>
          </div>
          <div
            v-if="favoriteKind === 'folders' && selectedFolder"
            class="dashboard-home-library-filter"
          >
            <span id="dashboard-home-favorite-folder-label">收藏夹</span>
            <VDropdown
              :value="selectedFolder"
              :items="folders"
              :key-mapper="folderKey"
              aria-labelledby="dashboard-home-favorite-folder-label"
              @change="selectedFolderId = $event.id"
            >
              <template #item="{ item }">{{ item.title }}（{{ item.media_count }}）</template>
            </VDropdown>
          </div>
          <div v-if="isFollowedShowKind" class="dashboard-home-library-filter">
            <span id="dashboard-home-follow-status-label">观看状态</span>
            <VDropdown
              v-model="followStatus"
              :items="followStatusOptions"
              aria-labelledby="dashboard-home-follow-status-label"
            >
              <template #item="{ item }">{{ followStatuses[item] }}</template>
            </VDropdown>
          </div>
        </template>
        <template v-if="favoriteKind === 'folders' && selectedFolderId" #actions>
          <a :href="getFavoriteFolderUrl(selectedFolderId)" target="_blank" rel="noopener">
            播放全部
          </a>
        </template>
      </LibraryToolbar>
      <LibraryCards :entries="filteredEntries" :group-by-date="groupByDate">
        <div class="dashboard-home-card-list-end" role="status">
          <VLoading
            v-if="busy && (!hasMore || keyword.trim())"
            role="progressbar"
            aria-label="正在加载"
          />
          <ScrollTrigger
            v-else-if="hasMore && !keyword.trim() && !folderListFailed"
            ref="scrollTrigger"
            detect-viewport
            @trigger="!busy && loadNext()"
          >
            <template v-if="failed" #default>加载失败，重试</template>
          </ScrollTrigger>
          <VEmpty v-else-if="failed || folderListFailed">加载失败</VEmpty>
          <VEmpty v-else-if="emptyMessage">{{ emptyMessage }}</VEmpty>
        </div>
      </LibraryCards>
      <DashboardHomeOperations :refresh-disabled="busy" @refresh="refreshFavorites" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getUID } from '@/core/utils'
import { useScopedConsole } from '@/core/utils/log'
import { ScrollTrigger, VDropdown, VEmpty, VLoading } from '@/ui'
import { useDashboardOption } from '../../options'
import DashboardHomeOperations from '../../shared/DashboardHomeOperations.vue'
import { getFavoriteFolderUrl } from '../../shared/urls'
import { usePagedList } from '../../shared/use-paged-list'
import LibraryCards from './LibraryCards.vue'
import LibraryToolbar from './LibraryToolbar.vue'
import {
  favoriteKinds,
  followStatuses,
  getCollectedFolders,
  getFavoriteFolders,
  getFavoriteMedia,
  getFollowedShows,
  type FavoriteFolder,
} from './favorites-api'
import { filterLibraryEntries, getLibraryEmptyMessage, type LibraryEntry } from './library'

const uid = getUID()
const groupByDate = useDashboardOption('favoritesGroupByDate')
const { error: logError } = useScopedConsole('仪表盘首页收藏')
const favoriteKindOptions = Object.keys(favoriteKinds)
const followStatusOptions = Object.keys(followStatuses).map(Number)
const favoriteKind = ref<keyof typeof favoriteKinds>('folders')
const keyword = ref('')
const followStatus = ref(0)
const selectedFolderId = ref<number>()
const folders = ref<FavoriteFolder[]>([])
const selectedFolder = computed(() =>
  folders.value.find(folder => folder.id === selectedFolderId.value),
)
const folderKey = (folder: FavoriteFolder) => folder.id
const foldersLoading = ref(false)
const foldersFailed = ref(false)
let hasLoadedFolders = false
const isFollowedShowKind = computed(
  () => favoriteKind.value === 'bangumi' || favoriteKind.value === 'cinema',
)

const getSourceKey = () => {
  if (!uid) {
    return undefined
  }
  const kind = favoriteKind.value
  if (kind === 'folders') {
    return selectedFolderId.value ? `folders:${selectedFolderId.value}` : undefined
  }
  if (kind === 'collections') {
    return kind
  }
  // The pagination source is watched synchronously, before derived values can update.
  return `${kind}:${followStatus.value}`
}
const { entries, loading, failed, hasMore, scrollTrigger, loadNext, refresh } = usePagedList<
  LibraryEntry,
  number
>({
  source: getSourceKey,
  fetchPage: (page = 1) => {
    switch (favoriteKind.value) {
      case 'folders':
        return getFavoriteMedia(selectedFolderId.value, page)
      case 'collections':
        return getCollectedFolders(uid, page)
      default:
        return getFollowedShows(uid, favoriteKind.value, followStatus.value, page)
    }
  },
  getKey: item => item.id,
  logName: '仪表盘首页收藏',
})
const busy = computed(
  () => loading.value || (favoriteKind.value === 'folders' && foldersLoading.value),
)
const folderListFailed = computed(() => favoriteKind.value === 'folders' && foldersFailed.value)
const filteredEntries = computed(() => filterLibraryEntries(entries.value, keyword.value))
const emptyMessage = computed(() => {
  const emptyByKind = {
    folders: selectedFolderId.value ? '收藏夹为空' : '暂无收藏夹',
    collections: '暂无订阅的合集或收藏夹',
    bangumi: '暂无追番',
    cinema: '暂无追剧',
  }
  return getLibraryEmptyMessage({
    entries: entries.value,
    matches: filteredEntries.value,
    filtering: Boolean(keyword.value.trim()),
    hasMore: hasMore.value,
    empty:
      isFollowedShowKind.value && followStatus.value !== 0
        ? '当前观看状态下暂无内容'
        : emptyByKind[favoriteKind.value],
  })
})

const loadFolders = async () => {
  if (!uid || foldersLoading.value) {
    return
  }
  foldersLoading.value = true
  foldersFailed.value = false
  try {
    folders.value = await getFavoriteFolders(uid)
    if (!folders.value.some(item => item.id === selectedFolderId.value)) {
      selectedFolderId.value = folders.value[0]?.id
    }
    hasLoadedFolders = true
  } catch (error) {
    logError(error)
    foldersFailed.value = true
  } finally {
    foldersLoading.value = false
  }
}

const refreshFavorites = async () => {
  if (favoriteKind.value === 'folders') {
    const previousFolderId = selectedFolderId.value
    await loadFolders()
    if (
      favoriteKind.value !== 'folders' ||
      foldersFailed.value ||
      previousFolderId !== selectedFolderId.value
    ) {
      return
    }
  }
  await refresh()
}

watch(
  favoriteKind,
  value => {
    if (value === 'folders' && !hasLoadedFolders) {
      loadFolders()
    }
  },
  { immediate: true },
)
</script>
