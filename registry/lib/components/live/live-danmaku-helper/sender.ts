import { getJsonWithCredentials } from '@/core/ajax'
import { getCsrf, getUID, delay, dq, dqa } from '@/core/utils'
import { childListSubtree } from '@/core/observer'
import { select } from '@/core/spin-query'
import { Toast } from '@/core/toast'
import { withControlBar } from '@/components/live/live-control-bar'

//  live/danmaku-sendbar
const liveInputSelector = [
  '.control-panel-ctnr .chat-input-ctnr .chat-input',
  '.chat-input-ctnr .chat-input',
  '.chat-input',
  '[class*="chat-input"] textarea',
  '[class*="chat-input"] input',
].join(', ')

const liveSendButtonSelector = [
  '.control-panel-ctnr .chat-input-ctnr ~ .bottom-actions .bl-button--primary',
  '.bottom-actions .bl-button--primary',
  '.chat-input-ctnr ~ .bottom-actions button',
  '.control-panel-ctnr button[class*="send"]',
  '.chat-input-ctnr button',
].join(', ')

const isVisible = (element: Element): element is HTMLElement =>
  element instanceof HTMLElement &&
  (element.offsetParent !== null || element.getClientRects().length > 0)

const queryVisible = (selector: string): HTMLElement | null => dqa(selector).find(isVisible) ?? null

const fullscreenInputSelector = '#fullscreen-danmaku-vm .fullscreen-danmaku input.chat-input'
const fullscreenSendButtonSelector = '#fullscreen-danmaku-vm .fullscreen-danmaku .send-danmaku'

const isBrowserFullscreen = () =>
  Boolean(
    document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement ||
      (document as any).msFullscreenElement,
  )

const getPathRoomId = () => window.location.pathname.match(/\/(\d+)/)?.[1] ?? ''

interface RoomInitResponse {
  code?: number
  data?: {
    room_id?: number
  }
}

const realRoomIdCache = new Map<string, string>()

const resolveRealRoomId = async (): Promise<string> => {
  const pathRoomId = getPathRoomId()
  if (!pathRoomId) {
    return ''
  }
  const cached = realRoomIdCache.get(pathRoomId)
  if (cached) {
    return cached
  }
  try {
    const result = await getJsonWithCredentials<RoomInitResponse>(
      `https://api.live.bilibili.com/room/v1/Room/room_init?id=${encodeURIComponent(pathRoomId)}`,
    )
    if (result?.code === 0 && result.data?.room_id) {
      const realId = String(result.data.room_id)
      realRoomIdCache.set(pathRoomId, realId)
      return realId
    }
  } catch {
    // 失败时回退使用路径中的房间号，不缓存失败结果
  }
  return pathRoomId
}

const setNativeValue = (input: HTMLElement, text: string) => {
  input.focus()
  if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
    const proto = (input instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement)
      .prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    if (setter) {
      setter.call(input, text)
    } else {
      input.value = text
    }
  }
  input.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }),
  )
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

export interface EmoticonPermission {
  unique: string
  emoji: string
  perm: number
  url?: string
  unlockShowText?: string
}

interface EmoticonApiItem {
  emoji?: string
  emoticon_unique?: string
  perm?: number
  url?: string
  unlock_show_text?: string
}

interface EmoticonApiPackage {
  pkg_type?: number
  emoticons?: EmoticonApiItem[]
}

interface EmoticonApiResponse {
  code?: number
  data?: {
    data?: EmoticonApiPackage[]
  }
}

interface RoomEmoticonPermissions {
  byUnique: Map<string, EmoticonPermission>
  byImagePath: Map<string, EmoticonPermission>
}

