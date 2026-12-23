import { $ } from 'zx'

export const branches = {
  previewFixes: 'preview-fixes',
  previewFeatures: 'preview-features',
  preview: 'preview',
  master: 'master',
  masterCdn: 'master-cdn',
} as const

export type AutoPublishBaseRef = typeof branches.previewFixes | typeof branches.previewFeatures

export const allAutoPublishBranches = [
  branches.previewFixes,
  branches.previewFeatures,
  branches.preview,
  branches.master,
  branches.masterCdn,
] as const

export const isAutoPublishBaseRef = (ref: string): ref is AutoPublishBaseRef =>
  ref === branches.previewFixes || ref === branches.previewFeatures

export const requireEnv = (name: string) => {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} is required`)
  }
  return value
}

export const fetchOriginBranches = async (targetBranches: readonly string[]) => {
  await $`git fetch origin ${[...targetBranches]}`
}
