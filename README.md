<div align="center">

<img src="./assets/icon.svg" alt="更好的 DSH - 硅基 logo" width="128" />
<br /><br />

# 更好的 DSH - 硅基

**DeepSeek Harness 界面增强插件集**

**简体中文** · [English](./README.en.md)

![版本](https://img.shields.io/badge/version-1.2.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.4-5f3dc4?style=flat-square)

</div>

各插件均可在 [DeepSeek Harness](https://www.deepseek.com)（DSH）中独立安装和启停。

## 插件

### 📊 [硅基]Mermaid

`mermaid-silicon-based`

在助手回复和历史对话中离线渲染标记为 `mermaid` 的 Markdown 代码块。流式输出期间显示源码，回复完成后显示图表。语法有误时保留源码，并可展开错误详情。用户输入的文本保持原样。

长图随对话纵向展开。鼠标移到图上，用 `⌘ + 滚轮`（Windows 和 Linux 用 `Ctrl + 滚轮`）围绕指针缩放。拖动可平移，点击「复位」还原。宽图可在工具栏切换 `1:1` 和「适应宽度」。图表获得焦点后，按 `+`、`-` 或 `0` 放大、缩小或复位，按 `←`、`→` 左右平移，按 `Shift + ↑`、`Shift + ↓` 上下平移。

单击图表打开大图预览，可拖动平移、滚轮缩放，按 `W` 适应宽度、`0` 适应窗口、`1` 恢复原始大小、`Esc` 退出。工具栏可切换源码、复制代码或下载 SVG、PNG。安装「更好的 DSH 配置」后可在常规页调整默认视图、图表主题、宽度适配、工具栏和放大预览。

### 🎛️ [硅基]模型选择器

`model-picker-silicon-based`

快速查找和切换不同供应商的模型。默认在模型名称前显示自动匹配的图标，可在「DSH 配置(硅基) → 模型选择器」中关闭。

### ❄️ [硅基]氛围

`composer-effects-silicon-based`

为输入框增添氛围动效。

### ⚙️ [硅基]更好的 DSH 配置

`config-silicon-based`

集中管理已接入插件的设置。

### 🗑️ [硅基]删除会话

`delete-session-silicon-based`

永久删除本地会话记录，**无法撤销**。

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

## 兼容性

- 已确认所有插件均可在 DSH 桌面版 `0.3.0-rc.4` 中加载。
- Mermaid 需要 DeepSeek Harness `^0.3.0-rc.4`，配置插件需要 `^0.3.0-rc.3`，其余插件支持 `^0.3.0-rc.2`。
- 仅面向 DSH 的 Web 界面（包括桌面应用中的 Web 界面）。

## 安装

各包分别安装，**仓库根目录不是 DSH bundle**。从本地源码安装配置插件前，在仓库根目录运行 `npm ci` 安装依赖。

1. 打开 **Plugins → Add plugin**，本地安装时选择需要的子目录；也可以用 `plugin_manager` 的 `install_bundle`，把下面对应子目录的绝对路径作为 `target`：
   - `packages/delete-session-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/composer-effects-silicon-based`
   - `packages/config-silicon-based`
   - `packages/mermaid-silicon-based`
2. 在 Plugins 页分别开启它们。每个包都有自己的开关。
3. 刷新界面，即可看到各包独立的名称和说明。

> **从 0.x 升级时**，请先停用或移除旧版 `dsh-enhance-silicon-based`，再从对应子目录安装所需插件。请勿同时启用新旧版本。

如果从 Git 地址直接安装，每个包要指向仓库内的对应子目录，并固定到完整提交；安装仓库根目录不会得到任何插件。

## 数据与边界

- 所有插件都只在本机工作，不增加第三方服务、账号或遥测。模型选择器沿用 DSH 已有的模型目录和 `/model` 状态。
- 删除仅支持使用绝对路径的本地 JSONL 存储（含 Zstd 压缩）。插件逐个移除会话日志，并尝试清理锁文件和空目录。遇到未知文件、符号链接、其他实例的写锁或无法确认活动状态时会停止。
- DSH 尚未提供正式删除接口。其他窗口、内存中的会话和搜索索引可能暂时保留旧内容。若删除结果未知，请先刷新列表核对。
- 模型选择器的供应商栏宽度和图标开关、环境氛围的选择和 Mermaid 显示偏好保存在浏览器 `localStorage`。
- Mermaid 13 在本地 Web Worker 中生成静态 SVG，禁用交互链接与外部图片。单图上限为 50,000 个 UTF-16 代码单元、500 个节点、600 条边，超限或绘制超过 10 秒时回退至源码。图表主题以插件设置为准。
- 模型选择器会替换 DSH 自带的模型菜单。需要使用原生菜单中的 Agent Team 设置或其他插件添加的菜单项时，请先停用模型选择器。

## 项目结构

```text
dsh-enhance-silicon-based/
├── package.json          私有 workspace 清单，不是 DSH bundle
├── assets/               项目 logo 与界面预览
├── packages/
│   ├── delete-session-silicon-based/   [硅基]删除会话
│   ├── model-picker-silicon-based/     [硅基]模型选择器
│   ├── config-silicon-based/           [硅基]更好的 DSH 配置
│   ├── mermaid-silicon-based/          [硅基]Mermaid
│   └── composer-effects-silicon-based/ [硅基]氛围
└── scripts/              客户端构建与各插件的测试
```

每个 `packages/<name>/` 都是一个完整的 DSH bundle，包含自己的 `package.json`、Host 入口、Client 入口、`cordis.patch.yml`、locale 和 icon。

## 开发

构建 Mermaid 需要 Node.js 20 或更高版本。客户端已内置绘图引擎，安装构建好的插件无需单独安装 Mermaid。

```sh
npm ci
npm run build
npm test
```

修改各插件 `src/` 下的客户端源码时，可用 `npm run dev` 自动构建。提交时请带上生成的 `client.js`。

### 注册插件设置

「DSH 配置(硅基)」统一渲染设置行、开关和菜单。业务插件在 `apply(ctx)` 中接入自己的状态和写入方法，详见[配置接入指南](docs/settings.md)。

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
