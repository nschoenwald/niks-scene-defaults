/**
 * Test environment: the module's own code against Foundry's real Scene and Level schema, without a server.
 * Foundry's source is expected next to this repository. Another place can be given in FOUNDRY_PATH.
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function findFoundry() {
  if ( process.env.FOUNDRY_PATH ) return process.env.FOUNDRY_PATH;
  const parent = dirname(root);
  const newest = readdirSync(parent)
    .filter(name => name.startsWith("FoundryVTT-Node-14.") && existsSync(join(parent, name, "common/server.mjs")))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1);
  if ( !newest ) throw new Error("Foundry's source was not found, set FOUNDRY_PATH.");
  return join(parent, newest);
}

const foundryPath = findFoundry();
const common = path => import(pathToFileURL(join(foundryPath, "common", path)).href);

globalThis.window = globalThis;
globalThis.logger = console;
await common("server.mjs"); // Patches primitives such as Number#toNearest
const CONST = await common("constants.mjs");
const utils = await common("utils/_module.mjs");
const documents = await common("documents/_module.mjs");

/** World settings of the module. */
export const settings = {};

/** Notifications shown, as `[key, format]`. */
export const notifications = [];

const playlists = new Map();
playlists.contents = [];

/** Update data sent to the server by `Scene.updateDocuments`. */
export const sentUpdates = [];

class Scene extends documents.BaseScene {
  static async updateDocuments(updates) {
    sentUpdates.push(...updates);
    return updates;
  }
}

globalThis.CONST = CONST;
globalThis.foundry = {
  CONST,
  utils: { ...utils, debounce: fn => fn },
  abstract: await common("abstract/_module.mjs"),
  data: await common("data/_module.mjs"),
  documents: { ...documents, Scene, Level: documents.BaseLevel }
};
globalThis.CONFIG = {
  Canvas: { gridStyles: { solidLines: { label: "Solid" }, dots: { label: "Dots" } }, sceneTransitions: { fade: {} } },
  weatherEffects: { rain: { label: "Rain" } }
};
globalThis.game = {
  version: "14.371",
  release: { version: "14.371" },
  system: { id: "test", version: "1.0.0", grid: { type: 1, distance: 5, units: "ft" } },
  user: { id: "gm", name: "GM" },
  modules: new Map(),
  packs: new Map(),
  i18n: { lang: "en", localize: key => key, format: key => key, has: () => true },
  settings: {
    get: (id, key) => settings[key],
    set: async (id, key, value) => settings[key] = value
  },
  playlists
};
globalThis.Hooks = { call: () => true };
globalThis.ui = { notifications: { warn: (key, options) => notifications.push([key, options?.format]) } };

/* -------------------------------------------- */

/** Back to a world with one preset. */
export function reset({ scene = {}, level = {}, ...other } = {}) {
  Object.assign(settings, {
    enabled: true, applyToImports: false,
    presets: { version: 1, defaultPreset: "default", presets: [{ id: "default", name: "Default", scene, level }] }
  }, other);
  notifications.length = sentUpdates.length = 0;
  playlists.clear();
  globalThis.Hooks.call = () => true;
}

export function addPlaylist(id, soundIds = []) {
  const contents = soundIds.map(soundId => ({ id: soundId, name: soundId }));
  playlists.set(id, { id, name: id, sounds: { contents } });
  playlists.contents = [...playlists.values()];
}

/** A scene as it is in the world. */
export function makeScene(data = {}) {
  return new Scene({
    _id: "scene00000000000", name: "Scene", initialLevel: "defaultLevel0000",
    levels: [{ _id: "defaultLevel0000", name: "Level" }], ...data
  });
}

/** Create a scene like `ClientDatabaseBackend` and `Scene#_preCreate` do, up to and including the hook. */
export async function createScene(data, options = {}) {
  const { onPreCreateScene } = await import("../scripts/apply.js");
  const cleaned = Scene.cleanData(data, { copy: false, partial: true }, { creation: true });
  const scene = new Scene(utils.deepClone(cleaned), { creation: true });
  if ( !scene.levels.size && !cleaned.levels?.length ) {
    const level = { _id: "defaultLevel0000", name: "Level" };
    if ( cleaned.backgroundColor ) level.background = { color: cleaned.backgroundColor };
    scene.updateSource({ levels: [level], initialLevel: level._id });
  }
  onPreCreateScene(scene, cleaned, options, "gm");
  return scene;
}
