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

点击输入框里的模型名，打开一个可搜索的双栏选择面板：左边按供应商筛选，右边选模型，底部拖思考强度。模型行带品牌图标，最高档有发光粒子；选择与 `/model` 同步，拖动过的供应商栏宽度会被记住。关掉这个包，就回到 DSH 自带的模型菜单。

### ❄️ [硅基]季节&节日氛围

`composer-effects-silicon-based`

为输入框周围加一层可选装饰：落雪（含雪脊和角霜）、星光、气泡或雨滴。到 **设置 → 通用设置 → 常规 → 季节&节日氛围** 里切换或关闭；选择会记住，并在多个窗口间同步。系统要求「减少动态效果」时自动暂停，效果层也不会拦截鼠标或键盘。

### 🗑️ [硅基]删除会话

`delete-session-silicon-based`

在会话的「…」菜单里增加「删除会话」。确认后会直接移除该会话的本地目录和消息记录，**不保留备份，无法恢复**。如果删的是当前会话，会先切到同一工作区里最近使用的会话；正在运行或排队中有输入的会话会被拒绝。关闭这个包时，菜单入口和删除接口会一起消失，不会留下一个点了才报错的按钮。

## 界面预览

| 模型选择器 | 删除会话 |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="模型选择器" width="400" /> | <img src="./assets/delete-session.png" alt="删除会话" width="180" /> |

| 季节&节日氛围 |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="季节&节日氛围：落雪覆盖的输入框、雪脊与角霜" width="900" /> |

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
- **删除会话会从磁盘移除会话目录，且不保留备份。** 这是 DSH 未正式公开的操作，删除前请确认。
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
└── scripts/              包契约、客户端冒烟与删除逻辑测试
```

每个 `packages/<name>/` 都是一个完整的 DSH bundle，包含自己的 `package.json`、Host 入口、Client 入口、`cordis.patch.yml`、locale 和 icon。

## 开发

```sh
npm test
```

## 许可证

[MIT](./LICENSE)
