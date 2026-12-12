<template>
  <div class="grid-row">
    <div class="row-name" :title="row.name">
      {{ row.displayName }}
    </div>
    <div
      class="row-default-binding row-binding"
      :class="{
        overwritten: isOverwrittern(presets[selectedPreset], customKeyBindings),
        'not-set': presetBase[row.name] === undefined,
      }"
    >
      {{ showReadonlyKey(presetBase) }}
    </div>
    <div
      class="row-preset-binding row-binding"
      :class="{
        overwritten: isOverwrittern(customKeyBindings),
        'not-set': presets[selectedPreset][row.name] === undefined,
      }"
    >
      {{ showReadonlyKey(presets[selectedPreset]) }}
    </div>
    <div class="row-custom-binding row-binding">
      <div v-if="editable" class="custom-binding-edit">
        <TextBox
          ref="customBindingTextBox"
          placeholder="禁用"
          change-on-blur
          :text="customKeyBindings[row.name]"
          @change="updateCustomBinding"
        />
        <VButton type="transparent" title="删除自定义键位" @click="removeCustomBinding()">
          <VIcon icon="mdi-trash-can-outline" :size="16" />
        </VButton>
      </div>
      <div v-else class="custom-binding-add">
        <VButton type="transparent" title="添加自定义键位" @click="addCustomBinding()">
          <VIcon icon="mdi-plus" :size="16" />
        </VButton>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { TextBox, VButton, VIcon } from '@/ui'
import { getComponentSettings } from '@/core/settings'
import type { Options } from '..'
import type { KeyBindingAction } from '../bindings'
import { presetBase, presets } from '../presets'

const props = defineProps<{
  row: KeyBindingAction & { name: string }
  selectedPreset: string
}>()
const keymapOptions = getComponentSettings<Options>('keymap').options
const { customKeyBindings } = keymapOptions
const editable = ref(customKeyBindings[props.row.name] !== undefined)
const customBindingTextBox = ref<{ focus: () => void }>()

const showReadonlyKey = (preset: Record<string, string>) => {
  const key = preset[props.row.name]
  if (key === undefined) {
    return '继承'
  }
  if (key === '') {
    return '禁用'
  }
  return key
}
const isOverwrittern = (...higherPresets: Record<string, string>[]) =>
  higherPresets.some(preset => preset[props.row.name] !== undefined)
const addCustomBinding = async () => {
  customKeyBindings[props.row.name] = ''
  editable.value = true
  await nextTick()
  customBindingTextBox.value?.focus()
}
const removeCustomBinding = () => {
  delete customKeyBindings[props.row.name]
  editable.value = false
}
const updateCustomBinding = (text: string) => {
  console.log('update', text)
  customKeyBindings[props.row.name] = text
}
</script>
<style lang="scss">
@import 'common';

.keymap-settings-grid .grid-row {
  padding: 2px 0;
  .row-name,
  .row-default-binding,
  .row-preset-binding {
    @include single-line();
    @include no-scrollbar();
    overscroll-behavior: auto;
    &.not-set,
    &.overwritten {
      opacity: 0.25;
    }
  }
  .row-binding {
    &,
    & input {
      font-family: monospace, sans-serif;
    }
  }
  .row-custom-binding {
    .be-button {
      padding: 4px;
      margin-right: 4px;
    }
    .be-icon {
      margin: 0;
    }
    .be-textbox {
      margin-right: 6px;
      flex: 1 0 auto;
    }
    .custom-binding-edit,
    .custom-binding-add {
      @include h-center();
      flex: 1 0 auto;
    }
  }
}
</style>
