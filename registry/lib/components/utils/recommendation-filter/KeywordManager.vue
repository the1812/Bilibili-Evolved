<template>
  <div class="rf-manager">
    <aside class="rf-sidebar">
      <div class="rf-sidebar-controls">
        <TextBox v-model="query" placeholder="搜索关键词组" aria-label="搜索关键词组" />
      </div>
      <div class="rf-sidebar-actions">
        <VButton class="rf-sidebar-button" type="light" @click="addGroup">
          <VIcon icon="mdi-plus" :size="16" />
          新建组合组
        </VButton>
        <VButton class="rf-sidebar-button" type="light" @click="beginImport"> 批量添加 </VButton>
      </div>
      <div class="rf-group-list" aria-label="关键词组列表">
        <VButton
          class="rf-group-item"
          :class="{ selected: !importing && !cardTitle && selectedIsGeneral }"
          type="transparent"
          @click="selectGroup(generalGroupId)"
        >
          <span class="rf-group-name">
            {{ generalName
            }}<span class="rf-group-state">（{{ generalGroup.enabled ? '启用' : '未启用' }}）</span>
          </span>
          <span class="rf-group-preview">
            <span class="rf-group-summary">任一关键词匹配</span>
            <span class="rf-group-scope">（{{ groupScopeLabel(generalGroup.scope) }}）</span>
          </span>
        </VButton>
        <VButton
          v-for="group in filteredGroups"
          :key="group.id"
          class="rf-group-item"
          :class="{
            selected: !importing && !cardTitle && selectedId === group.id,
            disabled: !group.enabled,
          }"
          type="transparent"
          @click="selectGroup(group.id)"
        >
          <span class="rf-group-name">
            {{ groupTitle(group)
            }}<span class="rf-group-state">（{{ group.enabled ? '启用' : '未启用' }}）</span>
          </span>
          <span class="rf-group-preview">
            <span class="rf-group-summary">{{ keywordPreview(group) }}</span>
            <span class="rf-group-scope">（{{ groupScopeLabel(group.scope) }}）</span>
          </span>
        </VButton>
        <p v-if="query.trim() && !filteredGroups.length" class="rf-hint rf-empty">
          没有匹配的组合组
        </p>
      </div>
    </aside>
    <section class="rf-editor">
      <div v-if="cardTitle" class="rf-pane">
        <div class="rf-pane-header">
          <h3>导入过滤词</h3>
          <VButton type="transparent" @click="cardTitle = ''">取消</VButton>
        </div>
        <p class="rf-hint rf-card-title">{{ cardTitle }}</p>
        <div class="rf-field">
          <span class="rf-label">过滤词</span>
          <div class="rf-inline">
            <TextBox
              ref="importInput"
              v-model="cardWord"
              placeholder="输入要过滤的标题内容"
              aria-label="过滤词"
              @keydown.enter.prevent="importCardWord"
            />
            <VButton type="primary" :disabled="!cardWord.trim()" @click="importCardWord">
              加入通用过滤
            </VButton>
          </div>
        </div>
      </div>
      <div v-else-if="importing" class="rf-pane">
        <div class="rf-pane-header">
          <h3>批量添加</h3>
          <VButton type="transparent" @click="importing = false">返回</VButton>
        </div>
        <p class="rf-hint">每行一个通用词；用 | 连接需要同时匹配的关键词。</p>
        <TextArea
          v-model="bulkText"
          class="rf-bulk-input"
          aria-label="批量关键词组"
          :placeholder="'游戏 | 抽卡\n影视 | 解说\n关键词'"
          spellcheck="false"
        />
        <div class="rf-pane-footer">
          <span class="rf-hint">
            {{ importWordCount }} 个通用词 · {{ importGroupCount }} 个组合组
          </span>
          <VButton type="primary" :disabled="!parsedGroups.length" @click="importGroups">
            <VIcon icon="mdi-plus" :size="16" />
            添加
          </VButton>
        </div>
      </div>
      <div v-else-if="selectedIsGeneral" class="rf-pane">
        <div class="rf-pane-header">
          <div class="rf-pane-title">
            <h3>{{ generalName }}</h3>
            <VDropdown
              class="rf-scope"
              :value="scopeItem(generalGroup.scope)"
              :items="groupScopes"
              :key-mapper="scopeKey"
              aria-label="生效范围"
              @change="setGroupScope(generalGroup, $event)"
            />
          </div>
          <CheckBox :checked="generalGroup.enabled" @change="setGroupEnabled(generalGroup, $event)">
            启用
          </CheckBox>
        </div>
        <p class="rf-hint">标题命中任一关键词即过滤</p>
        <div class="rf-inline">
          <TextBox
            v-model="newGeneralWord"
            placeholder="输入过滤词"
            aria-label="新增通用过滤词"
            @keydown.enter.prevent="addGeneralWord"
          />
          <VButton type="primary" :disabled="!newGeneralWord.trim()" @click="addGeneralWord">
            <VIcon icon="mdi-plus" :size="16" />
            添加
          </VButton>
        </div>
        <div class="rf-word-grid" role="list" aria-label="通用过滤词">
          <div
            v-for="(word, index) in generalGroup.keywords"
            :key="index"
            class="rf-word-card"
            role="listitem"
          >
            <TextBox
              change-on-blur
              :text="word"
              aria-label="通用过滤词"
              @change="updateGeneralWord(index, $event)"
            />
            <VButton
              class="rf-remove"
              type="transparent"
              icon
              title="删除"
              :aria-label="`删除过滤词：${word}`"
              @click="removeGeneralWord(index)"
            >
              <VIcon icon="close" :size="16" />
            </VButton>
          </div>
          <p v-if="!generalGroup.keywords.length" class="rf-hint">还没有通用过滤词</p>
        </div>
      </div>
      <div v-else-if="selected" class="rf-pane">
        <div class="rf-pane-header">
          <h3>{{ groupTitle(selected) }}</h3>
          <CheckBox :checked="selected.enabled" @change="setGroupEnabled(selected, $event)">
            启用
          </CheckBox>
        </div>
        <div class="rf-field">
          <span class="rf-label">分组名称</span>
          <div class="rf-inline">
            <TextBox
              change-on-blur
              :text="selected.name || ''"
              placeholder="可选，例如：游戏抽卡"
              aria-label="分组名称"
              @change="updateSelectedName"
            />
            <VDropdown
              class="rf-scope"
              :value="scopeItem(selected.scope)"
              :items="groupScopes"
              :key-mapper="scopeKey"
              aria-label="生效范围"
              @change="setGroupScope(selected, $event)"
            />
          </div>
        </div>
        <div class="rf-section-title">
          <strong>同组关键词</strong>
          <span class="rf-hint">同时匹配才过滤</span>
        </div>
        <div class="rf-word-list" role="list" aria-label="同组关键词">
          <div
            v-for="(word, index) in selected.keywords"
            :key="index"
            class="rf-word-card"
            role="listitem"
          >
            <TextBox
              change-on-blur
              :text="word"
              placeholder="输入关键词"
              :aria-label="`关键词 ${index + 1}`"
              @change="updateKeyword(index, $event)"
            />
            <VButton
              class="rf-remove"
              type="transparent"
              icon
              title="移除关键词"
              :aria-label="`移除关键词 ${index + 1}`"
              @click="removeWord(index)"
            >
              <VIcon icon="close" :size="16" />
            </VButton>
          </div>
        </div>
        <VButton class="rf-add-keyword" type="light" @click="addWord">
          <VIcon icon="mdi-plus" :size="16" />
          添加关键词
        </VButton>
        <div class="rf-pane-footer rf-danger-zone">
          <template v-if="confirmDelete">
            <span class="rf-hint">确定删除这个组合组？</span>
            <VButton type="transparent" @click="confirmDelete = false">取消</VButton>
            <VButton type="light" class="rf-danger" @click="removeSelected">确认删除</VButton>
          </template>
          <VButton v-else class="rf-danger" type="transparent" @click="confirmDelete = true">
            <VIcon icon="mdi-trash-can-outline" :size="16" />
            删除此组
          </VButton>
        </div>
      </div>
      <div v-else class="rf-pane">
        <p class="rf-hint">从左侧选择一个关键词组，或新建组合组。</p>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-use-before-define */
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { CheckBox, TextArea, TextBox, VButton, VDropdown, VIcon } from '@/ui'
import { addComponentListener, removeComponentListener } from '@/core/settings'
import { componentName } from './options'
import { getOptions } from './runtime'
import {
  generalGroupId,
  generalGroupName,
  GroupScope,
  groupScopes,
  groupScopeLabel,
  KeywordGroup,
  normalizeGroupScope,
} from './rules'
import {
  findKeywordGroups,
  parseKeywordGroups,
  prepareKeywordGroups,
  uniqueKeywords,
} from './groups'

