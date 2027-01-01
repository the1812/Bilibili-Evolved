import { CheckRule } from '../types'

const sassFilePattern = /\.(scss|vue)$/
const sassImportPattern = /^\s*@import\b/

export const sassNoImportRule: CheckRule = {
  name: 'sass-no-import',
  check: ({ changedFiles, getAddedLines }) => ({
    errors: changedFiles
      .filter(file => !file.status.startsWith('D') && sassFilePattern.test(file.path))
      .flatMap(file =>
        getAddedLines(file.path)
          .filter(added => sassImportPattern.test(added.content))
          .map(
            added =>
              `${file.path}:${added.line}: New Sass @import is not allowed. Use @use instead.`,
          ),
      ),
  }),
}
