import assert from 'node:assert/strict'
import {
  getConfirmedResumeTime,
  getHistoryJumpTime,
  hasUrlStartTime,
  HistoryHints,
  onHistoryJumpApplied,
  recordHistoryHints,
} from '../registry/lib/components/video/player/restart-near-end/history'
import {
  getManifestStatus,
  isStartupResumeVisit,
  matchVideoLocation,
} from '../registry/lib/components/video/player/restart-near-end/identity'
import {
  remainingWindow,
  ResumeWindow,
  updateResumeWindow,
} from '../registry/lib/components/video/player/restart-near-end/resume-window'
import './restart-near-end-ending.test'
import './restart-near-end-source.test'
import './restart-near-end-navigation.test'
import './restart-near-end-startup.test'

const [visitA, visitB, visitC] = [Symbol('A'), Symbol('B'), Symbol('C')]
const confirmHint = (
  text: string,
  duration: number,
  currentTime: number,
  { seeking = false, visible = true, stale = false } = {},
) => {
  const hint = {
    textContent: text,
    closest: () => null,
    getClientRects: () => (visible ? [{}] : []),
  } as unknown as Element
  const player = { querySelectorAll: () => (text ? [hint] : []) } as unknown as HTMLElement
  const media = { duration, currentTime, seeking, currentSrc: 'blob:test' } as HTMLVideoElement
  const hints: HistoryHints = new WeakMap()
  if (stale) {
    getConfirmedResumeTime(media, player, visitA, hints)
  }
  return getConfirmedResumeTime(media, player, visitB, hints)
}

const examples = [
  { text: '已为您定位至 00:55', duration: 65, time: 55 },
  { text: '已为您定位至 09:30', duration: 600, time: 570 },
  // 长时间格式仍有效, 但被动确认必须是已定位的整句, 不能把同秒的邀请当成结果.
  { text: '已为您定位至1:02:03', duration: 4200, time: 3723 },
  { text: '定位至上次 09:30', duration: 600, time: 570 },
  { text: '已为您定位至：09:30', duration: 600, time: 570 },
]
assert.deepEqual(
  examples.map(({ text, duration, time }) => confirmHint(text, duration, time)),
  examples.map(({ time }) => time),
)

// Edge 番剧播放器在 seeked 后显示此提示, 播放进度已经略晚于提示中的整秒.
assert.equal(confirmHint('已为您定位至04:04', 1278, 244.4), 244)
assert.equal(confirmHint('已为您定位至21:00', 1278, 1260.4), 1260)
const hint = '已为您定位至 09:30'
assert.equal(confirmHint('', 600, 570), null)
assert.equal(confirmHint(hint, 600, 30), null)
assert.equal(confirmHint(hint, 600, 570, { seeking: true }), null)
assert.equal(confirmHint(hint, 600, 570, { visible: false }), null)
assert.equal(confirmHint(hint, 600, 570, { stale: true }), null)
assert.equal(confirmHint('上次看到1:02:03', 4200, 3723), null)
assert.equal(confirmHint('已为您定位至00:00', 600, 0), null)
for (const text of [
  '已为您定位至上一集09:30',
  '定位至上次09:30（上一集）',
  '已为您定位至09:30.5',
  '已为您定位至09:30，继续观看',
  '上次看到 09:30，第 2 集',
]) {
  assert.equal(confirmHint(text, 600, 570), null, text)
}
const shareEntry = 'https://www.bilibili.com/video/BV1/'
for (const query of ['?t=0', '?p=2&t=118', '?t=1.5']) {
  assert.equal(hasUrlStartTime(new URL(query, shareEntry)), true, query)
}
for (const query of ['?p=2', '?t=', '?t=-1', '?t=01:58', '?t=NaN', `?t=${'9'.repeat(310)}`]) {
  assert.equal(hasUrlStartTime(new URL(query, shareEntry)), false, query)
}

