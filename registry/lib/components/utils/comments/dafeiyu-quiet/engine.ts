/**
 * 评论区引擎: 账号归并、判定、隐藏、提示行、撤销
 *
 * 只依赖 Bilibili-Evolved 的 commentApis 给出的 CommentItem / CommentReplyItem,
 * 不直接查询 bili-comments 的 shadow DOM, 因此 B 站改内部结构时更抗揍.
 */
import { commentAreaManager, forEachCommentItem } from '@/components/utils/comment-apis'
import type { CommentArea, CommentItem, CommentReplyItem } from '@/components/utils/comment-apis'
import { addComponentListener } from '@/core/settings'
import type { AvatarAnalyzer } from './avatar'
import type { Detector } from './detector'
import type { DafeiyuQuietOptions } from './options'
import type { AccountStore } from './store'
import type { AccountSnapshot, AccountText, CommentData, CommentMember, Verdict } from './types'

/** 隐藏评论时添加的类名 (样式由 shadow DOM 的 instantStyles 提供) */
const HIDDEN_CLASS = 'dafeiyu-quiet-hidden'
const NOTE_CLASS = 'dafeiyu-quiet-note'
const NOTE_TEXT_CLASS = 'dafeiyu-quiet-note-text'
const NOTE_BUTTON_CLASS = 'dafeiyu-quiet-note-button'

interface CommentRecord {
  mid: string
  rpid: string
  text: string
  isReply: boolean
  element: HTMLElement
  area: CommentArea
  /** 评论所属的主楼评论 */
  item: CommentItem
  account: Account
  hidden: boolean
}

interface Account {
  mid: string
  uname: string
  avatar: string
  sign: string
  level: number
  verify: number
  vip: number
  avatarBlue?: number | null
  avatarTried: boolean
  avatarLoading: boolean
  records: Map<string, CommentRecord>
  verdict: Verdict | null
}

interface AreaState {
  note: HTMLDivElement | null
  noteText: HTMLSpanElement | null
  hidden: Set<CommentRecord>
  records: Set<CommentRecord>
}

export interface EngineOptions {
  /** 组件名称, 用于监听组件选项变化 */
  componentName: string
  options: DafeiyuQuietOptions
  detector: Detector
  avatar: AvatarAnalyzer
  store: AccountStore
}

export interface CommentEngine {
  /** 注册评论回调与设置监听, 每个页面只需调用一次 */
  attach: () => void
  /** 组件开启时调用 */
  start: () => void
  /** 组件关闭时调用 */
  stop: () => void
}

