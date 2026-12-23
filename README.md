# Nik's Scene Defaults

[![Foundry VTT](https://img.shields.io/badge/Foundry%20VTT-V14-orange.svg)](https://foundryvtt.com)
[![Systems](https://img.shields.io/badge/Systems-Any-blue.svg)](https://foundryvtt.com/packages/systems)
[![Latest Release](https://img.shields.io/github/v/release/nschoenwald/niks-scene-defaults?color=purple)](https://github.com/nschoenwald/niks-scene-defaults/releases/latest)
[![Latest Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-scene-defaults/latest/module.zip?label=latest%20downloads)](https://github.com/nschoenwald/niks-scene-defaults/releases/latest)
[![Total Downloads](https://img.shields.io/github/downloads/nschoenwald/niks-scene-defaults/module.zip?label=total%20downloads)](https://github.com/nschoenwald/niks-scene-defaults/releases)

Choose the settings new scenes start with, once, instead of changing them on every scene. Works with **any game system** in **Foundry VTT v14** (14.371 or newer).

---

## ✨ Features

- **Where to find it**: **Game Settings → Configure Settings → Nik's Scene Defaults → Configure Scene Defaults** (GM only).
- **Presets**: Keep several sets of defaults, for example "Dungeon" and "Overland". The bar at the top of the window adds, duplicates, renames and deletes presets and picks the default one (star). Nothing is stored until you save.
- **Choose when creating a scene**: With two or more presets, the **Create Scene** dialog has a **Preset** dropdown. The default preset is selected; you can also choose **Foundry's defaults**.
- **Pick what to change**: Each setting has a checkbox. Checked settings are used for new scenes; unchecked ones keep Foundry's value, shown greyed out. So your defaults can be as small as "white grid lines".
- **Settings you can preset**, laid out like Scene Configuration:
  - **Basics**: show in navigation, player access, background colour, scene width and height, padding, weather effect.
  - **Grid**: type, size, distance, units, style, thickness, colour and opacity.
  - **Visibility**: token vision, fog exploration mode, explored and unexplored colours, global illumination and its threshold.
  - **Environment**: base and darkness ambience, darkness level and lock, blend ambience.
  - **Misc**: scene playlist and playlist sound, transition animation, duration and "active only".
- **Copy from a scene**: Right-click a scene in the Scenes sidebar or the scene navigation and choose **Save as Scene Defaults**. Every setting of that scene that differs from Foundry's defaults is saved, either to an existing preset or to a new one. The width and height of a scene with a map image are left out.
- **Apply to existing scenes**: Right-click a scene and choose **Apply Scene Defaults**, or click the paint roller in the settings window. Check the scenes you want, click a scene to see what would change, and apply. Scene size, padding, grid type and grid size are never changed. A locked darkness level is kept, unless the preset sets the lock too. This can't be undone.
- **Export / Import**: The **Export** and **Import** buttons in the settings window save all presets (and the two module settings) to a JSON file and load them into another world. Importing replaces the current presets. The file has the same layout as the settings exports of Nik's Foundry Tweaks and Nik's DnD5e Tweaks.
- **Imports stay untouched**: Only settings that a new scene doesn't bring along are filled in. Scenes created with **Create Scene** get all your defaults. Scenes from compendiums and adventures keep their own settings.
- **Also apply to imported scenes** (world setting, off by default): Scenes imported from compendiums (sidebar import or drag and drop) and adventures get your defaults too, replacing their own values. Scene size, padding, grid type and grid size are never changed on imports, so walls, tokens and tiles stay aligned with the map. The background colour goes on the scene's starting level.
- **Duplicates are never changed**: A duplicated scene always stays an exact copy, whatever the settings.
- **Switch off** with the setting **Apply to new scenes**.

---

## ⚙️ For GMs

- **Scene size and map images**: Foundry fits a new scene to the size of its map image only while the scene still has Foundry's own size (4000 × 3000). If a preset sets another width or height, new maps are stretched to that size. Leave both unchecked unless you want a fixed size.
- A scene playlist belongs to its world. When you import presets into another world, playlists that don't exist there are left out.
- Values that are no longer available (a deleted playlist, or a grid style, transition or weather effect of a disabled module) are skipped, and you get a warning. The settings window marks them as not available.
- Importing an adventure again updates scenes that already exist. Your defaults aren't applied to those, even with **Also apply to imported scenes**. Use **Apply Scene Defaults** afterwards.
- Grid type, distance and units that aren't checked come from your game system (for example 5 ft squares in D&D 5e).

---

## 🧑‍💻 For Module Developers

- **Skip the defaults** for a scene you create: `Scene.create(data, { niksSceneDefaults: false })`.
- **Pick a preset**: `Scene.create(data, { niksSceneDefaults: "<preset id>" })`. This also works while **Apply to new scenes** is off.
- Scenes are told apart by their data: `_stats.duplicateSource` marks a duplicate, `_stats.compendiumSource` a compendium import, and scenes created by an adventure import are noted from the `preImportAdventure` hook. A scene you create from full data without these markers (e.g. a `clone()` without `addSource`) counts as new: only the settings it doesn't bring along are filled in.
- If the data contains walls, tokens, tiles or other placed content, scene size, padding, grid type and grid size are not filled in, so they stay aligned.
- **API**: on `game.modules.get("niks-scene-defaults").api` and `globalThis.NiksSceneDefaults` after `init`:
  - `getPresets()`, `getPreset(id)`, `getDefaultPreset()`: stored presets (`{ id, name, scene, level }`, flat property paths).
  - `getChanges(data = {}, presetId)`: the changes a preset (by default the default one) would make to a scene created with `data`, plus `kind`.
  - `getSceneChanges(scene, presetId)`: the changes a preset would make to an existing scene.
  - `applyToScenes(scenes, { presetId })`: apply a preset to existing scenes without asking. Returns the changed scenes.
  - `getCreationKind(data)`: `"new"`, `"import"` or `"duplicate"`.
  - `savePresetFromScene(scene, { id, name })`: save the settings of a scene to the preset `id` (by default the default preset). An unknown `id` adds a preset.
  - `exportData()`: the export payload (`{ format: 2, title, exportedAt, exportedBy, modules: { "niks-scene-defaults": { version, settings: { enabled, applyToImports, presets } } } }`), as written by **Export**.
  - `importData(payload)`: store such a payload without asking, replacing the current presets. Values are checked like in the settings window; unsupported or invalid ones are dropped. Returns `{ count, skipped }`; throws if the payload isn't an export.
  - `openConfig()`: open the settings window.
- **Hook** `niks-scene-defaults.preApply(scene, changes, preset, data, options)`: runs before the defaults are applied. Edit `changes.scene` / `changes.level`, or return `false` to skip. `changes.kind` tells how the scene is being created. Not called for duplicates.

---

## 🌐 Languages

🇬🇧 English · 🇩🇪 Deutsch · 🇫🇷 Français (thanks Kameleau; texts added in 14.3.0 are still in English)

---

## 📦 Installation

Paste this manifest URL in **Add-on Modules → Install Module**:
```
https://github.com/nschoenwald/niks-scene-defaults/releases/latest/download/module.json
```

Requires **Foundry VTT 14.371** or newer. Works with any game system.

---

## Modules by Nik

All modules by Nik, with what they do: **[nschoenwald.github.io](https://nschoenwald.github.io/)**