const rows = [
  { textContent: hint, getClientRects: () => [{}], closest: () => null },
  { textContent: hint, getClientRects: () => [{}], closest: () => null },
]
const player = { querySelectorAll: () => rows } as unknown as HTMLElement
const video = {
  duration: 600,
  currentTime: 570,
  seeking: false,
  currentSrc: 'blob:test',
} as HTMLVideoElement
const seen: HistoryHints = new WeakMap()
const currentVideo = () => video
const record = (visit?: symbol) => recordHistoryHints(player, [], () => visit, seen, currentVideo)
// A disabled or seeking session still owns every hint it displayed, not just the first match.
record(visitA)
assert.equal(getConfirmedResumeTime(video, player, visitB, seen), null)
rows[1].textContent = '已为您定位至09:30'
// A changed route or CID invalidates A before B's videoChange callback can claim this new hint.
record()
assert.equal(getConfirmedResumeTime(video, player, visitB, seen), 570)
// If every identity still pointed to B when the text appeared, it is not evidence for C.
rows[1].textContent = '定位至上次 09:30'
record(visitB)
assert.equal(getConfirmedResumeTime(video, player, visitC, seen), null)

// Model the modern selector: detached toast text no longer matches without its wrapper.
class ToastNode {
  static nodes: ToastNode[] = []
  constructor(readonly role: string, public parentElement: ToastNode | null = null) {
    ToastNode.nodes.push(this)
  }
  contains(node: ToastNode): boolean {
    return this === node || (!!node.parentElement && this.contains(node.parentElement))
  }
  get isConnected(): boolean {
    return this.role === 'page' || !!this.parentElement?.isConnected
  }
  matches(selector: string) {
    return (
      selector.includes('toast-text') && this.role === 'text' && this.parentElement?.role === 'wrap'
    )
  }
  closest(selector: string): ToastNode | undefined {
    return this.matches(selector) ? this : this.parentElement?.closest(selector)
  }
  get children() {
    return ToastNode.nodes.filter(node => node.parentElement === this)
  }
  get firstElementChild() {
    return this.children[0]
  }
  querySelectorAll(selector: string) {
    return ToastNode.nodes.filter(
      node => node !== this && this.contains(node) && node.matches(selector),
    )
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0]
  }
}
const nativeElement = globalThis.Element
Object.assign(globalThis, { Element: ToastNode })
const page = new ToastNode('page')
const oldRoot = new ToastNode('player', page)
const newRoot = new ToastNode('player', page)
const wrap = new ToastNode('wrap', oldRoot)
const textNode = Object.assign(new ToastNode('text', wrap), {
  textContent: hint,
  getClientRects: () => [{}],
})
const owners: HistoryHints = new WeakMap()
const deliver = (root: ToastNode, visit: symbol | undefined, ...records: MutationRecord[]) =>
  recordHistoryHints(root as unknown as HTMLElement, records, () => visit, owners, currentVideo)
const changed = (target: ToastNode, removedNodes: ToastNode[], addedNodes: ToastNode[] = []) =>
  ({ type: 'childList', target, removedNodes, addedNodes } as unknown as MutationRecord)
const removeText = changed(wrap, [textNode])
const addText = changed(wrap, [], [textNode])
assert.equal(deliver(oldRoot, visitA), true)
assert.equal(deliver(oldRoot, visitB), false)
assert.equal(deliver(oldRoot, visitB, removeText, addText), false) // reordered before delivery
oldRoot.parentElement = null
assert.equal(deliver(oldRoot, visitB, removeText, addText), false) // still inside the detached player
wrap.parentElement = newRoot
assert.equal(deliver(oldRoot, undefined, changed(oldRoot, [wrap])), false)
assert.equal(deliver(newRoot, visitB, changed(newRoot, [], [wrap])), false) // still mounted

