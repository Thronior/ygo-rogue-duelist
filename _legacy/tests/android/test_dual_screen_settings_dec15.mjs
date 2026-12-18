// Dual screens (Dec 15): the game-side wiring of SoulSuma's second-screen companion.
// 1. Android Back closes the Copy snapshot window and stays put (it went to the main menu and left the window open);
//    a controller's B and Escape close it like any other window.
// 2. Settings › Gameplay › Dual screens shows only while there is a second screen (Android: DualScreenCompanion's
//    supported(); desktop browsers: two monitors), with Open second screen when the web window was closed.
// 3. One screen: no bridge is made on the web, and the game adds no listeners or timers.
// 4. Every new text has a translation in the 10 languages (tables, catalog and bundles).
// 5. DualScreenCompanion.java: which displays count as built in (auto on) or external (switch starts off), compiled and
//    run with the bundled JDK when it is there.
//   runtime/ai/node.exe android/test_dual_screen_settings_dec15.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(path.join(root, p), "utf8").replace(/^﻿/, "");
const mobile = read("android/web/mobile.js");
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};
const line = (start) => {
  const i = mobile.indexOf(start);
  assert(i >= 0, `mobile.js has ${start}`);
  return mobile.slice(i, mobile.indexOf("\n", i));
};
// A top-level function by brace counting (the bodies below hold only balanced braces in strings and templates).
const block = (start) => {
  const i = mobile.indexOf(start);
  assert(i >= 0, `mobile.js has ${start}`);
  let depth = 0;
  for (let j = mobile.indexOf("{", i); j < mobile.length; j++) {
    if (mobile[j] === "{") depth++;
    else if (mobile[j] === "}" && --depth === 0) return mobile.slice(i, j + 1);
  }
  throw Error(start);
};
const dialog = (name, open = true) => {
  const d = {
    name,
    open,
    closed: 0,
    classList: { contains: (c) => c === name },
    close() {
      d.open = false;
      d.closed++;
    },
    dispatchEvent: (e) => !e.defaultPrevented,
  };
  return d;
};

// --- 1. Back ---------------------------------------------------------------------------------------------------------
{
  const androidBack = line("window.androidBack=");
  const run = ({
    exportOpen,
    reminderOpen = false,
    screen = "draft",
    modalOpen = false,
  }) => {
    const snapshot = dialog("dual-screen-export", exportOpen),
      reminder = dialog("replay-upload-reminder", reminderOpen);
    const calls = [];
    const document = {
      querySelector: (s) =>
        s === "#dual-screen-export[open]"
          ? snapshot.open
            ? snapshot
            : null
          : s === ".replay-upload-reminder[open]"
            ? reminder.open
              ? reminder
              : null
            : null,
    };
    const window = { padBackAt: 0 };
    new Function(
      "window",
      "document",
      "performance",
      "screen",
      "modal",
      "go",
      "closeDialog",
      "scheduleAI",
      "removeActions",
      "action",
      "cpuViewer",
      "duelBets",
      "tagUI",
      `${androidBack};window.androidBack()`,
    )(
      window,
      document,
      { now: () => 10000 },
      screen,
      { open: modalOpen },
      (s) => calls.push("go:" + s),
      () => calls.push("closeDialog"),
      () => {},
      () => {},
      (a) => calls.push("action:" + a),
      null,
      null,
      null,
    );
    return { snapshot, reminder, calls };
  };
  let r = run({ exportOpen: true });
  ok(
    r.snapshot.closed === 1 && !r.snapshot.open,
    "Back closes the snapshot window",
  );
  ok(r.calls.length === 0, "and stays on the screen (no main menu)");
  r = run({ exportOpen: true, modalOpen: true });
  ok(
    r.snapshot.closed === 1 && r.calls.length === 0,
    "the snapshot window is closed before a card window under it",
  );
  r = run({ exportOpen: true, reminderOpen: true });
  ok(
    r.reminder.closed === 1 && r.snapshot.open,
    "the replay reminder above it still closes first",
  );
  r = run({ exportOpen: false });
  ok(
    r.calls.join() === "go:title",
    "with no window open Back still goes to the main menu",
  );
  r = run({ exportOpen: false, screen: "settings" });
  ok(r.calls.join() === "action:settings-back", "and Settings still goes back");
  // Controller B: gamepad.js calls back(top dialog) when the right click did nothing (gamepad.js rightClick).
  const back = line(" back:d=>{").trim().replace(/,$/, "");
  const modal = dialog("modal");
  const callback = new Function(
    "modal",
    "escapeTarget",
    "screen",
    "scheduleAI",
    `return ({${back}}).back`,
  )(
    modal,
    () => null,
    "draft",
    () => {},
  );
  const snapshot = dialog("dual-screen-export");
  callback(snapshot);
  ok(snapshot.closed === 1, "B closes the snapshot window");
  // Escape (installEscapeInspection): the topmost window that is not the card window.
  const escape = block("function escapeTarget(){");
  const shot = dialog("dual-screen-export");
  const target = new Function(
    "modal",
    "document",
    "MENU_SCREENS",
    "screen",
    "tagUI",
    "lesson",
    "app",
    "closeDialog",
    `${escape};return escapeTarget()`,
  )(
    { open: false },
    { querySelectorAll: (s) => (s === "dialog[open]" ? [shot] : []) },
    ["draft"],
    "draft",
    null,
    null,
    { querySelectorAll: () => [] },
    () => {},
  );
  ok(
    typeof target === "function",
    "Escape has a target while the snapshot window is open",
  );
  target();
  ok(shot.closed === 1, "Escape closes it");
  ok(
    /showModal\(\)/.test(read("android/web/dual-screen-host.js")),
    "the snapshot window is modal, so it is the top layer B and Escape see",
  );
  // Opening it again right after Back: the closed window may still wait for its close event (seen in a background
  // tab), and it must not block the next one.
  const { showSnapshotExport } = await import("./web/dual-screen-host.js");
  const body = [];
  const el = (tag) => {
    const e = {
      tag,
      id: "",
      open: false,
      children: [],
      attrs: {},
      append(...k) {
        e.children.push(...k);
      },
      setAttribute(k, v) {
        e.attrs[k] = v;
      },
      addEventListener() {},
      showModal() {
        e.open = true;
      },
      close() {
        e.open = false;
      },
      remove() {
        const i = body.indexOf(e);
        if (i >= 0) body.splice(i, 1);
      },
    };
    return e;
  };
  const doc = {
    querySelector: () => null,
    getElementById: (id) => body.find((e) => e.id === id) || null,
    createElement: el,
    body: { append: (e) => body.push(e) },
  };
  const snap = () => ({ screen: "draft", deck: [], inventory: [], offers: [] });
  showSnapshotExport(snap, () => true, doc);
  ok(body.length === 1 && body[0].open, "the window opens");
  showSnapshotExport(snap, () => true, doc);
  ok(body.length === 1, "not twice while it is open");
  body[0].close();
  showSnapshotExport(snap, () => true, doc);
  ok(
    body.length === 1 && body[0].open,
    "closed but not yet removed: a new one opens in its place",
  );
}

