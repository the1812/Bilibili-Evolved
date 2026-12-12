<template>
  <div
    ref="blackboard"
    class="fresh-home-blackboard"
    @mouseenter="destroyTimer"
    @mouseleave="createTimer"
  >
    <div class="fresh-home-header">
      <div class="fresh-home-header-title">活动</div>
      <a
        class="fresh-home-header-icon-button rotate"
        href="https://www.bilibili.com/blackboard/x/act_list/"
        target="_blank"
      >
        <VButton round>
          <VIcon icon="mdi-dots-horizontal" :size="20"></VIcon>
          更多
        </VButton>
      </a>
    </div>
    <input
      v-for="(b, i) of blackboards"
      :id="'blackboard' + i"
      :key="i"
      v-model="currentIndex"
      class="fresh-home-blackboard-radio"
      type="radio"
      name="blackboard"
      :value="i"
    />
    <div ref="cardsContainer" class="fresh-home-blackboard-cards" :title="currentTitle">
      <a
        v-for="(b, i) of blackboards"
        :key="i"
        class="fresh-home-blackboard-card"
        target="_blank"
        :href="b.url"
      >
        <DpiImage
          class="fresh-home-blackboard-card-image"
          :src="b.imageUrl"
          :alt="b.title"
          :size="{ width: 500, height: 250 }"
          :intersection="{ root: cardsContainer }"
        />
        <div class="fresh-home-blackboard-card-title">
          {{ b.title }}
        </div>
      </a>
    </div>
    <div class="fresh-home-blackboard-jump-dots">
      <label v-for="(b, i) of blackboards" :key="i" :for="'blackboard' + i">
        <div class="fresh-home-blackboard-jump-dot"></div>
      </label>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeMount, onBeforeUnmount, onMounted, ref } from 'vue'
import { VButton, VIcon, DpiImage } from '@/ui'
import { addComponentListener, removeComponentListener } from '@/core/settings'
import { Blackboard, getBlackboards } from './api'

const autoPlayInterval = 5000
const wheelInterval = 400

const blackboard = ref<HTMLElement | null>(null)
const cardsContainer = ref<HTMLElement | null>(null)
const blackboards = ref<Blackboard[]>([])
const currentIndex = ref(0)
const currentTitle = computed(() => blackboards.value[currentIndex.value]?.title)
let timer = 0
let lastWheelTime = 0

const stepCard = (offset: number) => {
  const count = blackboards.value.length
  if (count === 0) {
    return
  }
  currentIndex.value = (currentIndex.value + offset + count) % count
}

const createTimer = () => {
  if (timer) {
    return
  }
  timer = window.setInterval(() => {
    if (!document.hasFocus() || blackboard.value.matches(':hover')) {
      return
    }
    stepCard(1)
  }, autoPlayInterval)
}

const destroyTimer = () => {
  window.clearInterval(timer)
  timer = 0
}

const handleWheel = (e: WheelEvent) => {
  if (!e.deltaY || e.deltaX) {
    return
  }
  e.preventDefault()
  if (e.timeStamp - lastWheelTime >= wheelInterval) {
    lastWheelTime = e.timeStamp
    stepCard(e.deltaY > 0 ? 1 : -1)
  }
}

const syncWheelScroll = (scroll: boolean) => {
  if (scroll) {
    cardsContainer.value.addEventListener('wheel', handleWheel, { passive: false })
  } else {
    cardsContainer.value.removeEventListener('wheel', handleWheel)
  }
}

onBeforeMount(async () => {
  blackboards.value = (await getBlackboards()).filter(b => !b.isAd)
})

onMounted(() => {
  createTimer()
  addComponentListener('freshHome.horizontalWheelScroll', syncWheelScroll, true)
})

onBeforeUnmount(() => {
  destroyTimer()
  removeComponentListener('freshHome.horizontalWheelScroll', syncWheelScroll)
  cardsContainer.value.removeEventListener('wheel', handleWheel)
})
</script>
<style lang="scss">
@import 'common';

$card-transition-duration: 0.8s;
$max-card-count: 16;
.fresh-home {
  &-blackboard {
    position: relative;
    &,
    & * {
      transition: 0.2s ease-out;
    }
    &-cards {
      display: flex;
      --blackboard-width: 350px;
      --blackboard-height: var(--home-content-height);
      --image-height: 197px;
      width: var(--blackboard-width);
      height: var(--blackboard-height);
      box-shadow: var(--home-card-shadow);
      border: var(--home-card-border);
      border-radius: var(--home-card-radius);
      background-color: var(--home-background-color);
      overflow: hidden;
    }
    &-card {
      flex: 0 0 auto;
      width: 100%;
      height: 100%;
      position: relative;
      display: block;
      transition: $card-transition-duration cubic-bezier(0.44, 0.29, 0.13, 1);
      &,
      body.dark &,
      &:hover {
        color: inherit !important;
      }
      &-image {
        width: 100%;
        height: var(--image-height);
        object-fit: fill;
        display: block;
        border-radius: 12px;
        transition-duration: inherit;
      }
      &-title {
        $bottom: 16px;
        position: absolute;
        bottom: $bottom;
        left: 50%;
        transform: translateX(-50%);
        padding: 0 16px;
        font-size: 14px;
        @include semi-bold();
        line-height: calc(var(--blackboard-height) - var(--image-height) - #{$bottom});
        border-radius: 14px;
        max-width: var(--blackboard-width);
        box-sizing: border-box;
        @include single-line();
      }
    }
    &-radio {
      display: none;
      @for $i from 1 to $max-card-count {
        &:checked:nth-of-type(#{$i})
          ~ .fresh-home-blackboard-jump-dots
          label:nth-child(#{$i})
          .fresh-home-blackboard-jump-dot {
          background-color: var(--theme-color);
          width: 40px;
        }
        &:checked:nth-of-type(#{$i}) ~ .fresh-home-blackboard-cards .fresh-home-blackboard-card {
          transform: translateX(#{-100% * ($i - 1)}) scale(0.9);
          &:nth-of-type(#{$i}) {
            transform: translateX(#{-100% * ($i - 1)});
            img {
              border-radius: var(--home-card-radius) var(--home-card-radius) 0 0;
            }
          }
        }
      }
    }
    &-jump-dots {
      position: absolute;
      left: 50%;
      bottom: 0;
      transform: translateX(-50%);
      @include h-center();
      label {
        display: block;
        padding: 8px 6px;
        cursor: pointer;
      }
    }
    &-jump-dot {
      background-color: #8884;
      box-sizing: border-box;
      width: 20px;
      height: 8px;
      border-radius: 8px;
    }
  }
}
</style>
