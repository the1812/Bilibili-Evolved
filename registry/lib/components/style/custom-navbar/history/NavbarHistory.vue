<template>
  <div class="custom-navbar-history-list">
    <div class="header">
      <div class="header-row">
        <div class="search">
          <TextBox :text="search" placeholder="搜索" linear @change="searchChanged"></TextBox>
        </div>
        <div class="operations">
          <div class="operation">
            <VButton title="刷新" round @click="reloadHistoryItems()">
              <VIcon icon="mdi-refresh" :size="16"></VIcon>
            </VButton>
          </div>
          <div class="operation" @click="toggleHistoryPause">
            <VButton v-if="!paused" title="暂停记录历史" round>
              <VIcon icon="mdi-pause" :size="14"></VIcon>
            </VButton>
            <VButton v-else title="继续记录历史" round>
              <VIcon icon="mdi-play" :size="14"></VIcon>
            </VButton>
          </div>
          <a class="operation" target="_blank" href="https://www.bilibili.com/history">
            <VButton title="查看更多" round>
              <VIcon icon="mdi-dots-horizontal" :size="18"></VIcon>
            </VButton>
          </a>
        </div>
      </div>
      <div class="header-row">
        <div class="row-title">过滤:</div>
        <div class="type-filters">
          <div v-for="t of types" :key="t.name" class="type-filter">
            <RadioButton
              :class="{ checked: t.checked }"
              :checked="t.checked"
              @change="toggleTypeFilter(t)"
            >
              {{ t.displayName }}
            </RadioButton>
          </div>
        </div>
      </div>
    </div>
    <div class="content">
      <VLoading v-if="loading"></VLoading>
      <VEmpty v-else-if="!groups.length && !hasMorePage"></VEmpty>
      <transition-group v-else name="cards" tag="div" class="cards">
        <div v-for="g of groups" :key="g.name" class="time-group">
          <div class="time-group-name">
            {{ g.name }}
          </div>
          <transition-group name="time-group" tag="div" class="time-group-items">
            <div v-for="h of g.items" :key="h.key" class="time-group-item">
              <a class="history-cover-container" target="_blank" :href="h.url">
                <DpiImage
                  class="cover"
                  :src="h.cover"
                  :size="{ width: 160, height: 110 }"
                  placeholder-image
                ></DpiImage>
                <div
                  v-if="h.progress"
                  class="progress"
                  :style="{ width: h.progress * 100 + '%' }"
                ></div>
                <div v-if="h.page && h.pages > 1" class="floating pages">
                  {{ h.page }}P / {{ h.pages }}P
                </div>
              </a>
              <a class="title" target="_blank" :href="h.url" :title="h.title">{{
                h.title || h.upName + '的直播间'
              }}</a>
              <a
                class="up"
                target="_blank"
                :href="h.type === 'pgc' || !h.upID ? h.url : 'https://space.bilibili.com/' + h.upID"
                :title="h.upName"
              >
                <DpiImage
                  v-if="h.upFaceUrl"
                  class="up-face"
                  :size="18"
                  :src="h.upFaceUrl"
                ></DpiImage>
                <div class="up-name">{{ h.upName }}</div>
              </a>
              <div class="history-info">
                <div v-if="h.progressText" class="progress-number">
                  {{ h.progress >= 0.95 ? '已看完' : h.progressText }}
                </div>
                <div
                  v-if="h.liveStatus !== undefined"
                  class="duration live-status"
                  :class="{ on: h.liveStatus === 1 }"
                >
                  {{ h.liveStatus === 1 ? '直播中' : '未开播' }}
                </div>
                <span
                  v-if="h.progressText || h.liveStatus !== undefined"
                  class="history-info-separator"
                  >|</span
                >
                <div v-if="h.timeText" class="time" :title="new Date(h.viewAt).toLocaleString()">
                  {{ h.timeText }}
                </div>
              </div>
            </div>
          </transition-group>
        </div>
        <ScrollTrigger
          v-if="canNextPage"
          key="scroll-trigger"
          @trigger="canNextPage && nextPage()"
        ></ScrollTrigger>
        <VButton
          v-else-if="nextAction"
          key="next-action"
          class="next-action"
          :disabled="loadingMore"
          @click="nextPage()"
        >
          {{ loadingMore ? '加载中' : nextAction === 'retry' ? '加载失败，点击重试' : '加载更多' }}
        </VButton>
      </transition-group>
    </div>
  </div>
</template>
<script lang="ts">
import { bilibiliApi, getJsonWithCredentials, postTextWithCredentials } from '@/core/ajax'
import { getCsrf } from '@/core/utils'
import { descendingSort } from '@/core/utils/sort'
import {
  VButton,
  VIcon,
  RadioButton,
  TextBox,
  VLoading,
  VEmpty,
  ScrollTrigger,
  DpiImage,
} from '@/ui'
import { popperMixin } from '../mixins'
import {
  navbarFilterTypes,
  TypeFilter,
  HistoryItem,
  getHistoryItems,
  group,
  HistoryCursor,
} from './types'

