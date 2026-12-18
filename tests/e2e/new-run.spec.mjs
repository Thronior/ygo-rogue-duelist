// Starting a run: the campaign's Python (game/, under Pyodide) builds the run, its starter boosters and the deck builder.
// Booting imports only part of game/; this goes through the modules a run needs, including the ones imported by name
// at run time (__import__("run_timeline") and others).
import { test, expect } from "@playwright/test";

test("starts a normal run and reaches the deck builder", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto("/");
  // First-run prompts of a fresh browser: preloading (startup-choice.js) and cloud save.
  await page.getByRole("button", { name: "Start sooner" }).click();
  await page.getByRole("button", { name: "Not now" }).click();

  await page.getByRole("button", { name: "New Run" }).click();
  await page.getByRole("button", { name: "Yes, start my run" }).click();
  await expect(
    page.getByRole("heading", { name: "Choose a duelist" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "START RUN" }).click();
  await page.getByRole("button", { name: "Start a normal run" }).click();
  await page.getByRole("button", { name: /^Slot 1 Empty/ }).click();

  await expect(
    page.getByRole("heading", { name: "Build your deck" }),
  ).toBeVisible();
  // The run's starter boosters are waiting to be opened.
  await expect(page.getByRole("button", { name: "Open pack" })).toBeVisible();

  expect(errors, "errors on the page").toEqual([]);
});
