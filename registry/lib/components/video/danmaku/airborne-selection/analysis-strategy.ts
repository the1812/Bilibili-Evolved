/** 弹幕分析策略, 同时作为设置面板下拉框的选项值 */
export const analysisStrategies = {
  realtime: '实时分析',
  full: '完整分析',
} as const

export type AnalysisStrategy = (typeof analysisStrategies)[keyof typeof analysisStrategies]