type TextBoxInstance = {
  focus: () => void
  $refs: {
    input: HTMLInputElement
  }
}

const copyGroups = (): KeywordGroup[] =>
  prepareKeywordGroups(
    JSON.parse(JSON.stringify(getOptions().keywordGroups)) as KeywordGroup[],
  ).map(group => ({
    name: '',
    ...group,
  }))

const newGroup = (keywords: string[]): KeywordGroup => ({
  id: `${Date.now()}-${Math.random()}`,
  name: '',
  enabled: true,
  scope: 'both',
  keywords,
})

const scopeKey = (item: { value: GroupScope }) => item.value

function scopeItem(scope?: GroupScope) {
  const value = normalizeGroupScope(scope)
  return groupScopes.find(item => item.value === value) ?? groupScopes[0]
}

const importInput = ref<TextBoxInstance>()
const groups = ref(copyGroups())
const newGeneralWord = ref('')
const selectedId = ref(generalGroupId)
const query = ref('')
const importing = ref(false)
const bulkText = ref('')
const cardTitle = ref('')
const cardWord = ref('')
const pending = ref(false)
const writing = ref(false)
const confirmDelete = ref(false)
let saveTimer: number | undefined

const generalGroup = computed(
  (): KeywordGroup => groups.value.find(group => group.id === generalGroupId),
)

