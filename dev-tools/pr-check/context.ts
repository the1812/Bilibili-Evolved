import { execFileSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'
import { AddedLine, ChangedFile, CheckContext, PullRequestEvent } from './types'

const hunkHeaderPattern = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/

const parseAddedLines = (diff: string): AddedLine[] => {
  const addedLines: AddedLine[] = []
  let currentLine = 0

  for (const line of diff.split(/\r?\n/)) {
    const hunk = hunkHeaderPattern.exec(line)
    if (hunk) {
      currentLine = Number(hunk[1])
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      addedLines.push({ line: currentLine++, content: line.slice(1) })
    }
  }

  return addedLines
}

const normalizePath = (filePath: string) => filePath.replace(/\\/g, '/')

const runGit = (args: string[]) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()

const getEvent = (): PullRequestEvent => {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventPath || !existsSync(eventPath)) {
    return {}
  }
  return JSON.parse(readFileSync(eventPath, 'utf8')) as PullRequestEvent
}

const getDiffRange = (event: PullRequestEvent) => {
  const [range] = process.argv.slice(2)
  if (range) {
    return range
  }
  const baseSha = event.pull_request?.base?.sha
  const headSha = event.pull_request?.head?.sha
  if (baseSha && headSha) {
    return `${baseSha}...${headSha}`
  }
  const baseRef = process.env.GITHUB_BASE_REF
  if (baseRef) {
    return `origin/${baseRef}...HEAD`
  }
  return 'HEAD~1...HEAD'
}

const getChangedFiles = (range: string): ChangedFile[] => {
  const fields = runGit(['diff', '--name-status', '-z', '--find-renames', range]).split('\0')
  const files: ChangedFile[] = []
  let index = 0
  while (fields[index]) {
    const status = fields[index++]
    const previousPath = status.startsWith('R') ? normalizePath(fields[index++]) : undefined
    const path = normalizePath(fields[index++])
    files.push({ status, path, previousPath })
  }
  return files
}

export const createContext = (): CheckContext => {
  const event = getEvent()
  const range = getDiffRange(event)
  const changedFiles = getChangedFiles(range)
  const [base, separator, head] = range.split(/(\.\.\.?)/)
  const baseTree =
    separator === '...' ? runGit(['merge-base', base || 'HEAD', head || 'HEAD']) : base || 'HEAD'
  return {
    baseRef: process.env.GITHUB_BASE_REF || event.pull_request?.base?.ref,
    changedFiles,
    changedPaths: changedFiles.map(file => file.path),
    readBaseFile: filePath => runGit(['show', `${baseTree}:${filePath}`]),
    getAddedLines: filePath => parseAddedLines(runGit(['diff', '-U0', range, '--', filePath])),
  }
}
