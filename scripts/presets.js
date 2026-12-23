import { DATA_VERSION, DEFAULT_PRESET_ID, MODULE_ID, SETTINGS, warn } from "./constants.js";
import { choiceContext, fieldKey, getCoreValue, getFieldIndex } from "./fields.js";

/**
 * Stored data (world setting `presets`):
 * {
 *   version: 1,
 *   defaultPreset: "default",
 *   presets: [{ id, name, scene: { "grid.color": "#ffffff", … }, level: { "background.color": "#000000" } }]
 * }
 * `scene` and `level` hold only overridden fields, keyed by flat property path.
 */

/** @returns {object} */
export function emptyData() {
  return {
    version: DATA_VERSION,
    defaultPreset: DEFAULT_PRESET_ID,
    presets: [emptyPreset(DEFAULT_PRESET_ID, game.i18n.localize("NSD.Preset.DefaultName"))]
  };
}

/**
 * @param {string} id
 * @param {string} name
 * @returns {object}
 */
export function emptyPreset(id, name) {
  return { id, name, scene: {}, level: {} };
}

/** @returns {object} A copy of the stored data, filled up to the current shape. */
export function getData() {
  const stored = foundry.utils.deepClone(game.settings.get(MODULE_ID, SETTINGS.presets) ?? {});
  const data = Object.assign(emptyData(), stored);
  if ( !Array.isArray(data.presets) || !data.presets.length ) data.presets = emptyData().presets;
  for ( const preset of data.presets ) {
    preset.scene ??= {};
    preset.level ??= {};
    // Until 14.2.1 an emptied width or height was stored as null, which left new scenes without a size
    for ( const path of ["width", "height"] ) if ( preset.scene[path] === null ) delete preset.scene[path];
  }
  if ( !data.presets.some(p => p.id === data.defaultPreset) ) data.defaultPreset = data.presets[0].id;
  return data;
}

/**
 * @param {object} data
 * @returns {Promise}
 */
export async function setData(data) {
  data.version = DATA_VERSION;
  return game.settings.set(MODULE_ID, SETTINGS.presets, data);
}

/** @returns {object[]} */
export function getPresets() {
  return getData().presets;
}

/**
 * @param {string} id
 * @returns {object|null}
 */
export function getPreset(id) {
  return getPresets().find(p => p.id === id) ?? null;
}

/** @returns {object} */
export function getDefaultPreset() {
  const data = getData();
  return data.presets.find(p => p.id === data.defaultPreset);
}

/**
 * Replace one preset (matched by id) and save.
 * @param {object} preset
 * @returns {Promise}
 */
export async function savePreset(preset) {
  const data = getData();
  const index = data.presets.findIndex(p => p.id === preset.id);
  if ( index === -1 ) data.presets.push(preset);
  else data.presets[index] = preset;
  return setData(data);
}

/**
 * Number of fields a preset overrides.
 * @param {object} preset
 * @returns {number}
 */
export function countOverrides(preset) {
  return Object.keys(preset?.scene ?? {}).length + Object.keys(preset?.level ?? {}).length;
}

/**
 * Clean and validate a value for a supported field.
 * @param {{field: DataField, def: object}} entry
 * @param {*} raw
 * @param {object} [context]  See `choiceContext()`
 * @returns {{value?: *, error?: string}}
 */
export function cleanValue(entry, raw, context = {}) {
  const { field, def } = entry;
  try {
    let value = raw;
    if ( (value === "") && field.nullable ) value = null;
    if ( def.required && ((value === null) || (value === undefined)) ) return { error: "must have a value" };
    value = field.clean(value);
    const failure = field.validate(value);
    if ( failure ) return { error: failure.message ?? String(failure) };
    if ( !isAvailable(entry, value, context) ) return { error: `"${value}" is not available in this world` };
    return { value };
  } catch (err) {
    return { error: err.message };
  }
}

/**
 * Whether a value is one of the field's choices (always true for fields without choices). Grid styles, transitions
 * and weather effects can come from other modules, playlists belong to one world.
 * @param {{def: object}} entry
 * @param {*} value
 * @param {object} [context]
 * @returns {boolean}
 */
export function isAvailable({ def }, value, context = {}) {
  if ( !def.choices || (value === null) || (value === undefined) || (value === "") ) return true;
  return Object.hasOwn(def.choices(context), String(value));
}

/**
 * Whether a scene already shows a map, so that its size belongs to that map.
 * @param {Scene} scene
 * @returns {boolean}
 */
export function hasMapImage(scene) {
  return (scene._source.levels ?? []).some(level => level.background?.src || level.foreground?.src);
}

/**
 * Build a preset from an existing scene: every supported field whose value differs from what core gives a new scene.
 * The size of a scene with a map image is left out. It fits that one map, and any size other than core's stops core
 * from sizing new scenes to their own map (`SceneConfig#_processSubmitData`, `hasDefaultDims`).
 * @param {Scene} scene
 * @param {{id?: string, name?: string}} [options]  The preset to replace (by default the default preset)
 * @returns {object}
 */
export function presetFromScene(scene, { id, name } = {}) {
  id ??= getDefaultPreset().id;
  const preset = emptyPreset(id, name ?? getPreset(id)?.name ?? game.i18n.localize("NSD.Preset.DefaultName"));
  const levelSource = scene.initialLevel?._source ?? {};
  const skipSize = hasMapImage(scene);
  const context = choiceContext(scene._source);
  for ( const entry of getFieldIndex().values() ) {
    if ( skipSize && !entry.level && ["width", "height"].includes(entry.path) ) continue;
    const source = entry.level ? levelSource : scene._source;
    if ( !foundry.utils.hasProperty(source, entry.path) ) continue;
    const value = foundry.utils.getProperty(source, entry.path);
    if ( isEqual(value, getCoreValue(entry)) ) continue;
    const { value: clean, error } = cleanValue(entry, value, context);
    if ( error ) {
      warn(`Field "${entry.path}" of scene "${scene.name}" not saved: ${error}`);
      continue;
    }
    preset[entry.level ? "level" : "scene"][entry.path] = clean;
  }
  return preset;
}

/**
 * Drop fields that are no longer supported (e.g. after a core update) from a preset, with a console warning.
 * @param {object} preset
 * @returns {object}
 */
export function pruneUnknown(preset) {
  const index = getFieldIndex();
  for ( const part of ["scene", "level"] ) {
    for ( const path of Object.keys(preset[part] ?? {}) ) {
      if ( index.has(fieldKey(path, part === "level")) ) continue;
      warn(`Preset "${preset.name}": unknown field "${path}" ignored.`);
      delete preset[part][path];
    }
  }
  return preset;
}

/**
 * Whether two sets of stored data are the same.
 * @param {object} a
 * @param {object} b
 * @returns {boolean}
 */
export function isSameData(a, b) {
  if ( (a.defaultPreset !== b.defaultPreset) || (a.presets.length !== b.presets.length) ) return false;
  return a.presets.every((p, i) => {
    const q = b.presets[i];
    return (p.id === q.id) && (p.name === q.name)
      && foundry.utils.equals(p.scene, q.scene) && foundry.utils.equals(p.level, q.level);
  });
}

/**
 * @param {*} a
 * @param {*} b
 * @returns {boolean}
 */
export function isEqual(a, b) {
  if ( (a === undefined || a === null) && (b === undefined || b === null) ) return true;
  if ( (typeof a === "object") || (typeof b === "object") ) return foundry.utils.equals(a ?? {}, b ?? {});
  return String(a) === String(b);
}
