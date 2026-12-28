<template>
  <div id="bili-subtitle-browser" @keydown.stop>
    <details :open="open" @toggle="toggle">
      <summary>
        字幕列表<small>{{ summary }}</small>
        <VIcon :size="18" :icon="open ? 'mdi-chevron-up' : 'mdi-chevron-down'" />
      </summary>
      <header v-if="tracks.length">
        <input v-model="query" type="search" placeholder="搜索字幕" aria-label="搜索字幕" />
        <select v-model="language" aria-label="字幕语言" @change="load(false)">
          <option v-for="(track, index) in tracks" :key="index" :value="index">
            {{ track.lan_doc || track.lan }}
          </option>
        </select>
      </header>
      <main
        ref="list"
        @wheel.passive="following = false"
        @touchmove.passive="following = false"
        @pointerdown.self="following = false"
      >
        <article
          v-for="(cue, index) in filtered"
          :key="index"
          :class="{ active: cue === active }"
          @dblclick="seek(cue)"
        >
          <time>{{ stamp(cue.from) }}</time
          ><span>{{ cue.content }}</span>
        </article>
      </main>
      <p v-if="message" role="status">
        {{ message }} <button v-if="!loading" @click="load(true)">重试</button>
      </p>
      <p v-else-if="cues.length && !filtered.length">没有匹配的字幕</p>
      <footer v-if="cues.length">
        双击字幕跳转<button @click="following = !following">
          {{ following ? '跟随播放中' : '恢复跟随' }}
        </button>
      </footer>
    </details>
  </div>
</template>

<script lang="ts">
import { computed, defineComponent, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { formatDuration } from '@/core/utils/formatters'
import { VIcon } from '@/ui'
import { playerAgent } from '@/components/video/player-agent'
import { getTracks, getCues, Cue, Track, VideoSource } from './api'

function media() {
  return playerAgent.query.video.element.sync() as HTMLVideoElement | null
}

function seek(cue: Cue) {
  const video = media()
  if (video) {
    video.currentTime = cue.from
  }
}

export default defineComponent({
  components: { VIcon },
  setup() {
    const open = ref(false)
    const list = ref<HTMLElement>()
    const following = ref(true)
    const query = ref('')
    const tracks = shallowRef<Track[]>([])
    const language = ref(0)
    const cues = shallowRef<Cue[]>([])
    const active = shallowRef<Cue>()
    const loading = ref(false)
    const message = ref('')
    let video: VideoSource
    let request: AbortController | undefined
    const filtered = computed(() => {
      const term = query.value.trim().toLowerCase()
      return term ? cues.value.filter(cue => cue.content.toLowerCase().includes(term)) : cues.value
    })
    const summary = computed(() => {
      if (!cues.value.length) {
        if (loading.value || !message.value) {
          return ''
        }
        return message.value.startsWith('字幕加载失败') ? '加载失败' : '暂无可用字幕'
      }
      return query.value.trim()
        ? `${filtered.value.length} / ${cues.value.length}`
        : `${cues.value.length} 条`
    })

    function sync() {
      const t = media()?.currentTime
      if (t === undefined || !open.value) {
        return
      }
      const items = cues.value
      let lo = 0
      let hi = items.length
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (items[mid].from <= t) {
          lo = mid + 1
        } else {
          hi = mid
        }
      }
      const cue = items[lo - 1]
      active.value = cue && t < cue.to ? cue : undefined
    }
    watch(query, () => {
      if (list.value) {
        list.value.scrollTop = 0
      }
    })
    watch([active, following, query, open], async () => {
      await nextTick()
      const container = list.value
      if (!container || !open.value) {
        return
      }
      if (query.value.trim()) {
        return
      }
      const row = container.querySelector<HTMLElement>('.active')
      if (following.value && row) {
        container.scrollTop = row.offsetTop - (container.clientHeight - row.offsetHeight) / 2
      }
    })
    function clear() {
      request?.abort()
      loading.value = false
      cues.value = []
      active.value = undefined
      query.value = ''
      following.value = true
      message.value = ''
      if (list.value) {
        list.value.scrollTop = 0
      }
    }

    async function load(refresh: boolean) {
      clear()
      request = new AbortController()
      const { signal } = request
      loading.value = true
      message.value = '正在加载字幕…'
      try {
        if (refresh) {
          tracks.value = []
          const data = await getTracks(video, signal)
          if (signal.aborted) {
            return
          }
          tracks.value = data
          if (!data.length) {
            message.value = '当前视频暂无可用字幕'
            return
          }
          language.value = Math.max(
            0,
            data.findIndex(item => /^(ai-)?zh/i.test(item.lan)),
          )
        }
        const rows = await getCues(tracks.value[language.value], signal)
        if (signal.aborted) {
          return
        }
        cues.value = rows
        message.value = rows.length ? '' : '该字幕轨为空'
        sync()
      } catch (error) {
        if (!signal.aborted) {
          message.value = `字幕加载失败：${String(error)}`
        }
      } finally {
        if (!signal.aborted) {
          loading.value = false
        }
      }
    }
    function stop() {
      document.removeEventListener('timeupdate', sync, true)
      document.removeEventListener('seeked', sync, true)
    }
    function start() {
      document.addEventListener('timeupdate', sync, true)
      document.addEventListener('seeked', sync, true)
      if (!loading.value && !cues.value.length) {
        load(true)
      } else {
        sync()
      }
    }
    function toggle(event: Event) {
      open.value = (event.target as HTMLDetailsElement).open
      if (open.value) {
        start()
      } else {
        stop()
        if (loading.value) {
          clear()
        }
      }
    }
    function changeVideo(ids: VideoSource, autoExpand: boolean) {
      video = ids
      clear()
      tracks.value = []
      open.value = autoExpand || open.value
      if (open.value) {
        start()
      }
    }
    onBeforeUnmount(() => {
      stop()
      request?.abort()
    })
    return {
      changeVideo,
      open,
      toggle,
      summary,
      tracks,
      language,
      query,
      load,
      list,
      filtered,
      cues,
      following,
      stamp: (seconds: number) => formatDuration(Math.floor(seconds)),
      active,
      seek,
      message,
      loading,
    }
  },
})
</script>
<style scoped lang="scss" src="./browser.scss"></style>
