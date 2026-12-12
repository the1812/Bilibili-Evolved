import { onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { useScopedConsole } from '@/core/utils/log'
import type { ScrollTrigger } from '@/ui'

export interface ListPage<Item, Cursor> {
  entries: Item[]
  next?: Cursor
}

export const usePagedList = <Item, Cursor>({
  source,
  fetchPage,
  getKey,
  logName,
}: {
  source: () => string | undefined
  fetchPage: (cursor?: Cursor) => Promise<ListPage<Item, Cursor>>
  getKey: (item: Item) => string | number
  logName: string
}) => {
  const { error: logError } = useScopedConsole(logName)
  const entries = shallowRef<Item[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const hasMore = ref(false)
  const scrollTrigger = ref<InstanceType<typeof ScrollTrigger>>()
  let cursor: Cursor | undefined
  let generation = 0
  const seenCursors = new Set<Cursor>()

  const loadNext = async (fromScrollTrigger = true) => {
    if (loading.value || !hasMore.value) {
      return
    }
    const trigger = fromScrollTrigger ? scrollTrigger.value?.$el : undefined
    const collection = trigger?.closest('.dashboard-home-card-collection-vertical')
    if (collection) {
      // ScrollTrigger's viewport fallback only checks the vertical axis.
      const bounds = collection.getBoundingClientRect()
      const target = trigger.getBoundingClientRect()
      if (target.right <= bounds.left || target.left >= bounds.right) {
        return
      }
    }
    const request = generation
    loading.value = true
    failed.value = false
    try {
      const page = await fetchPage(cursor)
      if (request === generation) {
        entries.value = lodash.uniqBy([...entries.value, ...page.entries], getKey)
        cursor = page.next
        hasMore.value = cursor !== undefined && !seenCursors.has(cursor)
        if (cursor !== undefined) {
          seenCursors.add(cursor)
        }
      }
    } catch (error) {
      if (request === generation) {
        logError(error)
        failed.value = true
      }
    } finally {
      if (request === generation) {
        loading.value = false
      }
    }
  }

  const refresh = () => {
    generation += 1
    entries.value = []
    cursor = undefined
    seenCursors.clear()
    loading.value = false
    failed.value = false
    hasMore.value = source() !== undefined
    return loadNext(false)
  }

  watch(source, refresh, { immediate: true, flush: 'sync' })
  watchEffect(() => {
    const state = loading.value ? 'loading' : 'loaded'
    scrollTrigger.value?.setLoadState(failed.value ? 'error' : state)
  })
  onBeforeUnmount(() => {
    generation += 1
  })
  return { entries, loading, failed, hasMore, scrollTrigger, loadNext, refresh }
}
