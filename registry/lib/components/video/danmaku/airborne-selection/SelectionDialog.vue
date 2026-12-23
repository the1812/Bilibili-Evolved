<template>
  <div
    class="airborne-selection"
    :class="{ 'is-show': isDialogVisible }"
    :style="{ '--scale': scaleForFullscreen }"
  >
    <div class="airborne-header">
      <span class="airborne-header-title">疑似有 {{ airborneList.length }} 条空降位置</span>
      <span class="airborne-ignore" @click.stop="togglePause">忽略此视频</span>
    </div>
    <div>
      <!-- 默认项：取消空降，不参与 v-for 渲染 -->
      <div
        class="airborne-item is-cancel"
        :class="{ 'is-selected': selectedSecond === cancelSecond }"
        @click="onCancelAirborne"
      >
        <div class="airborne-item-bg">
          <div class="airborne-item-fill"></div>
        </div>
        <div class="airborne-item-text">
          <div class="airborne-item-index"></div>
          <div class="airborne-item-doc">取消空降（点击或Tab键向下选择）</div>
        </div>
      </div>
      <div
        v-for="airborne in airborneList"
        :key="airborne.second"
        class="airborne-item"
        :class="{ 'is-selected': selectedSecond === airborne.second }"
        @click="onSelectAirborne(airborne)"
      >
        <div class="airborne-item-bg">
          <div class="airborne-item-fill" :style="{ width: airborne.percentage + '%' }"></div>
        </div>
        <div class="airborne-item-text">
          <div class="airborne-item-index"></div>
          <div class="airborne-item-doc">{{ airborne.formatTime }} - {{ airborne.content }}</div>
        </div>
        <div class="airborne-item-offset">
          <span>{{ airborne.offset > 0 ? '+' + airborne.offset : airborne.offset }}s</span>
        </div>
      </div>
    </div>
    <div class="airborne-close" @click="closeDialog">
      <div class="airborne-close-left">
        <div
          class="airborne-close-left-bar"
          :style="{
            '--left-deg':
              showTimePercentage >= 0.5
                ? -45 - (225 - 45) * (1 - showTimePercentage) * 2 + 'deg'
                : '-225deg',
          }"
        ></div>
      </div>
      <div class="airborne-close-right">
        <div
          class="airborne-close-right-bar"
          :style="{
            '--right-deg':
              showTimePercentage <= 0.5
                ? -45 - (225 - 45) * (0.5 - showTimePercentage) * 2 + 'deg'
                : '-45deg',
          }"
        ></div>
      </div>
      <svg xmlns="http://www.w3.org/2000/svg" fill="none" data-pointer="none" viewBox="0 0 16 16">
        <path
          fill="#000"
          fill-opacity=".3"
          fill-rule="evenodd"
          d="M1 8a7 7 0 1 1 14 0A7 7 0 0 1 1 8"
          clip-rule="evenodd"
        ></path>
        <path
          fill="#fff"
          fill-rule="evenodd"
          d="M5.168 5.977a.572.572 0 0 1 .809-.81L8 7.192l2.023-2.023a.572.572 0 0 1 .81.809L8.808 8l2.023 2.023a.572.572 0 1 1-.809.81L8 8.808l-2.023 2.023a.572.572 0 1 1-.81-.809L7.192 8z"
          clip-rule="evenodd"
          opacity=".714"
        ></path>
      </svg>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { playerAgent } from '@/components/video/player-agent'
import { DanmakuRecord, forEachVideoDanmaku } from '@/components/video/video-danmaku'
import { videoChange } from '@/core/observer'
import {
  addComponentListener,
  getComponentSettings,
  removeComponentListener,
} from '@/core/settings'
import { select } from '@/core/spin-query'
import { formatDuration } from '@/core/utils/formatters'
import { useScopedConsole } from '@/core/utils/log'
import { parseAirborneTime } from './airborne-time'
import { fetchAirborneDanmaku, AirborneDanmakuItem, getPlayerIds } from './airborne-danmaku'
import { analysisStrategies, AnalysisStrategy } from './analysis-strategy'

const console = useScopedConsole('快捷空降')

const componentName = 'airborneSelection'

// 与 @/components/video/player-adaptor/events 中 PlayerMode 枚举保持一致
const PlayerMode = {
  Fullscreen: 'full',
  WebFullscreen: 'web',
} as const

