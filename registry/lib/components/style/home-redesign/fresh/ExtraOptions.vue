<template>
  <div class="fresh-home-extra-options">
    <div class="fresh-home-extra-options-title">布局配置</div>
    <VLoading v-if="!loaded" />
    <div v-if="loaded" class="fresh-home-extra-options-tips">
      <div class="fresh-home-extra-options-tip">
        按住并拖动可以调整顺序, 打开换行后下一个元素将会另起一行.
      </div>
      <div class="fresh-home-extra-options-legends">
        <div class="fresh-home-extra-options-legend">
          <VIcon icon="mdi-arrow-expand-horizontal" :size="16" />
          <div class="fresh-home-extra-options-legend-text">可变宽度</div>
        </div>
        <div class="fresh-home-extra-options-legend">
          <VIcon icon="mdi-arrow-collapse-horizontal" :size="16" />
          <div class="fresh-home-extra-options-legend-text">固定宽度</div>
        </div>
        <div class="fresh-home-extra-options-legend">
          <VIcon icon="mdi-wrap" :size="16" />
          <div class="fresh-home-extra-options-legend-text">切换换行</div>
        </div>
        <div class="fresh-home-extra-options-legend">
          <VIcon icon="mdi-eye-outline" :size="16" />
          <div class="fresh-home-extra-options-legend-text">切换显示</div>
        </div>
      </div>
    </div>
    <div v-show="loaded" ref="sortList" class="fresh-home-extra-options-sort-list">
      <div
        v-for="item of sortedItems"
        :key="item.layoutItem.name"
        :data-name="item.layoutItem.name"
        class="fresh-home-extra-options-sort-item"
        :class="{ 'fresh-home-extra-options-sort-item-dimmed': item.layoutSettings.hidden }"
      >
        <VIcon
          v-if="item.layoutItem.grow"
          title="可变宽度"
          icon="mdi-arrow-expand-horizontal"
          class="fresh-home-extra-options-sort-item-type"
          :size="16"
        />
        <VIcon
          v-else
          icon="mdi-arrow-collapse-horizontal"
          class="fresh-home-extra-options-sort-item-type"
          title="固定宽度"
          :size="16"
        />
        <div class="fresh-home-extra-options-sort-item-name">{{ item.layoutItem.displayName }}</div>
        <div class="fresh-home-extra-options-sort-item-actions">
          <VButton
            type="transparent"
            title="切换换行"
            icon
            @click="toggleSetting(item.layoutItem, 'linebreak')"
          >
            <VIcon v-if="item.layoutSettings.linebreak" icon="mdi-wrap" :size="16" />
            <VIcon v-else icon="mdi-wrap-disabled" :size="16" />
          </VButton>
          <VButton
            type="transparent"
            title="切换显示"
            icon
            @click="toggleSetting(item.layoutItem, 'hidden')"
          >
            <VIcon v-if="item.layoutSettings.hidden" icon="mdi-eye-off-outline" :size="16" />
            <VIcon v-else icon="mdi-eye-outline" :size="16" />
          </VButton>
        </div>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import type Sortable from 'sortablejs'
import type { SortableEvent } from 'sortablejs'
import { SortableJSLibrary } from '@/core/runtime-library'
import { ascendingSort } from '@/core/utils/sort'
import { VLoading, VIcon, VButton } from '@/ui'
import type { FreshLayoutItem, FreshLayoutItemSettings } from './layouts/fresh-layout-item'
import { layouts } from './layouts/layouts'
import { freshHomeOptions } from './options'

interface SortItem {
  layoutItem: FreshLayoutItem
  layoutSettings: FreshLayoutItemSettings
}

const loaded = ref(false)
const sortedItems = ref<SortItem[]>([])
const sortList = ref<HTMLElement | null>(null)
let sortable: Sortable | null = null

const sortItems = () => {
  sortedItems.value = layouts
    .map(
      (layoutItem, index): SortItem => ({
        layoutItem,
        layoutSettings: {
          linebreak: false,
          order: index + 1,
          hidden: false,
          ...freshHomeOptions.layoutOptions[layoutItem.name],
        },
      }),
    )
    .sort(ascendingSort(it => it.layoutSettings.order))
}

const toggleSetting = (item: FreshLayoutItem, setting: 'linebreak' | 'hidden') => {
  const options = freshHomeOptions.layoutOptions[item.name]
  options[setting] = !options[setting]
  sortItems()
}

onMounted(async () => {
  const list = sortList.value
  if (!list) {
    throw new Error('Fresh home layout sort list is not mounted')
  }
  const Sortable = await SortableJSLibrary
  if (!sortList.value) {
    return
  }
  sortable = Sortable.create(list, {
    delay: 100,
    forceFallback: true,
    onEnd: (event: SortableEvent) => {
      const { layoutOptions } = freshHomeOptions
      Array.from(event.to.children).forEach((element, index) => {
        const name = (element as HTMLElement).getAttribute('data-name') as string
        ;(layoutOptions[name] as FreshLayoutItemSettings).order = index + 1
      })
      sortItems()
    },
  })
  sortItems()
  loaded.value = true
})

onBeforeUnmount(() => sortable?.destroy())
</script>
<style lang="scss">
@import 'common';

.fresh-home-extra-options {
  @include v-stretch(10px);
  padding: 4px 0;

  &-tips {
    @include v-stretch(4px);
  }
  &-tip {
    opacity: 0.6;
  }
  &-legends {
    @include h-center();
    column-gap: 6px;
    row-gap: 2px;
    flex-wrap: wrap;
  }
  &-legend {
    @include h-center(4px);
  }
  .mdi-arrow-expand-horizontal {
    &,
    & ~ .fresh-home-extra-options-legend-text {
      color: #a875ff;
    }
  }
  .mdi-arrow-collapse-horizontal {
    &,
    & ~ .fresh-home-extra-options-legend-text {
      color: #009fd9;
    }
  }
  &-sort-list {
    @include h-stretch();
    gap: 6px;
    flex-wrap: wrap;
  }
  &-sort-item {
    @include h-center(4px);
    @include border-card();
    @include shadow();
    padding: 2px 4px 2px 8px;
    transition: border-color 0.2s ease-out;
    user-select: none;
    body.dark &:hover,
    &:hover {
      border-color: var(--theme-color);
      cursor: move;
    }
    &-dimmed {
      opacity: 0.5;
    }
    &-actions {
      @include h-center();
      flex-grow: 1;
      justify-content: flex-end;
    }
  }
}
</style>
