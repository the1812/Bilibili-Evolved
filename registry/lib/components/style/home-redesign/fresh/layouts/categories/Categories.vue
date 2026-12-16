<template>
  <div class="fresh-home-categories">
    <div class="fresh-home-header">
      <div class="fresh-home-header-title">分区</div>
      <div class="fresh-home-header-center-area">
        <div class="fresh-home-header-tabs">
          <div ref="tabsElement" class="default-tabs">
            <div
              v-for="t of tabs"
              :key="t.name"
              :data-name="t.name"
              class="default-tab"
              :class="{ selected: t === selectedTab }"
              @click="selectTab(t)"
            >
              <div class="default-tab-name">
                {{ t.displayName }}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="fresh-home-header-pagination">
        <VButton
          icon
          :title="isReordering ? '完成排序' : '排序'"
          :disabled="loadingSortable"
          @click="toggleReorder"
        >
          <VIcon :icon="isReordering ? 'mdi-check' : 'mdi-swap-horizontal'" :size="18" />
        </VButton>
      </div>
    </div>
    <div class="fresh-home-categories-content">
      <component :is="content" :region="selectedTab" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue'
import type Sortable from 'sortablejs'
import type { SortableEvent } from 'sortablejs'
import type { ArrayContent } from '@/core/common-types'
import { SortableJSLibrary } from '@/core/runtime-library'
import { ascendingSort } from '@/core/utils/sort'
import { VButton, VIcon } from '@/ui'
import { freshHomeOptions } from '../../options'
import { linkOnlyNames, supportedCategories } from './filter'
import { getContent } from './content/content'

const categoryTabs = Object.entries(supportedCategories).map(([name, category]) => ({
  id: category.code as number,
  name,
  displayName: name,
  category,
  href: category.link,
  linkOnly: linkOnlyNames.includes(name),
}))
type TabType = ArrayContent<typeof categoryTabs>
const orderMap = (freshHomeOptions.categoriesOrder ?? {}) as Record<string, number>
const tabs = ref([...categoryTabs].sort(ascendingSort(t => orderMap[t.name])))
const isReordering = ref(false)
const loadingSortable = ref(false)
const sortable = ref<Sortable | null>(null)
const tabsElement = ref<HTMLElement | null>(null)
const selectedTab = ref(tabs.value.find(t => !t.linkOnly) ?? tabs.value[0])
const content = shallowRef(getContent(selectedTab.value.name))

const toggleReorder = async () => {
  if (loadingSortable.value) {
    return
  }
  if (!sortable.value) {
    loadingSortable.value = true
    try {
      const Sortable = await SortableJSLibrary
      const element = tabsElement.value
      if (!element) {
        return
      }
      sortable.value = Sortable.create(element, {
        disabled: true,
        forceFallback: true,
        animation: 200,
        easing: 'ease',
        onEnd: (event: SortableEvent) => {
          const newOrder = Object.fromEntries(
            [...event.to.children].map((child, index) => [
              (child as HTMLElement).getAttribute('data-name') as string,
              index + 1,
            ]),
          )
          tabs.value.sort(ascendingSort(tab => newOrder[tab.name]))
          freshHomeOptions.categoriesOrder = newOrder
        },
      })
    } finally {
      loadingSortable.value = false
    }
  }
  isReordering.value = !isReordering.value
  sortable.value.option('disabled', !isReordering.value)
}

const selectTab = (tab: TabType) => {
  if (isReordering.value) {
    return
  }
  // 无内容流的页面入口直接打开链接
  if (tab.linkOnly || selectedTab.value === tab) {
    window.open(tab.href, '_blank')
    return
  }
  selectedTab.value = tab
  content.value = getContent(tab.name)
}

onBeforeUnmount(() => sortable.value?.destroy())
</script>
<style lang="scss">
@import 'common';

.fresh-home-categories {
  @include v-stretch();
  --fresh-home-categories-column-gap: 28px;
  --fresh-home-categories-header-gap: 12px;
  .default-tabs > .default-tab.sortable-ghost {
    opacity: 0;
  }
  &-content {
    font-size: 14px;
  }
}
</style>