///---

// 空降弹窗展示时长（秒），倒计时基于视频实际播放时间计算
const displayDuration = 5

// 弹窗淡出动画时长（毫秒），与下方样式中的 transition 保持一致
const dialogHideDuration = 180

let videoElement: HTMLVideoElement | null = null

let closeTimer: number | null = null
interface Airborne {
  content: string
  second: number
  formatTime: string
  percentage: number
  offset: number
}

const settings = getComponentSettings(componentName)

const airborneList = ref<Airborne[]>([]) // 有效空降时间列表（仅真实空降项）
const isDialogVisible = ref(false) // 控制淡入淡出, 列表在淡出结束后才清空
const videoDuration = ref(0)
const shownAtTime = ref(0) // 弹窗展示时的视频时间点（秒）
const cancelSecond = ref(0) // 默认"取消空降"项对应的时间点
const selectedSecond = ref(0)
const showTimePercentage = ref(1)
const scaleForFullscreen = ref(1)
const isPaused = ref(false) // 当前视频是否暂停空降分析
const strategy = ref<AnalysisStrategy>(settings.options.analysisStrategy as AnalysisStrategy)
const fullAnalysisFailed = ref(false) // 当前视频完整分析取数失败时临时改用实时分析, 不修改设置
const isRealtimeActive = computed(
  () => strategy.value === analysisStrategies.realtime || fullAnalysisFailed.value,
)
const analyzedCid = ref<number | null>(null) // 已取数/正在取数的视频 cid
const analysisToken = ref(0) // 防止视频快速切换时旧请求写回
const danmakuBySecond = ref<Map<number, AirborneDanmakuItem[]>>(new Map()) // 完整分析候选弹幕按出现秒分桶
const lastProcessedSecond = ref(-1) // 已消费到的秒数, 避免同一秒被重复消费

/** 关闭弹窗, 播放淡出动画后再清空内容, 避免隐藏瞬间内容消失 */
const closeDialog = () => {
  if (!isDialogVisible.value) {
    return
  }
  isDialogVisible.value = false
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer)
  }
  closeTimer = window.setTimeout(() => {
    closeTimer = null
    if (isDialogVisible.value) {
      return
    }
    airborneList.value = []
    selectedSecond.value = 0
    cancelSecond.value = 0
    showTimePercentage.value = 1
  }, dialogHideDuration)
}

const resetFullDanmaku = () => {
  danmakuBySecond.value = new Map()
  lastProcessedSecond.value = -1
}

/** 忽略当前视频，切换视频后自动恢复 */
const togglePause = () => {
  isPaused.value = true
  closeDialog()
}

const onSelectAirborne = (airborne: Airborne) => {
  selectedSecond.value = airborne.second

  // 先以跳转目标时间点重新锚定展示窗口，再 seek，避免跳转期间被旧 currentTime 判定超时
  shownAtTime.value = airborne.second
  showTimePercentage.value = 1
  playerAgent.nativeApi.seek(airborne.second, false)
}

/** 选中默认项：取消空降，回到弹窗展示时的时间点 */
const onCancelAirborne = () => {
  selectedSecond.value = cancelSecond.value

  // 向后跳转，同样先锚定再 seek，防止回跳完成前的旧 timeupdate 瞬间隐藏组件
  shownAtTime.value = cancelSecond.value
  showTimePercentage.value = 1
  playerAgent.nativeApi.seek(cancelSecond.value, false)
}

/** 切换到下一个空降项（取消项 → 空降项 → … → 取消项循环），弹窗未激活时返回 false */
const selectNextAirborne = (): boolean => {
  // 淡出动画期间列表尚未清空, 但弹窗已不可交互, 不应触发跳转
  if (!isDialogVisible.value || airborneList.value.length === 0) {
    return false
  }
  const index = airborneList.value.findIndex(ele => ele.second === selectedSecond.value)
  // 当前选中取消项：跳到第一个空降项
  if (index === -1) {
    onSelectAirborne(airborneList.value[0])
    return true
  }
  // 最后一个空降项的下一项是取消项
  if (index === airborneList.value.length - 1) {
    onCancelAirborne()
    return true
  }
  onSelectAirborne(airborneList.value[index + 1])
  return true
}

/**
 * 创建空降时间item
 * @param second 空降时间
 * @param content 空降内容
 */
