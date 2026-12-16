<div align="center">

<img src="./assets/icon.svg" alt="Better DSH logo" width="128" />
<br /><br />

# Better DSH

**Making [DeepSeek Harness](https://www.deepseek.com) (DSH) truly useful and silky smooth.**

**English** · [简体中文](./README.md)

![Version](https://img.shields.io/badge/version-0.2.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.3-5f3dc4?style=flat-square)

</div>

## Features

| Plugin | What it does |
| --- | --- |
| 🗑️ **Delete session** | Adds a red **Delete session** item below *Archive* in the session `…` menu, with confirmation; switches away from the current session first. |
| 🎛️ **Model picker** | Replaces the model menu with a searchable two-pane panel: provider rail, model list with brand logos, and a thinking-effort slider (particle flow at max). Syncs with `/model` and remembers the provider-rail width. |

## Preview

| Model picker | Delete session |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="Model picker" width="400" /> | <img src="./assets/delete-session.png" alt="Delete session" width="180" /> |

## Requirements

- DeepSeek Harness `^0.3.0-rc.2` — verified on `0.3.0-rc.3`; see `engines.dsh` in `package.json`.
- No extra runtime dependencies.

## Installation

1. Install this directory as a local bundle from the **Plugins** page, or with `plugin_manager`'s `install_bundle` using the absolute path as `target`.
2. Enable **Better DSH** (`dsh-enhance-silicon-based`); **Delete session** and **Model picker** appear as separate components.
3. Refresh the web UI.

> A local install is a symlink; after editing files, re-enable it in Plugins — no reinstall needed.

## Usage

- **Delete session**: open a session's `…` menu → **Delete session** → confirm. The session directory is deleted outright with no backup and cannot be recovered. If it is the session you are viewing, the main view moves to the most recent session in the same workspace first; a session with a running turn or queued input is refused (HTTP 409).
- **Model picker**: click the model name in the composer to search models, switch provider, and drag the thinking-effort slider — the knob follows the pointer and snaps to the nearest level on release, with a glow and particle flow at the top level. The selection is shared with `/model`; the provider-rail width you drag is saved and survives a DSH restart.
- **Model logos**: model names (or ids) are matched against DeepSeek, Claude, OpenAI, Gemini, MiniMax, Kimi, Qwen, Mistral, Grok, Llama, Cohere, Perplexity, GLM, Hunyuan, Doubao, ERNIE, NVIDIA, Ollama, HuggingFace and Trae, each drawn with its own mark; anything unrecognised gets one shared placeholder icon.

## Project structure

```text
dsh-enhance-silicon-based/
├── package.json        bundle manifest (patch + web client)
├── cordis.patch.yml    three Loader rows
├── index.js            root plugin (empty): loads client.js
├── client.js           all UI: delete menu/dialog + model picker
├── assets/
│   ├── icon.svg        project & plugin logo (metallic, vector)
│   ├── model-picker.png model picker preview
│   └── delete-session.png delete session menu preview
├── locale/             bundle strings ("Better DSH")
├── plugins/
│   ├── delete-session/ Delete session host half + locale + icon.svg
│   └── model-picker/   Model picker host half (empty) + locale + icon.svg
└── scripts/            icon checks + headless tests
```

## Notes

- Delete session uses an operation DSH does not officially expose; deletion is permanent.
