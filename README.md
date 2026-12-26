# DSH Composer Panel · 输入框多行面板

把已接入的用量组件排在输入框下方的同一行，其他扩展按行显示。拖动六点手柄可改变顺序。面板只负责布局，**不内置统计服务或团队调度**，没有接入组件时不占空间。

## 安装

支持 DeepSeek Harness `^0.3.0-rc.5`。使用有仓库读取权限的 GitHub 账号克隆，然后在 DSH「插件 → 添加插件」选择克隆出的目录。无需编译或安装额外依赖。

```sh
git clone https://github.com/liubctju-boop/dsh-composer-panel.git
```

### 接入已有用量插件

已支持 `composer.panel.usage` 的版本无需改动。对于下表的旧版源码，仓库提供可选适配补丁。安装面板不会自动改写其他插件。**只需处理你正在使用的旧版插件**，请先备份自己的修改。

| 统计插件 | 适配基线 | `adapters/` 下的补丁 |
| --- | --- | --- |
| Codex | `dsh-codex-usage-monitor` · `ccf9270` | `dsh-codex-usage.patch` |
| DeepSeek | `dsh-deepseek-usage-stats` · `281037f` | `dsh-deepseek-usage-stats.patch` |
| Kling Token | `dsh-kling-token-monitor` · `8a642a7` | `dsh-kling-token-monitor.patch` |

例如在面板仓库根目录，指定本机 Codex 插件源码目录：

```sh
plugin=/path/to/dsh-codex-usage
patch="$PWD/adapters/dsh-codex-usage.patch"
git -C "$plugin" apply --check "$patch" && git -C "$plugin" apply "$patch"
```

检查失败时先确认版本或是否已经适配，不要强制覆盖。用 DSH 加载对应的本地插件目录，已链接的插件需重新加载客户端。补丁只调整显示和注册：Kling 从顶部移到底部，三者保留原有详情，关闭面板插件后分别在输入框下方显示。

## 使用

- 同一组至少有两个组件时显示六点手柄。用量左右拖，扩展行上下拖；移到虚线框处松开，按 Esc 取消。也可 Tab 聚焦手柄后按对应方向键。
- 空间不足时用量行横向滚动。接入扩展行后才出现「收起 / 展开」，收起不影响用量。原生轮次、Token 和上下文控件不参与排序。
- 顺序保存在浏览器本地，在会话间共享；折叠状态按会话保存。存储不可用时仅在内存中保留。首次读取用量顺序时兼容原嵌入版的本地偏好。
- 面板无网络请求、无主机服务，不读取消息或凭据。组件的数据来源、权限和网络请求由各自插件负责。

## 接入自定义组件

在客户端插件的 `apply(ctx)` 中注册会话级列表项。用量槽为 `composer.panel.usage`（`compact: true`），纵向槽为 `composer.panel.rows`（`compact: false`）。为每项提供稳定且唯一的 `id`、默认 `order` 以及本地化 `label`。不要同时无条件注册到原始 dock，以免重复。

```js
const name = 'composer.panel.rows'
const label = () => ctx.locale.resolveText({ zh: '本地时间', en: 'Local time' })
ctx.slots.inject(name, () => ctx.slots.register({
  name, id: 'example.local-time', order: 10, label,
}, LocalTimeRow)) // LocalTimeRow 是你的 React 组件
```

收起时扩展行会卸载；长生命周期的任务请放在组件外。浮层应通过 portal 渲染，以免被滚动区域裁切。

## 验证

```sh
node --check client.js
node --test test.js
```

手动验收：加载两个用量项和两个扩展行，分别用手柄及方向键换位；切换会话检查排序与折叠状态；停用面板后检查用量是否各自回退且没有重复显示。
