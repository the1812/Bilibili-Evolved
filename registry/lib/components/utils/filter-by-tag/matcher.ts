export interface MatchResult {
  matched: boolean
  pattern: string
  tag: string
}

type CompiledPattern =
  | {
      raw: string
      regex: RegExp
    }
  | {
      raw: string
      needle: string
    }

const normalize = (text: string) => text.trim().toLowerCase()

const compilePattern = (pattern: string): CompiledPattern | null => {
  const trimmed = pattern.trim()
  if (trimmed.length === 0) {
    return null
  }
  if (trimmed.length > 2 && trimmed.startsWith('/') && trimmed.endsWith('/')) {
    try {
      return {
        raw: trimmed,
        regex: new RegExp(trimmed.slice(1, -1), 'i'),
      }
    } catch {
      return null
    }
  }
  return {
    raw: trimmed,
    needle: normalize(trimmed),
  }
}

let cachedSource = ''
let cachedCompiled: CompiledPattern[] = []

const getCompiledPatterns = (patterns: string[]): CompiledPattern[] => {
  const key = JSON.stringify(patterns)
  if (key === cachedSource) {
    return cachedCompiled
  }
  cachedSource = key
  cachedCompiled = patterns
    .map(compilePattern)
    .filter((item): item is CompiledPattern => item !== null)
  return cachedCompiled
}

export const matchTag = (tags: string[], patterns: string[]): MatchResult => {
  if (tags.length === 0 || patterns.length === 0) {
    return { matched: false, pattern: '', tag: '' }
  }
  const compiled = getCompiledPatterns(patterns)
  if (compiled.length === 0) {
    return { matched: false, pattern: '', tag: '' }
  }
  const normalizedTags = tags.map(tag => ({ raw: tag, normalized: normalize(tag) }))
  for (const rule of compiled) {
    const hit =
      'regex' in rule
        ? normalizedTags.find(tag => rule.regex.test(tag.raw))
        : normalizedTags.find(tag => tag.normalized.includes(rule.needle))
    if (hit) {
      return { matched: true, pattern: rule.raw, tag: hit.raw }
    }
  }
  return { matched: false, pattern: '', tag: '' }
}
