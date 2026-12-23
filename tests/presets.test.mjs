import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { makeScene, reset, settings } from "./setup.mjs";

const { cleanValue, getData, isSameData, presetFromScene, savePreset } = await import("../scripts/presets.js");
const { getFieldIndex } = await import("../scripts/fields.js");
const { exportData, importData, readExport } = await import("../scripts/backup.js");

const field = path => getFieldIndex().get(`scene:${path}`);

beforeEach(() => reset());

describe("fields", () => {
  test("every field exists in Foundry's schema", () => {
    assert.equal(getFieldIndex().size, 39);
  });

  test("values are checked", () => {
    assert.ok(cleanValue(field("width"), "").error);
    assert.ok(cleanValue(field("grid.style"), "gone").error);
    assert.ok(cleanValue(field("grid.type"), "99").error);
    assert.equal(cleanValue(field("grid.type"), "0").value, 0);
    assert.equal(cleanValue(field("transition.type"), "").value, null);
    assert.equal(cleanValue(field("weather"), "").value, "");
  });
});

describe("stored data", () => {
  test("an empty setting gives one empty default preset", () => {
    settings.presets = {};
    const data = getData();
    assert.equal(data.presets.length, 1);
    assert.equal(data.defaultPreset, data.presets[0].id);
  });

  test("a missing default falls back to the first preset", () => {
    settings.presets.defaultPreset = "gone";
    assert.equal(getData().defaultPreset, "default");
  });

  test("comparison sees every kind of change", () => {
    const base = getData();
    assert.ok(isSameData(base, getData()));
    for ( const change of [d => d.presets[0].name = "X", d => d.presets[0].scene.padding = 0, d => d.presets.pop()] ) {
      const data = getData();
      change(data);
      assert.ok(!isSameData(base, data));
    }
  });
});

describe("saving a scene as preset", () => {
  const map = [{ _id: "defaultLevel0000", name: "Level", background: { src: "map.webp", color: "#000000" } }];

  test("only differences are stored", () => {
    const preset = presetFromScene(makeScene({ width: 2000, grid: { color: "#ffffff" } }));
    assert.deepEqual(preset.scene, { width: 2000, "grid.color": "#ffffff" });
  });

  test("the size of a map isn't stored", () => {
    const preset = presetFromScene(makeScene({ width: 2000, height: 1000, levels: map }));
    assert.deepEqual(preset.scene, {});
    assert.deepEqual(preset.level, { "background.color": "#000000" });
  });

  test("the default preset is replaced, and keeps its name", async () => {
    settings.presets.presets.push({ id: "other", name: "Other", scene: {}, level: {} });
    settings.presets.defaultPreset = "other";
    await savePreset(presetFromScene(makeScene({ padding: 0 })));
    assert.deepEqual(settings.presets.presets.map(p => [p.name, p.scene.padding]), [["Default", undefined], ["Other", 0]]);
  });
});

describe("export and import", () => {
  test("round trip with several presets", async () => {
    settings.presets.presets.push({ id: "other", name: "Other", scene: { padding: 0 }, level: {} });
    const payload = JSON.parse(JSON.stringify(exportData()));
    const before = getData();
    reset();
    await importData(payload);
    assert.ok(isSameData(before, getData()));
  });

  test("invalid and unknown values are dropped", () => {
    reset({ scene: { padding: 9, nonsense: 1, "grid.type": 99, "grid.style": "gone", playlist: "playlist00000000" } });
    const { settings: result, skipped } = readExport(exportData());
    assert.equal(skipped.length >= 4, true);
    assert.ok(!("nonsense" in result.presets.presets[0].scene));
    assert.ok(!("grid.style" in result.presets.presets[0].scene));
  });

  test("other files are refused", () => {
    assert.throws(() => readExport({}));
    assert.throws(() => readExport(null));
    const newer = exportData();
    newer.modules["niks-scene-defaults"].settings.presets.version = 99;
    assert.throws(() => readExport(newer));
  });
});
