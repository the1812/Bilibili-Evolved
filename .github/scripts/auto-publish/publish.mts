import { $ } from 'zx'
import { allAutoPublishBranches, branches, fetchOriginBranches, requireEnv } from './branches.mts'

const generatedDocsPrefix = 'doc/features/'
const run = $({ stdio: 'inherit' })

const hasHeadFile = async (filePath: string) => {
  const result = await $`git cat-file -e ${`HEAD:${filePath}`}`.nothrow()
  return result.exitCode === 0
}

const resolveGeneratedDocsConflicts = async () => {
  const conflicted = (await $`git diff --name-only --diff-filter=U`.lines())
    .map(line => line.trim())
    .filter(Boolean)

  if (conflicted.length === 0) {
    return false
  }

  const unexpected = conflicted.filter(filePath => !filePath.startsWith(generatedDocsPrefix))
  if (unexpected.length > 0) {
    console.error(`Merge conflicts outside ${generatedDocsPrefix}:\n${unexpected.join('\n')}`)
    return false
  }

  // Release branches rebuild doc/features/ right after push in build.yml.
  for (const filePath of conflicted) {
    if (await hasHeadFile(filePath)) {
      await run`git checkout --ours -- ${filePath}`
      await run`git add -- ${filePath}`
    } else {
      await run`git rm --force -- ${filePath}`
    }
  }
  await run`git commit --no-edit`
  return true
}

const mergeAndPush = async (targetBranch: string, sourceRef: string, isReleaseBranch: boolean) => {
  await run`git switch --detach ${`origin/${targetBranch}`}`
  const mergeResult = await run`git merge --no-edit ${sourceRef}`.nothrow()
  if (mergeResult.exitCode !== 0) {
    if (!isReleaseBranch || !(await resolveGeneratedDocsConflicts())) {
      process.exit(mergeResult.exitCode ?? 1)
    }
  }
  await run`git push origin ${`HEAD:${targetBranch}`}`
  return (await $`git rev-parse HEAD`).stdout.trim()
}

const baseRef = requireEnv('BASE_REF')
if (baseRef === branches.previewFixes) {
  await fetchOriginBranches(allAutoPublishBranches)
  const previewFeaturesHead = await mergeAndPush(
    branches.previewFeatures,
    `origin/${branches.previewFixes}`,
    false,
  )
  await mergeAndPush(branches.preview, previewFeaturesHead, true)
  await mergeAndPush(branches.master, `origin/${branches.previewFixes}`, true)
  await mergeAndPush(branches.masterCdn, `origin/${branches.previewFixes}`, true)
} else if (baseRef === branches.previewFeatures) {
  await fetchOriginBranches([branches.previewFeatures, branches.preview])
  await mergeAndPush(branches.preview, `origin/${branches.previewFeatures}`, true)
} else {
  throw new Error(`Unsupported BASE_REF: ${baseRef}`)
}
