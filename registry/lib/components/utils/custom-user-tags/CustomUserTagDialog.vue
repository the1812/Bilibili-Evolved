<template>
  <div class="be-custom-user-tag-dialog">
    <div class="be-custom-user-tag-dialog-user">
      <span class="name">{{ uname }}</span>
      <a
        class="uid"
        :href="`https://space.bilibili.com/${mid}`"
        target="_blank"
        rel="noopener noreferrer"
      >
        UID: {{ mid }}
      </a>
    </div>
    <div v-if="tags.length > 0" class="be-custom-user-tag-dialog-list">
      <div v-for="(tag, index) in tags" :key="index" class="tag-row">
        <TextBox v-model="tag.text" placeholder="标签名" />
        <div class="color-field">
          <span class="color-label">背景</span>
          <input
            type="color"
            class="color-input"
            :value="tag.bgColor"
            @input="setColor(tag, 'bgColor', $event)"
          />
        </div>
        <div class="color-field">
          <span class="color-label">文字</span>
          <input
            type="color"
            class="color-input"
            :value="tag.fgColor"
            @input="setColor(tag, 'fgColor', $event)"
          />
        </div>
        <VButton type="transparent" icon round @click="removeTag(index)">
          <VIcon :size="16" icon="mdi-close" />
        </VButton>
      </div>
    </div>
    <div class="be-custom-user-tag-dialog-add">
      <TextBox
        v-model="newTagText"
        placeholder="输入新标签, 多个标签用逗号(中英文均可)分隔"
        @keydown.enter="addTags()"
      />
      <VButton type="primary" @click="addTags()">添加</VButton>
    </div>
    <div class="be-custom-user-tag-dialog-hint">
      标签仅用于自己的记录, 相同标签在不同用户间共用颜色
    </div>
    <div class="be-custom-user-tag-dialog-actions">
      <VButton :disabled="tags.length === 0" @click="clear()">清除</VButton>
      <VButton type="primary" @click="save()">保存</VButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { TextBox, VButton, VIcon } from '@/ui'
import { Toast } from '@/core/toast'
import { CustomUserTagItem } from './options'
import { createTagItem, getCustomUserTags, parseTagString, saveCustomUserTags } from './storage'
import { refreshTagIcons } from './icons'

const props = defineProps<{
  mid: string
  uname: string
}>()

const emit = defineEmits<{
  (e: 'dialog-close'): void
}>()

// getCustomUserTags 返回新建的副本, 编辑不影响已保存的设置, 点击保存时才写入
const tags = ref<CustomUserTagItem[]>(getCustomUserTags(props.mid))
const newTagText = ref('')

const setColor = (tag: CustomUserTagItem, field: 'bgColor' | 'fgColor', event: Event) => {
  tag[field] = (event.target as HTMLInputElement).value
}

const addTags = () => {
  parseTagString(newTagText.value).forEach(text => {
    if (tags.value.every(tag => tag.text !== text)) {
      tags.value.push(createTagItem(text))
    }
  })
  newTagText.value = ''
}

const removeTag = (index: number) => {
  tags.value.splice(index, 1)
}

const save = () => {
  try {
    saveCustomUserTags(props.mid, tags.value)
    refreshTagIcons()
  } catch (error) {
    console.error(error)
    Toast.error(`保存 ${props.uname} 的标签失败: ${(error as Error).message}`, '自定义用户标签')
    return
  }
  emit('dialog-close')
}

const clear = () => {
  tags.value = []
  save()
}
</script>

<style lang="scss">
@import 'common';

.be-custom-user-tag-dialog {
  @include v-stretch(8px);
  min-width: 400px;
  padding: 4px 16px 8px;
  font-size: 12px;
  &-user {
    @include h-center(8px);
    .name {
      @include semi-bold();
      font-size: 15px;
    }
    .uid {
      color: var(--be-color-muted, #888);
      font-size: 12px;
      text-decoration: none;
      cursor: pointer;
      &:hover {
        color: var(--theme-color);
        text-decoration: underline;
      }
    }
  }
  &-list {
    @include v-stretch(6px);
    .tag-row {
      @include h-center(6px);
      .be-textbox {
        flex: 1 1 0;
        min-width: 0;
      }
      .color-field {
        @include h-center(4px);
        flex-shrink: 0;
        .color-label {
          color: var(--be-color-muted, #888);
          font-size: 12px;
        }
        // 原生取色器, 样式化为圆形色块
        .color-input {
          width: 20px;
          height: 20px;
          padding: 0;
          border: none;
          border-radius: 50%;
          background: none;
          cursor: pointer;
          &::-webkit-color-swatch-wrapper {
            padding: 0;
          }
          &::-webkit-color-swatch {
            border: 1px solid #8884;
            border-radius: 50%;
          }
        }
      }
    }
  }
  &-add {
    @include h-center(8px);
    .be-textbox {
      flex: 1 1 0;
      min-width: 0;
    }
    .be-button {
      flex-shrink: 0;
    }
  }
  &-hint {
    color: var(--be-color-muted, #888);
    font-size: 12px;
  }
  &-actions {
    @include h-center(8px);
    justify-content: flex-end;
    padding: 8px 0;
  }
}
</style>
