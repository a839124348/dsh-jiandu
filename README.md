# 简牍 · dsh-jiandu

> 工具结果太长时，只把「有界的结果」交给模型，不把整桶原始日志塞进上下文。

「简牍」取竹简记事的意象：留下的是一段有边界、可读的记录，而不是整车原始木料。  
它只改模型看到的工具结果视图，不改会话事件存储，也不删除任何原始内容。

## 它做什么

- 只处理 `role === 'tool'` 的文本块
- 总文本超过 `maxChars`：保留头部 + 尾部，中间换成一行标记
- 小结果原样返回
- 图片、结构化块保持原顺序
- **不改会话事件存储**；原始结果仍在 session log 里
- 关掉 `enabled`，下一轮恢复原样

裁剪后的样子：

```text
[... 前 4000 字 ...]

[... tool result trimmed: 120000 -> 5500 chars; original remains in the session log]

[... 后 1500 字 ...]
```

## 优点

- **省上下文**：一个 12 万 token 的工具结果，进入请求时压到约 1.5 千 token
- **缓存安全**：同一个结果每次裁出的文本逐字相同，历史前缀不因下一轮而改变
- **不改数据**：只包视图出口，session log 里的原始结果永远保留
- **随时开关**：运行时开关下一轮生效，不用卸载、不用重启
- **零依赖**：不引入新工具、不调用 LLM、不落盘裁剪结果
- **失败不阻断**：DSH 内部方法不存在时只是不裁剪，不影响对话
- **可单独安装**：不依赖核星数据目录，也不绑定任务模式
- **适合长任务**：大日志、MCP 返回、网页正文、搜索结果这类“用过即弃”的内容最划算

## 检查更新

简牍提供只读的版本检查：

```sh
node update-check.js
npm run update-check
node update-check.js --json
```

它读取 GitHub 仓库里的 `package.json` 版本，和本地版本比较，只打印结果，不修改任何文件。

没有做自动更新，这是故意的：

- 插件是通过本地路径 `insert` 进 profile 的，DSH 插件管理器不会自动升级它
- 运行中的插件悄悄拉取并替换自己的代码，风险比收益大
- 更新应该是一次明确动作：`git pull --ff-only`，或重新下载仓库，然后重启 DSH

## 安装

### 一条命令

```sh
node install.js --profile web
```

`install.js` 会：

- 在 `~/.dsh/profiles`（或 `DSH_HOME`）里找 profile
- 只向 `cordis.patch.yml` 末尾追加一段 `- insert:`
- 写前备份为 `cordis.patch.yml.bak-jiandu-<时间>`
- 发现 `id: tool-result-trim` 已存在就停止，不重复追加

桌面端、web、headless 用实际启动的 profile 名：

```sh
node install.js --profile desktop
node install.js --profile headless
```

先看要写什么：

```sh
node install.js --profile web --dry-run
```

### 手动安装

在 DSH 实际启动的 profile 的 `cordis.patch.yml` 末尾加：

```yaml
- insert:
    - id: tool-result-trim
      name: 'D:/你的路径/dsh-jiandu/index.js'
      config:
        enabled: true
        maxChars: 6000
        headChars: 4000
        tailChars: 1500
```

重启 DSH。它不依赖核星数据目录，也不注册工具；可以单独装，也可以和核星一起装。

## 运行时开关

装好核星 UI 后，DSH 左侧 **插件 → 内置插件配置 → 工具结果裁剪** 里有一个开关。  
开关写：

```text
~/.dsh/tool-result-trim.json
{ "enabled": true }
```

插件每轮 `agent/pre-step` 读一次，下一轮生效，不用重启 DSH。  
关掉后，后续请求恢复原始工具结果；原始结果从未被改写。

没有核星 UI 时，也可以直接编辑这个 JSON 文件。

## 配置

| 字段 | 默认 | 说明 |
|:--|:--|:--|
| `enabled` | `true` | 运行时开关；`false` 时视图返回原消息 |
| `maxChars` | `6000` | 超过这个字符数才裁剪 |
| `headChars` | `4000` | 保留头部字符数 |
| `tailChars` | `1500` | 保留尾部字符数 |

profile 里的 `config` 是启动默认值；`~/.dsh/tool-result-trim.json` 里的同名字段覆盖它。  
`headChars + tailChars` 超过 `maxChars` 时会自动按比例缩到预算内。

## 缓存影响

裁剪发生在**请求前的视图层**，不是每轮重新改写历史：

- 同一个工具结果、同一份配置，每次得到的裁剪文本逐字相同
- 已经进入历史的工具结果不会因为下一轮到来而改变
- 因此前缀缓存仍然可复用；缓存不会因为插件存在而“暴跌”

用 DSH `headless` 做过对照测试：一个测试工具返回约 140k 字符，同一 session 连续两轮，比较 `cacheReadTokens`。

| 场景 | 工具结果进入请求 | 该请求 inputTokens | cacheReadTokens |
|:--|:--|--:|--:|
| 不裁剪，工具结果后的下一步 | 约 140k 字符 | 120,096 | 6,144 |
| 简牍，工具结果后的下一步 | 约 5.5k 字符 | 1,495 | 9,472 |
| 不裁剪，下一轮短消息 | 历史保留 | 180 | 126,080 |
| 简牍，下一轮短消息 | 历史保留 | 235 | 10,752 |
| 简牍，再执行一次大工具 | 再裁到约 5.5k | 4,758 | 11,136 |

结论：

- 裁剪后，工具结果那一步的输入从约 12 万 token 降到约 1.5 千 token
- 下一轮短消息的缓存命中率：对照组 99.9%，简牍 97.8%
- 再执行一次大工具时，旧前缀仍然命中 11,136 token，没有归零
- 缓存的绝对 token 数会随上下文变小而变小，这是预期的；命中率没有塌

测试时关掉了 DSH 自带的 `tool-result-pruner`，并把 `spill-policy.maxInlineTokens` 调高，避免其他裁剪层干扰。

## 边界

- 第一版不做按轮折叠、落盘、ref、取回工具、LLM 摘要
- 不处理图片和结构化块
- 错误结果也会被裁剪；错误信息通常在前面，头部预算要留够
- 依赖 DSH 的 `deriveMessages` / `deriveEventMessage` 视图出口；DSH 改内部方法名时会在第一次挂载失败，不影响对话
- 裁剪只影响模型请求，不影响 Web UI 里的完整工具结果

## 测试

```sh
npm test
```

当前 15 个单元测试，覆盖短结果、长结果、图片块、多文本块、重复裁剪、运行时开关、`deriveMessages` 和 `deriveEventMessage` 两条路径，以及版本比较。

## License

MIT