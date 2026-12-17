<div align="center">

<img src="./assets/icon.svg" alt="Better DSH logo" width="128" />
<br /><br />

# Better DSH

**Interface enhancements for DeepSeek Harness**

**English** · [简体中文](./README.md)

![Version](https://img.shields.io/badge/version-1.1.1-4c6ef5?style=flat-square)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.4-5f3dc4?style=flat-square)

</div>

You can install, enable, or disable each plugin independently in [DeepSeek Harness](https://www.deepseek.com) (DSH).

## Plugins

### 🎛️ [Silicon-based] Model picker

`model-picker-silicon-based`

Find and switch between models across providers.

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

| Model picker | Delete session |
| :---: | :---: |
| <img src="./assets/model-picker.png" alt="Model picker" width="400" /> | <img src="./assets/delete-session.png" alt="Delete session" width="180" /> |

| Ambient effects · Snow & frost |
| :---: |
| <img src="./assets/seasonal-atmosphere.png" alt="Pale blue snow falls above the new session composer, with a snowdrift along the top and frost in the upper right and both lower corners" width="900" /> |

## Compatibility

- All plugins were verified to load in DSH Desktop `0.3.0-rc.4`.
- Better DSH settings requires DeepSeek Harness `^0.3.0-rc.3`. The other plugins support `^0.3.0-rc.2`.
- For DSH's Web interface, including the Web interface inside the desktop app.

## Installation

Install individual packages from their subdirectories. Run `npm ci` in the repository root before installing Better DSH settings from a local checkout.

1. Open **Plugins → Add plugin** and choose the package directories you want, or call `plugin_manager`'s `install_bundle` with the absolute path of the directory as `target`:
   - `packages/delete-session-silicon-based`
   - `packages/model-picker-silicon-based`
   - `packages/composer-effects-silicon-based`
   - `packages/config-silicon-based`
2. Enable them separately on the Plugins page. Each package has its own switch.
3. Refresh the interface to see each package's name and description.

> **Upgrading from 0.x?** Disable or remove the old `dsh-enhance-silicon-based` package before installing individual plugins from their subdirectories. Do not enable the old and new versions together.

When installing directly from Git, point each package at its own subdirectory in this repository and pin a full commit. Installing the repository root gives you no plugin.

## Data and boundaries

- All plugins work locally and add no third-party service, account or telemetry. The model picker uses DSH's existing model directory and `/model` state.
- Deletion supports local JSONL storage with an absolute root path, including Zstd compression. It removes individual logs and attempts to clean up the lock file and empty directory. Unknown files, symbolic links, another instance’s write lock, or an inconclusive activity check stop deletion.
- DSH has no official deletion API. Other windows, in-memory sessions and search indexes may temporarily retain old content. If the outcome is unknown, refresh the list to check it first.
- The model picker's provider-rail width and the atmosphere selection are stored in browser `localStorage`.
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
│   └── composer-effects-silicon-based/ [Silicon-based] Atmosphere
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

### Register plugin settings

Use the optional service in your client plugin’s `apply(ctx)`. `Preferences` is your own React settings component.

```js
ctx.inject(['siliconSettings'], child => {
  child.effect(() => child.siliconSettings.registerGeneralSection({
    id: 'example-plugin', order: 10, title: () => 'Example plugin', Content: Preferences,
  }))
})
```

Use `registerTab` for a dedicated tab. Existing calls to `register` still work. Tabs and General sections each sort by ascending `order` and require unique IDs within their own list. `child.effect` removes registrations on unload. Both placements accept `Content` or a `form` with `switches`.

## License

[MIT](./LICENSE)
