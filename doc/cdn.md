# 更换脚本 CDN

## 切换更新源

在 [README 的安装表格](../README.md#安装)中选择另一个源的正式版, 用脚本管理器重新安装本体即可, 预览版只提供 GitHub 源.

| 安装版本 | CDN | 本体更新分支 | 功能库分支 |
| --- | --- | --- | --- |
| 正式版 (jsDelivr 源) | jsDelivr | `master-cdn` | `master` |
| 正式版 (GitHub 源) | GitHub Raw | `master` | `master` |
| 预览版 | GitHub Raw | `preview` | `preview` |

## 已安装的功能会换源吗?

自动更新器保留每个功能安装时记录的来源.

- 从功能库新安装的组件和插件会跟随本体的 CDN. 旧版中记录为 `AltCdn` 的功能也会跟随本体切换.
- 明确指定了 GitHub、jsDelivr 或其他直链的功能仍按原来源更新. 如果希望某个功能也跟随本体, 在功能库中找到它并点击「重新安装」即可.

## 自定义 CDN

如果需要使用其他 CDN, 请先按[代码贡献指南](../CONTRIBUTING.md#搭建开发环境)搭建开发环境.

1. 在 [webpack/cdn/](../webpack/cdn/) 下参考 [github.ts](../webpack/cdn/github.ts) 或 [jsdelivr.ts](../webpack/cdn/jsdelivr.ts) 新建配置文件, 导出一个符合 [CdnConfig](../webpack/cdn/types.ts) 的对象.
2. 在 [webpack/cdn/index.ts](../webpack/cdn/index.ts) 中导入该对象, 将 `altCdn` 指向它. 保留 `allCdns` 中的 GitHub 和 jsDelivr 配置, 供已安装的功能使用.

### 配置与更新

- `repo` 使用 `用户名/仓库名` 格式, `root(branch, repo)` 会使用传入的分支和仓库返回以 `/` 结尾的文件路径.
- `library` 中的每个资源都需要提供 `url` 和对应的 `sha256`. 更换下载地址时请保持依赖版本和文件内容一致.
- 脚本管理器使用 `stableClient` 和 `previewClient` 作为正式版和预览版的更新及下载地址.