const normalizeEmoticonImagePath = (rawUrl: string): string => {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return ''
  }
  try {
    const { pathname } = new URL(trimmed, window.location.origin)
    return pathname.replace(/@[^/]+$/, '')
  } catch {
    return trimmed
      .replace(/^https?:\/\/[^/]+/, '')
      .replace(/[?#].*$/, '')
      .replace(/@[^/]+$/, '')
  }
}

const emoticonPermissionCache = new Map<string, RoomEmoticonPermissions>()
const emoticonPermissionRequests = new Map<string, Promise<RoomEmoticonPermissions | null>>()

export const clearEmoticonPermissionCache = () => {
  emoticonPermissionCache.clear()
  emoticonPermissionRequests.clear()
  realRoomIdCache.clear()
}

export const getCachedEmoticonPermission = (emoticonUnique: string): EmoticonPermission | null => {
  const roomKey = getPathRoomId()
  return (roomKey && emoticonPermissionCache.get(roomKey)?.byUnique.get(emoticonUnique)) || null
}

export const getCachedEmoticonPermissionByUrl = (imageUrl: string): EmoticonPermission | null => {
  const roomKey = getPathRoomId()
  const imagePath = normalizeEmoticonImagePath(imageUrl)
  if (!roomKey || !imagePath) {
    return null
  }
  return emoticonPermissionCache.get(roomKey)?.byImagePath.get(imagePath) ?? null
}

export const loadRoomEmoticonPermissions = async (): Promise<RoomEmoticonPermissions | null> => {
  const roomKey = getPathRoomId()
  if (!roomKey || !getUID()) {
    return null
  }
  const cached = emoticonPermissionCache.get(roomKey)
  if (cached) {
    return cached
  }
  const pending = emoticonPermissionRequests.get(roomKey)
  if (pending) {
    return pending
  }

  const request = (async () => {
    try {
      const realRoomId = await resolveRealRoomId()
      const result = await getJsonWithCredentials<EmoticonApiResponse>(
        `https://api.live.bilibili.com/xlive/web-ucenter/v2/emoticon/GetEmoticons?platform=pc&room_id=${encodeURIComponent(
          realRoomId,
        )}`,
      )
      if (result?.code !== 0 || !Array.isArray(result.data?.data)) {
        return null
      }
      const byUnique = new Map<string, EmoticonPermission>()
      const byImagePath = new Map<string, EmoticonPermission>()
      for (const pkg of result.data.data) {
        // pkg_type === 3 为内联小表情（如 [比心]），走普通文本弹幕发送，不作为大表情处理
        if (pkg.pkg_type === 3 || !Array.isArray(pkg.emoticons)) {
          continue
        }
        for (const item of pkg.emoticons) {
          const unique = item.emoticon_unique?.trim()
          if (!unique) {
            continue
          }
          const permission: EmoticonPermission = {
            unique,
            emoji: item.emoji?.trim() ?? '',
            perm: Number(item.perm ?? 0),
            url: item.url?.trim() || undefined,
            unlockShowText: item.unlock_show_text?.trim() || undefined,
          }
          byUnique.set(unique, permission)
          if (permission.url) {
            const imagePath = normalizeEmoticonImagePath(permission.url)
            if (imagePath) {
              byImagePath.set(imagePath, permission)
            }
          }
        }
      }
      const roomPermissions: RoomEmoticonPermissions = { byUnique, byImagePath }
      emoticonPermissionCache.set(roomKey, roomPermissions)
      return roomPermissions
    } catch {
      return null
    } finally {
      emoticonPermissionRequests.delete(roomKey)
    }
  })()

  emoticonPermissionRequests.set(roomKey, request)
  return request
}

interface SendApiResult {
  ok: boolean
  message?: string
}

const sendByApi = async (text: string, dmType?: '1'): Promise<SendApiResult> => {
  try {
    const roomid = await resolveRealRoomId()
    const csrf = getCsrf()
    if (!roomid || !csrf) {
      return { ok: false }
    }

    const formData = new FormData()
    const fields: Record<string, string> = {
      bubble: '0',
      msg: text,
      color: '16777215',
      mode: '1',
      room_type: '0',
      jumpfrom: '82002',
      reply_mid: '0',
      reply_attr: '0',
      replay_dmid: '',
      statistics: JSON.stringify({ appId: 100, platform: 5 }),
      reply_type: '0',
      reply_uname: '',
      data_extend: JSON.stringify({ trackid: '-99998' }),
      fontsize: '25',
      rnd: Math.floor(Date.now() / 1000).toString(),
      roomid,
      csrf,
      csrf_token: csrf,
    }
    if (dmType) {
      fields.dm_type = dmType
    }
    Object.entries(fields).forEach(([key, value]) => formData.append(key, value))

    const response = await fetch('https://api.live.bilibili.com/msg/send', {
      method: 'POST',
      body: formData,
      credentials: 'include',
    })
    const result = await response.json()
    return {
      ok: result.code === 0,
      message: result.message || result.msg || undefined,
    }
  } catch {
    return { ok: false }
  }
}

const sendByFullscreenDom = async (text: string) => {
  let sent = false
  await withControlBar(async () => {
    const input = await select<HTMLElement>(() => queryVisible(fullscreenInputSelector), {
      maxRetry: 5,
      queryInterval: 200,
    })
    if (!input) {
      return
    }
    setNativeValue(input, text)
    await delay(100)
    const sendButton = dqa(fullscreenSendButtonSelector).find(
      (button): button is HTMLButtonElement =>
        isVisible(button) && !button.classList.contains('send-danmaku-disabled'),
    )
    if (!sendButton) {
      return
    }
    sendButton.click()
    sent = true
  })
  return sent
}

const sendByDom = async (text: string) => {
  if (isBrowserFullscreen()) {
    return sendByFullscreenDom(text)
  }
  const input = queryVisible(liveInputSelector)
  if (!input) {
    return false
  }
  setNativeValue(input, text)

  const inputContainer = input.closest<HTMLElement>('.chat-input-ctnr')
  const sendButton = await select<HTMLElement>(
    () => {
      const dynamicSendButton = inputContainer?.querySelector<HTMLElement>('.send-btn-wrapper')
      if (dynamicSendButton && isVisible(dynamicSendButton)) {
        return dynamicSendButton
      }
      return (
        dqa(liveSendButtonSelector).find(
          (button): button is HTMLElement =>
            isVisible(button) &&
            !(button instanceof HTMLButtonElement && button.disabled) &&
            button.getAttribute('aria-disabled') !== 'true',
        ) ?? null
      )
    },
    { maxRetry: 10, queryInterval: 100 },
  )
  if (!sendButton) {
    return false
  }
  sendButton.click()
  return true
}

const normalizeText = (s: string) => s.replace(/\s+/g, ' ').trim()

type EchoMatcher =
  | {
      kind: 'text'
      text: string
    }
  | {
      kind: 'emoticon'
      emoticonUnique: string
      label?: string
    }

type EchoResult = 'confirmed' | 'dropped' | 'inconclusive'
const waitForOwnEcho = (matcher: EchoMatcher, timeout = 3000): Promise<EchoResult> => {
  const panel = dq('.chat-history-panel')
  const myUid = String(getUID() ?? '')
  if (!panel || !myUid) {
    return Promise.resolve('inconclusive')
  }
  const targetText =
    matcher.kind === 'text' ? normalizeText(matcher.text) : normalizeText(matcher.label ?? '')
  return new Promise<EchoResult>(resolve => {
    let done = false
    let observer!: MutationObserver
    let timer!: ReturnType<typeof setTimeout>
    const finish = (result: EchoResult) => {
      if (done) {
        return
      }
      done = true
      observer.disconnect()
      clearTimeout(timer)
      resolve(result)
    }
    const getItemText = (item: Element): string => {
      const dataDanmaku = item.getAttribute('data-danmaku')
      if (dataDanmaku) {
        return dataDanmaku
      }
      return (
        item.querySelector('.danmaku-item-right, .danmaku-content, .chat-item-content')
          ?.textContent ?? ''
      )
    }
    const classify = (item: Element): 'mine' | 'other' | null => {
      if (!item.matches?.('.chat-item.danmaku-item')) {
        return null
      }
      const uid = item.getAttribute('data-uid')
      if (!uid) {
        return null
      }
      if (uid !== myUid) {
        return 'other'
      }
      if (matcher.kind === 'emoticon') {
        const fileId = item.getAttribute('data-file-id')?.trim()
        const isEmoticonItem =
          item.classList.contains('chat-emoticon') || item.getAttribute('data-type') === '1'
        if (fileId && fileId === matcher.emoticonUnique) {
          return 'mine'
        }
        if (isEmoticonItem && targetText && normalizeText(getItemText(item)) === targetText) {
          return 'mine'
        }
        return 'other'
      }
      if (normalizeText(getItemText(item)) === targetText) {
        return 'mine'
      }
      return 'other'
    }
    const scan = (node: HTMLElement) => {
      const items = node.matches?.('.chat-item.danmaku-item')
        ? [node]
        : dqa(node, '.chat-item.danmaku-item')
      for (const item of items) {
        if (classify(item) === 'mine') {
          finish('confirmed')
          return
        }
      }
    }
    ;[observer] = childListSubtree(panel, mutations => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (node instanceof HTMLElement) {
            scan(node)
          }
          if (done) {
            return
          }
        }
      }
    })
    timer = setTimeout(() => finish('dropped'), timeout)
  })
}

