<template>
  <span
    v-show="show"
    ref="root"
    class="quick-favorite be-quick-favorite video-toolbar-left-item"
    :class="{
      on: isFavorite,
      'icon-only': displayMode === DisplayMode.Icon,
      'icon-and-text': displayMode === DisplayMode.IconAndText,
    }"
    @click.left="toggle"
    @click.right.prevent.stop="listShowing = true"
  >
    <i class="quick-favorite-icon icon" title="快速收藏"></i>
    <span class="text" title="快速收藏">快速收藏</span>
    <VPopup
      ref="panel"
      v-model="listShowing"
      class="quick-favorite-panel"
      :trigger-element="root"
      @click.stop
    >
      <div class="quick-favorite-panel-header">
        <div>
          <div class="quick-favorite-panel-title">快速收藏夹</div>
          <div class="quick-favorite-panel-subtitle">
            {{ useRbvp ? '由 RBVP 管理' : '选择一键收藏的目标收藏夹' }}
          </div>
        </div>
        <VButton type="transparent" @click="listShowing = false">✕</VButton>
      </div>
      <div v-if="useRbvp && !loadError" class="quick-favorite-panel-message">
        当前收藏夹：{{ selectedFolder?.title || '未选择' }}
      </div>
      <template v-else>
        <TextBox
          v-model="search"
          class="quick-favorite-panel-folder-search"
          placeholder="搜索收藏夹"
        />
        <VLoading v-if="loading" class="quick-favorite-panel-message">加载收藏夹中...</VLoading>
        <div v-else-if="loadError" class="quick-favorite-panel-message">
          <span>加载失败，请重试</span>
          <VButton @click="syncFavoriteState">重试</VButton>
        </div>
        <VEmpty
          v-else-if="search && filteredFolders.length === 0"
          class="quick-favorite-panel-message"
        >
          没有匹配的收藏夹
        </VEmpty>
        <div v-else class="quick-favorite-panel-folder-list">
          <button
            v-for="folder in filteredFolders"
            :key="folder.id"
            type="button"
            class="quick-favorite-panel-folder-item"
            :title="folder.title"
            :class="{ selected: folder.id === favoriteFolderId }"
            @click="selectFolder(folder)"
          >
            <span class="quick-favorite-panel-folder-name">{{ folder.title }}</span>
          </button>
        </div>
      </template>
    </VPopup>
    <transition name="quick-favorite-tip" @after-leave="tipText = ''">
      <div v-show="tipShowing" ref="tip" class="quick-favorite-tip">{{ tipText }}</div>
    </transition>
  </span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { createPopper } from '@popperjs/core'
import { BilibiliApiResponse, getJsonWithCredentials } from '@/core/ajax'
import { componentsMap } from '@/components/component'
import { sizeChange } from '@/core/observer'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { getCsrf, getUID } from '@/core/utils'
import { logError } from '@/core/utils/log'
import { TextBox, VButton, VEmpty, VLoading, VPopup } from '@/ui'
import { DisplayMode, Options } from './options'

interface FavoriteFolder {
  id: number
  title: string
  fav_state: number
}

const { options } = getComponentSettings<Options>('quickFavorite')
const root = ref<HTMLElement>(null)
const panel = ref<InstanceType<typeof VPopup>>(null)
const tip = ref<HTMLElement>(null)
const show = ref(false)
const displayMode = ref(options.displayMode)
const favoriteFolderId = ref(options.favoriteFolderID)
const useRbvp = ref(false)
const folders = ref<FavoriteFolder[]>([])
const search = ref('')
const isFavorite = ref(false)
const loading = ref(false)
const loadError = ref(false)
const listShowing = ref(false)
const tipText = ref('')
const tipShowing = ref(false)
let aid: string | undefined
let saving = false
let requestId = 0

const selectedFolder = computed(() =>
  folders.value.find(folder => folder.id === favoriteFolderId.value),
)
const filteredFolders = computed(() => {
  const keyword = search.value.trim().toLocaleLowerCase()
  return folders.value.filter(folder => folder.title.toLocaleLowerCase().includes(keyword))
})
const scheduleTipHide = lodash.debounce(() => (tipShowing.value = false), 2000)

const positionPopup = (element: HTMLElement) => {
  const popper = createPopper(root.value, element, {
    modifiers: [
      { name: 'offset', options: { offset: [0, 8] } },
      { name: 'flip', options: { padding: 8 } },
      { name: 'preventOverflow', options: { padding: 8 } },
      {
        name: 'availableHeight',
        enabled: true,
        phase: 'beforeRead',
        fn: () => {
          const rect = root.value.getBoundingClientRect()
          element.style.maxHeight = `${Math.max(
            0,
            rect.top - 16,
            window.innerHeight - rect.bottom - 16,
          )}px`
        },
      },
    ],
  })
  const [observer] = sizeChange([root.value, element], () => popper.update())
  return () => {
    observer.disconnect()
    popper.destroy()
    element.style.maxHeight = ''
  }
}