const createAirborne = (second: number, content: string) => {
  // 卫 如果不在剩余播放时间区间之内
  const playbackTime = playerAgent.nativeApi.getCurrentTime()
  const currentTime = Math.floor(playbackTime)
  if (second <= currentTime || second >= videoDuration.value) {
    return
  }

  // 有新候选时展示弹窗; 若正处于淡出等待清空阶段, 先清掉旧内容再从空列表开始
  if (!isDialogVisible.value) {
    isDialogVisible.value = true
    if (closeTimer !== null) {
      window.clearTimeout(closeTimer)
      closeTimer = null
      airborneList.value = []
      selectedSecond.value = 0
      cancelSecond.value = 0
    }
  }

  // 卫 如果在列表中已经有重复的
  if (airborneList.value.findIndex(ele => ele.second === second) > -1) {
    return
  }

  // 列表为空时初始化默认取消项的时间点（默认项在模板中硬编码）
  if (airborneList.value.length === 0) {
    cancelSecond.value = currentTime
    selectedSecond.value = currentTime
  }

  airborneList.value.push({
    content,
    second,
    formatTime: formatDuration(second),
    percentage: Math.ceil((second / videoDuration.value) * 100),
    offset: second - currentTime,
  })
  // 同一弹幕可能解析出多个候选, 保持列表按时间升序, 避免选择顺序随解析结果排列
  airborneList.value.sort((a, b) => a.second - b.second)

  // 以候选实际加入时的播放时间作为展示锚点，两种策略保持一致
  shownAtTime.value = playbackTime
  showTimePercentage.value = 1
}
/** 将解析出的候选时间加入列表，两种策略共用 */
const addAirborneCandidates = (content: string, seconds: number[]) => {
  if (isPaused.value) {
    return
  }
  for (const second of seconds) {
    createAirborne(second, content)
  }
}

const onDanmakuAdded = (danmaku: DanmakuRecord) => {
  // 完整分析策略不处理实时新增的弹幕, 取数失败时当前视频回退为实时分析
  if (!isRealtimeActive.value) {
    return
  }
  addAirborneCandidates(danmaku.text, parseAirborneTime(danmaku.text))
}

/** 消费指定秒桶内的全部弹幕（不做去重判断，供初始冲刷与 timeupdate 共用） */
const consumeSecondBucket = (sec: number) => {
  const bucket = danmakuBySecond.value.get(sec)
  if (!bucket || bucket.length === 0) {
    return
  }
  for (const item of bucket) {
    addAirborneCandidates(item.text, item.airborneSeconds)
  }
}

/** timeupdate 驱动：仅当播放秒数变化时消费对应秒桶，空桶不更新 shownAtTime */
const consumeCurrentSecond = (currentTime: number) => {
  const sec = Math.floor(currentTime)
  if (sec === lastProcessedSecond.value) {
    return
  }
  lastProcessedSecond.value = sec
  consumeSecondBucket(sec)
}

const onVideoTimeUpdate = () => {
  if (!videoElement) {
    return
  }
  const { currentTime } = videoElement
  // 完整分析策略下，按当前播放秒消费对应秒桶
  if (strategy.value === analysisStrategies.full) {
    consumeCurrentSecond(currentTime)
  }
  if (airborneList.value.length === 0) {
    return
  }
  // seek 未完成时 currentTime 可能仍是跳转前的旧位置，丢弃这期间的事件，防止误判
  if (videoElement.seeking) {
    return
  }
  // 回放到弹窗展示时间点之前：剩余时间 = shownAtTime + displayDuration - currentTime
  // 会大于 displayDuration，说明用户 seek 回了更早位置，不应再展示该弹窗，直接关闭。
  // 组件自身触发的 seek（选空降/取消）会先把 shownAtTime 设为目标再 seek，
  // seek 完成后 currentTime ≈ shownAtTime，不会落入该分支。
  if (currentTime < shownAtTime.value) {
    closeDialog()
    return
  }
  // 剩余展示时间 = 展示时间点 + 展示时长 - 当前播放时间
  const remaining = shownAtTime.value + displayDuration - currentTime
  showTimePercentage.value = lodash.clamp(remaining / displayDuration, 0, 1)
  if (remaining <= 0) {
    closeDialog()
  }
}

