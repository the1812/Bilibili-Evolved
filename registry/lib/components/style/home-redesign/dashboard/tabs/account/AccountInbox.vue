<template>
  <div class="dashboard-home-account-inbox">
    <section class="dashboard-home-account-card" :aria-busy="countsLoading">
      <header class="dashboard-home-account-panel-heading">
        <h2>未读消息</h2>
        <a :href="dashboardUrls.messageCenter" target="_blank" rel="noopener"> 前往消息中心 </a>
      </header>
      <ul v-if="counts || !countsLoading" class="dashboard-home-account-list" role="list">
        <li v-for="(category, key) in inboxCategories" :key="key">
          <VButton
            type="transparent"
            class="dashboard-home-account-row dashboard-home-inbox-category"
            :aria-expanded="selected === key ? 'true' : 'false'"
            :aria-controls="selected === key ? 'dashboard-home-inbox-details' : undefined"
            :disabled="reading"
            @click="selectCategory(key)"
          >
            <span class="dashboard-home-account-row-text">{{ category.label }}</span>
            <strong>{{ counts?.[key] ?? '—' }}</strong>
          </VButton>
        </li>
      </ul>
      <div v-if="(countsLoading && !counts) || countsFailed" role="status">
        <VLoading v-if="countsLoading" role="progressbar" aria-label="正在加载未读消息数" />
        <VEmpty v-else>未读消息数加载失败</VEmpty>
      </div>
    </section>

    <section
      v-if="selected"
      id="dashboard-home-inbox-details"
      class="dashboard-home-account-card"
      :aria-busy="loading || reading"
    >
      <header class="dashboard-home-account-panel-heading">
        <h2>{{ inboxCategories[selected].label }}</h2>
        <a
          :href="inboxCategories[selected].url"
          :aria-label="`查看全部消息（${inboxCategories[selected].label}）`"
          target="_blank"
          rel="noopener"
        >
          查看全部
        </a>
      </header>
      <p v-if="confirmLoad && !loading" class="dashboard-home-inbox-text">
        加载后，B 站可能会将这些消息标为已读。
      </p>
      <div v-if="loading || failed || confirmLoad" role="status">
        <VButton v-if="confirmLoad" :disabled="loading" @click="loadSelected">
          <template v-if="loading">正在加载消息</template>
          <template v-else-if="failed">消息加载失败，重试</template>
          <template v-else>加载消息</template>
        </VButton>
        <VLoading v-else-if="loading" role="progressbar" aria-label="正在加载消息" />
        <VEmpty v-else>消息加载失败</VEmpty>
      </div>
      <ul v-if="page?.entries.length" class="dashboard-home-account-list" role="list">
        <li v-for="entry in page.entries" :key="entry.id" class="dashboard-home-inbox-entry">
          <div class="dashboard-home-inbox-entry-heading">
            <component
              :is="entry.url ? 'a' : 'strong'"
              class="dashboard-home-inbox-entry-title"
              :href="entry.url"
              :target="entry.url ? '_blank' : undefined"
              :rel="entry.url ? 'noopener' : undefined"
            >
              {{ entry.title }}
            </component>
            <time
              v-if="entry.timestamp"
              class="dashboard-home-account-muted"
              :datetime="new Date(entry.timestamp).toISOString()"
              :title="formatDateTime(new Date(entry.timestamp))"
            >
              {{ formatDateTimeLabel(new Date(entry.timestamp)) }}
            </time>
          </div>
          <p v-if="entry.text" class="dashboard-home-inbox-text" v-text="entry.text" />
          <p
            v-if="entry.context"
            class="dashboard-home-inbox-text dashboard-home-account-muted"
            v-text="entry.context"
          />
          <div v-if="entry.unread > 0" class="dashboard-home-inbox-actions">
            <span>{{ entry.unread }} 条未读</span>
            <AsyncButton
              v-if="entry.acknowledgement"
              :disabled="reading"
              :aria-label="`标为已读（${entry.title}）`"
              @click="markRead(entry)"
            >
              标为已读
            </AsyncButton>
          </div>
        </li>
      </ul>
      <VEmpty v-else-if="!loading && !failed && !confirmLoad">暂无消息</VEmpty>
      <AsyncButton v-if="page?.noticeCursor" :disabled="reading" @click="markRead()">
        将系统通知标为已读
      </AsyncButton>
    </section>
  </div>
</template>

<script setup lang="ts">
import { formatDateTime } from '@/core/utils/formatters'
import { AsyncButton, VButton, VEmpty, VLoading } from '@/ui'
import { formatDateTimeLabel } from '../../shared/format-date'
import { dashboardUrls } from '../../shared/urls'
import { inboxCategories } from './inbox-categories'
import { useAccountInbox } from './use-account-inbox'

const {
  counts,
  countsLoading,
  countsFailed,
  selected,
  page,
  loading,
  failed,
  confirmLoad,
  reading,
  refreshInbox,
  selectCategory,
  loadSelected,
  markRead,
} = useAccountInbox()

defineExpose({ refreshInbox })
</script>
