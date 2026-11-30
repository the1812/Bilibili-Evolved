/**
 * 大肥鱼极简屏蔽: 共享类型
 *
 * 判定规则移植自 liyupi/dafeiyu-cleaner (MIT License),
 * 原项目见 https://github.com/liyupi/dafeiyu-cleaner
 */

/** 评论区原始成员数据 (`frameworkSpecificProps.member`) */
export interface CommentMember {
  mid?: number | string
  uname?: string
  avatar?: string
  sign?: string
  level_info?: {
    current_level?: number
  }
  official_verify?: {
    type?: number
  }
  vip?: {
    vipStatus?: number
  }
}

/** 评论区原始内容数据 (`frameworkSpecificProps.content`) */
export interface CommentContent {
  message?: string
}

/** 组件关心的 `frameworkSpecificProps` 字段 */
export interface CommentData {
  member?: CommentMember
  content?: CommentContent
}

/** 参与判定的账号快照 */
export interface AccountSnapshot {
  mid: string
  uname: string
  avatar: string
  sign: string
  level: number
  verify: number
  vip: number
  avatarBlue?: number | null
}

/** 账号在页面上的一条评论文本 */
export interface AccountText {
  text: string
  isReply: boolean
}

/** 单条规则的命中原因 */
export interface VerdictReason {
  /** 得分权重 */
  w: number
  /** 命中原因 */
  why: string
  /** 原因分类 */
  tag?: string
  /** 命中的原文片段 */
  hit?: string
}

/** 判定等级 */
export type VerdictLevel = 'fish' | 'suspect' | 'human'

/** 账号的综合判定结果 */
export interface Verdict {
  /** 最终分数 (包含前科加分) */
  score: number
  /** 不含前科的原始分数, 用于避免前科自我强化 */
  raw: number
  level: VerdictLevel
  reasons: VerdictReason[]
}

/** 综合判定的上下文 */
export interface JudgeContext {
  /** 本页主楼评论数 */
  topCount?: number
  /** 在另外几个页面被识别过 */
  priorPages?: number
  /** 被几个不同的人点名是大肥鱼 */
  calledOut?: number
  /** UP 主 mid */
  upMid?: string
}

/** 读取实时的调试日志开关 (组件选项可能会被修改) */
export type DebugGetter = () => boolean