// --- 2. The Dual screens switch ----------------------------------------------------------------------------------------
{
  const setting = block("function dualScreenSetting(){");
  const toggle = (title, desc, attr, on) =>
    `<label class="set-row"><span class="set-text"><b>${title}</b><small>${desc}</small></span><input type="checkbox" ${attr}${on ? " checked" : ""}></label>`;
  const show = (bridge) =>
    new Function(
      "dualBridge",
      "settingToggle",
      `${setting};return dualScreenSetting()`,
    )(bridge, toggle);
  ok(
    show(null) === "",
    "no bridge (one screen on the web, Firefox, the Linux app): no switch",
  );
  const android = (second, on) => ({
    supported: () => second,
    enabled: () => on,
    available: () => false,
    setEnabled() {},
    publish() {},
  });
  ok(show(android(false, false)) === "", "Android with one screen: no switch");
  let html = show(android(true, true));
  ok(
    /<b>Dual screens<\/b>/.test(html) && /data-dual-screen checked/.test(html),
    "Android dual-screen device: the switch, on",
  );
  ok(
    /Shows card details, your run and the duel on your other screen\./.test(
      html,
    ),
    "with its description",
  );
  ok(
    !/data-dual-screen-open/.test(html),
    "Android never shows Open second screen",
  );
  html = show(android(true, false));
  ok(/data-dual-screen>/.test(html), "Android with a monitor: the switch, off");
  const web = (second, on, open) => ({
    web: true,
    supported: () => second,
    enabled: () => on,
    open: () => open,
    available: () => open,
  });
  ok(
    show(web(false, true, false)) === "",
    "web with one monitor: no switch, even if it was on before",
  );
  ok(
    /data-dual-screen-open/.test(show(web(true, true, false))) &&
      /The second-screen window is closed\./.test(show(web(true, true, false))),
    "web, on, window closed: Open second screen",
  );
  ok(
    !/data-dual-screen-open/.test(show(web(true, true, true))),
    "web, on, window open: no extra button",
  );
  ok(
    !/data-dual-screen-open/.test(show(web(true, false, false))),
    "web, off: no extra button",
  );
  ok(
    /function gameplaySettings\(\)\{return dualScreenSetting\(\)\+/.test(
      mobile,
    ),
    "Settings › Gameplay starts with the switch",
  );
  ok(
    /<b>\$\{title\}<\/b>/.test(line("const settingToggle=")),
    "settingToggle shows the title as given (the test stub matches it)",
  );
  // The real web bridge on one monitor says unsupported, so the switch stays hidden.
  const { createWebBridge, webScreensSupported } =
    await import("./web/dual-screen-web.js");
  const oneScreen = {
    screen: { isExtended: false },
    getScreenDetails: async () => ({ screens: [] }),
    open: () => null,
    addEventListener() {},
    removeEventListener() {},
    location: { origin: "https://x.test" },
    top: null,
  };
  oneScreen.top = oneScreen;
  ok(webScreensSupported(oneScreen) === false, "one monitor: unsupported");
  const bridge = createWebBridge({
    win: oneScreen,
    load: () => true,
    save() {},
    notify() {},
    changed() {},
  });
  ok(show(bridge) === "", "one monitor: the real web bridge hides the switch");
  const twoScreens = { ...oneScreen, screen: { isExtended: true } };
  twoScreens.top = twoScreens;
  ok(webScreensSupported(twoScreens) === true, "two monitors: supported");
  ok(
    webScreensSupported({ ...twoScreens, ShadowDesktop: {} }) === false,
    "the Windows app (it blocks pop-up windows) hides the switch",
  );
}

// --- 3. One screen costs nothing ---------------------------------------------------------------------------------------
{
  ok(
    /const dualBridge=window\.RogueDualNative\|\|\(typeof window\.getScreenDetails==='function'\?createWebBridge\(/.test(
      mobile,
    ),
    "the web bridge is only made where the Window Management API exists",
  );
  const { installDualScreen } = await import("./web/dual-screen-host.js");
  ok(
    installDualScreen({
      read: () => ({}),
      copyText: () => {},
      bridge: null,
      doc: {},
    }) === null,
    "no bridge: the host does nothing",
  );
  ok(
    /onActive:dualSelectionListeners/.test(
      line("installDualScreen({read:readDualSnapshot"),
    ),
    "the card-selection listeners follow the companion being active",
  );
  ok(
    /if\(!dualActive\)return/.test(mobile) ||
      /function dualSelectionListeners\(on\)/.test(mobile),
    "selection tracking only while active",
  );
  const css = read("android/web/dual-screen.css");
  ok(
    /max-width: 480px/.test(css) && /has-run-snapshot/.test(css),
    "narrow headers make room for the icon",
  );
  ok(
    /href="dual-screen\.css"/.test(read("android/web/index.html")),
    "index.html loads dual-screen.css",
  );
}

// --- 4. Translations -----------------------------------------------------------------------------------------------------
{
  const { PANEL_TEXT } = await import("./web/dual-screen-model.js");
  const texts = new Set([
    ...PANEL_TEXT,
    "Dual screens",
    "Shows card details, your run and the duel on your other screen.",
    "The second-screen window is closed.",
    "Open second screen",
    "Copy snapshot",
    "Copy deck & run snapshot",
    "Review the text below. Copy it into any chat or notes app. Nothing is sent automatically.",
    "Game snapshot",
    "Copy",
    "Close",
    "Copied to clipboard.",
    "Select and copy the text manually.",
  ]);
  for (const m of mobile.matchAll(/(blocked|denied|closed):'([^']+)'/g))
    if (/second.screen|Second screen/i.test(m[2])) texts.add(m[2]);
  ok(texts.size >= 70, `${texts.size} texts`);
  const catalog = new Set(
    JSON.parse(read("data/i18n/catalog.json"))
      .filter((r) => r.group === "ui")
      .map((r) => r.en),
  );
  const missing = [];
  for (const lang of [
    "de",
    "es",
    "fr",
    "it",
    "pt",
    "ja",
    "ko",
    "zh",
    "zh-tw",
    "ar",
  ]) {
    const table = JSON.parse(read(`data/i18n/ui/${lang}.json`)),
      bundle = JSON.parse(read(`android/web/i18n/${lang}.json`)).ui;
    for (const text of texts) {
      if (!table[text]) missing.push(`${lang} table: ${text}`);
      if (!bundle[text]) missing.push(`${lang} bundle: ${text}`);
    }
  }
  for (const text of texts)
    if (!catalog.has(text)) missing.push(`catalog: ${text}`);
  ok(
    missing.length === 0,
    "missing translations:\n" + missing.slice(0, 20).join("\n"),
  );
}

// --- 5. Which second screens turn on by themselves (Java) ------------------------------------------------------------------
{
  const jdk = path.join(root, "dependencies/android/jdk");
  const bin = fs.existsSync(jdk)
    ? fs
        .readdirSync(jdk)
        .map((d) => path.join(jdk, d, "bin"))
        .find(
          (d) =>
            fs.existsSync(path.join(d, "javac.exe")) ||
            fs.existsSync(path.join(d, "javac")),
        )
    : null;
  const jar = path.join(
    root,
    "dependencies/android/sdk/android-35/android.jar",
  );
  if (!bin || !fs.existsSync(jar))
    console.log("SKIP Java display check: no bundled JDK / android.jar");
  else {
    const out = fs.mkdtempSync(path.join(root, "temp", "dual-java-"));
    try {
      const check = path.join(out, "DualScreenKindCheck.java");
      fs.writeFileSync(
        check,
        `package com.shadowrun.game;
public class DualScreenKindCheck {
  static int failures;
  static void expect(int got, int want, String what) { if (got != want) { failures++; System.out.println("FAIL " + what + ": " + got + " != " + want); } }
  public static void main(String[] args) {
    int B = DualScreenCompanion.BUILT_IN, E = DualScreenCompanion.EXTERNAL, N = DualScreenCompanion.NOT_USABLE;
    expect(DualScreenCompanion.kind(1, "Built-in Screen", false), B, "an internal second panel is built in");
    expect(DualScreenCompanion.kind(1, "Screen-2", false), B, "the Thor's panel, typed internal");
    expect(DualScreenCompanion.kind(0, "Screen-2", false), B, "the Thor's panel when the type is hidden");
    expect(DualScreenCompanion.kind(2, "screen-2", false), B, "the Thor's panel reported as external");
    expect(DualScreenCompanion.kind(2, "HDMI Screen", false), E, "HDMI");
    expect(DualScreenCompanion.kind(0, "HDMI Screen", false), E, "unknown type, other name");
    expect(DualScreenCompanion.kind(3, "Living room TV", false), E, "wireless cast");
    expect(DualScreenCompanion.kind(4, "Overlay #1", false), E, "developer overlay");
    expect(DualScreenCompanion.kind(5, "Screen-2", false), E, "a virtual display with the Thor's name");
    expect(DualScreenCompanion.kind(1, "Screen-2", true), N, "a private display");
    expect(DualScreenCompanion.typeFromText("DisplayInfo{\\"Screen-2\\", displayId 2, type INTERNAL, address {port=1}}"), 1, "toString INTERNAL");
    expect(DualScreenCompanion.typeFromText("DisplayInfo{\\"HDMI Screen\\", type EXTERNAL, state ON}"), 2, "toString EXTERNAL");
    expect(DualScreenCompanion.typeFromText("type WIFI"), 3, "WIFI");
    expect(DualScreenCompanion.typeFromText("type OVERLAY"), 4, "OVERLAY");
    expect(DualScreenCompanion.typeFromText("type VIRTUAL"), 5, "VIRTUAL");
    expect(DualScreenCompanion.typeFromText("subtype INTERNAL"), 0, "only the type field");
    expect(DualScreenCompanion.typeFromText(null), 0, "nothing");
    System.out.println(failures == 0 ? "OK 17" : "FAILED " + failures);
    System.exit(failures == 0 ? 0 : 1);
  }
}
`,
      );
      const javac = spawnSync(
        path.join(bin, "javac"),
        [
          "-source",
          "8",
          "-target",
          "8",
          "-encoding",
          "UTF-8",
          "-nowarn",
          "-Xlint:-options",
          "-classpath",
          jar,
          "-d",
          out,
          path.join(
            root,
            "android/src/com/shadowrun/game/DualScreenCompanion.java",
          ),
          check,
        ],
        { encoding: "utf8" },
      );
      ok(
        javac.status === 0,
        "DualScreenCompanion.java compiles:\n" + javac.stderr,
      );
      const java = spawnSync(
        path.join(bin, "java"),
        [
          "-cp",
          [out, jar].join(path.delimiter),
          "com.shadowrun.game.DualScreenKindCheck",
        ],
        { encoding: "utf8" },
      );
      ok(
        java.status === 0 && /OK 17/.test(java.stdout),
        "display kinds:\n" + java.stdout + java.stderr,
      );
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  }
}
console.log(
  `PASS ${checks} checks: Back/B/Escape close the snapshot window, the Dual screens switch only with a second screen, one screen runs nothing, 10 languages, display kinds.`,
);
