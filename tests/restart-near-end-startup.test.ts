import assert from 'node:assert/strict'
import {
  getProgressDragLanding,
  getStartupResumeTime,
  ProgressDrag,
  StartupSeekState,
} from '../registry/lib/components/video/player/restart-near-end/startup-seek'

type Sample = [event: string, time: number, src?: string]
const run = (samples: Sample[], returnedDrag?: number, duration = 1277) => {
  const state: StartupSeekState = {}
  const video = {
    duration,
    readyState: 1,
    currentSrc: 'blob:episode',
  } as HTMLVideoElement
  return samples.flatMap(([event, time, src]) => {
    Object.assign(video, {
      currentTime: time,
      seeking: event === 'seeking',
      readyState: event === 'loadedmetadata' || event === 'seeking' ? 1 : 4,
      currentSrc: src ?? video.currentSrc,
    })
    const result = getStartupResumeTime(state, event, video, returnedDrag)
    return result === null ? [] : [result]
  })
}

// 番剧 A → B → A: 首帧前已发起的续播, 完成事件也可能晚于 playing.
const metadata: Sample = ['loadedmetadata', 0]
const seeking: Sample = ['seeking', 1210]
const seeked: Sample = ['seeked', 1210]
assert.deepEqual(run([metadata, seeking, seeked, ['loadeddata', 1210], ['playing', 1210]]), [1210])
assert.deepEqual(run([metadata, seeking, ['loadeddata', 1210], seeked]), [1210])
assert.deepEqual(run([metadata, seeking, ['loadeddata', 1210], ['playing', 1210], seeked]), [1210])
assert.deepEqual(run([metadata, seeking, ['playing', 1210], ['seeking', 1211], seeked]), [])
assert.deepEqual(run([metadata, seeking, ['playing', 1210], ['seeked', 300]]), [])
assert.deepEqual(run([metadata, seeking, ['playing', 1210], ['emptied', 0], seeked]), [])
assert.deepEqual(run([metadata, seeking, ['playing', 1210], ['seeked', 1210, 'blob:new']]), [])
assert.deepEqual(run([metadata, seeking, ['playing', 1210]]), [])
assert.deepEqual(run([metadata, ['loadeddata', 0], ['playing', 0], seeking, seeked]), [])
assert.deepEqual(run([['loadedmetadata', 1210], ['loadeddata', 1210], seeked]), [])
assert.deepEqual(run([metadata, ['loadeddata', 0], seeking, seeked]), [])
assert.deepEqual(run([metadata, ['playing', 0], seeking, seeked]), [])
assert.deepEqual(run([metadata, seeked]), [])
assert.deepEqual(run([metadata, seeking, ['seeking', 1211], seeked]), [])
assert.deepEqual(run([metadata, seeking, ['seeked', 1130]]), [])
assert.deepEqual(run([metadata, seeking, ['seeked', 1210, 'blob:other-episode']]), [])
assert.deepEqual(run([metadata, seeking, ['emptied', 0], seeked]), [])
assert.deepEqual(run([metadata, ['seeking', 2], ['seeked', 2]]), [])

const data: Sample = ['loadeddata', 0]
const cached = (...events: Sample[]) => [metadata, data, ...events]
const start: Sample = ['seeking', 114]
const finish: Sample = ['seeked', 114]
assert.deepEqual(run(cached(start, finish, ['playing', 114]), 114, 120), [114])
assert.deepEqual(run(cached(start, finish, start, finish), 114, 120), [114])
assert.deepEqual(run(cached(start, finish), undefined, 120), [])
assert.deepEqual(run(cached(seeking, seeked), 1191), []) // 1191 was dragged; 1210 was played to.
assert.deepEqual(run(cached(start, ['playing', 114], finish), 114, 120), [])
assert.deepEqual(run(cached(['playing', 0], start, finish), 114, 120), [])
assert.deepEqual(run(cached(start, ['seeking', 115], finish), 114, 120), [])
assert.deepEqual(run(cached(start, ['seeked', 114, 'blob:replacement']), 114, 120), [])
assert.deepEqual(run(cached(['seeking', 116], ['seeked', 117]), 114, 120), [])

const dragLanding = (...samples: Sample[]) => {
  const video = { currentSrc: 'blob:A', readyState: 4 } as HTMLVideoElement
  const drag: ProgressDrag = { video, src: video.currentSrc, pointerId: 1, startX: 0 }
  for (const [event, time, src] of samples) {
    Object.assign(video, {
      currentTime: time,
      currentSrc: src ?? video.currentSrc,
      seeking: event === 'pointerup' ? video.seeking : event === 'seeking',
    })
    const result = getProgressDragLanding(drag, event, video)
    if (result !== undefined) {
      return result
    }
  }
  return undefined
}
assert.equal(dragLanding(['seeking', 80], ['seeked', 80], start, ['pointerup', 114], finish), 114)
assert.equal(dragLanding(['seeking', 1191], ['seeked', 1191], ['pointerup', 1210]), 1191)
assert.equal(dragLanding(finish, ['pointerup', 114]), null)
assert.equal(dragLanding(start, ['pointerup', 114], ['seeking', 90], ['seeked', 90]), null)
assert.equal(dragLanding(start, ['seeked', 114, 'blob:B']), null)
