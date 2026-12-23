import { MODULE_ID, OPTION_KEY, SETTINGS, log, warn } from "./constants.js";
import { cleanValue, countOverrides, getDefaultPreset, getPreset, isEqual } from "./presets.js";
import { choiceContext, fieldKey, getFieldIndex, getPathLabels } from "./fields.js";

/** Embedded collections that are placed on the map, so changing the geometry would misalign them. */
const PLACED_COLLECTIONS = ["drawings", "lights", "notes", "regions", "sounds", "tiles", "tokens", "walls"];

/* -------------------------------------------- */
/*  Kind of creation                            */
/* -------------------------------------------- */

/**
 * Ids of the scenes that running adventure imports are about to create, by adventure (adventures keep their document
 * ids). Adventure scene data carries no import marker of its own, so `preImportAdventure` notes the ids here.
 * @type {Map<string, Set<string>>}
 */
const adventureSceneIds = new Map();

/**
 * `preImportAdventure` handler.
 * @param {Adventure} adventure
 * @param {object} options
 * @param {Record<string, object[]>} toCreate
 */
export function onPreImportAdventure(adventure, options, toCreate) {
  const ids = (toCreate?.Scene ?? []).map(data => data._id).filter(Boolean);
  adventureSceneIds.set(adventure.uuid, new Set(ids));
}

/**
 * `importAdventure` handler: the import is done, forget its ids. A canceled import leaves them behind, which is
 * harmless: only that adventure creates scenes with these ids.
 * @param {Adventure} adventure
 */
export function onImportAdventure(adventure) {
  adventureSceneIds.delete(adventure.uuid);
}

/**
 * How a scene is being created, judged from its creation data.
 * - `duplicate`: Duplicate in the sidebar (`clone(…, {addSource: true})` sets `_stats.duplicateSource`). A
 *   compendium entry that was duplicated inside its pack keeps a `Compendium.…` duplicate source; importing it is
 *   still an import.
 * - `import`: from a compendium (`fromCompendium` / drag and drop set `_stats.compendiumSource`) or an adventure.
 * - `new`: everything else (Create Scene, macros, other modules).
 * @param {object} data
 * @returns {"new"|"import"|"duplicate"}
 */
export function getCreationKind(data = {}) {
  const { duplicateSource, compendiumSource } = data._stats ?? {};
  if ( duplicateSource && !(compendiumSource && duplicateSource.startsWith("Compendium.")) ) return "duplicate";
  if ( compendiumSource ) return "import";
  if ( data._id && [...adventureSceneIds.values()].some(ids => ids.has(data._id)) ) return "import";
  return "new";
}

/* -------------------------------------------- */
/*  Changes                                     */
/* -------------------------------------------- */

/**
 * Which preset a new scene gets.
 * Order: `options.niksSceneDefaults` (preset id, also set by the Create Scene dialog) → default preset.
 * @param {{presetId?: string}} [options]
 * @returns {object}
 */
export function resolvePreset({ presetId } = {}) {
  if ( typeof presetId === "string" ) {
    const preset = getPreset(presetId);
    if ( preset ) return preset;
    warn(`Preset "${presetId}" not found, using the default preset.`);
  }
  return getDefaultPreset();
}

/**
 * @typedef PresetChanges
 * @property {Record<string, *>} scene  Flat property paths on the scene
 * @property {Record<string, *>} level  Flat property paths on the scene's initial level
 * @property {string[]} skipped         Paths whose value is invalid or not available in this world
 */

/**
 * The changes a preset makes to a scene created with the given data.
 * Fill only what's missing: a preset value is skipped when the creation data already contains that property. So
 * "Create Scene" (name only) gets the whole preset, while imports and duplicates (full data) stay unchanged.
 * Geometry fields are also skipped when the data comes with placed content (a macro or module that creates walls and
 * relies on core's grid size).
 * With `force` (imports, when the world setting allows it, and existing scenes) every preset value is applied, except
 * geometry fields.
 * @param {object} preset
 * @param {object} [data]          Creation data, or the source of an existing scene
 * @param {object} [options]
 * @param {boolean} [options.levelCreated=true]  Whether core creates the default level (no levels in `data`)
 * @param {boolean} [options.force=false]        Apply values even when the data contains them
 * @returns {PresetChanges}
 */