export default Vue.extend({
  components: {
    VButton,
    VIcon,
    RadioButton,
    TextBox,
    VLoading,
    VEmpty,
    ScrollTrigger,
    DpiImage,
  },
  mixins: [popperMixin],
  data() {
    return {
      types: navbarFilterTypes.map(type => ({ ...type })),
      search: '',
      pn: 1,
      cursor: undefined as HistoryCursor | undefined,
      seenCursors: new Set<string>(),
      cards: [] as HistoryItem[],
      loading: true,
      loadingMore: false,
      hasMorePage: true,
      nextAction: '' as '' | 'more' | 'retry',
      requestId: 0,
      searchTimer: undefined as ReturnType<typeof setTimeout> | undefined,
      paused: false,
    }
  },
  computed: {
    groups() {
      return group(this.cards)
    },
    canNextPage() {
      return !this.loading && this.hasMorePage && !this.nextAction
    },
  },
  async created() {
    this.reloadHistoryItems()
    await this.updateHistoryPauseState()
  },
  beforeDestroy() {
    clearTimeout(this.searchTimer)
    this.requestId++
  },
  methods: {
    searchChanged(value: string) {
      const keywordChanged = value.trim() !== this.search.trim()
      this.search = value
      if (keywordChanged) {
        this.reloadHistoryItems(true)
      }
    },
    toggleTypeFilter(typeFilter: TypeFilter) {
      this.types.forEach(t => (t.checked = t.name === typeFilter.name))
      this.reloadHistoryItems()
    },
    reloadHistoryItems(debounce = false) {
      // 输入时立即废弃旧请求，仅延迟新请求的发送。
      this.requestId++
      clearTimeout(this.searchTimer)
      this.cards = []
      this.pn = 1
      this.cursor = undefined
      this.seenCursors.clear()
      this.hasMorePage = true
      this.loading = true
      this.loadingMore = false
      this.nextAction = ''
      if (debounce) {
        this.searchTimer = setTimeout(() => this.nextPage(true), 200)
      } else {
        this.nextPage(true)
      }
    },
    async nextPage(initial = false) {
      if ((!initial && this.loading) || this.loadingMore || !this.hasMorePage) {
        return
      }
      const { requestId } = this
      const keyword = this.search.trim()
      const type = this.types.find(t => t.checked)
      this.loadingMore = !initial
      try {
        // 筛选后整页为空时最多连续取三页，避免自动扫描全部历史记录。
        for (let attempt = 0; attempt < 3; attempt++) {
          const page = await getHistoryItems({ type, keyword, pn: this.pn, cursor: this.cursor })
          if (requestId !== this.requestId) {
            return
          }
          this.hasMorePage = page.hasMore
          if (keyword) {
            this.pn++
          } else if (page.nextCursor) {
            const key = JSON.stringify(page.nextCursor)
            this.hasMorePage = !this.seenCursors.has(key)
            this.seenCursors.add(key)
            this.cursor = page.nextCursor
          }
          const cards = lodash.uniqBy<HistoryItem>(
            this.cards.concat(page.items).sort(descendingSort((item: HistoryItem) => item.viewAt)),
            item => item.key,
          )
          if (cards.length > this.cards.length || !this.hasMorePage) {
            this.cards = cards
            this.nextAction = ''
            return
          }
        }
        this.nextAction = 'more'
      } catch {
        if (requestId === this.requestId) {
          this.nextAction = 'retry'
        }
      } finally {
        if (requestId === this.requestId) {
          this.loading = false
          this.loadingMore = false
        }
      }
    },
    async updateHistoryPauseState() {
      const result = await bilibiliApi(
        getJsonWithCredentials('https://api.bilibili.com/x/v2/history/shadow'),
      )
      /*
        result == true: 暂停
        result == {}: 没暂停
      */
      this.paused = result === true
    },
    async toggleHistoryPause() {
      const targetState = !this.paused
      try {
        this.paused = targetState
        await postTextWithCredentials(
          'https://api.bilibili.com/x/v2/history/shadow/set',
          new URLSearchParams({
            csrf: getCsrf(),
            switch: targetState.toString(),
          }).toString(),
        )
      } catch (error) {
        this.paused = !targetState
      }
    },
  },
})
</script>
<style lang="scss">
@import 'common';
@import '../popup';

