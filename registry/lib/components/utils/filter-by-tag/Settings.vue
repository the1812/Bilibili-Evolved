<template>
  <div class="be-filter-by-tag-panel">
    <div class="be-filter-by-tag-section">屏蔽标签</div>
    <div class="be-filter-by-tag-add">
      <div class="be-filter-by-tag-input">
        <TextBox v-model="newTag" placeholder="输入要屏蔽的标签" @keyup.enter.native="addTag" />
      </div>
      <VButton class="be-filter-by-tag-button" @click="addTag">添加</VButton>
    </div>
    <div class="be-filter-by-tag-hint">
      默认按「包含」匹配, 填 <code>原神</code> 也会屏蔽 <code>原神·枫丹</code>; 需要精确控制时写成
      <code>/正则/</code>, 例如 <code>/^原神$/</code>。
    </div>
    <div class="be-filter-by-tag-list">
      <div v-for="tag in tags" :key="tag" class="be-filter-by-tag-item">
        <span class="be-filter-by-tag-name">{{ tag }}</span>
        <span class="be-filter-by-tag-remove" title="移除" @click="removeTag(tag)">
          <VIcon icon="mdi-close" :size="16" />
        </span>
      </div>
      <div v-if="tags.length === 0" class="be-filter-by-tag-empty">还没有屏蔽任何标签</div>
    </div>
    <div class="be-filter-by-tag-bulk">
      <TextArea
        v-model="bulkText"
        class="be-filter-by-tag-textarea"
        placeholder="批量导入标签: 每行一个"
      />
      <div class="be-filter-by-tag-bulk-actions">
        <VButton class="be-filter-by-tag-button" @click="importBulk">导入</VButton>
        <VButton class="be-filter-by-tag-button" @click="exportAll">复制全部</VButton>
        <VButton class="be-filter-by-tag-button" @click="clearTags">清空</VButton>
      </div>
    </div>

    <div class="be-filter-by-tag-section">UP 主白名单 (只对直播生效)</div>
    <div class="be-filter-by-tag-add">
      <div class="be-filter-by-tag-input">
        <TextBox v-model="newUp" placeholder="输入 UP 主名称" @keyup.enter.native="addUp" />
      </div>
      <VButton class="be-filter-by-tag-button" @click="addUp">添加</VButton>
    </div>
    <div class="be-filter-by-tag-hint">
      白名单内的 UP 主开启直播时, 即使勾选了「直播」也不会被屏蔽。
    </div>
    <div class="be-filter-by-tag-list">
      <div v-for="up in whitelist" :key="up" class="be-filter-by-tag-item">
        <span class="be-filter-by-tag-name">{{ up }}</span>
        <span class="be-filter-by-tag-remove" title="移除" @click="removeUp(up)">
          <VIcon icon="mdi-close" :size="16" />
        </span>
      </div>
      <div v-if="whitelist.length === 0" class="be-filter-by-tag-empty">还没有添加白名单</div>
    </div>
  </div>
</template>

<script lang="ts">
import { addComponentListener, removeComponentListener } from '@/core/settings'
import { Toast } from '@/core/toast'
import { TextArea, TextBox, VButton, VIcon } from '@/ui'
import { COMPONENT_NAME, getFilterOptions } from './common'

const TITLE = '按标签屏蔽视频'
const options = () => getFilterOptions()

const toArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((it): it is string => typeof it === 'string') : []