const syncFavoriteState = async () => {
  const currentRequest = ++requestId
  const currentAid = aid
  isFavorite.value = false
  loadError.value = false
  if (!currentAid) {
    loading.value = false
    return
  }
  loading.value = true
  try {
    const json = await getJsonWithCredentials<
      BilibiliApiResponse & { data: { list: FavoriteFolder[] | null } }
    >(
      `https://api.bilibili.com/x/v3/fav/folder/created/list-all?type=2&rid=${currentAid}&up_mid=${getUID()}`,
    )
    if (json.code !== 0) {
      throw new Error(`获取收藏夹失败: ${json.message}`)
    }
    if (currentRequest !== requestId) {
      return
    }
    folders.value = json.data.list || []
    const folder = selectedFolder.value
    if (favoriteFolderId.value && !folder) {
      options.favoriteFolderID = 0
    }
    isFavorite.value = Boolean(folder?.fav_state)
  } catch (error) {
    if (currentRequest === requestId) {
      loadError.value = true
      logError(error)
    }
  } finally {
    if (currentRequest === requestId) {
      loading.value = false
    }
  }
}

watch(
  [listShowing, () => Boolean(tipText.value)],
  ([listOpen, tipActive], [wasOpen], onCleanup) => {
    if (wasOpen && !listOpen) {
      search.value = ''
    }
    if (
      listOpen &&
      !wasOpen &&
      !loading.value &&
      (loadError.value || (!useRbvp.value && folders.value.length === 0))
    ) {
      syncFavoriteState()
    }
    const stopPanel = listOpen ? positionPopup(panel.value.$el as HTMLElement) : undefined
    const stopTip = tipActive ? positionPopup(tip.value) : undefined
    onCleanup(() => {
      stopPanel?.()
      stopTip?.()
    })
  },
  { flush: 'post' },
)

const selectFolder = (folder: FavoriteFolder) => {
  if (favoriteFolderId.value !== folder.id) {
    options.favoriteFolderID = folder.id
  }
  listShowing.value = false
}

const toggle = async () => {
  if (!favoriteFolderId.value) {
    listShowing.value = true
    return
  }
  if (saving) {
    return
  }
  if (loading.value || loadError.value || !aid) {
    listShowing.value = true
    return
  }
  const currentAid = aid
  const folderId = favoriteFolderId.value
  const folderName = selectedFolder.value?.title
  const wasFavorite = isFavorite.value
  saving = true
  try {
    const body = new URLSearchParams({
      rid: currentAid,
      type: '2',
      add_media_ids: wasFavorite ? '' : String(folderId),
      del_media_ids: wasFavorite ? String(folderId) : '',
      csrf: getCsrf(),
    })
    const response = await fetch('https://api.bilibili.com/x/v3/fav/resource/deal', {
      method: 'POST',
      body,
      credentials: 'include',
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    const json: BilibiliApiResponse = await response.json()
    if (json.code !== 0) {
      throw new Error(json.message)
    }
    if (aid === currentAid && favoriteFolderId.value === folderId) {
      isFavorite.value = !wasFavorite
      tipText.value = `${isFavorite.value ? '已添加至' : '已移出'}收藏夹: ${folderName}`
      tipShowing.value = true
      scheduleTipHide()
    }
  } catch (error) {
    logError(error)
  } finally {
    saving = false
  }
}

const setVideo = (id: string | undefined) => {
  aid = id
  syncFavoriteState()
}
const onDisplayModeChange = (value: DisplayMode) => (displayMode.value = value)
const onUseRbvpChange = (value: boolean) => {
  useRbvp.value = Boolean(componentsMap.rbvp) && getComponentSettings('rbvp').enabled && value
  if (!useRbvp.value) {
    show.value = true
  }
}
const onFavoriteFolderChange = (value: number) => {
  favoriteFolderId.value = value
  show.value = true
  syncFavoriteState()
}
addComponentListener('quickFavorite.displayMode', onDisplayModeChange)
addComponentListener('quickFavorite.useRbvp', onUseRbvpChange, true)
addComponentListener('quickFavorite.favoriteFolderID', onFavoriteFolderChange)
onBeforeUnmount(() => {
  requestId++
  removeComponentListener('quickFavorite.displayMode', onDisplayModeChange)
  removeComponentListener('quickFavorite.useRbvp', onUseRbvpChange)
  removeComponentListener('quickFavorite.favoriteFolderID', onFavoriteFolderChange)
})
defineExpose({ setVideo })
</script>
