import VueLoaderPlugin from 'vue-loader/lib/plugin'
import TerserPlugin from 'terser-webpack-plugin'
import webpack, { Configuration } from 'webpack'
import path from 'path'
import get from 'lodash/get'
import {
  cssStringStyleLoaders,
  cssStyleLoaders,
  sassStringStyleLoaders,
  sassStyleLoaders,
} from './loaders/style-loaders'
import { tsLoaders } from './loaders/ts-loader'
import { altCdn } from './cdn'
import { runtimeInfo } from './compilation-info/runtime'
import { InlineAssetBufferPlugin } from './inline-asset-buffer'
import commonMeta from '../src/client/common.meta.json'
import * as gitInfo from './compilation-info/git'

/** 给 style-loader 注入的样式打上标记, 便于在 Next.js 页面上保护它们 (见 src/core/style.ts 的 protectStyles) */
const styleLoader = {
  loader: 'style-loader',
  options: {
    attributes: {
      'data-be-style': '',
    },
  },
}

const relativePath = (p: string) => path.join(process.cwd(), p)
export const getDefaultConfig = (src = relativePath('src')): Configuration => {
  return {
    mode: 'development',
    // devtool: 'eval-source-map',
    watchOptions: {
      ignored: /node_modules/,
    },
    externals: [
      {
        lodash: 'lodash',
      },
    ],
    resolve: {
      extensions: ['.tsx', '.ts', '.js', '.vue', '.json'],
      alias: {
        '@': relativePath('src'),
        'fuse.js$': 'fuse.js/dist/fuse.basic.esm.min.js',
      },
    },
    performance: {
      hints: false,
    },
    optimization: {
      minimizer: [
        new TerserPlugin({
          terserOptions: {
            output: {
              comments: /==\/?UserScript==|^[ ]?@|eslint-disable|spell-checker/i,
            },
          },
          extractComments: false,
        }),
      ],
    },
    module: {
      rules: [
        {
          test: /\.(woff2|jpg|png|gif)$/,
          type: 'asset/inline',
          include: [src],
        },
        {
          test: /\.(svg|md)$/,
          oneOf: [
            {
              resource: /\.svg$/,
              resourceQuery: /inline/,
              type: 'asset/inline',
            },
            {
              type: 'asset/source',
            },
          ],
          include: [src],
        },
        {
          test: /\.css$/,
          use: [styleLoader, ...cssStyleLoaders],
          include: /node_modules/,
        },
        {
          test: /\.css$/,
          oneOf: [
            {
              resourceQuery: /vue/,
              use: [styleLoader, ...cssStyleLoaders],
            },
            {
              use: cssStringStyleLoaders,
            },
          ],
          include: [src],
        },
        {
          test: /\.scss$/,
          oneOf: [
            {
              resourceQuery: /vue/,
              use: [styleLoader, ...sassStyleLoaders],
            },
            {
              use: sassStringStyleLoaders,
            },
          ],
          include: [src],
        },
        {
          test: /\.tsx?$/,
          use: [...tsLoaders],
          include: [src, relativePath('tests'), relativePath('webpack')],
        },
        {
          test: /\.vue$/,
          use: [
            {
              loader: 'vue-loader',
              options: {
                optimizeSSR: false,
                hotReload: false,
              },
            },
          ],
          include: [src],
        },
      ],
    },
    plugins: [
      new VueLoaderPlugin(),
      new InlineAssetBufferPlugin(),
      new webpack.ProvidePlugin({
        webpackCompilationInfo: [relativePath('webpack/compilation-info'), 'compilationInfo'],
      }),
      new webpack.DefinePlugin({
        webpackGitInfo: JSON.stringify(gitInfo),
      }),
      new webpack.optimize.LimitChunkCountPlugin({
        maxChunks: 1,
      }),
    ],
    cache: {
      type: 'filesystem',
      version: 'inline-asset-buffer-v2',
      buildDependencies: {
        config: [__filename],
      },
    },
  }
}

export const enableProductionSourceMap = (config: Configuration, cdnPath: string) => {
  config.devtool = false
  config.plugins ??= []
  config.plugins.push(
    new webpack.SourceMapDevToolPlugin({
      filename: '[file].map',
      publicPath: altCdn.root(gitInfo.branch, altCdn.repo) + cdnPath,
      append: '\n//# sourceMappingURL=[url]',
    }),
  )
  return config
}

const replaceVariables = (text: string) => {
  return text.replace(/\[([^\[\]]+)\]/g, match => {
    const value = get(runtimeInfo, match)
    if (value !== undefined) {
      return value
    }
    return match
  })
}
export const getBanner = (
  meta: Record<string, string | string[]>,
) => `// ==UserScript==\n${Object.entries(Object.assign(meta, commonMeta))
  .map(([key, value]) => {
    if (Array.isArray(value)) {
      const lines = [
        ...new Set(value.map(item => `// @${key.padEnd(16, ' ')}${replaceVariables(item)}`)),
      ]
      return lines.join('\n')
    }
    return `// @${key.padEnd(16, ' ')}${replaceVariables(value)}`
  })
  .join('\n')}
// ==/UserScript==
/* eslint-disable */ /* spell-checker: disable */
// @[ You can find all source codes in GitHub repo ]`