const danmaku = new ToastNode('danmaku')
const noWalk = () => assert.fail('unrelated removal subtree was inspected')
Object.defineProperties(danmaku, {
  firstElementChild: { value: new ToastNode('glyph', danmaku) },
  children: { get: noWalk },
  querySelectorAll: { value: noWalk },
})
textNode.parentElement = null
assert.equal(deliver(newRoot, visitB, changed(newRoot, [danmaku])), false)
textNode.parentElement = wrap
assert.equal(deliver(newRoot, visitB, addText), false, 'unrelated removal is not evidence')

textNode.parentElement = null
assert.equal(deliver(newRoot, undefined, removeText), false) // no CID during the transition
textNode.parentElement = wrap
assert.equal(
  deliver(newRoot, visitB, addText),
  true,
  'detached text can announce the same second again',
)
assert.equal(getConfirmedResumeTime(video, newRoot as unknown as HTMLElement, visitB, owners), 570)

wrap.parentElement = null
assert.equal(deliver(newRoot, visitB, addText, changed(newRoot, [wrap])), false)
wrap.parentElement = newRoot
assert.equal(
  deliver(newRoot, visitC, changed(newRoot, [], [wrap])),
  true,
  'detached wrapper reused',
)
Object.assign(globalThis, { Element: nativeElement })

// Edge may receive CID before metadata and stay hidden for longer than the entire resume window.
const clock: ResumeWindow = { remainingMs: 5000 }
const coldMedia = { readyState: 0, duration: NaN, paused: true, seeking: false }
const pausedMedia = { readyState: 4, duration: 1278, paused: true, seeking: false }
assert.equal(updateResumeWindow(clock, null, true, 0), false)
assert.equal(updateResumeWindow(clock, coldMedia, false, 7100), false)
// Edge can already report 1260/1278 while the seek is pending and no frame is buffered.
const buffering = { ...pausedMedia, readyState: 1, paused: false, seeking: true }
assert.equal(updateResumeWindow(clock, buffering, false, 8000), false)
assert.equal(remainingWindow(clock, 24999), 5000)
assert.equal(updateResumeWindow(clock, pausedMedia, true, 25000), true)
assert.equal(remainingWindow(clock, 50000), 5000)
updateResumeWindow(clock, pausedMedia, false, 50000)
updateResumeWindow(clock, pausedMedia, true, 52000)
assert.equal(remainingWindow(clock, 80000), 3000)
updateResumeWindow(clock, { ...pausedMedia, paused: false }, true, 80000)
assert.equal(remainingWindow(clock, 82999), 1)
assert.equal(remainingWindow(clock, 83100), 0)

// 同一张原生邀请卡中的操作才有效; 邀请本身即使恰好对上播放秒数也不算已定位.
const itemTexts: Element[] = []
let insertedButton: Element | null = null
const item = {
  querySelector: (selector: string) =>
    selector.includes('toast-confirm') ? insertedButton : itemTexts[0],
  querySelectorAll: () => itemTexts,
}
let invitationVisible = true
const invitation = {
  textContent: '上次看到19:00',
  getClientRects: () => (invitationVisible ? [{}] : []),
  closest: () => item,
}
itemTexts.push(invitation as unknown as Element)
const jump = { textContent: '跳转播放', closest: () => item }
const jumpLabel = { closest: () => insertedButton } as unknown as Element
const invitePlayer = {
  contains: () => true,
  querySelectorAll: () => itemTexts,
} as unknown as HTMLElement
const at19 = { currentTime: 1140, duration: 1200, seeking: false, readyState: 4 }
const inviteMedia = { ...at19, currentSrc: 'blob:invitation' } as HTMLVideoElement
const owned: HistoryHints = new WeakMap()
const jumpTime = (target = jumpLabel, visit: symbol = visitA) =>
  getHistoryJumpTime(target, invitePlayer, visit, owned, inviteMedia)
