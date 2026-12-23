import { MODULE_ID } from "../constants.js";
import { choiceContext, fieldKey, getFieldIndex, getFieldTabs, getFullFieldLabel } from "../fields.js";
import { exportToFile, importFromFile } from "../backup.js";
import { cleanValue, countOverrides, emptyPreset, getData, isSameData, pruneUnknown, setData } from "../presets.js";
import ApplyPresetApp from "./apply-preset.js";
import { renderFieldRow } from "./field-row.js";

const { ApplicationV2, DialogV2, HandlebarsApplicationMixin } = foundry.applications.api;

const APP_ID = "niks-scene-defaults-config";
const TAB_TEMPLATE = `modules/${MODULE_ID}/templates/config-tab.hbs`;

/**
 * Settings window: a preset bar, and one checkbox "Override" per scene property, laid out like Scene Configuration.
 * Unchecked properties are disabled and show the value core would use.
 *
 * The window edits a draft of all presets. Nothing is stored until the GM clicks Save.
 */
export default class SceneDefaultsConfig extends HandlebarsApplicationMixin(ApplicationV2) {

  static DEFAULT_OPTIONS = {
    id: APP_ID,
    tag: "form",
    classes: ["niks-scene-defaults"],
    window: {
      title: "NSD.Config.Title",
      icon: "fa-solid fa-map",
      contentClasses: ["standard-form"],
      resizable: true
    },
    position: { width: 640, height: 760 },
    form: {
      closeOnSubmit: true,
      handler: SceneDefaultsConfig.#onSubmit
    },
    actions: {
      addPreset: SceneDefaultsConfig.#onAddPreset,
      duplicatePreset: SceneDefaultsConfig.#onDuplicatePreset,
      renamePreset: SceneDefaultsConfig.#onRenamePreset,
      defaultPreset: SceneDefaultsConfig.#onDefaultPreset,
      deletePreset: SceneDefaultsConfig.#onDeletePreset,
      applyToScenes: SceneDefaultsConfig.#onApplyToScenes,
      clearAll: SceneDefaultsConfig.#onClearAll,
      exportDefaults: () => exportToFile(),
      importDefaults: SceneDefaultsConfig.#onImport
    }
  };

  static PARTS = {
    header: { template: `modules/${MODULE_ID}/templates/config-header.hbs` },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    ...Object.fromEntries(getFieldTabs().map(({ id }) => [id, { template: TAB_TEMPLATE, scrollable: [""] }])),
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  static TABS = {
    sheet: {
      tabs: getFieldTabs().map(({ id, icon }) => ({ id, icon })),
      initial: "basics",
      labelPrefix: "SCENE.TABS.SHEET"
    }
  };

  /** Open the window, or bring the open one to the front. */
  static async open() {
    const existing = foundry.applications.instances.get(APP_ID);
    if ( !existing?.rendered ) return new this().render({ force: true });
    if ( existing.minimized ) await existing.maximize();
    existing.bringToFront();
    return existing;
  }

  /** The stored presets changed (setting `onChange`): keep an open window in sync. */
  static onStoredDataChanged() {
    const app = foundry.applications.instances.get(APP_ID);
    if ( app instanceof this ) app.#onStoredDataChanged();
  }

  /* -------------------------------------------- */
  /*  Draft                                       */
  /* -------------------------------------------- */

  /** Working copy of the stored data. */
  #draft = null;

  /** The stored data the draft started from. */
  #stored = null;

  /** Id of the preset shown. */
  #presetId = null;

  /** Whether this window is writing the setting itself (saving or importing). */
  #writing = false;

  /** @returns {object} The preset shown, in the draft. */
  get #preset() {
    return this.#draft.presets.find(p => p.id === this.#presetId);
  }

  /** Start over from the stored data. */
  #resetDraft() {
    this.#draft = getData();
    for ( const preset of this.#draft.presets ) pruneUnknown(preset);
    this.#stored = foundry.utils.deepClone(this.#draft);
    if ( !this.#draft.presets.some(p => p.id === this.#presetId) ) this.#presetId = this.#draft.defaultPreset;
  }

  /**
   * Read the form.
   * @returns {{scene: object, level: object, invalid: object[]}}  `invalid`: field index entries
   */
  #readForm() {
    const values = new foundry.applications.ux.FormDataExtended(this.element).object;
    const result = { scene: {}, level: {}, invalid: [] };
    const isChecked = key => values[`override.${key}`] === true;
    const playlistKey = fieldKey("playlist");
    const context = choiceContext({ playlist: isChecked(playlistKey) ? values[`value.${playlistKey}`] : null });
    for ( const entry of getFieldIndex().values() ) {
      if ( !isChecked(entry.key) ) continue;
      const { value, error } = cleanValue(entry, values[`value.${entry.key}`], context);
      if ( error ) result.invalid.push(entry);
      else result[entry.level ? "level" : "scene"][entry.path] = value;
    }
    return result;
  }

