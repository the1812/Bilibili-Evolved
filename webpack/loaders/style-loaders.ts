import postcssPresetEnv from 'postcss-preset-env'
import { RuleSetUseItem } from 'webpack'

const cssLoaderOptions = {
  esModule: false,
}

export const cssLoader: RuleSetUseItem = {
  loader: 'css-loader',
  options: cssLoaderOptions,
}
export const cssStringLoader: RuleSetUseItem = {
  loader: 'css-loader',
  options: {
    ...cssLoaderOptions,
    exportType: 'string',
  },
}
export const postCssLoader: RuleSetUseItem = {
  loader: 'postcss-loader',
  options: {
    postcssOptions: {
      plugins: [postcssPresetEnv()],
    },
  },
}
export const sassLoader: RuleSetUseItem = {
  loader: 'sass-loader',
  options: {
    api: 'modern-compiler',
    sassOptions: {
      loadPaths: ['src/ui/'],
      // 迁移到 @use 前, 暂时屏蔽 @import 的弃用警告
      silenceDeprecations: ['import'],
    },
  },
}

export const cssStyleLoaders = [cssLoader, postCssLoader]
export const sassStyleLoaders = [cssLoader, postCssLoader, sassLoader]
export const cssStringStyleLoaders = [cssStringLoader, postCssLoader]
export const sassStringStyleLoaders = [cssStringLoader, postCssLoader, sassLoader]