// 播放器可能先插入文案再插入按钮; 前后都不能把恰好在 19:00 当成已跳转.
assert.equal(getConfirmedResumeTime(inviteMedia, invitePlayer, visitA, owned), null)
assert.equal(jumpTime(), null)
insertedButton = jump as unknown as Element
assert.equal(getConfirmedResumeTime(inviteMedia, invitePlayer, visitA, owned), null)
assert.equal(jumpTime(), 1140)
assert.equal(jumpTime(jumpLabel, visitB), null)
invitationVisible = false
assert.equal(jumpTime(), null)
invitationVisible = true
const innerItem = { querySelector: () => null, querySelectorAll: () => [] }
const otherButton = { textContent: '跳转播放', closest: () => innerItem }
const otherLabel = { closest: () => otherButton } as unknown as Element
assert.equal(jumpTime(otherLabel), null)
const innerHint = { ...invitation, textContent: '上次看到09:30', closest: () => innerItem }
itemTexts.unshift(innerHint as unknown as Element)
assert.equal(jumpTime(), 1140) // skip nested text
itemTexts.pop()
assert.equal(jumpTime(), null) // nested text only
itemTexts.splice(0, 1, invitation as unknown as Element)
jump.textContent = '关闭'
assert.equal(jumpTime(), null)
jump.textContent = '跳转播放'
invitation.textContent = '上次看到1:02:03'
assert.equal(jumpTime(), 3723)
for (const text of [
  '上次看到上一集19:00',
  '上次看到19:00，第 2 集',
  '上次看到19:00，继续播放',
  '上次看到00:00',
  '上次看到1:60:03',
  '已为您定位至19:00',
]) {
  invitation.textContent = text
  assert.equal(jumpTime(), null, text)
}

const appliedJumps = (events: string[], currentTime = 1140, timeout = 5000, src = 'blob:first') => {
  const media = Object.assign(new EventTarget(), at19, { currentTime, currentSrc: src })
  const controller = new AbortController()
  let count = 0
  onHistoryJumpApplied(media as HTMLVideoElement, 1140, timeout, controller, () => {
    count++
  })
  for (const type of events) {
    if (type === 'abort') {
      controller.abort()
    } else if (type === 'selectSource') {
      media.currentSrc = 'blob:first'
    } else if (type === 'replaceSource') {
      media.currentSrc = 'blob:next'
    } else if (type === 'reachTarget') {
      media.currentTime = 1140
    } else {
      media.dispatchEvent(new Event(type))
    }
  }
  controller.abort()
  return count
}
assert.equal(appliedJumps(['seeking', 'seeked', 'seeking', 'seeked'], 1140.3), 1)
assert.equal(appliedJumps([]), 0)
assert.equal(appliedJumps(['seeked']), 0)
assert.equal(appliedJumps(['seeking', 'seeking', 'seeked']), 0)
assert.equal(appliedJumps(['seeking', 'abort', 'seeked']), 0)
assert.equal(appliedJumps(['seeking', 'emptied', 'seeked']), 0)
assert.equal(appliedJumps(['seeking', 'replaceSource', 'seeked']), 0)
const coldJump = (...events: string[]) => appliedJumps(events, 1140, 5000, '')
assert.equal(coldJump('selectSource', 'seeking', 'seeked'), 1)
assert.equal(coldJump('seeking', 'selectSource', 'seeked'), 1)
assert.equal(coldJump('selectSource', 'seeking', 'replaceSource', 'seeked'), 0)
assert.equal(coldJump('seeking', 'seeked'), 0)
assert.equal(appliedJumps(['seeking', 'seeked'], 1120), 0)
assert.equal(appliedJumps(['seeking', 'reachTarget', 'seeked'], 1120), 0)
assert.equal(appliedJumps(['seeking', 'seeked'], 1140, 0), 0)

