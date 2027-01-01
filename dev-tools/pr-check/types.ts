import type { RegistryFeatureType } from '../src-types'

export interface ChangedFile {
  status: string
  path: string
  previousPath?: string
}

export interface PullRequestEvent {
  pull_request?: {
    base?: {
      ref?: string
      sha?: string
    }
    head?: {
      sha?: string
    }
  }
}

export interface FeatureMetadata {
  kind: RegistryFeatureType
  properties: Set<string>
  name?: string
  displayName?: string
}

export interface AddedLine {
  line: number
  content: string
}

export interface CheckContext {
  baseRef?: string
  changedFiles: ChangedFile[]
  changedPaths: string[]
  readBaseFile: (path: string) => string
  getAddedLines: (path: string) => AddedLine[]
}

export interface CheckResult {
  errors?: string[]
  warnings?: string[]
}

export interface CheckRule {
  name: string
  check: (context: CheckContext) => CheckResult
}
