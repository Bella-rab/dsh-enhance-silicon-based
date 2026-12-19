<div align="center">

<img src="./assets/icon.svg" alt="更好的 DSH - 硅基 logo" width="128" />
<br /><br />

# 更好的 DSH - 硅基

**DeepSeek Harness 界面和功能增强插件集**

**简体中文** · [English](./README.en.md)

![版本](https://img.shields.io/badge/version-1.6.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.4-5f3dc4?style=flat-square)

</div>

各插件均可在 [DeepSeek Harness](https://www.deepseek.com)（DSH）中独立安装和启停。插件包**安装后默认关闭**，可以在 Plugins 页按需开启。

## 插件

| 插件 | 功能 |
| --- | --- |
| ⏪ [回溯](./packages/rewind-silicon-based/) | 从指定消息回溯对话，可同时恢复文件。**撤销的消息将永久删除。** |
| 📊 [Mermaid](./packages/mermaid-silicon-based/) | 离线渲染 AI 回复中的图表，支持缩放、查看源码和导出 SVG、PNG。 |
| 🎛️ [模型选择器](./packages/model-picker-silicon-based/) | 跨供应商搜索和切换模型，自动匹配模型图标。 |
| ✨ [提示词优化](./packages/prompt-optimizer-silicon-based/) | 点击发送按钮左侧的魔法棒，把输入框里的提示词改写得更清晰。 |
| ❄️ [氛围](./packages/composer-effects-silicon-based/) | 为输入框添加落雪、冰霜等动效。 |
| 🐝 [蜂群](./packages/swarm-silicon-based/) | 协调者把任务拆给多个命名成员，在各自独立工作区并行协作，通过共享消息板、验证者与停摆监控完成。 |
| ⚙️ [DSH 硅基配置](./packages/settings-silicon-based/) | 在一个页面管理各插件的设置。 |
| 🗑️ [删除会话](./packages/delete-session-silicon-based/) | 永久删除本地会话记录，**无法撤销**。 |

<details>
<summary>回溯范围与文件恢复</summary>

- 在消息旁点击「回溯到此处」。选用户消息会撤回该消息并默认回填原文，选 AI 回复会保留该回复。已有草稿优先保留，附件需重新添加。
- 回溯会更换会话 ID 并删除原日志，不留归档或分支。恢复文件会删除检查点后新增的文件。确认前可查看差异，遇到冲突需手动选择跳过。
- 默认每个会话保留 100 个文件检查点，快照总容量上限为 1 GiB，可在「DSH 硅基配置 → 回溯」调整。

</details>

<details>
<summary>Mermaid 快捷键</summary>

- 在对话中按住 `⌘`（Windows 和 Linux 用 `Ctrl`）并滚动鼠标滚轮即可缩放，拖动图表即可平移。聚焦图表后，按 `+` / `-` 缩放、`0` 复位，按 `←` / `→` 左右平移、`Shift + ↑` / `Shift + ↓` 上下平移。
- 单击图表放大预览。按 `W` 适应宽度、`0` 适应窗口、`1` 恢复原始大小、`Esc` 退出。

</details>

<details>
<summary>蜂群用法与边界</summary>

- 在输入框输入 `/swarm <任务>` 启动蜂群：当前对话成为协调者（不直接改代码），拆分任务并创建命名成员；`/swarm status` 查看状态，`/swarm stop` 停止蜂群。
- 成员分为执行、只读验证者与只读调查员，都是独立的子代理会话。点击会话头部或输入框上方的「蜂群」入口打开右侧面板，查看消息板、成员与 @ 关系图；可在成员页签打开成员会话、私信、更换模型或移除成员。
- 成员之间只通过消息板用 `@name` / `@group` / `@all` 沟通，被提及的待命成员会被唤醒，待命期间不消耗模型回合。`@monitor` 在全员停摆且任务未完成时提醒协调者。
- 成员上限、独立工作区、验证者模型与停摆提醒时长在「DSH 硅基配置 → 通用 → 蜂群」调整。
- 独立工作区是当前 DSH profile 目录下的本地 Git 克隆。移除成员时，已提交分支会取回主仓库的 `swarm/<id>/<name>` 供审阅，未提交改动默认拒绝移除；插件不会自动合并或 push。

</details>

## 界面预览

| Mermaid · 对话内图表 |
| :---: |
| <img src="./assets/mermaid.png" alt="浅色主题下，对话与本地绘图线程的 Mermaid 时序图，上方可切换源码、复制、导出和放大预览" width="800" /> |

| 模型选择器 | 删除会话 |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="模型选择器" width="400" /> | <img src="./assets/delete-session.png" alt="删除会话" width="180" /> |

| 环境氛围 · 落雪与冰霜 |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="新会话界面中，淡蓝色雪花飘落在输入框上方，顶边积起雪脊，右上角和底部两角结出霜花" width="900" /> |

| 蜂群 · 消息板 |
| :---: |
| <img src="./assets/swarm-board.png" alt="浅色主题下，右侧蜂群面板的消息板列出协调者发布的公开简报，底部有停止蜂群按钮" width="420" /> |

| 蜂群 · 成员与换模型 | 蜂群 · 关系图（深色） |
| :---: | :---: |
| <img src="./assets/swarm-members.png" alt="浅色主题下，成员页签按运行中与待命分组显示成员，并展开了一个成员的模型选择菜单" width="420" /> | <img src="./assets/swarm-graph.png" alt="深色主题下，蜂群关系图用带箭头的弧线连接协调者、验证者与执行成员，下方有回放控件和提及次数列表" width="420" /> |

## 兼容性

- 回溯仅适配 DSH `0.3.0-rc.4`，依赖该版本内部的会话释放机制。无法确认写锁或会话状态时会阻止回溯对话。
- Mermaid、提示词优化需要 DeepSeek Harness `^0.3.0-rc.4`，配置插件需要 `^0.3.0-rc.3`，其余插件支持 `^0.3.0-rc.2`。
- 仅面向 DSH 的 Web 界面（包括桌面应用中的 Web 界面）。

## 安装

每个插件都是独立的包，按需安装即可；**仓库根目录不是 DSH bundle**。从本地源码安装「DSH 硅基配置」或「回溯」前，先在仓库根目录运行 `npm ci` 安装依赖。

1. 打开 **Plugins → Add plugin**，选择要安装的插件子目录；也可以调用 `plugin_manager` 的 `install_bundle`，把对应子目录的绝对路径作为 `target`：
   - `packages/delete-session-silicon-based`
   - `packages/rewind-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/prompt-optimizer-silicon-based`
   - `packages/composer-effects-silicon-based`
   - `packages/swarm-silicon-based`
   - `packages/settings-silicon-based`
   - `packages/mermaid-silicon-based`
2. **插件安装后默认关闭**，不会立即生效。到 **Plugins** 页按需开启要用的插件即可——每个包都有独立的开关。先装好、再按需逐个开启，就不会一安装就与其他插件起冲突。
3. 刷新界面，即可看到各包独立的名称和说明。

如果从 Git 地址直接安装，每个包要指向仓库内的对应子目录，并固定到完整提交；安装仓库根目录不会得到任何插件。

## 数据与边界

- 插件不增加第三方服务、账号或遥测。模型选择器沿用 DSH 已有的模型目录和 `/model` 状态。回溯插件在本地运行，无需调用模型。
- 提示词优化会把你点击时的草稿文本发送给当前模型，或在「DSH 硅基配置 → 通用 → 提示词优化」中指定的模型。结果只写回输入框，不会自动发送，也不会新建对话。优化偏好保存在浏览器 `localStorage`。暂只支持纯文本草稿，结果返回前草稿若被修改则不会覆盖。
- 回溯插件从启用检查点起，在当前 DSH 配置目录下的 `rewind-silicon-based` 中保存本地 SQLite 快照。快照可能包含敏感文本。仅支持当前工作区内通过 DSH 文件工具写入、编辑、移动或删除的普通 UTF-8 文件，单文件不超过 4 MiB。命令行、外部编辑、符号链接、远程文件和二进制文件不在恢复范围内。检查点过期或记录不完整时无法恢复相应区间。
- 删除仅支持使用绝对路径的本地 JSONL 存储（含 Zstd 压缩）。插件逐个移除会话日志，并尝试清理锁文件和空目录。遇到未知文件、符号链接、其他实例的写锁或无法确认活动状态时会停止。
- DSH 尚未提供正式删除接口。其他窗口、内存中的会话和搜索索引可能暂时保留旧内容。若删除结果未知，请先刷新列表核对。
- 模型选择器的供应商栏宽度和图标开关、环境氛围的选择、左下角菜单的「DSH 硅基菜单 / 原版菜单」选择和 Mermaid 显示偏好保存在浏览器 `localStorage`。
- 「DSH 硅基配置 → 通用 → 自动审查」中的「关闭[自动审查]确认弹窗」开关默认关闭，偏好保存在浏览器 `localStorage`。启用后，从访问模式菜单或 `/permission` 切换到自动审查会直接生效，不再显示实验风险确认；完全权限的确认不受影响。
- Mermaid 13 在本地 Web Worker 中生成静态 SVG，禁用交互链接与外部图片。单图上限为 50,000 个 UTF-16 代码单元、500 个节点、600 条边，超限或绘制超过 10 秒时回退至源码。图表主题以插件设置为准。
- 「蜂群」把消息板与成员状态保存在当前 DSH profile 目录下的 `swarm-silicon-based`，独立工作区也位于该目录；成员会话与普通会话一样写入本地会话记录，消息板、工作区和会话日志可能包含敏感文本。工作区不是 Git 仓库时，成员退回共享工作区。成员继承协调者的 Agent 预设、工具与权限范围，审批固定为不弹窗（避免成员挂起）；只读验证者与调查员会被禁止调用写入工具。蜂群不引入第三方服务，模型调用沿用 DSH 现有通道与配额；偏好保存在浏览器 `localStorage`。
- 模型选择器会替换 DSH 自带的模型菜单。需要使用原生菜单中的 Agent Team 设置或其他插件添加的菜单项时，请先停用模型选择器。

## 项目结构

```text
dsh-enhance-silicon-based/
├── package.json          私有 workspace 清单，不是 DSH bundle
├── assets/               项目 logo 与界面预览
├── packages/
│   ├── rewind-silicon-based/           [硅基]回溯
│   ├── delete-session-silicon-based/   [硅基]删除会话
│   ├── model-picker-silicon-based/     [硅基]模型选择器
│   ├── prompt-optimizer-silicon-based/ [硅基]提示词优化
│   ├── settings-silicon-based/         DSH 硅基配置
│   ├── mermaid-silicon-based/          [硅基]Mermaid
│   ├── composer-effects-silicon-based/ [硅基]氛围
│   └── swarm-silicon-based/            [硅基]蜂群
└── scripts/              客户端构建与各插件的测试
```

每个 `packages/<name>/` 都是一个完整的 DSH bundle，包含自己的 `package.json`、Host 入口、Client 入口、`cordis.patch.yml`、locale 和 icon。

## 开发

构建 Mermaid 需要 Node.js 20 或更高版本。客户端已内置绘图引擎，安装构建好的插件无需单独安装 Mermaid。回溯测试使用内置 `node:sqlite`，建议使用 Node.js 24。在 DSH 桌面版提供的环境中可额外运行 `ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test scripts/test-rewind-*.mjs`，用临时目录验证实际宿主模块。设置 `DSH_INSTALL_DIR` 指向 DSH `0.3.0-rc.4` 安装目录后，可用同样方式运行 `scripts/test-swarm-runtime.mjs` 验证蜂群在真实宿主中的 Agent 创建、工具集与消息板唤醒。

```sh
npm ci
npm run build
npm test
```

修改各插件 `src/` 下的客户端源码时，可用 `npm run dev` 自动构建。提交时请带上生成的 `client.js`。

### 注册插件设置

「DSH 硅基配置」统一渲染设置行、开关和菜单。业务插件在 `apply(ctx)` 中接入自己的状态和写入方法，详见[配置接入指南](docs/settings.md)。

```js
ctx.inject(['siliconSettings'], child => {
  child.effect(() => child.siliconSettings.registerGeneralSection({
    id: 'example-plugin', order: 10, title: () => t('title'),
    store: { subscribe, getSnapshot },
    rows: [{ field: 'enabled', label: () => t('enabled'), onChange: setEnabled }],
  }))
})
```

独立标签页使用 `registerTab`，宿主开关可用 `form` 配合 `switches`。`child.effect` 在卸载时移除注册。整个页面由配置插件绘制，旧的 `Content` 自绘入口已移除。请一并更新配置插件和接入插件。

## 许可证

[MIT](./LICENSE)
