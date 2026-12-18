<div align="center">

<img src="./assets/icon.svg" alt="Better DSH logo" width="128" />
<br /><br />

# Better DSH

**Interface enhancements for DeepSeek Harness**

**English** · [简体中文](./README.md)

![Version](https://img.shields.io/badge/version-1.2.0-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.4-5f3dc4?style=flat-square)

</div>

You can install, enable, or disable each plugin independently in [DeepSeek Harness](https://www.deepseek.com) (DSH).

## Plugins

### 📊 [Silicon-based] Mermaid

`mermaid-silicon-based`

Render Markdown fences marked `mermaid` offline in new and historical assistant replies. The original code stays visible during streaming. Once the reply finishes, the diagram appears in place. Invalid diagrams retain the source with expandable error details. User messages stay unchanged.

Tall diagrams scroll with the conversation. Hold `⌘` (`Ctrl` on Windows and Linux) and scroll over a diagram to zoom around the pointer. Drag to pan and click Reset to restore the original view. Wide diagrams also offer `1:1` and Fit to width in the toolbar. When the diagram has focus, use `+`, `-` and `0` to zoom in, zoom out and reset. Pan horizontally with `←` and `→` or vertically with `Shift + ↑` and `Shift + ↓`.

Click a diagram to open the preview, then scroll to zoom or drag to pan. Press `W` to fit the width, `0` to fit the window, `1` for actual size and `Esc` to close. Switch to source, copy the code or download SVG and PNG files from the toolbar. The optional Better DSH settings plugin adds controls for the default view, theme, width, toolbar and preview under General.

### 🎛️ [Silicon-based] Model picker

`model-picker-silicon-based`

Find and switch between models across providers. Matching icons appear before model names by default. Turn them off under Better DSH settings → Model picker.

### ❄️ [Silicon-based] Atmosphere

`composer-effects-silicon-based`

Adds ambient animations around the composer.

### ⚙️ [Silicon-based] Better DSH settings

`config-silicon-based`

Brings settings for supported plugins together in one place.

### 🗑️ [Silicon-based] Delete session

`delete-session-silicon-based`

Permanently deletes local session logs. **This cannot be undone.**

## Preview

| Mermaid · Inline diagram |
| :---: |
| <img src="./assets/mermaid.png" alt="A light-theme Mermaid sequence diagram showing how the chat and local renderer interact, with source, copy, export and preview controls" width="800" /> |

| Model picker | Delete session |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="Model picker" width="400" /> | <img src="./assets/delete-session.png" alt="Delete session" width="180" /> |

| Ambient effects · Snow & frost |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="Pale blue snow falls above the new session composer, with a snowdrift along the top and frost in the upper right and both lower corners" width="900" /> |

## Compatibility

- All plugins were verified to load in DSH Desktop `0.3.0-rc.4`.
- Mermaid requires DeepSeek Harness `^0.3.0-rc.4`. Better DSH settings requires `^0.3.0-rc.3`. The other plugins support `^0.3.0-rc.2`.
- For DSH's Web interface, including the Web interface inside the desktop app.

## Installation

Install individual packages from their subdirectories. Run `npm ci` in the repository root before installing Better DSH settings from a local checkout.

1. Open **Plugins → Add plugin** and choose the package directories you want, or call `plugin_manager`'s `install_bundle` with the absolute path of the directory as `target`:
   - `packages/delete-session-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/composer-effects-silicon-based`
   - `packages/config-silicon-based`
   - `packages/mermaid-silicon-based`
2. Enable them separately on the Plugins page. Each package has its own switch.
3. Refresh the interface to see each package's name and description.

> **Upgrading from 0.x?** Disable or remove the old `dsh-enhance-silicon-based` package before installing individual plugins from their subdirectories. Do not enable the old and new versions together.

When installing directly from Git, point each package at its own subdirectory in this repository and pin a full commit. Installing the repository root gives you no plugin.

## Data and boundaries

- All plugins work locally and add no third-party service, account or telemetry. The model picker uses DSH's existing model directory and `/model` state.
- Deletion supports local JSONL storage with an absolute root path, including Zstd compression. It removes individual logs and attempts to clean up the lock file and empty directory. Unknown files, symbolic links, another instance’s write lock, or an inconclusive activity check stop deletion.
- DSH has no official deletion API. Other windows, in-memory sessions and search indexes may temporarily retain old content. If the outcome is unknown, refresh the list to check it first.
- The model picker's provider-rail width and icon preference, atmosphere selection and Mermaid display preferences are stored in browser `localStorage`.
- Mermaid 13 generates static SVGs in a local Web Worker with interactive links and external images disabled. Each diagram is limited to 50,000 UTF-16 code units, 500 nodes and 600 edges. Exceeding a limit or a 10-second timeout restores the source. The plugin controls the diagram theme.
- The model picker replaces DSH’s built-in model menu. Disable it to access Agent Team settings or menu items added by other plugins.

## Project structure

```text
dsh-enhance-silicon-based/
├── package.json          private workspace manifest, not a DSH bundle
├── assets/               project logo and UI previews
├── packages/
│   ├── delete-session-silicon-based/   [Silicon-based] Delete session
│   ├── model-picker-silicon-based/     [Silicon-based] Model picker
│   ├── config-silicon-based/           [Silicon-based] Better DSH settings
│   ├── mermaid-silicon-based/          [Silicon-based] Mermaid
│   └── composer-effects-silicon-based/ [Silicon-based] Atmosphere
└── scripts/              client build and plugin tests
```

Each `packages/<name>/` directory is a complete DSH bundle with its own `package.json`, Host entry, Client entry, `cordis.patch.yml`, locale and icon.

## Development

Building Mermaid requires Node.js 20 or newer. The prebuilt client includes the rendering engine and needs no separate Mermaid installation.

```sh
npm ci
npm run build
npm test
```

Run `npm run dev` to rebuild clients as you edit each plugin’s `src/` directory. Commit the generated `client.js` with your changes.

### Register plugin settings

Better DSH settings renders the entire page. In `apply(ctx)`, register your preference store and setters through the optional service. See the [integration guide](docs/settings.md) for examples.

```js
ctx.inject(['siliconSettings'], child => {
  child.effect(() => child.siliconSettings.registerGeneralSection({
    id: 'example-plugin', order: 10, title: () => t('title'),
    store: { subscribe, getSnapshot },
    rows: [{ field: 'enabled', label: () => t('enabled'), onChange: setEnabled }],
  }))
})
```

Use `registerTab` for a dedicated tab and `form` with `switches` for host settings. `child.effect` removes registrations on unload. The settings plugin now rejects custom `Content` components. Update the settings plugin and its contributors together.

## License

[MIT](./LICENSE)
