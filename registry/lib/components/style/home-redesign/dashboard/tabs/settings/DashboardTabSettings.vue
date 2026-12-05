<template>
  <section class="dashboard-home-tab-content dashboard-home-tab-settings" aria-label="仪表盘设置">
    <DashboardGeneralSettings />
    <div
      class="dashboard-home-tab-settings-scroll"
      role="region"
      aria-labelledby="dashboard-home-tab-settings-title"
      tabindex="0"
    >
      <table aria-labelledby="dashboard-home-tab-settings-title">
        <thead>
          <tr>
            <th id="dashboard-home-tab-settings-title" scope="col">标签页设置</th>
            <th scope="col">显示</th>
            <th scope="col">卡片布局</th>
            <th scope="col">行列数</th>
            <th scope="col">按日期分组</th>
            <th scope="col">排序</th>
          </tr>
        </thead>
        <tbody ref="tableBody">
          <tr v-for="(row, index) in rows" :key="row.tab.id" :data-tab-id="row.tab.id">
            <th scope="row">{{ row.tab.name }}</th>
            <td>
              <SwitchBox
                :checked="row.shown"
                :aria-label="'显示「' + row.tab.name + '」'"
                @change="changeVisibility(row, $event)"
              />
            </td>
            <td>
              <VDropdown
                v-if="row.layoutOption"
                :value="row.layout"
                :items="layouts"
                :aria-label="'「' + row.tab.name + '」卡片布局'"
                @change="changeLayout(row, $event)"
              >
                <template #item="{ item }">{{ item }}</template>
              </VDropdown>
              <span v-else-if="row.layout">{{ row.layout }}</span>
            </td>
            <td>
              <VSlider
                v-if="row.trackCountOption"
                class="dashboard-home-tab-settings-track-count"
                :max="maxTrackCount"
                :value="row.trackCount ?? 0"
                :aria-label="'「' + row.tab.name + '」的行列数'"
                :aria-valuemin="0"
                :aria-valuemax="maxTrackCount"
                :aria-valuenow="row.trackCount ?? 0"
                :aria-valuetext="formatTrackCount(row.trackCount ?? 0)"
                :display-fun="formatTrackCount"
                @change="changeTrackCount(row, $event)"
              />
            </td>
            <td>
              <SwitchBox
                v-if="row.dateGroupingOption"
                :checked="row.groupByDate"
                :aria-label="'「' + row.tab.name + '」按日期分组'"
                @change="changeDateGrouping(row, $event)"
              />
            </td>
            <td>
              <div class="dashboard-home-tab-settings-order">
                <span
                  v-if="dragEnabled"
                  class="dashboard-home-tab-settings-drag-handle"
                  title="拖动排序"
                  aria-hidden="true"
                >
                  <VIcon icon="mdi-drag-vertical" />
                </span>
                <VButton
                  title="上移"
                  :aria-label="'上移「' + row.tab.name + '」'"
                  :disabled="index === 0"
                  @click="moveTab(row.tab.id, -1)"
                >
                  <VIcon icon="mdi-arrow-up" :size="16" aria-hidden="true" />
                </VButton>
                <VButton
                  title="下移"
                  :aria-label="'下移「' + row.tab.name + '」'"
                  :disabled="index === rows.length - 1"
                  @click="moveTab(row.tab.id, 1)"
                >
                  <VIcon icon="mdi-arrow-down" :size="16" aria-hidden="true" />
                </VButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <footer class="dashboard-home-tab-settings-actions">
      <VButton :disabled="!hasCustomOrder" @click="resetOrder">恢复默认顺序</VButton>
      <VButton @click="restoreSettings">恢复全部默认设置</VButton>
    </footer>
  </section>
</template>

<script setup lang="ts">
import type Sortable from 'sortablejs'
import type { SortableEvent } from 'sortablejs'
import { inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { SortableJSLibrary } from '@/core/runtime-library'
import { SwitchBox, VButton, VDropdown, VIcon, VSlider } from '@/ui'
import {
  LayoutOption,
  maxTrackCount,
  resetDashboardOptions,
  setDashboardOption,
} from '../../options'
import DashboardGeneralSettings from './DashboardGeneralSettings.vue'
import { dashboardTabSettingsKey, type DashboardTabSettingsRow } from './use-dashboard-tab-settings'

const { rows, hasCustomOrder, moveTab, resetOrder, setVisibility } = inject(dashboardTabSettingsKey)
const layouts = Object.values(LayoutOption)
const tableBody = ref<HTMLTableSectionElement>()
const dragEnabled = ref(false)
let sortable: Sortable

const changeVisibility = ({ tab }: DashboardTabSettingsRow, shown: boolean) => {
  setVisibility(tab.id, shown)
}

const changeLayout = ({ layoutOption }: DashboardTabSettingsRow, value: LayoutOption) => {
  if (layoutOption) {
    setDashboardOption(layoutOption, value)
  }
}

const formatTrackCount = (value: number) => (value ? String(value) : '自动')

const changeTrackCount = ({ trackCountOption }: DashboardTabSettingsRow, value: number) => {
  if (trackCountOption) {
    setDashboardOption(trackCountOption, value)
  }
}

const changeDateGrouping = (
  { dateGroupingOption }: DashboardTabSettingsRow,
  groupByDate: boolean,
) => {
  if (dateGroupingOption) {
    setDashboardOption(dateGroupingOption, groupByDate)
  }
}

const restoreSettings = () => {
  if (window.confirm('将仪表盘的全部设置恢复为默认值，包括标签页顺序和显示状态？')) {
    resetDashboardOptions()
  }
}

const finishDrag = ({ from, item, oldIndex, newIndex }: SortableEvent) => {
  if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) {
    return
  }
  const row = rows.value[oldIndex]
  // Restore Vue's previous DOM order before applying the saved order through keyed rows.
  const previousSibling = from.children[oldIndex + (newIndex < oldIndex ? 1 : 0)]
  from.insertBefore(item, previousSibling ?? null)
  if (row?.tab.id === item.dataset.tabId) {
    moveTab(row.tab.id, newIndex - oldIndex)
  }
}

onMounted(async () => {
  const Sortable = await SortableJSLibrary.then(
    library => library,
    () => undefined,
  ).catch(error => {
    console.warn('Dashboard Home tab dragging is unavailable', error)
    return undefined
  })
  const body = tableBody.value
  if (Sortable && body?.isConnected) {
    sortable = Sortable.create(body, {
      draggable: 'tr',
      handle: '.dashboard-home-tab-settings-drag-handle',
      ghostClass: 'dashboard-home-tab-settings-drag-target',
      direction: 'vertical',
      onEnd: finishDrag,
    })
    dragEnabled.value = true
  }
})

onBeforeUnmount(() => sortable?.destroy())
</script>