const onPlayerModeChange = (event: Event) => {
  const { mode } = (event as CustomEvent<{ mode: string }>).detail
  scaleForFullscreen.value =
    mode === PlayerMode.Fullscreen || mode === PlayerMode.WebFullscreen ? 1.5 : 1
}

/** 完整弹幕获取失败时, 本次视频临时改用实时分析, 不修改用户设置 */
const fallbackToRealtime = () => {
  fullAnalysisFailed.value = true
  analyzedCid.value = null
  analysisToken.value += 1
  resetFullDanmaku()
  closeDialog()
}

/** 完整分析：预取包含空降时间的弹幕并按出现时间入队，由 timeupdate 逐条消费 */
const runFullAnalysis = async () => {
  const ids = await select(getPlayerIds)
  if (!ids) {
    return
  }
  const cid = Number(ids.cid)
  if (!cid || cid === analyzedCid.value) {
    return
  }
  // 先占位，避免初始 videoChange 与 mounted 重复取数
  analyzedCid.value = cid

  const duration = await select(() => {
    const value = playerAgent.nativeApi?.getDuration?.()
    return value > 0 ? value : null
  })
  if (!duration) {
    // 时长未就绪，允许后续重试
    analyzedCid.value = null
    return
  }
  videoDuration.value = duration

  analysisToken.value += 1
  const token = analysisToken.value
  let items: AirborneDanmakuItem[]
  try {
    items = await fetchAirborneDanmaku(ids.aid, ids.cid)
  } catch (error) {
    if (token !== analysisToken.value) {
      return
    }
    console.warn('完整弹幕获取失败，本次视频改用实时分析', error)
    fallbackToRealtime()
    return
  }
  if (token !== analysisToken.value) {
    // 期间已再次切换视频
    return
  }

  const currentTime = playerAgent.nativeApi?.getCurrentTime?.() ?? 0
  const map = new Map<number, AirborneDanmakuItem[]>()
  for (const item of items) {
    const sec = Math.floor(item.time)
    const bucket = map.get(sec)
    if (bucket) {
      bucket.push(item)
    } else {
      map.set(sec, [item])
    }
  }
  danmakuBySecond.value = map
  // 取数期间刚出现的弹幕（当前秒与上一秒）立即冲刷，之后交给 timeupdate 逐秒推进
  const currentSec = Math.floor(currentTime)
  lastProcessedSecond.value = currentSec
  consumeSecondBucket(currentSec - 1)
  consumeSecondBucket(currentSec)
}

/** 策略变更时切换数据来源，弹窗行为保持不变 */
const onStrategyChange = (value: string) => {
  const next: AnalysisStrategy =
    value === analysisStrategies.realtime ? analysisStrategies.realtime : analysisStrategies.full
  if (next === strategy.value) {
    return
  }
  strategy.value = next
  fullAnalysisFailed.value = false
  analyzedCid.value = null
  analysisToken.value += 1
  resetFullDanmaku()
  closeDialog()
  if (next === analysisStrategies.full) {
    runFullAnalysis()
  }
}

const strategyListenerPath = `${componentName}.analysisStrategy`
const strategyListener = (newValue: string) => {
  onStrategyChange(newValue)
}

onMounted(async () => {
  videoDuration.value = playerAgent.nativeApi.getDuration()

  playerAgent.addEventListener('play', () => {
    videoDuration.value = playerAgent.nativeApi.getDuration()
  })

  forEachVideoDanmaku({ added: onDanmakuAdded })

  videoElement = (await playerAgent.query.video.element()) as HTMLVideoElement
  videoElement?.addEventListener('timeupdate', onVideoTimeUpdate)

  window.addEventListener('playerModeChange', onPlayerModeChange)

  addComponentListener(strategyListenerPath, strategyListener)

  if (strategy.value === analysisStrategies.full) {
    runFullAnalysis()
  }

  videoChange(({ cid }) => {
    isPaused.value = false
    // videoChange 回调中的 cid 是字符串，统一转成数字再比较
    if (Number(cid) === analyzedCid.value) {
      return
    }
    analyzedCid.value = null
    fullAnalysisFailed.value = false
    analysisToken.value += 1
    resetFullDanmaku()
    closeDialog()
    if (strategy.value === analysisStrategies.full) {
      runFullAnalysis()
    }
  })
})

