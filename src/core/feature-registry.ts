import type { DocSourceItem } from '../../registry/lib/docs'
import { monkey } from './ajax'
import { cdnRoots, CdnTypes } from './cdn-types'
import type { FeatureSource } from './feature-source'
import type { RegistryFeatureType } from './feature-types'
import { meta } from './meta'

export const loadRegistryEntries = async (branch: string) => {
  const url = `${cdnRoots.AltCdn(branch)}doc/features/features.json`
  const entries = await monkey<DocSourceItem[]>({ url, responseType: 'json' })
  if (!Array.isArray(entries)) {
    throw new Error(`无效的功能库索引: ${url}`)
  }
  return entries
}

export const getRegistryFeatureSource = (item: DocSourceItem, branch: string): FeatureSource => ({
  kind: 'github',
  repo:
    item.repo ?? (item.owner ? `${item.owner}/Bilibili-Evolved` : meta.compilationInfo.altCdn.repo),
  ref: branch,
  path: item.fullAbsolutePath,
  cdn: CdnTypes.AltCdn,
})

export const findFeatureSource = async (
  type: RegistryFeatureType,
  name: string,
  branch: string,
): Promise<FeatureSource> => {
  const { repo } = meta.compilationInfo.altCdn
  const entries = await loadRegistryEntries(branch)
  const item = entries.find(
    entry =>
      entry.type === type && entry.name === name && !entry.owner && (entry.repo ?? repo) === repo,
  )
  if (!item) {
    throw new Error(`功能库的 ${branch} 分支没有可切换的${type === 'plugin' ? '插件' : '组件'}版本`)
  }
  return getRegistryFeatureSource(item, branch)
}
