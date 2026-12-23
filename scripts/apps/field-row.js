import { warn } from "../constants.js";
import { choiceContext, getCoreValue } from "../fields.js";
import { isAvailable } from "../presets.js";

/**
 * Render one property as a form group with an "Override" checkbox in front.
 * @param {object} entry   Field index entry
 * @param {object} preset
 * @param {string} rootId  Prefix for element ids
 * @returns {{html: string}|null}
 */
export function renderFieldRow(entry, preset, rootId) {
  const store = preset[entry.level ? "level" : "scene"];
  const overridden = Object.hasOwn(store, entry.path);
  const value = overridden ? store[entry.path] : getCoreValue(entry);
  const { def, field } = entry;
  const context = choiceContext(preset.scene);

  const input = {
    name: `value.${entry.key}`, value, disabled: !overridden, localize: true,
    id: `${rootId}-${entry.key.replace(/[^\w-]/g, "-")}`
  };
  if ( def.step !== undefined ) input.step = def.step;
  if ( def.blank !== undefined ) input.blank = def.blank ? game.i18n.localize(def.blank) : "";
  if ( def.choices ) {
    input.choices = def.choices(context);
    // Show a value that no longer exists instead of silently selecting another one
    if ( !isAvailable(entry, value, context) ) {
      input.choices[value] = game.i18n.format("NSD.Config.Unavailable", { value });
    }
  }

  let group;
  try {
    group = field.toFormGroup({
      label: def.label ?? field.label ?? entry.path,
      hint: def.hint ?? field.hint,
      localize: true,
      classes: ["nsd-row"]
    }, input);
  } catch (err) {
    warn(`Can't render field "${entry.path}":`, err);
    return null;
  }
  group.dataset.key = entry.key;
  group.classList.toggle("nsd-inactive", !overridden);

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "nsd-override";
  checkbox.name = `override.${entry.key}`;
  // Set the attribute, not the property: the row is passed to the template as outerHTML
  checkbox.toggleAttribute("checked", overridden);
  checkbox.dataset.tooltip = "NSD.Config.Override";
  checkbox.setAttribute("aria-label", game.i18n.localize("NSD.Config.Override"));
  group.prepend(checkbox);
  return { html: group.outerHTML };
}
