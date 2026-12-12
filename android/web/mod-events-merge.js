// What Python needs from mods' events, menus, duel feats and options (user 2026-12-09, Mod Maker batch 2; mod_events.py,
// mod_feats.py). patchCampaign (mod-merge.js) calls it; pure, so tests run it on the real data files too.
//   mods/events.json   [{mod, id, index, events, menus}]  index: the mod's place in the load order (in-duel event hints)
//   mods/feats.json    [{mod, id, feats}]
//   mods/options.json  {"<mod id>": {"<option id>": value}}
//   mods/variables.json {"<mod id>": [{id, label, keep, start, min, max}]}  (mod.json "variables", Dec 11)
import { readJSON } from './mod-format.js';
import { optionValues } from './mod-options.js';

// Writes the four files above into the campaign's file map (files: path -> JSON text) and returns it.
export function patchEventFiles(files, mods) {
  files['mods/events.json'] = JSON.stringify(
    mods
      .map((mod, index) => ({
        mod: mod.manifest.name,
        id: mod.id,
        index,
        events: readJSON(mod.files, 'events.json')?.events || [],
        menus: readJSON(mod.files, 'menus.json')?.menus || {}
      }))
      .filter(entry => entry.events.length || Object.keys(entry.menus).length)
  );
  files['mods/feats.json'] = JSON.stringify(
    mods
      .map(mod => ({ mod: mod.manifest.name, id: mod.id, feats: readJSON(mod.files, 'feats.json')?.feats || [] }))
      .filter(entry => entry.feats.length)
  );
  files['mods/options.json'] = JSON.stringify(
    Object.fromEntries(mods.filter(mod => mod.manifest.options?.length).map(mod => [mod.id, optionValues(mod)]))
  );
  files['mods/variables.json'] = JSON.stringify(
    Object.fromEntries(mods.filter(mod => mod.manifest.variables?.length).map(mod => [mod.id, mod.manifest.variables]))
  );
  return files;
}