onBeforeUnmount(() => {
  videoElement?.removeEventListener('timeupdate', onVideoTimeUpdate)
  window.removeEventListener('playerModeChange', onPlayerModeChange)
  removeComponentListener(strategyListenerPath, strategyListener)
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer)
    closeTimer = null
  }
})

defineExpose({ selectNextAirborne })
</script>

<style lang="scss" scoped>
.airborne-selection {
  position: absolute;
  left: 50%;
  top: 67.4468085106383%;
  box-sizing: border-box;
  width: auto;
  max-width: 300px;
  padding: 12px 10px 4px;
  border-radius: 8px;
  background: rgba(24, 25, 28, 0.8);
  color: #fff;
  font-size: 12px;
  cursor: default;
  user-select: none;
  pointer-events: auto;
  transform: translate(-50%, -50%) scale(calc(var(--scale, 1) * 0.92));
  transform-origin: center center;
  opacity: 0;
  visibility: hidden;
  transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s;

  &.is-show {
    transform: translate(-50%, -50%) scale(var(--scale, 1));
    opacity: 1;
    visibility: visible;
  }

  .airborne-header {
    display: flex;
    align-items: center;
    height: 14px;
    line-height: 14px;
    white-space: nowrap;

    .airborne-header-title {
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .airborne-ignore {
      margin-left: auto;
      padding-left: 8px;
      font-weight: bold;
      cursor: pointer;

      &:hover {
        color: #36b92b;
      }
    }
  }

  .airborne-item {
    position: relative;
    margin: 6px 0;
    height: 26px;
    color: #fff;
    cursor: pointer;

    &.is-cancel .airborne-item-fill {
      width: 100%;
    }

    &.is-selected .airborne-item-fill {
      background: #3c8e60;
    }

    .airborne-item-bg {
      position: absolute;
      left: 0;
      bottom: 0;
      width: 100%;
      height: 26px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.2);
      overflow: hidden;
    }

    .airborne-item-fill {
      position: absolute;
      left: 0;
      top: 0;
      width: 0;
      height: 26px;
      border-radius: 4px 0 0 4px;
      background: rgba(255, 255, 255, 0.22);
      transition: width 0.6s ease, background-color 0.2s ease;
    }

    .airborne-item-text {
      position: relative;
      display: flex;
      width: 100%;
      height: 26px;
      line-height: 26px;
      padding-right: 20px;

      .airborne-item-index {
        flex: 0 0 auto;
        width: 10px;
        text-align: center;
        border-radius: 4px;
      }

      .airborne-item-doc {
        padding-right: 40px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    .airborne-item-offset {
      position: absolute;
      top: 0;
      right: 6px;
      line-height: 26px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.7);
    }
  }

  .airborne-close {
    --width: 16px;
    --height: 16px;
    --color: #ffffffb3;
    position: absolute;
    top: -13px;
    right: -13px;
    box-sizing: border-box;
    width: var(--width);
    height: var(--height);
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    cursor: pointer;
    user-select: none;

    &::before {
      content: '';
      position: absolute;
      left: -12px;
      top: -12px;
      width: 40px;
      height: 40px;
    }

    svg {
      position: absolute;
      display: inline-block;
      width: 90%;
      height: 90%;
      pointer-events: none;
      fill: rgba(255, 255, 255, 0.7);
    }

    .airborne-close-left,
    .airborne-close-right {
      position: absolute;
      top: 0;
      width: 50%;
      height: var(--height);
      overflow: hidden;
      z-index: 1;
      pointer-events: none;
    }

    .airborne-close-left {
      left: 0;
    }

    .airborne-close-right {
      right: 0;
    }

    .airborne-close-left-bar,
    .airborne-close-right-bar {
      box-sizing: border-box;
      position: absolute;
      top: 0;
      width: var(--width);
      height: var(--height);
      border: 1px solid transparent;
      border-radius: 50%;
      z-index: 2;
    }

    .airborne-close-left-bar {
      left: 0;
      border-top-color: var(--color);
      border-left-color: var(--color);
      transform: rotate(var(--left-deg, 0deg));
    }

    .airborne-close-right-bar {
      right: 0;
      border-right-color: var(--color);
      border-bottom-color: var(--color);
      transform: rotate(var(--right-deg, 0deg));
    }
  }
}
</style>
