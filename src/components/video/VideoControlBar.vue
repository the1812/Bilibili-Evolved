<template>
  <div class="be-video-control-bar-extend squirtle-block-wrap">
    <div
      v-for="item of items"
      :key="item.name"
      class="be-video-control-bar-extend-item bilibili-player-video-btn squirtle-block-wrap bpx-player-ctrl-btn"
      :style="{ order: item.order.toString() }"
      :data-name="item.name"
      @click="item.action($event)"
    >
      <button>
        <span class="bp-svgicon">
          <VIcon :icon="item.icon" />
        </span>
      </button>
      <div class="be-video-control-tooltip">
        {{ item.displayName }}
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { VIcon } from '@/ui'
import type { VideoControlBarItem } from './video-control-bar'

const items = ref<VideoControlBarItem[]>([])

defineExpose({ items })
</script>
<style lang="scss">
@import 'common';

$icon-size: 22px;
$fullscreen-icon-size: 28px;

.be-video-control-bar-extend {
  display: flex;
  .squirtle-controller-wrap & {
    margin-top: 1px;
  }
  &,
  .squirtle-controller.squirtle-wide-screen &.squirtle-block-wrap {
    width: auto !important;
    margin-top: 0px;
  }
  .bp-svgicon {
    width: auto;
    padding-top: 1px;
    .be-icon {
      transition: transform 0.2s ease-out;
    }
    .be-icon svg,
    .be-icon {
      font-size: $icon-size;
      width: $icon-size;
      height: $icon-size;
      color: #fff;
      fill: #fff;
      @include on-fullscreen {
        @media screen and (min-width: 750px) {
          font-size: $fullscreen-icon-size;
          width: $fullscreen-icon-size;
          height: $fullscreen-icon-size;
        }
      }
    }
  }
  .be-video-control-tooltip {
    pointer-events: none;
    font-size: 12px;
    padding: 6px 8px;
    line-height: normal;
    white-space: nowrap;
    color: #fff;
    background-color: #000000b3;
    border-radius: 4px;
    position: absolute;
    top: 0;
    left: 50%;
    transform: translateX(-50%) translateY(calc(-100% - 11px));
    opacity: 0;
  }
  &-item {
    display: flex;
    align-items: flex-start;
    justify-content: center;
    position: relative;
    .squirtle-controller-wrap & {
      align-items: center;
    }
    &:hover .be-video-control-tooltip {
      transition: all 0.3s ease-in-out 0.3s;
      opacity: 1;
      transform: translateX(-50%) translateY(calc(-100% - 19px));
    }
    &:active .bp-svgicon .be-icon {
      transform: scale(0.95);
    }
    button {
      background-color: transparent;
      margin: 0;
      padding: 0;
      border: none;
      cursor: pointer;
      &:hover,
      &:active {
        outline: none !important;
      }
    }
  }
}
.bpx-player-control-wrap {
  .be-video-control-bar-extend,
  .be-video-control-bar-extend-item {
    flex-shrink: 0;
  }
  .be-video-control-bar-extend-item button {
    font: inherit;
  }
  .be-video-control-bar-extend .bp-svgicon {
    display: inline-flex;
    vertical-align: middle;
    padding-top: 0;
    position: relative;
    top: 1px;
  }
  .bpx-state-controls-small & {
    .be-video-control-bar-extend-item {
      width: 28px;
    }
    .be-video-control-bar-extend .bp-svgicon {
      .be-icon,
      .be-icon svg {
        font-size: $icon-size;
        width: $icon-size;
        height: $icon-size;
      }
    }
  }
}
</style>
