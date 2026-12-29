<template>
  <span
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
        <div class="quick-favorite-panel-title">快速收藏夹</div>
        <VButton class="quick-favorite-panel-close" type="transparent" @click="listShowing = false">
          <VIcon icon="close" :size="18" />
        </VButton>
      </div>
      <div v-if="useRbvp && !loadError" class="quick-favorite-panel-message">
        由 RBVP 管理：{{ selectedFolder?.title || '未选择' }}
      </div>
      <template v-else>
        <TextBox v-model="search" class="quick-favorite-panel-search" placeholder="搜索收藏夹" />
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
        <div v-else class="quick-favorite-panel-list">
          <div
            v-for="folder in filteredFolders"
            :key="folder.id"
            class="quick-favorite-panel-item"
            :title="folder.title"
            :class="{ selected: folder.id === favoriteFolderId }"
            @click="selectFolder(folder.id)"
          >
            {{ folder.title }}
          </div>
        </div>
      </template>
    </VPopup>
    <transition name="quick-favorite-tip" @after-leave="tipText = ''">
      <div v-show="tipShowing" class="quick-favorite-tip">{{ tipText }}</div>
    </transition>
  </span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { createPopper } from '@popperjs/core'
import { componentsMap } from '@/components/component'
import { bilibiliApi, getJsonWithCredentials } from '@/core/ajax'
import { sizeChange } from '@/core/observer'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { getCsrf, getUID } from '@/core/utils'
import { logError } from '@/core/utils/log'
import { TextBox, VButton, VEmpty, VIcon, VLoading, VPopup } from '@/ui'
import { DisplayMode, Options } from './options'

interface FavoriteFolder {
  id: number
  title: string
  fav_state: number
}

const { options } = getComponentSettings<Options>('quickFavorite')
const root = ref<HTMLElement>(null)
const panel = ref<InstanceType<typeof VPopup>>(null)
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
  return keyword
    ? folders.value.filter(folder => folder.title.toLocaleLowerCase().includes(keyword))
    : folders.value
})
const scheduleTipHide = lodash.debounce(() => (tipShowing.value = false), 2000)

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
    const { list } = await bilibiliApi<{ list: FavoriteFolder[] | null }>(
      getJsonWithCredentials(
        `https://api.bilibili.com/x/v3/fav/folder/created/list-all?type=2&rid=${currentAid}&up_mid=${getUID()}`,
      ),
      '获取收藏夹失败',
      false,
    )
    if (currentRequest !== requestId) {
      return
    }
    folders.value = list || []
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

const selectFolder = (id: number) => {
  if (favoriteFolderId.value !== id) {
    options.favoriteFolderID = id
  }
  listShowing.value = false
}

const toggle = async () => {
  if (saving) {
    return
  }
  if (!favoriteFolderId.value || loading.value || loadError.value || !aid) {
    listShowing.value = true
    return
  }
  const currentAid = aid
  const folderId = favoriteFolderId.value
  const folderName = selectedFolder.value?.title
  const wasFavorite = isFavorite.value
  saving = true
  try {
    const response = await fetch('https://api.bilibili.com/x/v3/fav/resource/deal', {
      method: 'POST',
      body: new URLSearchParams({
        rid: currentAid,
        type: '2',
        add_media_ids: wasFavorite ? '' : String(folderId),
        del_media_ids: wasFavorite ? String(folderId) : '',
        csrf: getCsrf(),
      }),
      credentials: 'include',
    })
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }
    await bilibiliApi(response.json(), '快速收藏失败', false)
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

watch(
  listShowing,
  (listOpen, _, onCleanup) => {
    if (!listOpen) {
      search.value = ''
      return
    }
    if (!loading.value && (loadError.value || (!useRbvp.value && folders.value.length === 0))) {
      syncFavoriteState()
    }
    const element = panel.value.$el as HTMLElement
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
            const { top, bottom } = root.value.getBoundingClientRect()
            element.style.maxHeight = `${Math.max(0, top - 16, window.innerHeight - bottom - 16)}px`
          },
        },
      ],
    })
    const [observer] = sizeChange([root.value, element], () => popper.update())
    onCleanup(() => {
      observer.disconnect()
      popper.destroy()
      element.style.maxHeight = ''
    })
  },
  { flush: 'post' },
)

const onDisplayModeChange = (value: DisplayMode) => (displayMode.value = value)
const onUseRbvpChange = (value: boolean) => {
  useRbvp.value = Boolean(componentsMap.rbvp) && getComponentSettings('rbvp').enabled && value
}
const onFavoriteFolderChange = (value: number) => {
  favoriteFolderId.value = value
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

<style lang="scss" scoped>
@import 'common';
@import './font';

.quick-favorite {
  margin-right: 28px !important;
  position: relative;
  font-size: 14px;
  width: auto !important;

  @mixin icon-only {
    margin-right: max(calc(min(11vw, 11vh) - 117.2px), 6px) !important;
    .text {
      display: none;
    }
  }
  &.icon-only {
    @include icon-only;
  }
  &:not(.icon-and-text) {
    @media screen and (max-width: 1340px), (max-height: 750px) {
      @include icon-only;
    }
  }
  &-icon {
    font-family: 'quick-favorite' !important;
    font-size: 28px;
    display: inline-block;
    font-style: normal;
    line-height: 1;
    @media (min-width: 1681px) {
      font-size: 36px;
    }
    &:after {
      content: '\ea01';
    }
    .video-toolbar-v1 & {
      transform: translateY(1px);
    }
    .video-toolbar-left & {
      margin-right: 8px;
    }
  }
  & &-panel {
    @include popup();
    @include v-stretch();
    width: 300px;
    max-width: calc(100vw - 16px);
    z-index: 1000;
    line-height: normal;
    overflow: hidden;
    padding: 14px;
    text-align: left;
    cursor: default;
    &-header {
      @include h-center(12px);
      justify-content: space-between;
      margin-bottom: 12px;
    }
    &-title {
      @include semi-bold();
      font-size: 15px;
    }
    &-close {
      padding: 4px;
    }
    &-message {
      @include h-center(8px);
      justify-content: center;
      min-height: 48px;
      color: var(--be-color-text-placeholder, #9499a0);
    }
    &-search {
      flex: 0 0 32px;
      margin-bottom: 8px;
      &.be-textbox ::v-deep input[type='text'] {
        padding: 4px 10px;
      }
    }
    &-list {
      min-height: 0;
      max-height: 280px;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    &-item {
      @include single-line();
      padding: 9px 10px;
      border-radius: 6px;
      cursor: pointer;
      &:hover {
        background: var(--be-color-highlight-bg-hover, #8882);
      }
      &.selected {
        background: var(--theme-color-10);
        color: var(--theme-color);
      }
    }
  }
  & &-tip {
    @include absolute-h-center();
    top: calc(100% + 8px);
    z-index: 1000;
    padding: 8px;
    border-radius: 4px;
    background: #000d;
    color: #eee;
    line-height: normal;
    white-space: nowrap;
    pointer-events: none;
    &-enter-active,
    &-leave-active {
      transition: opacity 0.2s ease-out;
    }
    &-enter,
    &-leave-to {
      opacity: 0;
    }
  }
}
</style>
