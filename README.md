<div align="center">

<img src="./assets/icon.svg" alt="更好的 DSH - 硅基 logo" width="128" />
<br /><br />

# 更好的 DSH - 硅基

**让 DSH 变得真正好用且丝滑流畅。**

**简体中文** · [English](./README.en.md)

![版本](https://img.shields.io/badge/version-0.2.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.3-5f3dc4?style=flat-square)

</div>

## 功能

| 插件 | 说明 |
| --- | --- |
| 🗑️ **删除会话** | 会话菜单新增红色「删除会话」，二次确认；删除当前会话前先切换。 |
| 🎛️ **模型选择器** | 可搜索双栏面板替换模型菜单：供应商栏、带品牌 logo 的模型列表、思考强度滑块（最高档带粒子流光）；与 `/model` 同步，记住供应商栏宽度。 |

## 界面预览

| 模型选择器 | 删除会话 |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="模型选择器" width="400" /> | <img src="./assets/delete-session.png" alt="删除会话" width="180" /> |

## 环境要求

- DeepSeek Harness `^0.3.0-rc.2`（已在 `0.3.0-rc.3` 上验证；见 `package.json` 的 `engines.dsh`）
- 无额外运行时依赖

## 安装

1. 在 DSH 的 **Plugins** 页面把本目录作为本地 bundle 安装，或调用 `plugin_manager` 的 `install_bundle`，`target` 填本目录的绝对路径。
2. 启用 **更好的 DSH - 硅基**（`dsh-enhance-silicon-based`）；「删除会话」「模型选择器」会作为独立组件显示。
3. 刷新 Web 界面。

> 本地目录以软链接方式安装，改完文件后在 Plugins 重新启用即可生效，无需重装。

## 使用

- **删除会话**：打开会话 `…` 菜单 →「删除会话」→ 确认。会话目录会被直接删除且不保留备份，无法恢复。若删的是当前显示的会话，会先切到同工作目录中最近使用的会话；有运行中回合或排队输入的会话会被拒绝（HTTP 409）。
- **模型选择器**：点击输入框中的模型名，可搜索模型、切换供应商、拖动思考强度（滑块跟随鼠标，松手后吸附到最近档位，最高档带发光与粒子流光）。选择与 `/model` 共享；拖动来源栏分隔条调整的宽度会自动保存，重启 DSH 后仍然保持。
- **模型 logo**：按模型名（或 id）识别 DeepSeek、Claude、OpenAI、Gemini、MiniMax、Kimi、Qwen、Mistral、Grok、Llama、Cohere、Perplexity、GLM、混元、豆包、文心、NVIDIA、Ollama、HuggingFace、Trae 等品牌并显示其标志；识别不出的模型显示统一的占位图标。

## 项目结构

```text
dsh-enhance-silicon-based/
├── package.json        bundle 清单（patch + web client）
├── cordis.patch.yml    三行 Loader
├── index.js            根插件（空）：加载 client.js
├── client.js           全部界面：删除菜单/对话框 + 模型选择器
├── assets/
│   ├── icon.svg        项目与插件 logo（金属质感，矢量）
│   ├── model-picker.png 模型选择器界面预览
│   └── delete-session.png 删除会话菜单预览
├── locale/             bundle 文案（更好的 DSH - 硅基）
├── plugins/
│   ├── delete-session/ 删除会话 Host 半 + locale + icon.svg
│   └── model-picker/   模型选择器 Host 半（空）+ locale + icon.svg
└── scripts/            图标校验与无头测试
```

## 说明

- 删除会话属于 DSH 未官方暴露的操作，删除后不可恢复。