  /**
   * Take the form over into the draft. Invalid rows are marked and the first one is shown.
   * @returns {string|null}  An error message, if there are invalid rows
   */
  #commitForm() {
    const { scene, level, invalid } = this.#readForm();
    const rows = Array.from(this.element.querySelectorAll(".nsd-row"));
    for ( const row of rows ) row.classList.toggle("nsd-invalid", invalid.some(entry => entry.key === row.dataset.key));
    if ( invalid.length ) {
      const row = rows.find(r => r.classList.contains("nsd-invalid"));
      const tab = row?.closest(".tab");
      if ( tab ) this.changeTab(tab.dataset.tab, tab.dataset.group);
      row?.scrollIntoView({ block: "center" });
      return game.i18n.format("NSD.Notifications.InvalidFields", { fields: invalid.map(getFullFieldLabel).join(", ") });
    }
    Object.assign(this.#preset, { scene, level });
    return null;
  }

  /**
   * Like `#commitForm()`, for actions that leave the current preset.
   * @returns {boolean}  Whether to go on
   */
  #tryCommitForm() {
    const error = this.#commitForm();
    if ( error ) ui.notifications.error(error, { console: false });
    return !error;
  }

  /** @returns {boolean} Whether there are unsaved changes. */
  #isDirty() {
    const { scene, level, invalid } = this.#readForm();
    if ( invalid.length ) return true;
    const presets = this.#draft.presets.map(p => p.id === this.#presetId ? { ...p, scene, level } : p);
    return !isSameData({ ...this.#draft, presets }, this.#stored);
  }

  #onStoredDataChanged() {
    if ( this.#writing || !this.rendered ) return;
    if ( this.#isDirty() ) {
      ui.notifications.warn("NSD.Notifications.ChangedElsewhere", { localize: true });
      return;
    }
    this.#resetDraft();
    this.render();
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @inheritDoc */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    if ( !this.#draft ) this.#resetDraft();
    context.rootId = this.id;
    return context;
  }

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if ( partId === "header" ) return this.#prepareHeaderContext(context);
    if ( partId === "footer" ) return this.#prepareFooterContext(context);
    const tab = getFieldTabs().find(t => t.id === partId);
    return tab ? this.#prepareTabContext(tab, context) : context;
  }

  #prepareHeaderContext(context) {
    const { presets, defaultPreset } = this.#draft;
    context.presets = presets.map(({ id, name }) => ({
      id,
      label: id === defaultPreset ? game.i18n.format("NSD.Preset.IsDefault", { name }) : name,
      selected: id === this.#presetId
    }));
    context.isDefault = this.#presetId === defaultPreset;
    context.isOnly = presets.length === 1;
    return context;
  }

  #prepareFooterContext(context) {
    context.buttons = [
      { type: "button", action: "clearAll", icon: "fa-solid fa-eraser", label: "NSD.Config.ClearAll" },
      { type: "button", action: "exportDefaults", icon: "fa-solid fa-file-export", label: "NSD.Config.Export",
        tooltip: "NSD.Config.ExportHint" },
      { type: "button", action: "importDefaults", icon: "fa-solid fa-file-import", label: "NSD.Config.Import",
        tooltip: "NSD.Config.ImportHint" },
      { type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" }
    ];
    return context;
  }

  #prepareTabContext(tab, context) {
    const index = getFieldIndex();
    context.tab = context.tabs[tab.id];
    context.fieldsets = tab.fieldsets.map(({ legend, hint, fields }) => ({
      legend, hint,
      rows: fields
        .map(def => index.get(fieldKey(def.path, def.level)))
        .map(entry => entry && renderFieldRow(entry, this.#preset, this.id))
        .filter(Boolean)
    }));
    return context;
  }

  /* -------------------------------------------- */

  /** @inheritDoc */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // The browser can't point at an invalid input on a hidden tab, it would just not submit. #commitForm() checks.
    this.element.noValidate = true;
    this.element.addEventListener("change", event => this.#onChangeInput(event));
  }

  /**
   * @param {Event} event
   */
  #onChangeInput(event) {
    const { target } = event;
    if ( target.matches(".nsd-preset-select") ) return this.#onSelectPreset(target);
    const row = target.closest(".nsd-row");
    if ( !row ) return;
    row.classList.remove("nsd-invalid");
    if ( target.matches(".nsd-override") ) this.#toggleRow(row, target.checked);
    if ( row.dataset.key === fieldKey("playlist") ) this.#updatePlaylistSounds();
  }

  /**
   * @param {HTMLSelectElement} select
   */
  #onSelectPreset(select) {
    if ( !this.#tryCommitForm() ) {
      select.value = this.#presetId;
      return;
    }
    this.#presetId = select.value;
    this.render();
  }

  /**
   * @param {HTMLElement} row
   * @param {boolean} active
   */
  #toggleRow(row, active) {
    row.classList.toggle("nsd-inactive", !active);
    for ( const input of row.querySelectorAll(".form-fields [name]") ) input.disabled = !active;
  }

  /** Offer the sounds of the playlist that is selected now. */
  #updatePlaylistSounds() {
    const { elements } = this.element;
    const playlistKey = fieldKey("playlist");
    const entry = getFieldIndex().get(fieldKey("playlistSound"));
    const select = elements[`value.${entry.key}`];
    if ( !select ) return;
    const playlist = elements[`override.${playlistKey}`].checked ? elements[`value.${playlistKey}`].value : null;
    const options = Object.entries(entry.def.choices(choiceContext({ playlist })))
      .map(([value, label]) => ({ value, label }));
    const updated = foundry.applications.fields.createSelectInput({ name: select.name, options, blank: "" });
    select.replaceChildren(...updated.children);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * Ask for a preset name.
   * @param {string} title  Localization key
   * @param {string} name   Suggested name
   * @returns {Promise<string|null>}
   */
  static async #askName(title, name) {
    const content = document.createElement("div");
    const field = new foundry.data.fields.StringField({ required: true, blank: false, label: "NSD.Preset.Name" });
    content.append(field.toFormGroup({ localize: true }, { name: "name", value: name, autofocus: true }));
    const result = await DialogV2.input({ window: { title, icon: "fa-solid fa-map" }, content });
    return result ? (result.name?.trim() || name) : null;
  }

  /**
   * Add a preset to the draft and show it.
   * @param {object} preset
   */
  #addPreset(preset) {
    this.#draft.presets.push(preset);
    this.#presetId = preset.id;
    this.render();
  }

  /** @this {SceneDefaultsConfig} */
  static async #onAddPreset() {
    if ( !this.#tryCommitForm() ) return;
    const name = await SceneDefaultsConfig.#askName("NSD.Preset.Add", game.i18n.localize("NSD.Preset.NewName"));
    if ( name ) this.#addPreset(emptyPreset(foundry.utils.randomID(), name));
  }

  /** @this {SceneDefaultsConfig} */
  static async #onDuplicatePreset() {
    if ( !this.#tryCommitForm() ) return;
    const source = foundry.utils.deepClone(this.#preset);
    const name = await SceneDefaultsConfig.#askName("NSD.Preset.Duplicate",
      game.i18n.format("DOCUMENT.CopyOf", { name: source.name }));
    if ( name ) this.#addPreset({ ...source, id: foundry.utils.randomID(), name });
  }

  /** @this {SceneDefaultsConfig} */
  static async #onRenamePreset() {
    const preset = this.#preset;
    const name = await SceneDefaultsConfig.#askName("NSD.Preset.Rename", preset.name);
    if ( !name ) return;
    preset.name = name;
    this.render({ parts: ["header"] });
  }

  /** @this {SceneDefaultsConfig} */
  static #onDefaultPreset() {
    this.#draft.defaultPreset = this.#presetId;
    this.render({ parts: ["header"] });
  }

  /** @this {SceneDefaultsConfig} */
  static #onDeletePreset() {
    const { presets, defaultPreset } = this.#draft;
    if ( presets.length === 1 ) return;
    const index = presets.indexOf(this.#preset);
    presets.splice(index, 1);
    if ( defaultPreset === this.#presetId ) this.#draft.defaultPreset = presets[0].id;
    this.#presetId = presets[Math.min(index, presets.length - 1)].id;
    this.render();
  }

  /** @this {SceneDefaultsConfig} */
  static #onApplyToScenes() {
    if ( this.#isDirty() ) {
      ui.notifications.warn("NSD.Notifications.SaveFirst", { localize: true });
      return;
    }
    if ( !countOverrides(this.#preset) ) {
      ui.notifications.warn("NSD.Notifications.EmptyPreset", { localize: true });
      return;
    }
    ApplyPresetApp.open({ presetId: this.#presetId });
  }

  /**
   * Uncheck every property of the preset shown.
   * @this {SceneDefaultsConfig}
   */
  static #onClearAll() {
    for ( const checkbox of this.element.querySelectorAll("input.nsd-override:checked") ) {
      checkbox.checked = false;
      this.#toggleRow(checkbox.closest(".nsd-row"), false);
    }
    for ( const row of this.element.querySelectorAll(".nsd-invalid") ) row.classList.remove("nsd-invalid");
    this.#updatePlaylistSounds();
  }

  /** @this {SceneDefaultsConfig} */
  static async #onImport() {
    this.#writing = true;
    try {
      if ( !await importFromFile() ) return;
    } finally {
      this.#writing = false;
    }
    if ( !this.rendered ) return;
    this.#presetId = null;
    this.#resetDraft();
    this.render();
  }

  /**
   * Store the draft. An error keeps the window open: core shows its message (`ApplicationV2#_onSubmitForm`).
   * @this {SceneDefaultsConfig}
   */
  static async #onSubmit() {
    const error = this.#commitForm();
    if ( error ) throw new Error(error);
    this.#writing = true;
    try {
      await setData(foundry.utils.deepClone(this.#draft));
    } finally {
      this.#writing = false;
    }
    ui.notifications.info("NSD.Notifications.Saved", { localize: true });
  }
}
