// Dec 25 (Discord: "would be nice if the mod menu had a section with mod-related messages and download progress bars"):
// mod work shows in the Mods window (mod-status.js) with a bar and its step, and its messages stay until dismissed.
// While the window is closed they are toasts. Downloads report real byte and card counts.
import { afterEach, describe, expect, it } from "vitest";
import {
  startTask,
  withTask,
  notify,
  dismiss,
  statusInner,
  statusState,
  setFallbackToast,
  failureText,
  STEP,
  STATUS_ID,
} from "../../android/web/src/mods/mod-status.js";
import {
  downloadPictures,
  pictureResultText,
} from "../../android/web/src/mods/mod-card-pictures.js";
import fs from "node:fs";
import {
  downloadModZip,
  setFetch,
} from "../../android/web/src/mods/mod-updates.js";
import { writeZip } from "../../android/web/src/mods/mod-zip.js";

// A stand-in for the open Mods window: its status area inside an open dialog.
function openWindow() {
  const area = { innerHTML: "", closest: () => ({}) };
  globalThis.document = {
    getElementById: (id) => (id === STATUS_ID ? area : null),
  };
  return area;
}
afterEach(() => {
  delete globalThis.document;
  dismiss();
  setFallbackToast(null);
});

describe("mod status area", () => {
  it("is empty while no mod work runs", () => {
    expect(statusState().tasks).toEqual([]);
    expect(statusInner()).toBe("");
  });

  it("draws a task's name, step, real count and bar, or a moving bar without a total", () => {
    const area = openWindow();
    const reading = startTask({
      label: "GX.zip",
      step: STEP.read,
      unit: "files",
    });
    reading.progress(120, 1359);
    expect(area.innerHTML).toContain("<b>GX.zip</b>");
    expect(area.innerHTML).toContain("Reading the ZIP…");
    expect(area.innerHTML).toContain("120 of 1,359 files");
    expect(area.innerHTML).toContain('aria-valuenow="9"');
    const download = startTask({
      label: "owner/mod",
      step: STEP.download,
      unit: "bytes",
    });
    download.progress(3.4 * 1048576, 0);
    expect(area.innerHTML).toContain("3.4 MB");
    expect(area.innerHTML).toContain('class="mod-work-bar unknown"');
    reading.finish();
    download.finish();
    expect(area.innerHTML).toBe("");
  });

  it("keeps messages in the open window until dismissed, once each, with a restart button when asked", () => {
    const area = openWindow();
    notify("GX installed. Restart the game to use it.", {
      kind: "done",
      restart: true,
    });
    notify("GX installed. Restart the game to use it.", { kind: "done" });
    notify("Bad link.", { kind: "error" });
    const { messages } = statusState();
    expect(messages.map((m) => m.text)).toEqual([
      "GX installed. Restart the game to use it.",
      "Bad link.",
    ]);
    expect(area.innerHTML).toContain('data-mod-do="restart"');
    expect(area.innerHTML).toContain("Dismiss all");
    dismiss(messages[0].id);
    expect(statusState().messages.map((m) => m.text)).toEqual(["Bad link."]);
    dismiss();
    expect(statusState().messages).toEqual([]);
  });

  it("toasts while the window is closed and keeps nothing; quiet messages stay silent", () => {
    const toasts = [];
    setFallbackToast((text) => toasts.push(text));
    notify("Mod update ready in Mods.");
    notify("Card pictures: 12 downloaded.", { quiet: true });
    startTask({ label: "GX", step: STEP.install }).finish("GX installed.");
    expect(toasts).toEqual(["Mod update ready in Mods.", "GX installed."]);
    expect(statusState().messages).toEqual([]);
  });

  it("fails a task with its step named, and marks the error reported", async () => {
    openWindow();
    const error = await withTask(
      { label: "big.zip", step: STEP.read, unit: "files" },
      async () => {
        throw Error("the file is damaged");
      },
    ).catch((e) => e);
    expect(error.reported).toBe(true);
    expect(statusState().tasks).toEqual([]);
    expect(statusState().messages[0]).toMatchObject({
      kind: "error",
      text: "big.zip: reading the ZIP failed. The file is damaged.",
    });
    expect(failureText("owner/mod", STEP.download, "GitHub answered 404")).toBe(
      "owner/mod: downloading failed. GitHub answered 404.",
    );
  });
});

describe("real counts from mod work", () => {
  it("counts each card picture tried", async () => {
    const picture = () =>
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "image/jpeg" },
      });
    const seen = [];
    const result = await downloadPictures([1, 2, 3], () => {}, {
      fetchImpl: async () => picture(),
      parallel: 1,
      onProgress: (done, total) => seen.push([done, total]),
    });
    expect(result.got).toBe(3);
    expect(seen).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it("reads a mod download piece by piece, telling the bytes and then the steps", async () => {
    const files = new Map([
      [
        "mod.json",
        new TextEncoder().encode(
          JSON.stringify({ id: "tiny", name: "Tiny", version: "1.0.0" }),
        ),
      ],
    ]);
    const zip = new Uint8Array(await (await writeZip(files)).arrayBuffer());
    const half = Math.floor(zip.length / 2);
    setFetch(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(zip.slice(0, half));
              controller.enqueue(zip.slice(half));
              controller.close();
            },
          }),
          { headers: { "content-length": String(zip.length) } },
        ),
    );
    const steps = [],
      bytes = [];
    const task = {
      step: (name) => steps.push(name),
      progress: (done, total) => bytes.push([done, total]),
    };
    const { info } = await downloadModZip(
      "https://github.com/owner/tiny/releases/download/v1/tiny.zip",
      "",
      task,
    );
    expect(info.manifest.name).toBe("Tiny");
    expect(steps).toEqual([STEP.download, STEP.check, STEP.read, STEP.check]);
    expect(bytes.slice(0, 2)).toEqual([
      [half, zip.length],
      [zip.length, zip.length],
    ]);
  });
});

describe("status texts in every language", () => {
  const LANGS = [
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
    "tr",
    "id",
  ];
  const ui = (lang) =>
    JSON.parse(
      fs.readFileSync(
        new URL(`../../assets/data/i18n/ui/${lang}.json`, import.meta.url),
        "utf8",
      ),
    );

  it("gives the card picture result one of two fixed shapes", () => {
    expect(pictureResultText({ got: 0, missing: 0, left: 0 })).toBe("");
    expect(pictureResultText({ got: 1359, missing: 0, left: 0 })).toBe(
      "Card pictures: 1,359 downloaded.",
    );
    expect(pictureResultText({ got: 12, missing: 1, left: 0 })).toBe(
      "Card pictures: 12 downloaded, 1 not found, 0 left for the next start.",
    );
  });

  it("translates every step (as a step and inside a failure), the counts and the buttons", () => {
    const steps = Object.values(STEP);
    const keys = [
      ...steps.map((step) => `${step}…`),
      ...steps.map((step) => step[0].toLowerCase() + step.slice(1)),
      "{0}: {1} failed. {2}",
      "{0}: {1} failed.",
      "{0} of {1} files",
      "{0} of {1} cards",
      "{0} of {1} mods",
      "{0} of {1} MB",
      "Dismiss all",
      "Dismiss",
      "Card pictures: {0} downloaded.",
      "Card pictures: {0} downloaded, {1} not found, {2} left for the next start.",
    ];
    for (const lang of LANGS) {
      const table = ui(lang);
      expect(
        keys.filter((key) => !table[key]),
        lang,
      ).toEqual([]);
    }
  });
});
