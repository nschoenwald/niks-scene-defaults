# Changelog

All notable changes to Nik's Scene Defaults are documented in this file.

## [14.3.0] - 2026-12-23
### Added
- **Several presets**: Keep different sets of defaults, for example for dungeons and overland maps. Add, duplicate, rename and delete them in the settings window, and choose which one is the default.
- **Preset choice in Create Scene**: With two or more presets, the Create Scene dialog lets you pick one, or Foundry's defaults.
- **Apply to existing scenes**: Right-click a scene and choose **Apply Scene Defaults** to give existing scenes the settings of a preset. You see what changes on each scene first. Scene size, padding, grid type and grid size are never changed.
- **Weather and playlist sound** can now be part of your defaults.

### Changed
- **Save as Scene Defaults** now asks which preset to replace, or saves to a new one.
- The settings window stays open and marks the setting when a value is invalid, instead of dropping it.
- If the defaults change while you are editing them, for example by another GM, your unsaved edits are kept and you get a notice.
- Importing many scenes shows one warning about skipped values instead of one per scene, with readable setting names.
- Requires Foundry 14.371 or newer.

### Fixed
- **Stretched maps**: **Save as Scene Defaults** no longer saves the width and height of a scene with a map image. A saved size stopped Foundry from fitting new scenes to their map. If your new maps look stretched, uncheck width and height in your defaults.
- **Save as Scene Defaults** now also works in the scene navigation at the top. It no longer appears in compendiums, where it did nothing.
- The warning about a deleted playlist now also appears when the playlist is your only default.
- Scenes that a macro or another module creates with walls or tokens keep their scene size and grid size, so everything stays aligned.
- An emptied width or height no longer creates scenes without a size.
- Grid styles, transitions and weather effects of a disabled module are skipped with a warning.

## [14.2.1] - 2026-11-30
### Changed
- **Foundry 14.371**: Verified with Foundry 14.371. Nothing else changes.

## [14.2.0] - 2026-11-22
### Added
- **French translation**: The module is now available in French, reviewed by Kameleau. Thank you!

## [14.1.0] - 2026-11-07
### Added
- **Export / Import**: Save your scene defaults to a JSON file and load them into another world, with the new **Export** and **Import** buttons in the settings window. The file works like the settings exports of Nik's Foundry Tweaks and Nik's DnD5e Tweaks.

## [14.0.1] - 2026-11-07
### Fixed
- **Settings window**: The checkboxes of the settings you chose are checked again when you reopen the window. Before, they always showed unchecked, and saving again without re-checking them removed your defaults.

## [14.0.0] - 2026-11-06
### Added
- **Scene defaults**: Choose the settings new scenes start with, in a window laid out like Scene Configuration: grid, vision and fog, global illumination, ambience, background colour, size, navigation, player access, playlist and transition. Only the settings you check are changed.
- **Save as Scene Defaults**: Right-click a scene in the Scenes sidebar to use its settings as your defaults.
- **Imported scenes**: Scenes from compendiums and adventures keep their own settings. Turn on **Also apply to imported scenes** to give them your defaults too. Scene size, padding, grid type and grid size are kept, so walls and tokens stay aligned with the map.
- **Duplicated scenes** are never changed.