const generalName = computed((): string => generalGroup.value.name?.trim() || generalGroupName)

const customGroups = computed((): KeywordGroup[] =>
  groups.value.filter(group => group.id !== generalGroupId),
)

const selectedIsGeneral = computed((): boolean => selectedId.value === generalGroupId)

const filteredGroups = computed((): KeywordGroup[] =>
  findKeywordGroups(customGroups.value, query.value),
)

const selected = computed((): KeywordGroup | undefined =>
  groups.value.find(group => group.id === selectedId.value),
)

const parsedGroups = computed((): string[][] => parseKeywordGroups(bulkText.value))

const importWordCount = computed(
  (): number => parsedGroups.value.filter(words => words.length === 1).length,
)

const importGroupCount = computed(
  (): number => parsedGroups.value.filter(words => words.length > 1).length,
)

function groupTitle(group: KeywordGroup) {
  return group.name?.trim() || `第 ${customGroups.value.indexOf(group) + 1} 组`
}

function keywordPreview(group: KeywordGroup) {
  return (
    group.keywords
      .map(word => word.trim())
      .filter(Boolean)
      .join(' ＋ ') || '暂无关键词'
  )
}

function syncGroups() {
  if (writing.value || pending.value) {
    return
  }
  groups.value = copyGroups()
  if (!selected.value) {
    selectedId.value = groups.value[0]?.id || ''
  }
}

