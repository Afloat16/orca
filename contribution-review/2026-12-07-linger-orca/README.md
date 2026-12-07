# Linger / Orca：40 项独立改进提交包

本批各 20 项，均已提交到 Afloat16 的 fork。上游 PR 创建数为 0，merged 数为 0。

每项对应一个预定上游 PR；一个 PR 内的多个提交不重复计数。此前的 7 项 Orca 改进未计入。

## 使用方式

打开 `submission.html`。Linger 已提供完整标题、正文和分支的预填 PR 链接。Orca 必须先创建实际 Issue；页面提供完整 Issue 预填链接，填入生成的 Issue 编号或 URL 后，生成带真实 `Fixes #N` 的 PR 链接。

完整门禁尚未通过的项目应先选择 Create draft pull request；SVG 项还需补充桌面/移动端实际渲染的前后证明。页面不会自动创建 Issue、PR 或执行合并。

上游写入实际返回 403 Resource not accessible by integration；当前连接的浏览器不可用。用户授权已足够，阻塞来自连接权限。

## 验证范围

- L01–L10：完整受影响 Go 包、TeamHub fmt-check 和布局检查通过。
- L11–L13：Chrome 扩展类型检查、lint、测试与构建通过。
- L14–L20：专项生产模块反例与修复验证通过；完整 Web 门禁的依赖安装遇到 ENOSPC。
- O01–O20：专项反例和修复验证通过，格式与 lint 通过；完整 pnpm 门禁受工作区依赖条件阻塞。O20 的独立生产模块 TypeScript 检查通过，但桌面/移动视觉证据仍待补充。
- 测试数量按各分支分别报告，包含重复运行的既有控制套件，不能相加作为独立测试总数。

每项的精确补丁、测试说明、日志和去重依据在 `evidence/`，当前提交地址及完整正文在 `manifest.json`。原始工具输出没有全部另存为 raw log；叙述记录不会冒充原始日志。

## 去重与合并注意事项

Linger 完整历史覆盖 1,140 个 PR，含 Afloat16 的 63 项历史；最后复查 main 未变化，新/更新 PR 的生产路径未与本批重叠。Orca 检查 Afloat16 当前 162 项历史、旧快照、相关 all-state PR/Issue 搜索及基线之后的新 PR；最终 main b8b0fa0 的 25 个变更文件未触及本批生产文件。检索未发现等价提交，但维护者仍有最终范围判断权。

同一模块上的独立分支可能在前一项合并后需要重放改动。尤其 O03/O04 包含为满足文件行数限制而进行的同一 helper 搬迁；合并时保留搬迁一次，并分别保留各自的行为修复。Sheets 歧义键项目改变原先 first-match 行为，已在其正文说明。

## 改进清单

