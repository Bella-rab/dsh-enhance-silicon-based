<div align="center">

<img src="./assets/icon.svg" alt="Better DSH logo" width="128" />
<br /><br />

# Better DSH

**Three independently installable interface upgrades for DeepSeek Harness.**

**English** · [简体中文](./README.md)

![Version](https://img.shields.io/badge/version-1.0.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.3-5f3dc4?style=flat-square)

</div>

Better DSH is a collection of interface enhancements for [DeepSeek Harness](https://www.deepseek.com) (DSH). The repository contains three independent bundles, each with its own Host, Client, switches, icon and description. Install only what you need.

## The three plugins

### 🎛️ [Silicon-based] Model picker

`model-picker-silicon-based`

Click the model name in the composer to open a searchable two-pane picker: filter by provider on the left, choose a model on the right, and drag the thinking-effort control at the bottom. Model rows carry brand logos and the top effort level has glowing particles. The selection stays in sync with `/model`, and the provider-rail width is remembered. Disable the package to restore DSH's built-in model menu.

### ❄️ [Silicon-based] Seasonal & holiday atmosphere

`composer-effects-silicon-based`

Add an optional layer around the composer: snowfall (with a snowdrift crest and corner frost), starlight, bubbles, or rain. Switch it or turn it off in **Settings → General → Preferences → Seasonal & holiday atmosphere**. Your choice is remembered and shared across windows. It pauses when reduced motion is preferred, and never blocks the pointer or keyboard.

### 🗑️ [Silicon-based] Delete session

`delete-session-silicon-based`

Adds **Delete session** to the session `…` menu. Confirming removes that session's local directory and message history, **with no backup and no way to undo it**. Deleting the session you are viewing switches to the most recently used session in the same workspace first; running sessions and sessions with queued input are refused. Disabling this package removes both its menu entry and its Host route, so no broken button is left behind.

## Preview

| Model picker | Delete session |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="Model picker" width="400" /> | <img src="./assets/delete-session.png" alt="Delete session" width="180" /> |

| Seasonal & holiday atmosphere |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="Seasonal & holiday atmosphere: snowfall, a snowdrift crest, and corner frost around the composer" width="900" /> |

## Compatibility

- DeepSeek Harness `^0.3.0-rc.2`, verified on `0.3.0-rc.3`.
- For DSH's Web interface, including the Web interface inside the desktop app.
- No extra runtime dependencies.

## Installation

Install the three packages separately. **The repository root is not a DSH bundle.**

1. Open **Plugins → Add plugin** and choose the package directories you want, or call `plugin_manager`'s `install_bundle` with the absolute path of the directory as `target`:
   - `packages/delete-session-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/composer-effects-silicon-based`
2. Enable them separately on the Plugins page. Each package has its own switch.
3. Refresh the interface to see each package's name and description.

> **Upgrading from 0.x is a breaking change.** The old single-package `dsh-enhance-silicon-based` has been split into three packages; the repository root is no longer a plugin. Disable or remove the old package before installing the new ones, and do not enable both.

When installing directly from Git, point each package at its own subdirectory in this repository and pin a full commit. Installing the repository root gives you no plugin.

## Data and boundaries

- All three packages work locally and add no third-party service, account or telemetry. The model picker uses DSH's existing model directory and `/model` state.
- **Delete session removes a session's directory from disk, with no backup.** It uses an operation that DSH does not officially expose, so confirm before deleting.
- The model picker's provider-rail width and the atmosphere selection are stored in browser `localStorage`.
- Disabling a package unloads its own Host and Client. When the model picker unloads, DSH's built-in model menu returns automatically.

## Project structure

```text
dsh-enhance-silicon-based/
├── package.json          private workspace manifest, not a DSH bundle
├── assets/               project logo and UI previews
├── packages/
│   ├── delete-session-silicon-based/   [Silicon-based] Delete session
│   ├── model-picker-silicon-based/     [Silicon-based] Model picker
│   └── composer-effects-silicon-based/ [Silicon-based] Seasonal & holiday atmosphere
└── scripts/              package contract, client smoke and delete-session tests
```

Each `packages/<name>/` directory is a complete DSH bundle with its own `package.json`, Host entry, Client entry, `cordis.patch.yml`, locale and icon.

## Development

```sh
npm test
```

## License

[MIT](./LICENSE)
