// Phase buttons in Traditional Chinese (Discord Dec 12; the user: translate DP/SP/MP1/BP/MP2/EP for zh-tw only). The
// duel screen's pills (mobile.js) and Watch CPU duel's (cpu-viewer.js) write the English abbreviations and i18n.js
// rewrites them from data/i18n/ui/zh-tw.json. Every other language keeps the abbreviations, as 7a91cf88 decided.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const LABELS = {
  DP: "抽卡",
  SP: "準備",
  MP1: "主要1",
  BP: "戰鬥",
  MP2: "主要2",
  EP: "結束",
};
let checks = 0;
for (const file of ["data/i18n/ui/zh-tw.json", "android/web/i18n/zh-tw.json"]) {
  const table = file.startsWith("data/") ? json(file) : json(file).ui;
  for (const [en, zh] of Object.entries(LABELS)) {
    assert.equal(table[en], zh, `${file}: ${en}`);
    checks++;
  }
}
for (const name of fs
  .readdirSync(root + "android/web/i18n")
  .filter((n) => n.endsWith(".json") && n !== "zh-tw.json")) {
  const table = json("android/web/i18n/" + name).ui || {};
  for (const en of Object.keys(LABELS)) {
    assert.ok(!(en in table), `${name} translates ${en}; only zh-tw should`);
    checks++;
  }
}
// The pills still write the abbreviations the table translates.
for (const file of ["android/web/mobile.js", "android/web/cpu-viewer.js"]) {
  const source = fs.readFileSync(root + file, "utf8");
  assert.ok(
    source.includes(
      "[[1,'DP'],[2,'SP'],[4,'MP1'],[8,'BP'],[256,'MP2'],[512,'EP']]",
    ),
    file,
  );
  checks++;
}
console.log(
  `PASS ${checks} checks: zh-tw phase labels, other languages keep DP/SP/MP1/BP/MP2/EP`,
);