const notifySendFailed = (text: string, hint: string) => {
  Toast.error(`弹幕「${text}」可能未发送成功。${hint}`, '直播弹幕助手', 5000)
}

export const sendDanmaku = async (text: string, compatible = false): Promise<boolean> => {
  const echo = waitForOwnEcho({ kind: 'text', text })

  if (compatible) {
    if (!(await sendByDom(text))) {
      notifySendFailed(text, '未找到直播间输入框，请确认输入框可用。')
      return false
    }
    const echoResult = await echo
    if (echoResult === 'confirmed' || echoResult === 'inconclusive') {
      return true
    }
    notifySendFailed(text, '弹幕可能发送失败')
    return false
  }

  const apiResult = await sendByApi(text)
  if (!apiResult.ok) {
    const reason = apiResult.message ? `${apiResult.message}。` : ''
    notifySendFailed(text, `${reason}可在该组件设置中开启「兼容发送」后重试。`)
    return false
  }
  const echoResult = await echo
  if (echoResult === 'confirmed' || echoResult === 'inconclusive') {
    return true
  }
  notifySendFailed(text, '弹幕可能发送失败')
  return false
}

export const sendEmoticonDanmaku = async (
  emoticonUnique: string,
  label = emoticonUnique,
): Promise<boolean> => {
  const roomPermissions = await loadRoomEmoticonPermissions()
  const permission = roomPermissions?.byUnique.get(emoticonUnique)
  if (roomPermissions && (!permission || permission.perm !== 1)) {
    const unlockHint = permission?.unlockShowText ? `（${permission.unlockShowText}）` : ''
    Toast.info(`暂无发送大表情「${label}」的权限${unlockHint}`, '直播弹幕助手', 3000)
    return false
  }

  const echo = waitForOwnEcho({ kind: 'emoticon', emoticonUnique, label })
  const apiResult = await sendByApi(emoticonUnique, '1')
  if (!apiResult.ok) {
    const reason = apiResult.message || '请确认你拥有该大表情的发送权限。'
    Toast.error(`大表情「${label}」发送失败：${reason}`, '直播弹幕助手', 5000)
    return false
  }
  const echoResult = await echo
  if (echoResult === 'confirmed' || echoResult === 'inconclusive') {
    return true
  }
  Toast.error(`大表情「${label}」可能未发送成功。`, '直播弹幕助手', 5000)
  return false
}
