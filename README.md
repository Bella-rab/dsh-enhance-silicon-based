<div align="center">

<img src="./assets/icon.svg" alt="更好的 DSH - 硅基 logo" width="128" />
<br /><br />

# 更好的 DSH - 硅基

**三款可独立安装、独立启停的 DeepSeek Harness 界面增强。**

**简体中文** · [English](./README.en.md)

![版本](https://img.shields.io/badge/version-1.0.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.3-5f3dc4?style=flat-square)

</div>

更好的 DSH - 硅基是一个面向 [DeepSeek Harness](https://www.deepseek.com)（DSH）的界面增强合集。仓库里放着三个独立的 bundle；它们各有自己的 Host、Client、开关、图标和说明，只安装你需要的部分即可。

## 三款插件

### 🎛️ [硅基]模型选择器

`model-picker-silicon-based`

点击输入框里的模型名打开双栏面板。搜索只看左侧选中的供应商，切换供应商会保留关键词，重新打开面板则回到「全部」并清空搜索。在搜索框用 `↑` `↓` 浏览结果，按 `Enter` 选择，按 `Esc` 关闭。选择与 `/model` 同步，供应商栏宽度会被记住。

如果当前模型支持思考强度，底部会显示滑杆，最高档带流光粒子。筛选结果不含当前模型时，滑杆会暂时收起。需要使用原生菜单里的 Agent Team 设置或其他插件添加的菜单项、标签时，请先停用模型选择器。

### ❄️ [硅基]季节&节日氛围

`composer-effects-silicon-based`

为输入框周围加一层可选装饰：落雪（含雪脊和角霜）、星光、气泡或雨滴。到 **设置 → 通用设置 → 常规 → 季节&节日氛围** 里切换或关闭；选择会记住，并在多个窗口间同步。系统要求「减少动态效果」时自动暂停，效果层也不会拦截鼠标或键盘。

### 🗑️ [硅基]删除会话

`delete-session-silicon-based`

在会话的「…」菜单里选择「删除会话」，核对标题后按「永久删除」。**本地会话日志会被永久删除，不留备份，无法撤销。** 删除当前会话时会先切到同工作区最近使用的普通会话，必要时打开空白会话。切换失败、有任务在运行或有输入排队时会停止删除。停用插件会同时移除菜单入口和删除接口。

## 界面预览

| 模型选择器 | 删除会话 |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="模型选择器" width="400" /> | <img src="./assets/delete-session.png" alt="删除会话" width="180" /> |

| 季节&节日氛围 |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="新会话界面中，淡蓝色雪花飘落在输入框上方，顶边积起雪脊，右上角和底部两角结出霜花" width="900" /> |

## 兼容性

- DeepSeek Harness `^0.3.0-rc.2`，已在 `0.3.0-rc.3` 上验证。
- 仅面向 DSH 的 Web 界面（包括桌面应用中的 Web 界面）。
- 无额外运行时依赖。

## 安装

三个包分别安装，**仓库根目录不是 DSH bundle**。

1. 打开 **Plugins → Add plugin**，本地安装时选择需要的子目录；也可以用 `plugin_manager` 的 `install_bundle`，把下面对应子目录的绝对路径作为 `target`：
   - `packages/delete-session-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/composer-effects-silicon-based`
2. 在 Plugins 页分别开启它们。每个包都有自己的开关。
3. 刷新界面，即可看到各包独立的名称和说明。

> **从 0.x 升级是破坏性变更。** 旧的单包 `dsh-enhance-silicon-based` 已拆成三个包，仓库根不再是插件。请先停用或移除旧包，再安装上面的新包，不要同时启用旧包和新包。

如果从 Git 地址直接安装，每个包要指向仓库内的对应子目录，并固定到完整提交；安装仓库根目录不会得到任何插件。

## 数据与边界

- 三个包都只在本机工作，不增加第三方服务、账号或遥测。模型选择器沿用 DSH 已有的模型目录和 `/model` 状态。
- 删除仅支持使用绝对路径的本地 JSONL 存储（含 Zstd 压缩）。插件逐个移除会话日志，并尝试清理锁文件和空目录。遇到未知文件、符号链接、其他实例的写锁或无法确认活动状态时会停止。
- DSH 尚未提供正式删除接口。其他窗口、内存中的会话和搜索索引可能暂时保留旧内容。若删除结果未知，请先刷新列表核对。
- 模型选择器的供应商栏宽度、季节&节日氛围的选择保存在浏览器 `localStorage`。
- 禁用任一包会卸载它自己的 Host 和 Client。模型选择器卸载后，DSH 自带的模型菜单会自动接回。

## 项目结构

```text
dsh-enhance-silicon-based/
├── package.json          私有 workspace 清单，不是 DSH bundle
├── assets/               项目 logo 与界面预览
├── packages/
│   ├── delete-session-silicon-based/   [硅基]删除会话
│   ├── model-picker-silicon-based/     [硅基]模型选择器
│   └── composer-effects-silicon-based/ [硅基]季节&节日氛围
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

## 许可证

[MIT](./LICENSE)
