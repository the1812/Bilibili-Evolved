<template>
  <nav class="dashboard-home-tab-content dashboard-home-sitemap" aria-label="哔哩哔哩站点地图">
    <section
      v-for="{ id, title, links } in sections"
      :key="id"
      class="dashboard-home-sitemap-section"
      :class="{ 'is-wide': id === 'channels' }"
    >
      <h2>{{ title }}</h2>
      <SitemapLinkList :links="links" />
    </section>
  </nav>
</template>

<script setup lang="ts">
import { getUID } from '@/core/utils'
import SitemapLinkList from './SitemapLinkList.vue'
import { getSitemapSections } from './sitemap-links'

const sections = getSitemapSections(getUID())
</script>