export function getChanges(preset, data = {}, { levelCreated = true, force = false } = {}) {
  const index = getFieldIndex();
  const result = { scene: {}, level: {}, skipped: [] };
  if ( !preset ) return result;
  const context = choiceContext(preset.scene);
  const keepGeometry = force || PLACED_COLLECTIONS.some(name => data[name]?.length);

  for ( const [path, raw] of Object.entries(preset.scene ?? {}) ) {
    const entry = index.get(fieldKey(path));
    if ( !entry || (keepGeometry && entry.def.geometry) ) continue;
    if ( !force && foundry.utils.hasProperty(data, path) ) continue;
    const { value, error } = cleanValue(entry, raw, context);
    if ( error ) result.skipped.push(path);
    else result.scene[path] = value;
  }
  matchPlaylistSound(result, data);

  // Level values go to the level core creates for a new scene; into a level that came with the data only with force
  if ( levelCreated || force ) {
    for ( const [path, raw] of Object.entries(preset.level ?? {}) ) {
      const entry = index.get(fieldKey(path, true));
      if ( !entry ) continue;
      if ( !force && hasLegacyLevelProperty(data, path) ) continue;
      const { value, error } = cleanValue(entry, raw, context);
      if ( error ) result.skipped.push(path);
      else result.level[path] = value;
    }
  }
  return result;
}

/**
 * A playlist sound only makes sense together with its playlist: drop the preset's sound when its playlist isn't
 * applied, and clear a scene's old sound when it gets another playlist.
 * @param {PresetChanges} changes
 * @param {object} data
 */
function matchPlaylistSound(changes, data) {
  const { scene, skipped } = changes;
  if ( !("playlist" in scene) ) {
    delete scene.playlistSound;
    // With a deleted playlist its sound is gone too: report only the playlist
    if ( skipped.includes("playlist") ) changes.skipped = skipped.filter(path => path !== "playlistSound");
  }
  else if ( !("playlistSound" in scene) && data.playlistSound && (data.playlist !== scene.playlist) ) {
    scene.playlistSound = null;
  }
}

/**
 * Whether pre-V14 creation data (no levels) sets a level property the old way, e.g. `backgroundColor` for the level's
 * `background.color`. Core moves these into the level it creates (`Scene#_preCreate`).
 * @param {object} data
 * @param {string} levelPath
 * @returns {boolean}
 */
function hasLegacyLevelProperty(data, levelPath) {
  return foundry.documents.Scene._LEVELS_PROPERTY_MAP
    .some(([scenePath, path]) => (path === levelPath) && foundry.utils.hasProperty(data, scenePath));
}

/**
 * Turn flat changes into update data. One bad value must never block the whole update: if Foundry rejects the changes
 * together, only the fields it accepts on their own are kept, the others move to `changes.skipped`.
 * @param {Scene} scene
 * @param {PresetChanges} changes
 * @returns {object}  Expanded update data, empty when there is nothing to change
 */
export function buildUpdate(scene, changes) {
  const levelId = scene.initialLevel?.id;
  const expand = (sceneValues, levelValues) => {
    const update = foundry.utils.expandObject(sceneValues);
    if ( levelId && !foundry.utils.isEmpty(levelValues) ) {
      update.levels = [{ _id: levelId, ...foundry.utils.expandObject(levelValues) }];
    }
    return update;
  };
  const update = expand(changes.scene, changes.level);
  if ( foundry.utils.isEmpty(update) || isAccepted(scene, update) ) return update;

  for ( const [part, values] of [["scene", changes.scene], ["level", changes.level]] ) {
    for ( const [path, value] of Object.entries(values) ) {
      const single = { [path]: value };
      if ( isAccepted(scene, part === "scene" ? expand(single, {}) : expand({}, single)) ) continue;
      delete values[path];
      changes.skipped.push(path);
    }
  }
  return expand(changes.scene, changes.level);
}

/**
 * @param {Scene} scene
 * @param {object} update
 * @returns {boolean}
 */
