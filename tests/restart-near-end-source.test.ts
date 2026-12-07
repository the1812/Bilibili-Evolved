import assert from 'node:assert/strict'
import {
  getConfirmedResumeTime,
  HistoryHints,
  recordHistoryHints,
} from '../registry/lib/components/video/player/restart-near-end/history'
import { getManifestStatus } from '../registry/lib/components/video/player/restart-near-end/identity'
import {
  blocksEarlyInput,
  matchesPlaybackSource,
  playbackSource,
} from '../registry/lib/components/video/player/restart-near-end/source'

const media = (src: string) => ({
  currentSrc: src,
  duration: 1200,
  currentTime: 1140,
  seeking: false,
})
const video = (value: ReturnType<typeof media>) => value as HTMLVideoElement
const hint = () => ({
  textContent: '已为您定位至19:00',
  getClientRects: () => [{}],
  closest: () => null,
})
let row = hint()
const player = { querySelectorAll: () => [row] } as unknown as HTMLElement
const seen: HistoryHints = new WeakMap()
const a = media('blob:A')
const b = media('blob:B')
const visit = (cid: string) => ({ cid, id: Symbol(cid) })
const firstA = visit('1')
const backToA = visit(firstA.cid)
const nextB = visit('2')
const confirm = (current: typeof a, owner: typeof firstA) =>
  getConfirmedResumeTime(video(current), player, owner.id, seen)
const observe = (current: typeof a, owner?: typeof firstA) =>
  recordHistoryHints(
    player,
    [],
    () => owner?.id,
    seen,
    () => video(current),
  )
observe(a, firstA)
a.currentSrc = 'blob:B'
assert.equal(confirm(a, firstA), null, 'the first observation owns the hint')
a.currentSrc = 'blob:A'
assert.equal(confirm(b, firstA), null, 'a replaced video is not the old hint owner')
assert.equal(confirm(a, firstA), 1140)
observe(a) // B's CID appeared, but its route never bound and A's canceled hint stayed mounted.
assert.equal(confirm(a, backToA), null, 'same CID, URL, media and source are not the same visit')
row.textContent = '定位至上次19:00'
assert.equal(confirm(a, backToA), 1140, 'new text belongs to the return visit')
const replacement = media(a.currentSrc)
assert.equal(confirm(replacement, backToA), null, 'same source on a new node is not a new hint')
row = hint()
assert.equal(confirm(replacement, backToA), 1140, 'a newly published hint can own the new node')
row = hint()
assert.equal(confirm(b, nextB), 1140, 'a fresh B hint can restart B')

row = hint()
const cold = media('')
observe(cold)
assert.equal(confirm(b, nextB), null, 'hints observed before CID still have media owners')
cold.currentSrc = 'blob:C'
assert.equal(confirm(cold, nextB), 1140, 'the same node can acquire its first source and visit')
cold.currentSrc = 'blob:D'
assert.equal(confirm(cold, nextB), null)

const part2 = new URL('https://www.bilibili.com/video/BVexample/?p=2')
const page = { aid: 11, cid: 2 }
const beforeBinding = (nativeCid?: number) =>
  recordHistoryHints(
    player,
    [],
    () => {
      const status = getManifestStatus(part2, page, () => ({ aid: page.aid, cid: nativeCid }))
      return status === 'conflict' ? null : undefined
    },
    seen,
    () => video(b),
  )
row = hint()
beforeBinding(1)
observe(b, nextB)
assert.equal(confirm(b, nextB), null, 'P1 publication cannot be claimed after P2 aligns')
row = hint()
beforeBinding()
observe(b, nextB)
assert.equal(confirm(b, nextB), 1140, 'unknown identity can bind on its original media')
beforeBinding() // an unavailable getter does not revoke an already bound publication
assert.equal(confirm(b, nextB), 1140)
beforeBinding(1)
observe(b, nextB)
assert.equal(confirm(b, nextB), null, 'a contradiction after binding also invalidates the hint')
row.textContent = '定位至上次19:00'
assert.equal(confirm(b, nextB), 1140, 'fresh text after the conflict belongs to P2')

const saved = playbackSource(video(a))
assert.equal(matchesPlaybackSource(saved, video(b)), false, 'old actions cannot touch B')
assert.equal(matchesPlaybackSource(saved, video(media('blob:A'))), true, 'replacement playing A')
assert.equal(matchesPlaybackSource(playbackSource(video(media(''))), video(media(''))), false)

const input = playbackSource(video(cold))
const session = { cid: '3' }
assert.equal(blocksEarlyInput(input, session, video(cold)), true, 'manual input before CID wins')
assert.equal(blocksEarlyInput(input, session, video(b)), false, 'a source change is not canceled')
assert.equal(blocksEarlyInput(input, { cid: '4' }, video(cold)), false, 'new CID starts clean')
