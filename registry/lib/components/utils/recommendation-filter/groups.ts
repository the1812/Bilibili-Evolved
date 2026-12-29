import {
  generalGroupId,
  generalGroupName,
  KeywordGroup,
  normalizeGroupScope,
  normalizeText,
} from './rules'

export const uniqueKeywords = (words: string[]): string[] => {
  const seen = new Set<string>()
  return words
    .map(word => word.trim())
    .filter(word => {
      const normalized = normalizeText(word)
      if (!normalized || seen.has(normalized)) {
        return false
      }
      seen.add(normalized)
      return true
    })
}

export const prepareKeywordGroups = (groups: KeywordGroup[]): KeywordGroup[] => {
  const normalized = groups.map(group => ({
    ...group,
    scope: normalizeGroupScope(group.scope),
  }))
  if (normalized.some(group => group.id === generalGroupId)) {
    return normalized
  }
  const singles = new Set(
    normalized.filter(
      group =>
        group.enabled &&
        !group.name?.trim() &&
        group.keywords.filter(word => word.trim()).length === 1,
    ),
  )
  return [
    {
      id: generalGroupId,
      name: generalGroupName,
      enabled: true,
      scope: 'both',
      keywords: uniqueKeywords([...singles].flatMap(group => group.keywords)),
    },
    ...normalized.filter(group => !singles.has(group)),
  ]
}

export const findKeywordGroups = (groups: KeywordGroup[], query: string): KeywordGroup[] => {
  const search = normalizeText(query)
  return groups.filter(
    group =>
      !search || normalizeText(`${group.name || ''} ${group.keywords.join(' ')}`).includes(search),
  )
}

export const parseKeywordGroups = (text: string): string[][] =>
  text
    .split(/\r\n|\r|\n/)
    .map(line =>
      line
        .split('|')
        .map(word => word.trim())
        .filter(Boolean),
    )
    .filter(words => words.length > 0)