export default Vue.extend({
  components: {
    TextArea,
    TextBox,
    VButton,
    VIcon,
  },
  data() {
    return {
      tags: [] as string[],
      whitelist: [] as string[],
      newTag: '',
      newUp: '',
      bulkText: '',
      listeners: [] as { name: string; fn: (value: unknown) => void }[],
    }
  },
  created() {
    this.listeners = [
      {
        name: 'blockedTags',
        fn: value => {
          this.tags = toArray(value)
        },
      },
      {
        name: 'whitelist',
        fn: value => {
          this.whitelist = toArray(value)
        },
      },
    ]
    this.listeners.forEach(({ name, fn }) => {
      addComponentListener(`${COMPONENT_NAME}.${name}`, fn, true)
    })
  },
  beforeDestroy() {
    this.listeners.forEach(({ name, fn }) => {
      removeComponentListener(`${COMPONENT_NAME}.${name}`, fn)
    })
  },
  methods: {
    saveTags(next: string[]) {
      this.tags = next
      options().blockedTags = [...next]
    },
    saveWhitelist(next: string[]) {
      this.whitelist = next
      options().whitelist = [...next]
    },
    addTag() {
      const tag = this.newTag.trim()
      if (tag.length === 0) {
        return
      }
      this.newTag = ''
      if (this.tags.includes(tag)) {
        Toast.info(`「${tag}」已经在列表里了`, TITLE, 2000)
        return
      }
      this.saveTags([...this.tags, tag])
    },
    removeTag(tag: string) {
      this.saveTags(this.tags.filter(it => it !== tag))
    },
    addUp() {
      const up = this.newUp.trim()
      if (up.length === 0) {
        return
      }
      this.newUp = ''
      if (this.whitelist.includes(up)) {
        Toast.info(`「${up}」已经在白名单里了`, TITLE, 2000)
        return
      }
      this.saveWhitelist([...this.whitelist, up])
    },
    removeUp(up: string) {
      this.saveWhitelist(this.whitelist.filter(it => it !== up))
    },
    importBulk() {
      const incoming = this.bulkText
        .split('\n')
        .map(it => it.trim())
        .filter(it => it.length > 0)
      if (incoming.length === 0) {
        Toast.info('没有可导入的内容', TITLE, 2000)
        return
      }
      const merged = lodash.uniq([...this.tags, ...incoming])
      const added = merged.length - this.tags.length
      this.saveTags(merged)
      this.bulkText = ''
      Toast.success(`导入完成, 新增 ${added} 项, 当前共 ${merged.length} 项`, TITLE, 2000)
    },
    async exportAll() {
      const text = this.tags.join('\n')
      if (text.length === 0) {
        Toast.info('列表为空, 没有可复制的内容', TITLE, 2000)
        return
      }
      try {
        await navigator.clipboard.writeText(text)
        Toast.success(`已复制 ${this.tags.length} 项到剪贴板`, TITLE, 2000)
      } catch {
        this.bulkText = text
        Toast.info('复制到剪贴板失败, 已填入下方文本框, 请手动复制', TITLE, 3000)
      }
    },
    clearTags() {
      if (this.tags.length === 0) {
        return
      }
      this.saveTags([])
      Toast.info('已清空屏蔽列表', TITLE, 2000)
    },
  },
})
</script>

<style lang="scss">
.be-filter-by-tag-panel {
  display: flex;
  flex-direction: column;
  padding: 8px 4px;
  font-size: 14px;
}
.be-filter-by-tag-section {
  margin: 12px 0 6px;
  font-weight: bold;
  &:first-child {
    margin-top: 0;
  }
}
.be-filter-by-tag-add {
  display: flex;
  align-items: center;
}
.be-filter-by-tag-input {
  flex-grow: 1;
  margin-right: 8px;
}
.be-filter-by-tag-button {
  flex-shrink: 0;
  margin: 4px;
}
.be-filter-by-tag-hint {
  margin: 6px 0;
  font-size: 12px;
  line-height: 1.5;
  opacity: 0.7;
  code {
    padding: 0 3px;
    border-radius: 3px;
    background-color: rgba(127, 127, 127, 0.2);
  }
}
.be-filter-by-tag-list {
  display: flex;
  flex-wrap: wrap;
  margin: 4px 0;
}
.be-filter-by-tag-item {
  display: flex;
  align-items: center;
  margin: 4px 8px 4px 0;
  padding: 2px 6px 2px 10px;
  border: 1px solid rgba(127, 127, 127, 0.4);
  border-radius: 12px;
}
.be-filter-by-tag-name {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.be-filter-by-tag-remove {
  display: flex;
  align-items: center;
  margin-left: 4px;
  cursor: pointer;
  opacity: 0.6;
  &:hover {
    opacity: 1;
  }
}
.be-filter-by-tag-empty {
  opacity: 0.6;
}
.be-filter-by-tag-bulk {
  display: flex;
  flex-direction: column;
  margin-top: 6px;
}
.be-filter-by-tag-textarea {
  min-height: 72px;
  font-size: 13px;
  textarea {
    min-height: 64px;
    resize: vertical;
  }
}
.be-filter-by-tag-bulk-actions {
  display: flex;
  align-items: center;
  margin-top: 4px;
}
</style>
