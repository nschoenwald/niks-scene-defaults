import { DATA_VERSION, DEFAULT_PRESET_ID, MODULE_ID, SETTINGS } from "./constants.js";
import {
  applyToScenes, getChanges, getCreationKind, getSceneChanges, onImportAdventure, onPreCreateScene, onPreImportAdventure,
  resolvePreset
} from "./apply.js";
import { getDefaultPreset, getPreset, getPresets, presetFromScene, savePreset } from "./presets.js";
import { exportData, importData } from "./backup.js";
import { addSceneContextOptions, extendCreateDialog } from "./scene-ui.js";
import SceneDefaultsConfig from "./apps/scene-defaults-config.js";

Hooks.once("init", () => {
  registerSettings();
  Hooks.on("preCreateScene", onPreCreateScene);
  Hooks.on("preImportAdventure", onPreImportAdventure);
  Hooks.on("importAdventure", onImportAdventure);
  Hooks.on("getSceneContextOptions", addSceneContextOptions);

  const api = {
    getPresets,
    getPreset,
    getDefaultPreset,
    resolvePreset,
    /**
     * The flat changes a preset would make to a scene created with `data`.
     * @param {object} [data]
     * @param {string} [presetId]
     */
    getChanges: (data = {}, presetId) => {
      const kind = getCreationKind(data);
      if ( kind === "duplicate" ) return { scene: {}, level: {}, skipped: [], kind };
      const force = (kind === "import") && game.settings.get(MODULE_ID, SETTINGS.applyToImports);
      return { ...getChanges(resolvePreset({ presetId }), data, { levelCreated: !data.levels?.length, force }), kind };
    },
    /**
     * The flat changes a preset would make to an existing scene.
     * @param {Scene} scene
     * @param {string} [presetId]
     */
    getSceneChanges: (scene, presetId) => getSceneChanges(resolvePreset({ presetId }), scene),
    applyToScenes,
    getCreationKind,
    savePresetFromScene: (scene, options) => savePreset(presetFromScene(scene, options)),
    exportData,
    importData,
    openConfig: () => SceneDefaultsConfig.open()
  };
  game.modules.get(MODULE_ID).api = api;
  globalThis.NiksSceneDefaults = api;
});

Hooks.once("setup", extendCreateDialog);

function registerSettings() {
  game.settings.register(MODULE_ID, SETTINGS.enabled, {
    name: "NSD.Settings.Enabled.Name",
    hint: "NSD.Settings.Enabled.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, SETTINGS.applyToImports, {
    name: "NSD.Settings.ApplyToImports.Name",
    hint: "NSD.Settings.ApplyToImports.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, SETTINGS.presets, {
    scope: "world",
    config: false,
    type: Object,
    default: { version: DATA_VERSION, defaultPreset: DEFAULT_PRESET_ID, presets: [] },
    onChange: () => SceneDefaultsConfig.onStoredDataChanged()
  });

  game.settings.registerMenu(MODULE_ID, SETTINGS.menu, {
    name: "NSD.Settings.Menu.Name",
    label: "NSD.Settings.Menu.Label",
    hint: "NSD.Settings.Menu.Hint",
    icon: "fa-solid fa-map",
    type: SceneDefaultsConfig,
    restricted: true
  });
}
