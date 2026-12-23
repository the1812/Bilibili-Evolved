import { $ } from 'zx'
import {
  allAutoPublishBranches,
  fetchOriginBranches,
  isAutoPublishBaseRef,
  requireEnv,
} from './branches.mts'
import { writeAutoPublishReport } from './report.mts'
import { classifyChangedFiles, getComparisonRanges } from './rules.mts'

const baseRef = requireEnv('BASE_REF')
const prNumber = process.env.AUTO_PUBLISH_PR_NUMBER

await fetchOriginBranches(allAutoPublishBranches)

let candidateRef = process.env.AUTO_PUBLISH_CANDIDATE_REF
if (prNumber) {
  candidateRef = 'pr-merge'
  const mergeRef = await $`git fetch origin ${`pull/${prNumber}/merge:${candidateRef}`}`.nothrow()
  if (mergeRef.exitCode !== 0) {
    writeAutoPublishReport({
      baseRef,
      candidateRef,
      prNumber,
      publishable: false,
      safeCount: 0,
      scriptBuildOutputCount: 0,
      reason: 'PR merge ref is unavailable, so auto publish cannot be verified.',
    })
    process.exit(0)
  }
}

if (!candidateRef && isAutoPublishBaseRef(baseRef)) {
  candidateRef = `origin/${baseRef}`
}

const diffEntries = new Set<string>()
for (const range of getComparisonRanges(baseRef, candidateRef)) {
  const lines = await $`git diff --name-status ${range}`.lines()
  lines
    .map(line => line.trim())
    .filter(Boolean)
    .forEach(line => diffEntries.add(line))
}

writeAutoPublishReport({
  baseRef,
  candidateRef,
  prNumber,
  ...classifyChangedFiles(baseRef, diffEntries),
})