.custom-navbar-history-list {
  width: 400px;
  @include navbar-popup-height();
  font-size: 12px;
  padding: 0;
  margin: 0;
  @include v-stretch();
  justify-content: center;
  @mixin items-animation {
    &-enter,
    &-leave-to {
      opacity: 0;
      transform: translateY(-16px) scale(0.9);
    }
    &-leave-active {
      transition: 0.24s cubic-bezier(0.22, 0.61, 0.36, 1);
      position: absolute;
    }
  }
  @mixin round-button($size: 26px) {
    width: $size;
    height: $size;
    box-sizing: border-box;
  }
  .header {
    @include v-stretch(6px);
    margin: 16px 12px 4px 12px;
    .header-row {
      @include h-stretch(8px);
      .row-title {
        @include h-center();
      }
    }
    .type-filters {
      @include h-center(6px);
      .type-filter {
        .be-button {
          padding: 4px 8px 4px 6px;
          // color: #8888;
          // .be-icon {
          //   margin-right: 6px;
          // }
          // &.checked {
          //   color: inherit;
          // }
        }
      }
    }
    .search {
      flex: 1;
      .be-textbox {
        height: 100%;
      }
    }
    .operations {
      @include h-center(8px);
      .operation {
        .be-button {
          @include round-button();
        }
      }
    }
  }
  .content {
    @include v-stretch();
    @include no-scrollbar();
    justify-content: space-between;
    flex-grow: 1;
    .be-scroll-trigger,
    .be-empty,
    .be-loading {
      align-self: center;
      text-align: center;
      margin: 12px 0;
    }
    .cards {
      @include items-animation();
      flex: 1;
      scroll-behavior: smooth;
      position: relative;
      @include no-scrollbar();
      padding-bottom: 12px;
      .next-action {
        margin: 12px;
      }
      .empty-tip {
        text-align: center;
      }
      .time-group {
        // padding-bottom: 16px;
        @include items-animation();
        &-name {
          padding: 8px 12px;
          font-size: 12px;
          position: sticky;
          top: 0;
          z-index: 1;
          background-color: #fff;
          body.dark & {
            background-color: var(--be-color-popup-bg, #222);
          }
        }
        &-items {
          padding: 0 12px;
          .floating {
            @include round-bar(16);
            @include h-center();
            background-color: #000c;
            color: white;
            justify-content: center;
            position: absolute;
            font-size: 11px;
            padding: 2px 4px;
            &.pages {
              bottom: 4px;
              right: 4px;
            }
          }
          .time-group-item {
            display: grid;
            grid-template:
              'cover title title' 5fr
              'cover up time' 6fr / 80px 1fr auto;
            border-radius: 8px;
            color: black;
            background-color: #fff;
            box-shadow: 0 4px 12px 0 rgba(0, 0, 0, 0.05);
            border: 1px solid #8882;
            box-sizing: border-box;
            body.dark & {
              background-color: var(--be-color-card-bg, #282828);
              color: var(--be-color-text-title, #eee);
            }
            &:not(:last-child) {
              margin-bottom: 8px;
            }
            &:hover {
              .cover {
                transform: scale(1.05);
              }
            }
            .history-cover-container {
              $height: 55px;
              $padding: 2px;
              grid-area: cover;
              position: relative;
              height: $height;
              overflow: hidden;
              border-radius: 7px 0 0 7px;
              .cover {
                object-fit: cover;
                width: 80px;
                height: $height;
                body.dark &.placeholder {
                  filter: invert(0.9);
                }
              }
              .progress {
                position: absolute;
                bottom: 0;
                left: 0;
                height: 2px;
                border-radius: 1px;
                background-color: var(--theme-color);
              }
            }
            .title {
              @include semi-bold();
              grid-area: title;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              align-self: end;
              margin: 0;
              line-height: normal;
              display: block;
              padding-left: 8px;
              padding-right: 6px;
              font-size: 13px;
              &:hover {
                color: var(--theme-color) !important;
              }
            }
            .up,
            .history-info {
              font-size: 11px;
              opacity: 0.75;
              align-self: center;
            }
            .up {
              grid-area: up;
              @include h-center();
              padding-left: 8px;
              opacity: 1;
              .be-icon {
                margin-right: 4px;
                font-size: 14px;
              }
              &-face {
                border-radius: 50%;
                width: 18px;
                height: 18px;
                margin-right: 4px;
              }
              &-name {
                white-space: nowrap;
                max-width: 160px;
                overflow: hidden;
                text-overflow: ellipsis;
                opacity: 0.75;
                &:hover {
                  opacity: 1;
                }
              }
            }
            .history-info {
              @include h-center(4px);
              font-size: 11px;
              grid-area: time;
              padding-right: 6px;
              &-separator {
                margin: 0 4px;
              }
            }
            .progress-number,
            .live-status {
              @include single-line();
            }
            .live-status {
              &.on {
                color: var(--theme-color);
              }
            }
          }
        }
      }
    }
  }
}
</style>
