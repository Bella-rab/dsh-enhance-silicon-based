<div align="center">

<img src="./assets/icon.svg" alt="更好的 DSH - 硅基 logo" width="128" />
<br /><br />

# 更好的 DSH - 硅基

**DeepSeek Harness 界面增强插件集**

**简体中文** · [English](./README.en.md)

![版本](https://img.shields.io/badge/version-1.1.1-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.4-5f3dc4?style=flat-square)

</div>

各插件均可在 [DeepSeek Harness](https://www.deepseek.com)（DSH）中独立安装和启停。

## 插件

### 🎛️ [硅基]模型选择器

`model-picker-silicon-based`

快速查找和切换不同供应商的模型。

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

| 模型选择器 | 删除会话 |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="模型选择器" width="400" /> | <img src="./assets/delete-session.png" alt="删除会话" width="180" /> |

| 环境氛围 · 落雪与冰霜 |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="新会话界面中，淡蓝色雪花飘落在输入框上方，顶边积起雪脊，右上角和底部两角结出霜花" width="900" /> |

## 兼容性

- 已确认所有插件均可在 DSH 桌面版 `0.3.0-rc.4` 中加载。
- 配置插件需要 DeepSeek Harness `^0.3.0-rc.3`，其余插件支持 `^0.3.0-rc.2`。
- 仅面向 DSH 的 Web 界面（包括桌面应用中的 Web 界面）。

## 安装

各包分别安装，**仓库根目录不是 DSH bundle**。从本地源码安装配置插件前，在仓库根目录运行 `npm ci` 安装依赖。

1. 打开 **Plugins → Add plugin**，本地安装时选择需要的子目录；也可以用 `plugin_manager` 的 `install_bundle`，把下面对应子目录的绝对路径作为 `target`：
   - `packages/delete-session-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/composer-effects-silicon-based`
   - `packages/config-silicon-based`
2. 在 Plugins 页分别开启它们。每个包都有自己的开关。
3. 刷新界面，即可看到各包独立的名称和说明。

> **从 0.x 升级时**，请先停用或移除旧版 `dsh-enhance-silicon-based`，再从对应子目录安装所需插件。请勿同时启用新旧版本。

如果从 Git 地址直接安装，每个包要指向仓库内的对应子目录，并固定到完整提交；安装仓库根目录不会得到任何插件。

## 数据与边界

- 所有插件都只在本机工作，不增加第三方服务、账号或遥测。模型选择器沿用 DSH 已有的模型目录和 `/model` 状态。
- 删除仅支持使用绝对路径的本地 JSONL 存储（含 Zstd 压缩）。插件逐个移除会话日志，并尝试清理锁文件和空目录。遇到未知文件、符号链接、其他实例的写锁或无法确认活动状态时会停止。
- DSH 尚未提供正式删除接口。其他窗口、内存中的会话和搜索索引可能暂时保留旧内容。若删除结果未知，请先刷新列表核对。
- 模型选择器的供应商栏宽度、环境氛围的选择保存在浏览器 `localStorage`。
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
│   └── composer-effects-silicon-based/ [硅基]氛围
└── scripts/              客户端构建与各插件的测试
```

每个 `packages/<name>/` 都是一个完整的 DSH bundle，包含自己的 `package.json`、Host 入口、Client 入口、`cordis.patch.yml`、locale 和 icon。

## 开发

```sh
npm ci
npm run build
npm test
```

修改各插件 `src/` 下的客户端源码时，可用 `npm run dev` 自动构建。提交时请带上生成的 `client.js`。

### 注册插件设置

在客户端插件的 `apply(ctx)` 中按需接入。下面的 `Preferences` 是插件自己的 React 设置组件。

```js
ctx.inject(['siliconSettings'], child => {
  child.effect(() => child.siliconSettings.registerGeneralSection({
    id: 'example-plugin', order: 10, title: () => '示例插件', Content: Preferences,
  }))
})
```

独立标签页使用 `registerTab`，原有的 `register` 仍然可用。两种位置都按 `order` 升序排列，`id` 只需在各自的位置内唯一。插件卸载时 `child.effect` 自动移除注册。两种位置都支持 `Content` 或 `form` 配合 `switches`。

## 许可证

[MIT](./LICENSE)