function queueSave() {
  pending.value = true
  clearTimeout(saveTimer)
  saveTimer = window.setTimeout(flush, 250)
}

function flush() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (!pending.value) {
    return
  }
  writing.value = true
  getOptions().keywordGroups = JSON.parse(JSON.stringify(groups.value))
  writing.value = false
  pending.value = false
}

function setGroupEnabled(group: KeywordGroup, enabled: boolean) {
  group.enabled = enabled
  queueSave()
}

function setGroupScope(group: KeywordGroup | undefined, item: { value: GroupScope }) {
  if (!group) {
    return
  }
  group.scope = item.value
  queueSave()
}

function addGeneralWord() {
  const word = newGeneralWord.value.trim()
  if (!word) {
    return
  }
  generalGroup.value.keywords = uniqueKeywords([...generalGroup.value.keywords, word])
  newGeneralWord.value = ''
  queueSave()
}

function updateGeneralWord(index: number, value: string) {
  const keywords = [...generalGroup.value.keywords]
  keywords.splice(index, 1, value)
  generalGroup.value.keywords = uniqueKeywords(keywords)
  queueSave()
}

function removeGeneralWord(index: number) {
  generalGroup.value.keywords.splice(index, 1)
  queueSave()
}

function selectGroup(id: string) {
  flush()
  cardTitle.value = ''
  selectedId.value = id
  importing.value = false
  confirmDelete.value = false
}

function revealGroup(group: KeywordGroup) {
  cardTitle.value = ''
  query.value = ''
  selectedId.value = group.id
  importing.value = false
  confirmDelete.value = false
  queueSave()
}

function addGroup() {
  flush()
  const group = newGroup([''])
  groups.value.push(group)
  revealGroup(group)
}

function updateSelectedName(value: string) {
  if (selected.value) {
    selected.value.name = value
    queueSave()
  }
}

function addWord() {
  selected.value?.keywords.push('')
  queueSave()
}

function updateKeyword(index: number, value: string) {
  selected.value?.keywords.splice(index, 1, value)
  queueSave()
}

function removeWord(index: number) {
  selected.value?.keywords.splice(index, 1)
  queueSave()
}

function removeSelected() {
  if (selectedIsGeneral.value) {
    return
  }
  const index = groups.value.findIndex(group => group.id === selectedId.value)
  if (index < 0) {
    return
  }
  groups.value.splice(index, 1)
  selectedId.value = groups.value[Math.min(index, groups.value.length - 1)]?.id || ''
  confirmDelete.value = false
  queueSave()
}

function beginImport() {
  flush()
  cardTitle.value = ''
  importing.value = true
  bulkText.value = ''
}

function beginCardImport(title: string) {
  flush()
  cardTitle.value = title
  cardWord.value = title
  importing.value = false
  nextTick(() => {
    importInput.value?.focus()
    importInput.value?.$refs.input?.select()
  })
}

function importCardWord() {
  const word = cardWord.value.trim()
  if (!word) {
    return
  }
  generalGroup.value.keywords = uniqueKeywords([...generalGroup.value.keywords, word])
  revealGroup(generalGroup.value)
  flush()
}

function importGroups() {
  if (!parsedGroups.value.length) {
    return
  }
  const words = parsedGroups.value.filter(group => group.length === 1).flat()
  const groupsToAdd = parsedGroups.value.filter(group => group.length > 1).map(newGroup)
  generalGroup.value.keywords = uniqueKeywords([...generalGroup.value.keywords, ...words])
  groups.value.push(...groupsToAdd)
  bulkText.value = ''
  revealGroup(groupsToAdd[groupsToAdd.length - 1] || generalGroup.value)
  flush()
}

addComponentListener(`${componentName}.keywordGroups`, syncGroups)

onBeforeUnmount(() => {
  flush()
  removeComponentListener(`${componentName}.keywordGroups`, syncGroups)
})

defineExpose({ flush, beginCardImport })
</script>