const listUrl = (bvid: string) => new URL(`https://www.bilibili.com/list/watchlater?bvid=${bvid}`)
const first = { aid: '11', cid: '101', bvid: 'BV1FixtureAA' }
const next = { aid: '22', cid: '202', bvid: 'BV1FixtureBB' }
const a = listUrl(first.bvid)
const b = listUrl(next.bvid)
const location = matchVideoLocation(first, a, first)
assert.ok(location)
const bound = { ...first, location }
assert.equal(matchVideoLocation(bound, b, first), undefined) // URL first
assert.equal(matchVideoLocation(bound, a, next), undefined) // CID first
assert.equal(matchVideoLocation(bound, a, { ...first, cid: [101] }), undefined)
assert.equal(matchVideoLocation(bound, a, { ...first, aid: undefined }), undefined)
const pending = { cid: next.cid, previousLocation: location }
assert.equal(matchVideoLocation(pending, a, { aid: 11, cid: 202 }), undefined)
assert.equal(matchVideoLocation(pending, b, { ...next, aid: first.aid }), undefined)
assert.ok(matchVideoLocation(pending, b, { ...next, aid: 22 }))

const part = new URL(`https://www.bilibili.com/video/${first.bvid}/`)
const previousLocation = matchVideoLocation(first, part, first)
const nextPart = { ...first, cid: '303', previousLocation }
assert.equal(matchVideoLocation(nextPart, part, nextPart), undefined)
part.searchParams.set('p', '2')
const playerStillP1 = () => first
assert.equal(matchVideoLocation(nextPart, part, nextPart, playerStillP1), undefined)
const p2Location = matchVideoLocation(nextPart, part, nextPart, () => nextPart)
assert.ok(p2Location)
const boundP2 = { ...nextPart, location: p2Location }
assert.equal(matchVideoLocation(boundP2, part, nextPart, playerStillP1), undefined)
assert.equal(matchVideoLocation(boundP2, part, nextPart), p2Location)
const avPart = new URL(`https://www.bilibili.com/video/av${first.aid}/?p=2`)
assert.equal(matchVideoLocation(boundP2, avPart, nextPart), p2Location, 'BV → av, same P')
const fromAv = { cid: nextPart.cid, location: matchVideoLocation(nextPart, avPart, nextPart) }
assert.equal(matchVideoLocation(fromAv, part, nextPart), fromAv.location, 'av → known BV')
const unknownBv = new URL(part)
unknownBv.pathname = `/video/${next.bvid}/`
assert.equal(matchVideoLocation(fromAv, unknownBv, { ...nextPart, bvid: undefined }), undefined)
assert.equal(matchVideoLocation(fromAv, unknownBv, { ...nextPart, bvid: next.bvid }), undefined)
const wrongPart = new URL(avPart)
wrongPart.searchParams.set('p', '3')
assert.equal(matchVideoLocation(boundP2, wrongPart, nextPart), undefined)
assert.equal(matchVideoLocation(boundP2, b, nextPart), undefined)
const season = new URL('https://www.bilibili.com/bangumi/play/ss9990001')
const seasonLocation = matchVideoLocation(first, season, first)
assert.ok(matchVideoLocation({ ...next, previousLocation: seasonLocation }, season, next))
const sharedSeason = { ...next, aid: first.aid }
const nextSeason = { cid: next.cid, previousLocation: seasonLocation }
const ssVisit = { ...nextSeason, location: matchVideoLocation(nextSeason, season, sharedSeason) }
assert.ok(ssVisit.location)
assert.equal(isStartupResumeVisit(ssVisit, season), false)
assert.equal(
  isStartupResumeVisit(ssVisit, season, () => first),
  false,
)
assert.equal(
  isStartupResumeVisit(ssVisit, season, () => sharedSeason),
  true,
)
const wrongSeason = () => ({ ...sharedSeason, seasonId: 9990002 })
assert.equal(getManifestStatus(season, sharedSeason, wrongSeason), 'conflict')
assert.equal(isStartupResumeVisit(ssVisit, season, wrongSeason), false)
const unavailable = () => {
  throw new Error('initializing player')
}
assert.equal(getManifestStatus(season, sharedSeason, unavailable), 'unknown')
assert.equal(isStartupResumeVisit(ssVisit, season, unavailable), false)
assert.equal(matchVideoLocation(boundP2, part, nextPart, unavailable), p2Location)