| 编号 | 仓库 | 改善 | 已发布提交 |
| --- | --- | --- | --- |
| L01 | simplexai-labs/linger | 飞书草稿保留 inline 文本正文，避免重建后正文丢失 | [2074cf4844](https://github.com/Afloat16/linger/commit/2074cf48446b6e7a243e427fcfb6c36259210244) |
| L02 | simplexai-labs/linger | 飞书草稿按原字符集解码，避免标题和正文乱码 | [f4e95a750e](https://github.com/Afloat16/linger/commit/f4e95a750e16aa5edc6a88be64307fa4b964c848) |
| L03 | simplexai-labs/linger | Notion 导入保留已完成待办状态 | [8279f1b823](https://github.com/Afloat16/linger/commit/8279f1b823460d8ecbde35e8cd01e7d8a6268fe8) |
| L04 | simplexai-labs/linger | Notion 导入保留数字精度 | [1fc8fc55b8](https://github.com/Afloat16/linger/commit/1fc8fc55b8f891df32e5e1fe515458f2a5cd1221) |
| L05 | simplexai-labs/linger | 稳定 Notion 属性和 GitHub 资料字段顺序，减少无意义变化 | [3315ca26f0](https://github.com/Afloat16/linger/commit/3315ca26f09f02c776e99797f922ab7e2c2d1685) |
| L06 | simplexai-labs/linger | Notion 代码块保留内部反引号围栏 | [94749fb567](https://github.com/Afloat16/linger/commit/94749fb56715b9be5f8ab86dc9b080b02d71fef3) |
| L07 | simplexai-labs/linger | Slack 遇到带下一页游标的空页仍继续读取 | [f5c7ca64ee](https://github.com/Afloat16/linger/commit/f5c7ca64eebc5f235375dd9cf493e86f16106909) |
| L08 | simplexai-labs/linger | 邮件 HTML 转文本保留表格单元格和行边界 | [a612efbd7e](https://github.com/Afloat16/linger/commit/a612efbd7eee64f36f657c660cb5e212a900aa61) |
| L09 | simplexai-labs/linger | Composio 请求正确传播取消与超时语义 | [7073663646](https://github.com/Afloat16/linger/commit/7073663646e2422263079aef698a9298461a9413) |
| L10 | simplexai-labs/linger | Calendar 无偏移时间按声明时区解释，并拒绝 DST 不存在时刻 | [f24d2c6298](https://github.com/Afloat16/linger/commit/f24d2c6298d289302285284b3a080288bfd11139) |
| L11 | simplexai-labs/linger | 浏览器扩展安全处理异常 relay 帧和 UTF-8 关闭原因 | [93c088fc95](https://github.com/Afloat16/linger/commit/93c088fc95468ef2a44c6a5b4073d6f752011162) |
| L12 | simplexai-labs/linger | 忽略被替换的 native port 的迟到消息 | [a6058a892f](https://github.com/Afloat16/linger/commit/a6058a892fd7b031fda92d1d7c7fd3d2a2f559cb) |
| L13 | simplexai-labs/linger | 会话结束等待正在进行的标签分组操作，避免孤立分组 | [bedf85a99e](https://github.com/Afloat16/linger/commit/bedf85a99e08d5d59574d9a6d32eb007efc0240d) |
| L14 | simplexai-labs/linger | PDF 换行修复保留原始二进制字节 | [29e8a269ea](https://github.com/Afloat16/linger/commit/29e8a269eaedc6a41394cfb529da6ff88ffcac8b) |
| L15 | simplexai-labs/linger | 文档历史 diff 排除不变前后文，降低大文档小改动的内存开销 | [04194ae410](https://github.com/Afloat16/linger/commit/04194ae4107e83e6775c719bd3a2747ec67c8c5d) |
| L16 | simplexai-labs/linger | 取消被拒绝的 range 响应 body，释放下载资源 | [75ded419f2](https://github.com/Afloat16/linger/commit/75ded419f2d089e61e4b85026eced7831ff432c4) |
| L17 | simplexai-labs/linger | 附件暂存后再次检查取消状态，避免取消后仍发送消息 | [4c98c02e04](https://github.com/Afloat16/linger/commit/4c98c02e041674f953af5a2ed3403666eb14b251) |
| L18 | simplexai-labs/linger | 麦克风超时后停止迟到音轨并终止本次重试 | [58ff46fea0](https://github.com/Afloat16/linger/commit/58ff46fea0a78ef29abbc5bec8a7b5101c2d35ff) |
| L19 | simplexai-labs/linger | 混合拖入目录和虚拟文件时保留全部可获取文件 | [e29ab7f642](https://github.com/Afloat16/linger/commit/e29ab7f642c60aea18ebe32c9807ba590d53fd5f) |
| L20 | simplexai-labs/linger | CSV 预览保留跨分块的 UTF-8 字符 | [8b040048f2](https://github.com/Afloat16/linger/commit/8b040048f221388bb31fa8a9f7aef493b9f72452) |
| O01 | stablyai/orca | 保留使用 reconnect 前缀的合法 MCP 客户端响应 | [e34cf19122](https://github.com/Afloat16/orca/commit/e34cf19122bc616ca5439c38b38b441acdff7afd) |
| O02 | stablyai/orca | 阻止旧 MCP 连接响应抢占新连接复用的请求 ID | [5d392c2688](https://github.com/Afloat16/orca/commit/5d392c26888f1e8a1c615d7020828d9f91ebb6da) |
| O03 | stablyai/orca | 不再重发重连期间已取消的 MCP 请求 | [733eb93730](https://github.com/Afloat16/orca/commit/733eb93730ac6eeaa5aaf991eac545e3ee9cf507) |
| O04 | stablyai/orca | MCP 发送过程中连接关闭时及时结束等待 | [ee5953b346](https://github.com/Afloat16/orca/commit/ee5953b346613b64331f7f9ea0ee7c7e9fd8b61d) |
| O05 | stablyai/orca | 订阅完成后正确退订，避免遗留 MCP 资源监听 | [db927d3b66](https://github.com/Afloat16/orca/commit/db927d3b66c4f57848a3e5ed6209e63ebfd2d4e5) |
| O06 | stablyai/orca | Google HTML 转文本保留表格单元格边界 | [801088cfe6](https://github.com/Afloat16/orca/commit/801088cfe6fd73c2b5337af4a65837b4228fb0bc) |
| O07 | stablyai/orca | Calendar RSVP 仅更新本人，避免覆盖其他参会者 | [c71c7e72d4](https://github.com/Afloat16/orca/commit/c71c7e72d41cb4cbbb4b3ae7ec4af70b9a63fcfd) |
| O08 | stablyai/orca | Sheets upsert 拒绝已有重复键造成的歧义写入 | [db9894b72a](https://github.com/Afloat16/orca/commit/db9894b72afb9926633c221de271e89126c74c47) |
| O09 | stablyai/orca | MCP 日志级别请求被拒绝后恢复原过滤状态 | [01d4f747e8](https://github.com/Afloat16/orca/commit/01d4f747e802a8ccbb8e63b445a74815656ab2fe) |
| O10 | stablyai/orca | 支持编辑仅含注释的 JSONC MCP 配置 | [bd6fdb7aa1](https://github.com/Afloat16/orca/commit/bd6fdb7aa144dca9698a962247e6e2159927ce30) |
| O11 | stablyai/orca | Google Docs 读取页眉、页脚、脚注及其中的建议 | [9f1f0955a7](https://github.com/Afloat16/orca/commit/9f1f0955a752e1b47e13dd554a852601e9497022) |
| O12 | stablyai/orca | MCP 映射字段重排不再触发无意义的配置更换 | [548fc1a77a](https://github.com/Afloat16/orca/commit/548fc1a77a0a68950902176b8db0bb1e6f5683da) |
| O13 | stablyai/orca | MCP 粘贴解析保留 Windows 路径和真实命令边界 | [268e3b9d13](https://github.com/Afloat16/orca/commit/268e3b9d13000115501da0caa1efa5071c47b283) |
| O14 | stablyai/orca | MCP 标准输出结束时及时结束等待中的请求 | [b3dd733802](https://github.com/Afloat16/orca/commit/b3dd7338029a189dead31afcd1dfa5b476b4bf1a) |
| O15 | stablyai/orca | Google Docs 连续替换按每一步结果检查，阻止意外多替换 | [dfded86840](https://github.com/Afloat16/orca/commit/dfded86840917e90e39761570738b9b6387f27be) |
| O16 | stablyai/orca | Google Docs Markdown 追加保留显式换行与格式位置 | [6eadfe06e5](https://github.com/Afloat16/orca/commit/6eadfe06e56f6175358aff76a70788bba5cfdc28) |
| O17 | stablyai/orca | Gmail 并发读取及时补位，避免被一个慢请求拖住整批 | [121e5eec49](https://github.com/Afloat16/orca/commit/121e5eec4997611a7a9236c326cbb361dbe9dc4b) |
| O18 | stablyai/orca | Gmail 回复草稿保留消息引用链，改善邮件线程归属 | [00e9625b4c](https://github.com/Afloat16/orca/commit/00e9625b4c9e509463cd50b705dd4cbac2b4cc0a) |
| O19 | stablyai/orca | 联系人查询按 primary 标记选择主要姓名、邮箱和职位 | [2b1ce3c506](https://github.com/Afloat16/orca/commit/2b1ce3c50688f335978e48e6da01e8c0834e72fe) |
| O20 | stablyai/orca | SVG 预览按真实根属性读取尺寸，避免注释或属性文字干扰 | [4f9b511b68](https://github.com/Afloat16/orca/commit/4f9b511b68a2dbf344e08010daa92573c587d3c0) |

## 现有未合并 PR 的正文措辞

7 个 Kornia PR 的候选替换正文放在 `existing-pr-updates/`；最新状态在 `existing-pr-wording-updates.json`。上游编辑也受同一 403 权限限制。已保留用户主导和审阅的事实，以及仓库强制要求的真实声明。GitHub 不支持用查询参数预填既有 PR 的正文编辑，页面提供复制正文和打开原 PR 的入口。

## 来源

- [Linger 贡献规则](https://github.com/simplexai-labs/linger/blob/main/CONTRIBUTING.md)
- [Orca 贡献规则](https://github.com/stablyai/orca/blob/main/CONTRIBUTING.md)
- [Orca PR 模板](https://github.com/stablyai/orca/blob/main/.github/pull_request_template.md)
- [GitHub PR 预填参数](https://docs.github.com/en/pull-requests/reference/using-query-parameters-to-create-a-pull-request)
- [GitHub Issue 预填参数](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue#creating-an-issue-from-a-url-query)
