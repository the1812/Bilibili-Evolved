<template>
  <div>
    <div class="component-option" :data-type="type">
      <div class="option-name">
        {{ displayName }}
      </div>
      <TextBox
        v-if="type === 'text' || type === 'number'"
        change-on-blur
        :validator="option.validator"
        :text="text"
        :placeholder="text"
        @change="type === 'text' ? valueChange($event) : numberChange($event)"
      ></TextBox>
      <TextArea
        v-if="type === 'textArea'"
        change-on-blur
        :validator="option.validator"
        :text="text"
        :placeholder="text"
        @change="valueChange($event)"
      ></TextArea>
      <SwitchBox
        v-if="type === 'boolean'"
        :checked="booleanValue"
        @change="valueChange($event)"
      ></SwitchBox>
      <ColorPicker
        v-if="type === 'color'"
        :compact="true"
        :popup-offset="-95"
        :color="value"
        @change="valueChange($event)"
      ></ColorPicker>
      <RangeInput
        v-if="type === 'range'"
        :validator="option.validator"
        :range="value"
        @change="valueChange($event)"
      ></RangeInput>
      <ImagePicker
        v-if="type === 'image'"
        :image="value"
        @change="valueChange($event)"
      ></ImagePicker>
      <VDropdown
        v-if="type === 'dropdown'"
        :value="value"
        :items="getDropdownItems(option.dropdownEnum)"
        :key-mapper="it => it"
        @change="valueChange($event)"
      >
        <template #item="{ item }">
          {{ item }}
        </template>
      </VDropdown>
      <SwitchOptions
        v-if="type === 'switch'"
        small-size
        :popup-mode="false"
        :options="option.defaultValue"
      ></SwitchOptions>
      <VSlider
        v-if="type === 'slider'"
        v-bind="option.slider"
        :value="value"
        @change="debounceValueChange($event)"
      ></VSlider>
      <div v-if="type === 'unknown'" class="unknown-option-type">未知的选项类型</div>
    </div>
    <div v-if="descriptionHtml" class="component-option-description" v-html="descriptionHtml"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import marked from 'marked'
import {
  getComponentSettings,
  addComponentListener,
  removeComponentListener,
} from '@/core/settings'
import {
  TextBox,
  TextArea,
  SwitchBox,
  ColorPicker,
  RangeInput,
  VDropdown,
  ImagePicker,
  VSlider,
} from '@/ui'
import type { ComponentMetadata, OptionMetadata } from '../component'
import SwitchOptions from '../SwitchOptions.vue'
import { getDropdownItems } from './dropdown'

const props = withDefaults(
  defineProps<{
    name: string
    displayName?: string
    option: OptionMetadata
    component: ComponentMetadata
  }>(),
  { displayName: '' },
)
const settings = getComponentSettings(props.component)
const value = ref(settings.options[props.name])
const text = computed(() => String(value.value))
const booleanValue = computed(() => value.value as boolean)
const descriptionHtml = computed(() =>
  props.option.description
    ? marked.parseInline(props.option.description, { sanitize: true, silent: true })
    : '',
)
const type = computed(() => {
  const { defaultValue, slider, color, dropdownEnum, multiline } = props.option
  switch (typeof defaultValue) {
    case 'boolean':
      return 'boolean'
    case 'number':
      return slider ? 'slider' : 'number'
    case 'string':
      if (color) {
        return 'color'
      }
      if (dropdownEnum) {
        return 'dropdown'
      }
      return multiline ? 'textArea' : 'text'
    case 'object':
      if ('start' in defaultValue && 'end' in defaultValue) {
        return 'range'
      }
      if ('name' in defaultValue && 'url' in defaultValue) {
        return 'image'
      }
      if ('name' in defaultValue && 'switches' in defaultValue) {
        return 'switch'
      }
      return 'unknown'
    default:
      return 'unknown'
  }
})

const valueChange = (newValue: unknown) => {
  settings.options[props.name] = newValue
  value.value = newValue
}
const numberChange = (newValue: string) => {
  const numberValue = parseFloat(newValue)
  if (!Number.isNaN(numberValue)) {
    valueChange(numberValue)
  }
}
const debounceValueChange = lodash.debounce(valueChange, 200)

const optionListenerPath = [props.component.name, props.name].join('.')
const optionListener = (newValue: unknown) => {
  value.value = newValue
}
addComponentListener(optionListenerPath, optionListener)
onBeforeUnmount(() => removeComponentListener(optionListenerPath, optionListener))
</script>

<style lang="scss">
@import 'markdown';

.component-option {
  display: flex;
  align-items: center;
  min-height: 24px;
  .unknown-option-type,
  .be-slider,
  .be-range-input,
  .be-text-box {
    flex: 1 0 0;
  }
  @each $type in ('boolean', 'dropdown', 'color') {
    &[data-type='#{$type}'] .option-name {
      flex: 1 0 0;
    }
  }
  &[data-type='switch'] {
    justify-content: center;
    .option-name {
      display: none;
    }
  }
  .option-name {
    margin-right: 8px;
  }
  .be-slider {
    margin: 0 8px;
  }
  textarea {
    resize: vertical;
    min-height: 16px;
  }
}
.component-option-description {
  margin: 4px 0 8px 0;
  color: var(--be-color-muted, #888);
  overflow-wrap: anywhere;
  &,
  * {
    font-size: inherit;
  }
  @include markdown($link-color: inherit);
}
</style>
