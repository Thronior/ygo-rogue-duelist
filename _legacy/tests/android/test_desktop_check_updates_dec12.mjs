// Windows app (launcher build 10; Discord, Just A Rex, user 2026-12-12 "Add the button"): Settings > Devices & App has
// Check for Updates when the launcher offers ShadowDesktop.checkForUpdates; Android keeps its own button.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8");
assert.match(
  src,
  /window\.ShadowNative\?\.openUpdate\?btn\('Check for Updates','android-update'\):window\.ShadowDesktop\?\.checkForUpdates\?btn\('Check for Updates','desktop-update'\):''/,
  "button only where an updater exists",
);
const start = src.indexOf("if(a==='desktop-update'){"),
  body = src.slice(start, src.indexOf(" return;", start) + 8);
assert.ok(start > 0, "handler");
for (const part of [
  "el.disabled=true",
  "'Checking…'",
  "await desktop.checkForUpdates()",
  "r?.update||r?.app",
  "r?.reached===false",
  "'You have the latest version.'",
  "finally{el.disabled=false;el.textContent=label}",
])
  assert.ok(body.includes(part), part);
console.log(
  "PASS Windows Check for Updates button: gated on the launcher, busy while checking, three answers",
);