function isAccepted(scene, update) {
  try {
    scene.updateSource(update, { dryRun: true });
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------- */
/*  New scenes                                  */
/* -------------------------------------------- */

/**
 * `preCreateScene` handler. Runs after core's `Scene#_preCreate`, so the default level already exists.
 * @param {Scene} scene
 * @param {object} data
 * @param {object} options
 * @param {string} userId
 */
export function onPreCreateScene(scene, data, options, userId) {
  if ( userId !== game.user.id ) return;
  const option = options?.[OPTION_KEY];
  if ( option === false ) return;
  if ( (option === undefined) && !game.settings.get(MODULE_ID, SETTINGS.enabled) ) return;

  // Duplicates are never changed; imports only when the world setting allows it
  const kind = getCreationKind(data);
  if ( kind === "duplicate" ) return;
  const force = (kind === "import") && game.settings.get(MODULE_ID, SETTINGS.applyToImports);

  const preset = resolvePreset({ presetId: typeof option === "string" ? option : undefined });
  if ( !countOverrides(preset) ) return;

  const changes = getChanges(preset, data, { levelCreated: !data.levels?.length, force });
  changes.kind = kind;
  if ( Hooks.call(`${MODULE_ID}.preApply`, scene, changes, preset, data, options) === false ) return;

  const update = buildUpdate(scene, changes);
  if ( !foundry.utils.isEmpty(update) ) {
    try {
      scene.updateSource(update);
      log(`Applied preset "${preset.name}" to ${kind} scene "${scene.name}".`, changes);
    } catch (err) {
      // Scene creation must never fail because of a preset
      warn(`Preset "${preset.name}" could not be applied to scene "${scene.name}".`, err);
    }
  }
  reportSkipped(preset, changes.skipped);
}

/* -------------------------------------------- */
/*  Existing scenes                             */
/* -------------------------------------------- */

/**
 * The changes a preset makes to an existing scene: every value that differs from the scene's own, except geometry.
 * Core doesn't let the darkness level of a locked scene change, unless the update also states the lock
 * (`Scene#_preUpdate`). So a locked scene keeps its level, unless the preset sets the lock too.
 * @param {object} preset
 * @param {Scene} scene
 * @returns {PresetChanges}
 */
export function getSceneChanges(preset, scene) {
  const source = scene._source;
  const all = getChanges(preset, source, { force: true });
  const levelSource = scene.initialLevel?._source;
  const differs = (values, current) => Object.fromEntries(Object.entries(values)
    .filter(([path, value]) => !isEqual(value, foundry.utils.getProperty(current, path))));

  const changes = {
    scene: differs(all.scene, source),
    level: levelSource ? differs(all.level, levelSource) : {},
    skipped: all.skipped
  };
  if ( source.environment.darknessLock && !("environment.darknessLock" in all.scene) ) {
    delete changes.scene["environment.darknessLevel"];
  }
  return changes;
}

/**
 * Apply a preset to existing scenes, in one database operation.
 * @param {Scene[]} scenes
 * @param {{presetId?: string}} [options]  The preset, by default the default preset
 * @returns {Promise<Scene[]>}  The scenes that changed
 */
export async function applyToScenes(scenes, { presetId } = {}) {
  const preset = resolvePreset({ presetId });
  const updates = [];
  const skipped = new Set();
  for ( const scene of scenes ) {
    const changes = getSceneChanges(preset, scene);
    const update = buildUpdate(scene, changes);
    for ( const path of changes.skipped ) skipped.add(path);
    if ( foundry.utils.isEmpty(update) ) continue;
    if ( "environment.darknessLevel" in changes.scene ) {
      // State the lock, see getSceneChanges()
      update.environment.darknessLock ??= scene._source.environment.darknessLock;
    }
    updates.push({ _id: scene.id, ...update });
  }
  reportSkipped(preset, skipped);
  if ( !updates.length ) return [];
  log(`Applying preset "${preset.name}" to ${updates.length} existing scenes.`, updates);
  return foundry.documents.Scene.implementation.updateDocuments(updates);
}

/* -------------------------------------------- */
/*  Skipped values                              */
/* -------------------------------------------- */

/** Skipped paths not reported yet, by preset name. */
const pendingSkipped = new Map();

/** Created on first use, so that the module can be loaded without Foundry's globals in tests. */
let showSkipped = null;

/**
 * Tell the GM about values that weren't applied. Collected for a moment, so that an import of many scenes shows one
 * notification instead of one per scene.
 * @param {object} preset
 * @param {Iterable<string>} paths
 */
function reportSkipped(preset, paths) {
  const known = pendingSkipped.get(preset.name) ?? new Set();
  for ( const path of paths ) known.add(path);
  if ( !known.size ) return;
  pendingSkipped.set(preset.name, known);
  showSkipped ??= foundry.utils.debounce(() => {
    for ( const [name, skipped] of pendingSkipped ) {
      warn(`Preset "${name}": values skipped:`, [...skipped]);
      ui.notifications.warn("NSD.Notifications.Skipped", {
        localize: true, format: { name, fields: getPathLabels([...skipped]).join(", ") }
      });
    }
    pendingSkipped.clear();
  }, 250);
  showSkipped();
}
