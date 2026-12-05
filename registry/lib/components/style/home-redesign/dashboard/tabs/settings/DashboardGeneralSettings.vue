<template>
  <section
    class="dashboard-home-general-settings"
    aria-labelledby="dashboard-home-general-settings-title"
  >
    <h2 id="dashboard-home-general-settings-title">通用设置</h2>
    <div class="dashboard-home-general-settings-options">
      <div class="dashboard-home-general-setting">
        <strong id="dashboard-home-default-tab-label">{{ metadata.defaultTab.displayName }}</strong>
        <VDropdown
          v-model="defaultTab"
          :items="defaultTabs"
          aria-labelledby="dashboard-home-default-tab-label"
        >
          <template #item="{ item }">{{ item }}</template>
        </VDropdown>
      </div>
      <div class="dashboard-home-general-setting">
        <SwitchBox v-model="rememberTabInUrl" aria-labelledby="dashboard-home-remember-tab-label" />
        <span id="dashboard-home-remember-tab-label">
          {{ metadata.rememberTabInUrl.displayName }}
        </span>
      </div>
    </div>
    <fieldset class="dashboard-home-general-settings-preview">
      <legend>首页内预览</legend>
      <div class="dashboard-home-general-settings-options">
        <CheckBox
          v-for="option in previewOptions"
          :key="option.name"
          v-model="option.enabled.value"
          class="dashboard-home-general-setting"
        >
          {{ metadata[option.name].displayName }}
        </CheckBox>
      </div>
    </fieldset>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { CheckBox, SwitchBox, VDropdown } from '@/ui'
import {
  dashboardHomeOptionsMetadata as metadata,
  dashboardLinkPreviewOptions,
  setDashboardOption,
  useDashboardOption,
  type DashboardHomeOptions,
} from '../../options'

const bindOption = <K extends keyof DashboardHomeOptions>(name: K) => {
  const option = useDashboardOption(name)
  return computed({
    get: () => option.value,
    set: value => setDashboardOption(name, value),
  })
}

const defaultTab = bindOption('defaultTab')
const defaultTabs = Object.values(metadata.defaultTab.dropdownEnum)
const rememberTabInUrl = bindOption('rememberTabInUrl')
const previewOptions = Object.values(dashboardLinkPreviewOptions).map(name => ({
  name,
  enabled: bindOption(name),
}))
</script>
