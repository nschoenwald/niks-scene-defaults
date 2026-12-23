import { MODULE_ID } from "../constants.js";
import { applyToScenes, getSceneChanges, resolvePreset } from "../apply.js";
import { choiceContext, fieldKey, getFieldIndex, getFullFieldLabel } from "../fields.js";
import { getData } from "../presets.js";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

const APP_ID = "niks-scene-defaults-apply";

/** Window that applies a preset to existing scenes, with a preview of what changes on each scene. */
export default class ApplyPresetApp extends HandlebarsApplicationMixin(ApplicationV2) {

  static DEFAULT_OPTIONS = {
    id: APP_ID,
    tag: "form",
    classes: ["niks-scene-defaults", "nsd-apply"],
    window: {
      title: "NSD.Apply.Title",
      icon: "fa-solid fa-map",
      contentClasses: ["standard-form"],
      resizable: true
    },
    position: { width: 560, height: 640 },
    form: {
      closeOnSubmit: false,
      handler: ApplyPresetApp.#onSubmit
    }
  };

  static PARTS = {
    header: { template: `modules/${MODULE_ID}/templates/apply-header.hbs` },
    scenes: { template: `modules/${MODULE_ID}/templates/apply-scenes.hbs`, scrollable: [""] },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  /**
   * Open the window, replacing an open one.
   * @param {{presetId?: string, sceneIds?: string[]}} [options]  What is selected at first
   */
  static async open(options) {
    await foundry.applications.instances.get(APP_ID)?.close({ animate: false });
    return new this(options).render({ force: true });
  }

  /**
   * @param {{presetId?: string, sceneIds?: string[]}} [options]
   */
  constructor({ presetId, sceneIds = [], ...options } = {}) {
    super(options);
    this.#presetId = presetId ?? getData().defaultPreset;
    this.#selected = new Set(sceneIds);
  }

  #presetId;

  /** Ids of the checked scenes. */
  #selected;

  #search = "";

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { presets, defaultPreset } = getData();
    if ( !presets.some(p => p.id === this.#presetId) ) this.#presetId = defaultPreset;
    const preset = resolvePreset({ presetId: this.#presetId });

    context.presets = presets.map(({ id, name }) => ({ id, label: name, selected: id === this.#presetId }));
    context.rootId = this.id;
    context.search = this.#search;
    context.scenes = game.scenes.contents
      .map(scene => this.#prepareScene(scene, preset))
      // Scenes the window was opened for come first
      .sort((a, b) => (b.checked - a.checked) || a.name.localeCompare(b.name, game.i18n.lang));
    context.buttons = [{ type: "submit", icon: "fa-solid fa-check", label: "NSD.Apply.Submit" }];
    return context;
  }

  /**
   * @param {Scene} scene
   * @param {object} preset
   * @returns {object}
   */
  #prepareScene(scene, preset) {
    const changes = getSceneChanges(preset, scene);
    const levelSource = scene.initialLevel?._source ?? {};
    const rows = [
      ...Object.entries(changes.scene).map(([path, value]) => ({ path, value, level: false, source: scene._source })),
      ...Object.entries(changes.level).map(([path, value]) => ({ path, value, level: true, source: levelSource }))
    ].map(({ path, value, level, source }) => {
      const entry = getFieldIndex().get(fieldKey(path, level));
      return {
        label: getFullFieldLabel(entry),
        from: formatValue(entry, foundry.utils.getProperty(source, path), choiceContext(scene._source)),
        to: formatValue(entry, value, choiceContext(preset.scene))
      };
    });
    if ( !rows.length ) this.#selected.delete(scene.id);
    return {
      id: scene.id,
      name: scene.name,
      folder: scene.folder?.name,
      changes: rows,
      summary: rows.length
        ? game.i18n.format("NSD.Apply.Changes", { count: rows.length })
        : game.i18n.localize("NSD.Apply.NoChanges"),
      disabled: !rows.length,
      checked: this.#selected.has(scene.id)
    };
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("change", event => this.#onChangeInput(event.target));
    this.element.addEventListener("input", event => {
      if ( !event.target.matches(".nsd-search") ) return;
      this.#search = event.target.value;
      this.#filter();
    });
    // Enter in the search field must not apply anything
    this.element.addEventListener("keydown", event => {
      if ( (event.key === "Enter") && event.target.matches(".nsd-search") ) event.preventDefault();
    });
  }

  /** @inheritDoc */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#filter();
  }

  /**
   * @param {HTMLElement} target
   */
  #onChangeInput(target) {
    if ( target.matches(".nsd-preset-select") ) {
      this.#presetId = target.value;
      this.render({ parts: ["scenes"] });
    }
    else if ( target.matches(".nsd-select-all") ) {
      for ( const box of this.#visibleBoxes() ) {
        box.checked = target.checked;
        this.#toggleScene(box);
      }
      this.#updateSelection();
    }
    else if ( target.matches(".nsd-scene-select") ) {
      this.#toggleScene(target);
      this.#updateSelection();
    }
  }

  /**
   * @param {HTMLInputElement} box
   */
  #toggleScene(box) {
    if ( box.checked ) this.#selected.add(box.value);
    else this.#selected.delete(box.value);
  }

  /** @returns {HTMLInputElement[]} The scene checkboxes that can be changed and match the search. */
  #visibleBoxes() {
    return Array.from(this.element.querySelectorAll(".nsd-scene:not([hidden]) .nsd-scene-select:not(:disabled)"));
  }

  /** Hide the scenes that don't match the search. Checked scenes stay checked, and the button counts them. */
  #filter() {
    const search = this.#search.trim().toLocaleLowerCase(game.i18n.lang);
    for ( const row of this.element.querySelectorAll(".nsd-scene") ) {
      row.hidden = !row.dataset.name.toLocaleLowerCase(game.i18n.lang).includes(search);
    }
    this.#updateSelection();
  }

  /** Update the "all" checkbox and the button. */
  #updateSelection() {
    const boxes = this.#visibleBoxes();
    const checked = boxes.filter(box => box.checked).length;
    const all = this.element.querySelector(".nsd-select-all");
    all.checked = (checked > 0) && (checked === boxes.length);
    all.indeterminate = (checked > 0) && (checked < boxes.length);
    all.disabled = !boxes.length;
    const button = this.element.querySelector("button[type=submit]");
    button.disabled = !this.#selected.size;
    button.querySelector("span").textContent = game.i18n.format("NSD.Apply.Submit", { count: this.#selected.size });
  }

  /* -------------------------------------------- */

  /** @this {ApplyPresetApp} */
  static async #onSubmit() {
    const scenes = Array.from(this.#selected, id => game.scenes.get(id)).filter(Boolean);
    if ( !scenes.length ) return;
    const presetId = this.#presetId;
    const name = foundry.utils.escapeHTML(resolvePreset({ presetId }).name);
    const confirmed = await DialogV2.confirm({
      window: { title: "NSD.Apply.Title", icon: "fa-solid fa-map" },
      content: `<p>${game.i18n.format("NSD.Apply.Confirm", { name, count: scenes.length })}</p>`,
      modal: true
    });
    if ( !confirmed ) return;
    const updated = await applyToScenes(scenes, { presetId });
    ui.notifications.info("NSD.Notifications.Applied", { localize: true, format: { count: updated.length } });
    await this.close();
  }
}

/* -------------------------------------------- */

/**
 * A value as readable text.
 * @param {object} entry  Field index entry
 * @param {*} value
 * @param {object} context
 * @returns {string}
 */
function formatValue(entry, value, context) {
  if ( typeof value === "boolean" ) return game.i18n.localize(value ? "COMMON.Yes" : "COMMON.No");
  if ( (value === null) || (value === undefined) || (value === "") ) return game.i18n.localize("COMMON.None");
  const label = entry.def.choices?.(context)[value];
  if ( label ) return game.i18n.localize(label);
  return typeof value === "number" ? value.toNearest(0.01).toLocaleString(game.i18n.lang) : String(value);
}
