<div align="center">

<img src="./assets/icon.svg" alt="Better DSH logo" width="128" />
<br /><br />

# Better DSH

**Three independently installable interface upgrades for DeepSeek Harness.**

**English** · [简体中文](./README.md)

![Version](https://img.shields.io/badge/version-1.1.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.3-5f3dc4?style=flat-square)

</div>

Better DSH is a collection of interface enhancements for [DeepSeek Harness](https://www.deepseek.com) (DSH). The repository contains three independent bundles, each with its own Host, Client, switches, icon and description. Install only what you need.

## The three plugins

### 🎛️ [Silicon-based] Model picker

`model-picker-silicon-based`

Click the model name in the composer to open the two-pane picker. Search is scoped to the selected provider. Switching providers keeps your query. Reopening the panel clears the query and shows all providers. In the search field, use `↑` and `↓` to move through results, `Enter` to select, and `Esc` to close. Selection stays in sync with `/model`, and the picker remembers the provider column width.

When the current model supports thinking effort, a slider appears at the bottom with glowing particles at the highest level. Filtering out the current model hides its slider. Disable the picker to access Agent Team settings or other plugins’ entries and labels in the built-in menu.

### ❄️ [Silicon-based] Seasonal & holiday atmosphere

`composer-effects-silicon-based`

Add an optional layer around the composer: snowfall (with a snowdrift crest and corner frost), starlight, bubbles, or rain. Switch it or turn it off in **Settings → General → Preferences → Seasonal & holiday atmosphere**. Your choice is remembered and shared across windows. It pauses when reduced motion is preferred, and never blocks the pointer or keyboard.

### 🗑️ [Silicon-based] Delete session

`delete-session-silicon-based`

Choose **Delete session** in the session `…` menu, check the title, then select **Delete permanently**. **This removes local session logs with no backup and no way to undo it.** For the current session, the plugin first switches to the most recent regular conversation in the same workspace or opens a blank session if needed. Deletion stops if the switch fails, work is running, or input is queued. Disabling the plugin removes both the menu entry and the Host route.

## Preview

| Model picker | Delete session |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="Model picker" width="400" /> | <img src="./assets/delete-session.png" alt="Delete session" width="180" /> |

| Seasonal & holiday atmosphere |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="Pale blue snow falls above the new session composer, with a snowdrift along the top and frost in the upper right and both lower corners" width="900" /> |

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
- Deletion supports local JSONL storage with an absolute root path, including Zstd compression. It removes individual logs and attempts to clean up the lock file and empty directory. Unknown files, symbolic links, another instance’s write lock, or an inconclusive activity check stop deletion.
- DSH has no official deletion API. Other windows, in-memory sessions and search indexes may temporarily retain old content. If the outcome is unknown, refresh the list to check it first.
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
└── scripts/              client build and plugin tests
```

Each `packages/<name>/` directory is a complete DSH bundle with its own `package.json`, Host entry, Client entry, `cordis.patch.yml`, locale and icon.

## Development

```sh
npm ci
npm run build
npm test
```

Run `npm run dev` to rebuild clients as you edit each plugin’s `src/` directory. Commit the generated `client.js` with your changes.

## License

[MIT](./LICENSE)
