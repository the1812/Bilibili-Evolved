import * as fs from 'fs'
import * as path from 'path'

import { parseAirborneTime } from './airborne-time'

const formatTime = (second: number): string => {
  const h = Math.floor(second / 3600)
  const m = Math.floor((second % 3600) / 60)
  const s = second % 60
  const hh = String(h).padStart(2, '0')
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

const getDisplayWidth = (s: string): number => {
  let width = 0
  for (const ch of s) {
    width += /[\u4e00-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1
  }
  return width
}

const main = () => {
  const filePath = path.join(__dirname, 'test-cases.txt')
  if (!fs.existsSync(filePath)) {
    console.error('test-cases.txt 不存在')
    process.exit(1)
  }

  const content = fs.readFileSync(filePath, 'utf-8')
  const lines = content
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)

  if (lines.length === 0) {
    console.log('test-cases.txt 为空，请在每行添加一条弹幕文本')
    return
  }

  // 计算最长文本的显示宽度，用于对齐
  const TAB_WIDTH = 8
  const maxWidth = Math.max(...lines.map(l => getDisplayWidth(l)))
  // 对齐到下一个 tab 边界
  const alignWidth = Math.ceil((maxWidth + 1) / TAB_WIDTH) * TAB_WIDTH

  console.log(`共 ${lines.length} 条测试文本\n`)

  for (const text of lines) {
    const currentWidth = getDisplayWidth(text)
    const tabsNeeded = Math.ceil((alignWidth - currentWidth) / TAB_WIDTH)
    const padded = text + '\t'.repeat(Math.max(0, tabsNeeded))

    const results = parseAirborneTime(text)
    if (results.length === 0) {
      console.log(`"${padded}"=> [未匹配]`)
    } else {
      const parts = results.map(second => formatTime(second))
      console.log(`"${padded}"=> [${parts.join(', ')}]`)
    }
  }
}

main()