const epA = new URL('https://www.bilibili.com/bangumi/play/ep1010')
const epB = new URL('https://www.bilibili.com/bangumi/play/ep2020')
const boundA = matchVideoLocation({ cid: first.cid }, epA, first)
assert.ok(boundA)
const toB = { cid: next.cid, previousLocation: boundA }
const staleAid = { ...next, aid: first.aid }
assert.equal(matchVideoLocation({ ...first, location: boundA }, epB, first), undefined)
const bBeforeAid = matchVideoLocation(toB, epB, staleAid)
assert.equal(bBeforeAid, undefined, 'new episode and CID, old aid')
const sharedEp = (manifest: { aid: unknown; cid: unknown; episodeId?: number }) =>
  matchVideoLocation(toB, epB, staleAid, () => manifest)
assert.equal(sharedEp(first), undefined) // player still on A
assert.equal(sharedEp(next), undefined) // player aid disagrees
assert.ok(sharedEp({ aid: 11, cid: 202, episodeId: 2020 }))
assert.equal(sharedEp({ aid: 11, cid: 202, episodeId: 1010 }), undefined)
const boundB = matchVideoLocation(toB, epB, next)
assert.equal(boundB?.aid, next.aid)
assert.equal(matchVideoLocation({ ...toB, location: boundB }, epB, next), boundB)
const backToA = { cid: first.cid, previousLocation: boundB }
const aBeforeAid = matchVideoLocation(backToA, epA, { ...first, aid: next.aid })
assert.equal(aBeforeAid, undefined)
const returnedA = matchVideoLocation(backToA, epA, first)
assert.deepEqual(returnedA, boundA)

// Manual drag on A left this hint. At equal media times, only the fresh hint on returning A counts.
const tripHints: HistoryHints = new WeakMap()
let tripRow = { ...rows[0] }
const tripPlayer = { querySelectorAll: () => [tripRow] } as unknown as HTMLElement
const mediaA = { ...video, currentSrc: 'blob:episode-A' }
const mediaB = { ...video, currentSrc: 'blob:episode-B' }
recordHistoryHints(
  tripPlayer,
  [],
  () => visitA,
  tripHints,
  () => mediaA,
)
const resume = (boundLocation: typeof boundA, visit: symbol, media: HTMLVideoElement) =>
  boundLocation ? getConfirmedResumeTime(media, tripPlayer, visit, tripHints) : null
const returnVisit = Symbol(first.cid)
const transitions = [
  resume(bBeforeAid, visitB, mediaA),
  resume(boundB, visitB, mediaB),
  resume(aBeforeAid, returnVisit, mediaB),
  resume(returnedA, returnVisit, mediaA),
]
tripRow = { ...tripRow }
assert.deepEqual(
  [...transitions, resume(returnedA, returnVisit, mediaA)],
  [null, null, null, null, 570],
)

// B never bound: its CID must not claim A's unchanged route, but the original A can return.
assert.equal(matchVideoLocation(toB, epA, staleAid), undefined)
const fastReturn = { cid: first.cid, previousLocation: boundA }
assert.equal(matchVideoLocation(fastReturn, epA, { ...first, aid: next.aid }), undefined)
const returnWithPlayer = (url: URL, manifest: typeof first) =>
  matchVideoLocation(fastReturn, url, first, () => manifest)
assert.equal(returnWithPlayer(epB, first), undefined) // CID before URL
assert.equal(returnWithPlayer(epA, next), undefined) // player still on B
assert.equal(matchVideoLocation(fastReturn, epA, first), boundA)
