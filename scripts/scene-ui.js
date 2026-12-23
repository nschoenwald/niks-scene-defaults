import { MODULE_ID, OPTION_KEY, SETTINGS, warn } from "./constants.js";
import { countOverrides, getData, getPresets, hasMapImage, presetFromScene, savePreset } from "./presets.js";
import ApplyPresetApp from "./apps/apply-preset.js";

/* -------------------------------------------- */
/*  Scene context menu                          */
/* -------------------------------------------- */

/**
 * The world scene a context menu was opened on. The hook fires for the Scenes sidebar (`data-entry-id`), the scene
 * navigation (`data-scene-id`, and also `data-level-id` on the levels of a scene) and scene compendiums.
 * @param {HTMLElement} li
 * @returns {Scene|undefined}
 */
function getMenuScene(li) {
  if ( li.dataset.levelId ) return undefined;
  return game.scenes.get(li.dataset.entryId ?? li.dataset.sceneId);
}

/**
 * `getSceneContextOptions` handler.
 * @param {ApplicationV2} app
 * @param {ContextMenuEntry[]} options
 */
export function addSceneContextOptions(app, options) {
  // Compendium entries aren't world scenes, but can share an id with one
  if ( app.collection instanceof foundry.documents.collections.CompendiumCollection ) return;
  options.push({
    label: "NSD.Context.SaveAsDefaults",
    icon: "fa-solid fa-map",
    visible: li => game.user.can("SETTINGS_MODIFY") && !!getMenuScene(li),
    onClick: (event, li) => saveSceneAsPreset(getMenuScene(li))
  }, {
    label: "NSD.Context.ApplyDefaults",
    icon: "fa-solid fa-paint-roller",
    visible: li => game.user.isGM && !!getMenuScene(li) && getPresets().some(p => countOverrides(p)),
    onClick: (event, li) => ApplyPresetApp.open({ sceneIds: [getMenuScene(li).id] })
  });
}

/**
 * Ask which preset to replace, then save the settings of a scene to it.
 * @param {Scene} scene
 */
async function saveSceneAsPreset(scene) {
  const { presets, defaultPreset } = getData();
  const count = countOverrides(presetFromScene(scene));
  const name = foundry.utils.escapeHTML(scene.name);

  const content = document.createElement("div");
  const paragraphs = [count
    ? game.i18n.format("NSD.Dialog.SaveInfo", { name, count })
    : game.i18n.format("NSD.Dialog.SaveInfoNone", { name })];
  if ( hasMapImage(scene) ) paragraphs.push(game.i18n.localize("NSD.Dialog.SaveNoSize"));
  content.innerHTML = paragraphs.map(text => `<p>${text}</p>`).join("");
  const target = foundry.applications.fields.createSelectInput({
    name: "target",
    value: defaultPreset,
    options: [
      ...presets.map(p => ({ value: p.id, label: game.i18n.format("NSD.Dialog.SaveReplace", { name: p.name }) })),
      { value: "", label: game.i18n.format("NSD.Dialog.SaveNew", { name: scene.name }) }
    ]
  });
  content.append(foundry.applications.fields.createFormGroup({
    label: "NSD.Dialog.SaveTarget", localize: true, input: target, rootId: MODULE_ID
  }));

  const result = await foundry.applications.api.DialogV2.input({
    window: { title: "NSD.Dialog.SaveTitle", icon: "fa-solid fa-map" },
    position: { width: 480 },
    content,
    ok: { label: "SETTINGS.Save", icon: "fa-solid fa-floppy-disk" }
  });
  if ( !result ) return;
  const preset = result.target
    ? presetFromScene(scene, { id: result.target })
    : presetFromScene(scene, { id: foundry.utils.randomID(), name: scene.name });
  await savePreset(preset);
  ui.notifications.info("NSD.Notifications.SavedToPreset", {
    localize: true, format: { name: scene.name, preset: preset.name }
  });
}

/* -------------------------------------------- */
/*  Create Scene dialog                         */
/* -------------------------------------------- */

/**
 * Add a preset dropdown to the Create Scene dialog. `Scene.createDialog` has no hook, but its template takes extra
 * `content`, and the choice is handed on as the creation option `niksSceneDefaults`.
 * Called in `setup`, when systems have set their Scene class.
 */
export function extendCreateDialog() {
  const cls = foundry.documents.Scene.implementation;
  const original = cls.createDialog;
  cls.createDialog = function(data = {}, createOptions = {}, dialogOptions = {}, ...args) {
    try {
      ({ createOptions, dialogOptions } = addPresetChoice(createOptions, dialogOptions));
    } catch (err) {
      warn("Can't add the preset choice to the Create Scene dialog.", err);
    }
    return original.call(this, data, createOptions, dialogOptions, ...args);
  };
}

/**
 * @param {object} createOptions
 * @param {object} dialogOptions
 * @returns {{createOptions: object, dialogOptions: object}}
 */
function addPresetChoice(createOptions, dialogOptions) {
  const unchanged = { createOptions, dialogOptions };
  if ( !game.settings.get(MODULE_ID, SETTINGS.enabled) || (OPTION_KEY in createOptions) ) return unchanged;
  const { presets, defaultPreset } = getData();
  if ( presets.length < 2 ) return unchanged;

  // No name, so that the choice doesn't end up in the scene data
  const select = foundry.applications.fields.createSelectInput({
    id: `${MODULE_ID}-create-preset`,
    value: defaultPreset,
    options: [
      ...presets.map(p => ({ value: p.id, label: p.name })),
      { value: "", label: game.i18n.localize("NSD.Preset.Foundry") }
    ]
  });
  const group = foundry.applications.fields.createFormGroup({
    label: "NSD.Preset.Label", localize: true, input: select
  });

  // Core copies the options when the dialog is submitted, so changing them until then is enough
  createOptions = { ...createOptions, [OPTION_KEY]: defaultPreset };
  const { context, render } = dialogOptions;
  return {
    createOptions,
    dialogOptions: {
      ...dialogOptions,
      context: { ...context, content: `${context?.content ?? ""}${group.outerHTML}` },
      render: (event, dialog) => {
        render?.(event, dialog);
        dialog.element.querySelector(`#${select.id}`)?.addEventListener("change", ({ target }) => {
          createOptions[OPTION_KEY] = target.value || false;
        });
      }
    }
  };
}
