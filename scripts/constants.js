export const MODULE_ID = "niks-scene-defaults";

/** Setting keys. */
export const SETTINGS = {
  enabled: "enabled",
  applyToImports: "applyToImports",
  presets: "presets",
  menu: "configMenu"
};

/** Version of the stored preset data, for later migrations. */
export const DATA_VERSION = 1;

/** Id of the preset every world starts with. Presets added later get random ids. */
export const DEFAULT_PRESET_ID = "default";

/** Key in the creation options: `false` skips the module, a string picks a preset by id. */
export const OPTION_KEY = "niksSceneDefaults";

export const log = (...args) => console.log(`${MODULE_ID} |`, ...args);
export const warn = (...args) => console.warn(`${MODULE_ID} |`, ...args);
