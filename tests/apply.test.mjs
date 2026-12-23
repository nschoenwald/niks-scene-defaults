import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { addPlaylist, createScene, makeScene, notifications, reset, sentUpdates, settings } from "./setup.mjs";

const { applyToScenes, getCreationKind, getSceneChanges, onImportAdventure, onPreImportAdventure }
  = await import("../scripts/apply.js");
const { getDefaultPreset } = await import("../scripts/presets.js");

const PLAYLIST = "playlist00000000";
const SOUND = "sound00000000000";
const color = scene => scene.initialLevel._source.background.color;

beforeEach(() => reset());

describe("new scenes", () => {
  test("get scene and level values", async () => {
    reset({ scene: { "grid.color": "#ffffff", weather: "rain", width: 5600 }, level: { "background.color": "#000000" } });
    const scene = await createScene({ name: "A" });
    assert.equal(scene._source.grid.color, "#ffffff");
    assert.equal(scene._source.grid.size, 100);
    assert.equal(scene._source.weather, "rain");
    assert.equal(scene._source.width, 5600);
    assert.equal(color(scene), "#000000");
    assert.deepEqual(notifications, []);
  });

  test("keep what the creation data contains", async () => {
    reset({ scene: { "grid.color": "#ffffff", "grid.distance": 1 } });
    const scene = await createScene({ name: "A", grid: { distance: 10 } });
    assert.equal(scene._source.grid.distance, 10);
    assert.equal(scene._source.grid.color, "#ffffff");
  });

  test("keep their geometry when they come with placed content", async () => {
    reset({ scene: { "grid.size": 50, padding: 0, "grid.color": "#ffffff" } });
    const scene = await createScene({ name: "A", walls: [{ c: [0, 0, 100, 100] }] });
    assert.equal(scene._source.grid.size, 100);
    assert.equal(scene._source.padding, 0.25);
    assert.equal(scene._source.grid.color, "#ffffff");
  });

  test("ignore an empty size stored by older versions", async () => {
    reset({ scene: { width: null, "grid.color": "#ffffff" } });
    const scene = await createScene({ name: "A" });
    assert.equal(scene._source.width, 4000);
    assert.deepEqual(notifications, []);
  });

  test("one rejected value doesn't block the others", async () => {
    reset({ scene: { "environment.globalLight.darkness.max": 0.1, "grid.color": "#ffffff" } });
    const scene = await createScene({ name: "A", environment: { globalLight: { darkness: { min: 0.5 } } } });
    assert.equal(scene._source.environment.globalLight.darkness.max, 1);
    assert.equal(scene._source.grid.color, "#ffffff");
    assert.equal(notifications.length, 1);
  });

  test("a value from a missing module is skipped", async () => {
    reset({ scene: { "grid.style": "gone" } });
    const scene = await createScene({ name: "A" });
    assert.equal(scene._source.grid.style, "solidLines");
    assert.equal(notifications.length, 1);
  });

  test("the setting and the creation option switch the module off", async () => {
    reset({ scene: { "grid.color": "#ffffff" } });
    assert.equal((await createScene({ name: "A" }, { niksSceneDefaults: false }))._source.grid.color, "#000000");
    settings.enabled = false;
    assert.equal((await createScene({ name: "A" }))._source.grid.color, "#000000");
  });

  test("the creation option picks a preset", async () => {
    reset({ scene: { "grid.color": "#ffffff" } });
    settings.presets.presets.push({ id: "other", name: "Other", scene: { "grid.color": "#ff0000" }, level: {} });
    assert.equal((await createScene({ name: "A" }, { niksSceneDefaults: "other" }))._source.grid.color, "#ff0000");
    settings.presets.defaultPreset = "other";
    assert.equal((await createScene({ name: "A" }))._source.grid.color, "#ff0000");
  });

  test("the preApply hook can cancel", async () => {
    reset({ scene: { "grid.color": "#ffffff" } });
    Hooks.call = () => false;
    assert.equal((await createScene({ name: "A" }))._source.grid.color, "#000000");
  });
});

