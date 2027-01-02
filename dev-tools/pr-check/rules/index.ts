import { CheckRule } from '../types'
import { baseBranchRule } from './base-branch'
import { buildOutputsRule } from './build-outputs'
import { descMarkdownRule } from './desc-md'
import { featureMetadataRule } from './feature-metadata'
import { generatedDocsRule } from './generated-docs'
import { sassNoImportRule } from './sass-no-import'
import { testFilesRule } from './test-files'
import { thirdPartyMixedSourceRule } from './third-party-mixed-source'
import { vueScriptSetupRule } from './vue-script-setup'

export const rules: CheckRule[] = [
  baseBranchRule,
  buildOutputsRule,
  generatedDocsRule,
  testFilesRule,
  thirdPartyMixedSourceRule,
  descMarkdownRule,
  featureMetadataRule,
  vueScriptSetupRule,
  sassNoImportRule,
]
