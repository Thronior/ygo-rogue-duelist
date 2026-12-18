// The client boots in a browser: every module loads, Python starts and the title screen shows this build's version.
import fs from "node:fs";
import { test, expect } from "@playwright/test";

const VERSION = fs
  .readFileSync(new URL("../../VERSION", import.meta.url), "utf8")
  .trim();

test("boots to the title screen with this build's version", async ({
  page,
}) => {
  const errors = [],
    missing = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400)
      missing.push(`${response.status()} ${response.url()}`);
  });

  await page.goto("/");
  // A fresh browser is asked once whether to preload music and backgrounds (startup-choice.js).
  await page.getByRole("button", { name: "Start sooner" }).click();
  // The bottom-left version label of the main menu (src/generated/replay-version.js, written by the build).
  await expect(page.locator(".title-version")).toHaveText(`v${VERSION}`);
  await expect(
    page.getByRole("heading", { name: "Could not start" }),
  ).toHaveCount(0);

  expect(missing, "requests that failed").toEqual([]);
  expect(errors, "errors on the page").toEqual([]);
});
