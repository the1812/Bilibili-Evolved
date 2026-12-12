<template>
  <div
    class="be-switch-box"
    :class="{ checked, disabled }"
    role="switch"
    :aria-checked="checked"
    :aria-disabled="disabled"
    tabindex="0"
    @keydown.space.prevent="toggle"
    @keydown.enter.prevent="toggle"
  >
    <label>
      <input
        ref="input"
        type="checkbox"
        :disabled="disabled"
        :checked="checked"
        @change.stop="handleChange"
      />
      <div class="bar">
        <div class="thumb"></div>
      </div>
    </label>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps({
  checked: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits<{ (event: 'change', checked: boolean): void }>()
const input = ref<HTMLInputElement>()

const handleChange = (event: Event) => {
  emit('change', (event.currentTarget as HTMLInputElement).checked)
}
const toggle = (event?: KeyboardEvent) => {
  if (props.disabled || event?.repeat || !input.value) {
    return
  }
  input.value.checked = !input.value.checked
  emit('change', input.value.checked)
}
</script>

<script lang="ts">
export default {
  name: 'SwitchBox',
  model: {
    prop: 'checked',
    event: 'change',
  },
}
</script>

<style lang="scss">
@import './common';
.be-switch-box {
  @include default-transition();
  outline: none !important;
  width: 32px;
  margin: 4px 0;
  input[type='checkbox'] {
    display: none;
  }
  label {
    display: block;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .bar {
    position: relative;
    background-color: var(--be-color-switch-bg, #8884);
    // box-shadow: 0 1px 4px 0 #0004 inset;
    @include round-bar(12);
    .thumb {
      position: absolute;
      left: 0;
      top: 50%;
      transform: translateY(-50%);
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background-color: #fff;
      border: 1px solid #ddd;
      // box-shadow: 0 1px 8px 0px #0004;
      @include dark {
        border-color: var(--be-color-thumb-border, #555);
        background-color: var(--be-color-thumb-bg, #666);
      }
    }
  }
  &.checked {
    .bar {
      background-color: var(--theme-color-50);
      .thumb {
        background-color: var(--theme-color);
        border-color: transparent;
        left: calc(100% - 18px);
        @include dark {
          border-color: transparent;
          background-color: var(--theme-color);
        }
      }
    }
  }
  &:focus-within.checked {
    .thumb {
      box-shadow: 0 0 0 1px var(--theme-color-20);
    }
  }
  &.disabled {
    &,
    & * {
      cursor: not-allowed;
    }
    opacity: 0.5;
  }
}
</style>
