import { CheckRule } from '../types'

const testFilePatterns = [
  /(^|\/)(tests?|__tests__|__mocks__|__snapshots__|e2e)\//i,
  /(^|[./])(test|spec|e2e|cy)\.[^/]+$/i,
  /\.snap$/i,
  /(^|\/)(jest|vitest|playwright|cypress)\.(config|setup)\.[cm]?[jt]s$/i,
]

const isTestFile = (path: string) => testFilePatterns.some(pattern => pattern.test(path))

export const testFilesRule: CheckRule = {
  name: 'test-files',
  check: ({ changedFiles }) => ({
    errors: changedFiles
      .filter(file => file.status === 'A' || (file.previousPath && !isTestFile(file.previousPath)))
      .filter(file => isTestFile(file.path))
      .map(file => `${file.path}: do not add test-related files to pull requests.`),
  }),
}
