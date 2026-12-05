屏蔽 B 站直播间的统计 / 埋点 / 追踪上报请求（规则基于 367 条真实抓包逐条实测：遥测 26/26、误伤 0），并按 [BiliLiveInvisible](https://github.com/lzghzr/bilibili-live-invisible)（Xposed 模块）的语义改写 `access_key` / `room_id` / `uid` 三个身份字段。覆盖 `fetch` / `XHR` / `sendBeacon` / `WebSocket`（含弹幕协议二进制帧）四个通道，每个通道均有兜底安全网。

⚠️ 注意事项：

- 组件在 BE 核心初始化完成后才安装拦截，**BE 启动前的首屏请求在覆盖范围之外**（独立 userscript 版没有这个限制，见[仓库](https://github.com/xly2333/bili-live-invisible)）。
- 签名参数（`w_rid` / `wts` / `csrf`）保持原值，改写后的请求可能触发服务端签名校验失败。
- 同一公开直播流在无登录态（无痕窗口）下本就可看；本组件只是把「游客化」自动化了。仅供学习研究。