describe("playlists", () => {
  test("a deleted playlist is reported, also when it is the only value", async () => {
    reset({ scene: { playlist: PLAYLIST, playlistSound: SOUND } });
    const scene = await createScene({ name: "A" });
    assert.equal(scene._source.playlist, null);
    assert.equal(scene._source.playlistSound, null);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0][1].fields.split(", ").length, 1);
  });

  test("playlist and sound are applied together", async () => {
    reset({ scene: { playlist: PLAYLIST, playlistSound: SOUND } });
    addPlaylist(PLAYLIST, [SOUND]);
    const scene = await createScene({ name: "A" });
    assert.equal(scene._source.playlist, PLAYLIST);
    assert.equal(scene._source.playlistSound, SOUND);
  });
});

describe("imports and duplicates", () => {
  const imported = { name: "A", grid: { color: "#111111", size: 70 }, _stats: { compendiumSource: "Compendium.a.b.Scene.scene00000000000" } };

  test("imports stay unchanged by default", async () => {
    reset({ scene: { "grid.color": "#ffffff" } });
    assert.equal((await createScene(structuredClone(imported)))._source.grid.color, "#111111");
  });

  test("imports get everything but geometry with the setting on", async () => {
    reset({ scene: { "grid.color": "#ffffff", "grid.size": 50 }, applyToImports: true });
    const scene = await createScene(structuredClone(imported));
    assert.equal(scene._source.grid.color, "#ffffff");
    assert.equal(scene._source.grid.size, 70);
  });

  test("duplicates are never changed", async () => {
    reset({ scene: { "grid.color": "#ffffff" }, applyToImports: true });
    const scene = await createScene({ name: "A", _stats: { duplicateSource: "Scene.scene00000000000" } });
    assert.equal(scene._source.grid.color, "#000000");
  });

  test("adventure scenes are recognized while their adventure is imported", () => {
    const [a, b] = [{ uuid: "a" }, { uuid: "b" }];
    onPreImportAdventure(a, {}, { Scene: [{ _id: "one" }] });
    onPreImportAdventure(b, {}, { Scene: [{ _id: "two" }] });
    onImportAdventure(a);
    assert.equal(getCreationKind({ _id: "one" }), "new");
    assert.equal(getCreationKind({ _id: "two" }), "import");
    onImportAdventure(b);
  });
});

describe("existing scenes", () => {
  test("only differences are changed, never geometry", async () => {
    reset({
      scene: { "grid.color": "#ffffff", "grid.alpha": 0.2, "grid.size": 50, "ownership.default": 2 },
      level: { "background.color": "#000000" }
    });
    const scene = makeScene();
    const changes = getSceneChanges(getDefaultPreset(), scene);
    assert.deepEqual(changes.scene, { "grid.color": "#ffffff", "ownership.default": 2 });
    await applyToScenes([scene]);
    assert.deepEqual(sentUpdates, [{
      _id: scene.id, grid: { color: "#ffffff" }, ownership: { default: 2 },
      levels: [{ _id: "defaultLevel0000", background: { color: "#000000" } }]
    }]);
  });

  test("scenes that already match are left out", async () => {
    reset({ scene: { "grid.color": "#000000" } });
    assert.deepEqual(await applyToScenes([makeScene()]), []);
    assert.deepEqual(sentUpdates, []);
  });

  test("a locked darkness level is kept, unless the preset sets the lock too", async () => {
    const scene = makeScene({ environment: { darknessLock: true } });
    reset({ scene: { "environment.darknessLevel": 1 } });
    assert.deepEqual(await applyToScenes([scene]), []);
    reset({ scene: { "environment.darknessLevel": 1, "environment.darknessLock": true } });
    await applyToScenes([scene]);
    assert.deepEqual(sentUpdates[0].environment, { darknessLevel: 1, darknessLock: true });
  });

  test("another playlist clears the old sound", () => {
    addPlaylist(PLAYLIST);
    reset({ scene: { playlist: PLAYLIST } });
    addPlaylist(PLAYLIST);
    const scene = makeScene({ playlist: "old0000000000000", playlistSound: SOUND });
    assert.deepEqual(getSceneChanges(getDefaultPreset(), scene).scene, { playlist: PLAYLIST, playlistSound: null });
  });
});