export const createEngine = (params: EngineOptions): CommentEngine => {
  const { componentName, options, detector, avatar, store } = params

  const log = (...args: unknown[]) => {
    if (options.debug) {
      console.debug('[dafeiyu-quiet]', ...args)
    }
  }

  const safe = (label: string, fn: () => void) => {
    try {
      fn()
    } catch (error) {
      console.error(`[dafeiyu-quiet] ${label}`, error)
    }
  }

  const getThreshold = () => {
    const value = Number(options.threshold)
    return Number.isFinite(value) ? value : 60
  }

  const areas = new Map<CommentArea, AreaState>()
  const accounts = new Map<string, Account>()
  const listenedItems = new WeakSet<CommentItem>()
  // 本页被用户「显示」过的 mid
  const spared = new Set<string>()
  let enabled = false
  let stopped = false
  let currentPage = ''
  let attached = false

  const ensurePage = () => {
    const page = store.pageKey()
    if (page !== currentPage) {
      currentPage = page
      spared.clear()
    }
  }

  const ensureArea = (area: CommentArea): AreaState => {
    let state = areas.get(area)
    if (!state) {
      state = {
        note: null,
        noteText: null,
        hidden: new Set(),
        records: new Set(),
      }
      areas.set(area, state)
    }
    return state
  }

  const normalizeMember = (member: CommentMember) => ({
    uname: typeof member.uname === 'string' ? member.uname : '',
    avatar: typeof member.avatar === 'string' ? member.avatar : '',
    sign: typeof member.sign === 'string' ? member.sign : '',
    level: Number(member.level_info?.current_level) || 0,
    verify: typeof member.official_verify?.type === 'number' ? member.official_verify.type : -1,
    vip: Number(member.vip?.vipStatus) || 0,
  })

  const ensureAccount = (
    mid: string,
    member: CommentMember | undefined,
    item: CommentReplyItem,
  ): Account => {
    let account = accounts.get(mid)
    if (!account) {
      account = {
        mid,
        uname: '',
        avatar: '',
        sign: '',
        level: 0,
        verify: -1,
        vip: 0,
        avatarBlue: undefined,
        avatarTried: false,
        avatarLoading: false,
        records: new Map(),
        verdict: null,
      }
      accounts.set(mid, account)
    }
    if (member) {
      const normalized = normalizeMember(member)
      if (normalized.uname) {
        account.uname = normalized.uname
      }
      if (normalized.avatar) {
        account.avatar = normalized.avatar
      }
      if (normalized.sign) {
        account.sign = normalized.sign
      }
      if (normalized.level) {
        account.level = normalized.level
      }
      if (normalized.verify !== -1) {
        account.verify = normalized.verify
      }
      if (normalized.vip) {
        account.vip = normalized.vip
      }
    } else if (!account.uname && item.userName) {
      account.uname = String(item.userName)
    }
    return account
  }

  const removeNote = (area: CommentArea) => {
    const state = areas.get(area)
    if (!state?.note) {
      return
    }
    state.note.remove()
    state.note = null
    state.noteText = null
  }

  // 「显示 / 不再隐藏」需要回调到稍后才定义的 restoreArea, 用一个间接引用打破循环依赖
  let restoreNote: (area: CommentArea, whitelist: boolean) => void = () => undefined

  const ensureNote = (area: CommentArea): AreaState => {
    const state = ensureArea(area)
    if (state.note) {
      return state
    }
    const host = area.element
    const parent = host?.parentNode
    if (!host || !parent) {
      return state
    }
    const note = document.createElement('div')
    note.className = NOTE_CLASS
    const text = document.createElement('span')
    text.className = NOTE_TEXT_CLASS
    const show = document.createElement('button')
    show.type = 'button'
    show.className = NOTE_BUTTON_CLASS
    show.textContent = '显示'
    show.addEventListener('click', () => restoreNote(area, false))
    const allow = document.createElement('button')
    allow.type = 'button'
    allow.className = NOTE_BUTTON_CLASS
    allow.textContent = '不再隐藏'
    allow.addEventListener('click', () => restoreNote(area, true))
    note.append(text, show, allow)
    parent.insertBefore(note, host)
    state.note = note
    state.noteText = text
    return state
  }

  const updateNote = (area: CommentArea) => {
    const state = areas.get(area)
    if (!state) {
      return
    }
    const count = state.hidden.size
    if (!count) {
      removeNote(area)
      return
    }
    const ensured = ensureNote(area)
    if (!ensured.noteText) {
      return
    }
    ensured.noteText.textContent = `大肥鱼极简屏蔽：已隐藏 ${count} 条疑似 AI 评论`
  }

  const hideRecord = (record: CommentRecord) => {
    if (record.hidden) {
      return
    }
    record.element.classList.add(HIDDEN_CLASS)
    record.hidden = true
    const state = ensureArea(record.area)
    state.hidden.add(record)
    updateNote(record.area)
  }

  const unhideRecord = (record: CommentRecord) => {
    if (!record.hidden) {
      return
    }
    record.element.classList.remove(HIDDEN_CLASS)
    record.hidden = false
    const state = areas.get(record.area)
    if (state) {
      state.hidden.delete(record)
      updateNote(record.area)
    }
  }

  const removeRecord = (record: CommentRecord) => {
    const { account } = record
    for (const [key, value] of account.records) {
      if (value === record) {
        account.records.delete(key)
        break
      }
    }
    const state = areas.get(record.area)
    if (state) {
      state.records.delete(record)
      if (record.hidden) {
        unhideRecord(record)
      }
      updateNote(record.area)
    }
    if (account.records.size === 0) {
      accounts.delete(account.mid)
    }
  }

  const addRecord = (
    area: CommentArea,
    parentItem: CommentItem,
    item: CommentReplyItem,
    data: CommentData | undefined,
    isReply: boolean,
  ): CommentRecord | null => {
    const element = item.element as HTMLElement | undefined
    if (!area || !element) {
      return null
    }
    const state = ensureArea(area)
    const member = data?.member
    const mid = String(member?.mid ?? item.userId ?? '')
    if (!mid || mid === 'undefined' || mid === 'null') {
      return null
    }
    const rpid = String(item.id ?? '')
    const text = String(item.content ?? data?.content?.message ?? '')
    const account = ensureAccount(mid, member, item)
    const accountKey = `${isReply ? 'r' : 't'}:${rpid || element}`
    const existing = account.records.get(accountKey)
    if (existing) {
      // repliesUpdate 会把已有回复再送一遍; 同一条回复只更新文本, 不重复入账
      if (existing.element !== element) {
        const oldState = areas.get(existing.area)
        if (existing.hidden) {
          existing.element.classList.remove(HIDDEN_CLASS)
          existing.hidden = false
        }
        if (oldState) {
          oldState.records.delete(existing)
          oldState.hidden.delete(existing)
          updateNote(existing.area)
        }
        existing.element = element
        existing.area = area
        existing.item = parentItem
        state.records.add(existing)
      }
      existing.text = text
      existing.isReply = isReply
      return existing
    }
    const record: CommentRecord = {
      mid,
      rpid,
      text,
      isReply,
      element,
      area,
      item: parentItem,
      account,
      hidden: false,
    }
    account.records.set(accountKey, record)
    state.records.add(record)
    return record
  }

  const textsOf = (account: Account): AccountText[] =>
    [...account.records.values()].map(record => ({
      text: record.text,
      isReply: record.isReply,
    }))

  const accountSnapshot = (account: Account): AccountSnapshot => ({
    mid: account.mid,
    uname: account.uname,
    avatar: account.avatar,
    sign: account.sign,
    level: account.level,
    verify: account.verify,
    vip: account.vip,
    avatarBlue: account.avatarBlue,
  })

  const applyVerdict = (account: Account, verdict: Verdict) => {
    const shouldHide = verdict.level === 'fish' && !spared.has(account.mid)
    account.records.forEach(record => {
      if (shouldHide) {
        hideRecord(record)
      } else {
        unhideRecord(record)
      }
    })
  }

  const evaluate = (account: Account | undefined) => {
    if (!enabled || !account || account.records.size === 0) {
      return
    }
    ensurePage()
    const { mid } = account
    let verdict: Verdict
    if (store.isWhite(mid)) {
      verdict = { score: 0, raw: 0, level: 'human', reasons: [{ w: -99, why: '白名单' }] }
    } else if (store.isBlocked(mid)) {
      verdict = { score: 99, raw: 99, level: 'fish', reasons: [{ w: 99, why: '已在遣返名单' }] }
    } else {
      const texts = textsOf(account)
      const topCount = texts.filter(text => !text.isReply).length
      const snapshot = accountSnapshot(account)
      if (!options.avatarCheck) {
        snapshot.avatarBlue = undefined
      }
      const result = detector.judge(snapshot, texts, {
        topCount,
        priorPages: store.prior(mid),
        // 原项目实现了 callouts 判定但尚未接入引擎, 这里保持原行为
        calledOut: 0,
        upMid: '',
      })
      verdict = { ...result, level: detector.levelOf(result.score, getThreshold()) }
    }
    account.verdict = verdict

    // 头像只可能加分 (最多 +22). 只在「加上头像有可能越过阈值」时分析,
    // 已经判 fish 或明显够不到的账号不再发头像请求.
    const threshold = getThreshold()
    const avatarCouldMatter = verdict.level !== 'fish' && verdict.score + 22 >= threshold
    if (
      avatarCouldMatter &&
      options.avatarCheck &&
      account.avatar &&
      !account.avatarTried &&
      !store.isWhite(mid) &&
      !store.isBlocked(mid)
    ) {
      account.avatarTried = true
      account.avatarLoading = true
      avatar
        .analyze(account.avatar)
        .then(ratio => {
          account.avatarBlue = ratio
          account.avatarLoading = false
          if (enabled && !stopped) {
            safe('avatar reevaluate', () => evaluate(account))
          }
        })
        .catch(() => {
          account.avatarLoading = false
          if (enabled && !stopped) {
            safe('avatar reevaluate failed', () => evaluate(account))
          }
        })
    }

    applyVerdict(account, verdict)

    // 头像还没回来时不记前科、不写遣返名单, 避免「先误判、后改不回来」;
    // 本页被用户「显示」过的账号也不要重新写回名单.
    if (verdict.level === 'fish' && !account.avatarLoading && !spared.has(mid)) {
      if (verdict.raw >= threshold) {
        store.mark(mid, account.uname)
      }
      store.addBlock(accountSnapshot(account), verdict.score)
    }
  }

  const restoreArea = (area: CommentArea, whitelist: boolean) => {
    const state = areas.get(area)
    if (!state) {
      return
    }
    const mids = new Set<string>()
    for (const record of [...state.hidden]) {
      mids.add(record.mid)
      unhideRecord(record)
    }
    for (const mid of mids) {
      const account = accounts.get(mid)
      store.removeBlock(mid)
      if (whitelist) {
        store.addWhite(account ? accountSnapshot(account) : { mid, uname: '' })
      } else {
        spared.add(mid)
      }
    }
    for (const mid of mids) {
      const account = accounts.get(mid)
      if (account && enabled) {
        safe('restore reevaluate', () => evaluate(account))
      }
    }
    updateNote(area)
    log('restore area', { whitelist, mids: [...mids] })
  }

  restoreNote = restoreArea

  const listenItem = (item: CommentItem) => {
    if (!item || listenedItems.has(item) || typeof item.addEventListener !== 'function') {
      return
    }
    listenedItems.add(item)
    item.addEventListener('repliesUpdate', event => {
      if (!enabled) {
        return
      }
      const affected = new Set<Account>()
      for (const reply of event.detail ?? []) {
        const record = addRecord(
          item.parent,
          item,
          reply,
          reply.frameworkSpecificProps as CommentData | undefined,
          true,
        )
        if (record) {
          affected.add(record.account)
        }
      }
      for (const account of affected) {
        safe('replies evaluate', () => evaluate(account))
      }
    })
  }

  const ingestItem = (item: CommentItem) => {
    if (!enabled || !item?.element || !item.parent) {
      return
    }
    const data = item.frameworkSpecificProps as CommentData | undefined
    // 只处理新版评论区: 旧版评论区的 frameworkSpecificProps 没有 member, 直接跳过整条
    if (!data?.member) {
      return
    }
    ensurePage()
    const affected = new Set<Account>()
    const top = addRecord(item.parent, item, item, data, false)
    if (top) {
      affected.add(top.account)
    }
    const replies = Array.isArray(item.replies) ? item.replies : []
    for (const reply of replies) {
      const record = addRecord(
        item.parent,
        item,
        reply,
        reply.frameworkSpecificProps as CommentData | undefined,
        true,
      )
      if (record) {
        affected.add(record.account)
      }
    }
    listenItem(item)
    for (const account of affected) {
      safe('ingest evaluate', () => evaluate(account))
    }
  }

  const ingestExistingItems = () => {
    for (const area of commentAreaManager.commentAreas) {
      for (const item of area.items) {
        safe('ingest existing', () => ingestItem(item))
      }
    }
  }

  const removeItem = (item: CommentItem) => {
    if (!item) {
      return
    }
    const affected = new Set<Account>()
    for (const account of [...accounts.values()]) {
      for (const record of [...account.records.values()]) {
        if (record.item === item) {
          affected.add(account)
          removeRecord(record)
        }
      }
    }
    for (const account of affected) {
      if (account.records.size > 0 && enabled) {
        safe('remove reevaluate', () => evaluate(account))
      }
    }
  }

  const resetArea = (area: CommentArea) => {
    const state = areas.get(area)
    if (!state) {
      return
    }
    const affected = new Set<Account>()
    for (const record of [...state.records]) {
      affected.add(record.account)
      removeRecord(record)
    }
    removeNote(area)
    areas.delete(area)
    // 该账号可能还有评论在别的评论区, 按剩下的文本重判
    for (const account of affected) {
      if (accounts.has(account.mid) && account.records.size > 0 && enabled) {
        safe('area reset reevaluate', () => evaluate(account))
      }
    }
  }

  const rejudgeAll = () => {
    if (!enabled) {
      return
    }
    ensurePage()
    for (const account of [...accounts.values()]) {
      safe('rejudge', () => evaluate(account))
    }
  }

  const bindSettings = () => {
    const onOptionChange = () => {
      if (enabled) {
        rejudgeAll()
      }
    }
    addComponentListener(`${componentName}.threshold`, onOptionChange)
    addComponentListener(`${componentName}.avatarCheck`, onOptionChange)
  }

  const start = () => {
    if (enabled) {
      return
    }
    stopped = false
    enabled = true
    ensurePage()
    // attach() 期间跳过的首屏评论, 以及停用期间新增的评论, 在这里补一次判定
    ingestExistingItems()
    rejudgeAll()
    log('start')
  }

  const stop = () => {
    if (!enabled) {
      return
    }
    enabled = false
    stopped = true
    for (const account of accounts.values()) {
      for (const record of account.records.values()) {
        if (record.hidden) {
          unhideRecord(record)
        }
      }
    }
    for (const state of areas.values()) {
      state.hidden.clear()
    }
    for (const area of [...areas.keys()]) {
      removeNote(area)
    }
    store.flush()
    log('stop')
  }

  const attach = () => {
    if (attached) {
      return
    }
    forEachCommentItem({
      added: item => safe('item added', () => ingestItem(item)),
      removed: item => safe('item removed', () => removeItem(item)),
    })
    // 导出的 forEachCommentArea 封装只接受 added 回调, 这里需要 removed 来清理被销毁的评论区
    commentAreaManager.forEachCommentArea({
      removed: area => safe('area removed', () => resetArea(area)),
    })
    bindSettings()
    attached = true
  }

  return {
    attach,
    start,
    stop,
  }
}
