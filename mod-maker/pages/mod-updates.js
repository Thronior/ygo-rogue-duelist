// Mod info page: patch notes and updates (the game's android/web/src/mods/mod-updates.js, user 2026-12-09).
// mod.json "changelog" ([{version, date, notes: [...]}]) is shown in the game's "What's new in <mod> v<version>" window
// after an update. "updateUrl" must be on GitHub (user 2026-12-09: "Keep GitHub only"; the game's CSP reaches
// api.github.com and gh-proxy.org only): the mod's repository (the game reads its latest release: tag = version,
// attached .zip = the mod) or an update file on GitHub {"version", "url" (a ZIP on GitHub), "notes", "sha256"}.
// "Get the release ZIP" / "Write the update file" export the mod once and download what to upload.
// Writes mod.json fields "changelog" and "updateUrl" (the game's mod-format.js checkManifest keeps them; the names
// must not change). Imported for its side effect and for updateFields by schemas.js.
import { project, exportZip, CHECKS } from "../store.js";
import { el } from "../form.js";
import { toast } from "../ui.js";

// Today as YYYY-MM-DD, the default date of a new patch-notes entry.
const today = () => new Date().toISOString().slice(0, 10);
// The mod.json object of the open project.
const manifest = () => project.files["mod.json"] || {};
// localStorage key: {<mod id>: the address the release ZIP will be uploaded to}, kept between visits (not part of the
// mod). The name must stay so authors keep their addresses.
const ZIP_KEY = "ygo-mod-maker-update-zip";
// The saved {mod id: ZIP address} map ({} when missing or unreadable).
const zipAddresses = () => {
  try {
    return JSON.parse(localStorage.getItem(ZIP_KEY) || "{}") || {};
  } catch {
    return {};
  }
};
// Bytes as lowercase hex (for the update file's sha256)
const hex = (buffer) =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
// The same rules as the game's mod-updates.js updateSource.
const GITHUB_FILE =
  /^https:\/\/(github\.com|[\w-]+\.githubusercontent\.com)\/\S+$/i;
// [url, owner, repo] for a GitHub repository address (or its releases / api releases/latest address), else null.
const repoOf = (url) =>
  /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/releases(?:\/latest)?)?\/?$/i.exec(
    String(url || ""),
  ) ||
  /^https:\/\/api\.github\.com\/repos\/([\w.-]+)\/([\w.-]+)\/releases\/latest\/?$/i.exec(
    String(url || ""),
  );
// True for a repository address or a file on GitHub (the only update sources the game accepts).
const onGitHub = (url) => !!repoOf(url) || GITHUB_FILE.test(String(url || ""));
// Downloads a Blob as a file by clicking a temporary link.
function save(name, blob) {
  const link = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(link);
  link.click();
  link.remove();
}

// The notes of a version, one per line.
const notesField = {
  key: "_notes",
  type: "custom",
  render: (entry, rerender, changed) => {
    const box = el("textarea", { rows: 4, placeholder: "One change per line" });
    box.value = (entry.notes || []).join("\n");
    box.oninput = () => {
      const lines = box.value
        .split("\n")
        .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
        .filter(Boolean);
      if (lines.length) entry.notes = lines;
      else delete entry.notes;
      changed?.();
    };
    return el(
      "div",
      { class: "field wide" },
      el("label", { text: "What changed" }),
      box,
    );
  },
};

// Exports the mod and downloads what the author must upload. Repository address: just the release ZIP. Update-file
// address: the ZIP plus the update file {version, url, notes, sha256} (the game checks the ZIP against sha256).
// Throws a message for the author when an address is missing.
async function writeUpdateFile(changed) {
  const modJson = manifest(),
    zipURL = String(zipAddresses()[modJson.id] || "").trim();
  if (!onGitHub(modJson.updateUrl))
    throw Error(
      "Fill in the update address first: your GitHub repository (https://github.com/you/my-mod) or an update file on GitHub.",
    );
  const repo = repoOf(modJson.updateUrl);
  if (repo) {
    const blob = await exportZip(),
      name = `${modJson.id}-${modJson.version || "1.0.0"}.zip`;
    save(name, blob);
    toast(
      `Downloaded ${name}. On GitHub, make a release in ${repo[1]}/${repo[2]} tagged v${modJson.version || "1.0.0"}, attach ${name}, and paste this version's notes as its text.`,
      { level: "ok", seconds: 12 },
    );
    changed?.();
    return;
  }
  if (!GITHUB_FILE.test(zipURL))
    throw Error(
      "Fill in where the ZIP will be on GitHub (https://github.com/...).",
    );
  const blob = await exportZip(),
    bytes = new Uint8Array(await blob.arrayBuffer());
  const sha256 = hex(await crypto.subtle.digest("SHA-256", bytes));
  const entry = (modJson.changelog || []).find(
    (release) => String(release.version) === String(modJson.version),
  );
  const update = {
    version: String(modJson.version || "1.0.0"),
    url: zipURL,
    notes: (entry?.notes || []).join("\n"),
    sha256,
  };
  const zipName =
    decodeURIComponent(zipURL.split("/").pop().split("?")[0]) ||
    `${modJson.id}-${modJson.version}.zip`;
  const jsonName =
    decodeURIComponent(
      String(modJson.updateUrl).split("/").pop().split("?")[0],
    ) || `${modJson.id}.json`;
  save(zipName, blob);
  save(
    jsonName,
    new Blob([JSON.stringify(update, null, 2) + "\n"], {
      type: "application/json",
    }),
  );
  toast(
    `Downloaded ${zipName} and ${jsonName}. Upload both: the ZIP to ${zipURL}, the update file to ${modJson.updateUrl}.`,
    { level: "ok", seconds: 10 },
  );
  changed?.();
}

// Fields for the "Mod info" page (schemas.js EDITORS, after the mod's options).
export function updateFields({ changed }) {
  return [
    { type: "section", label: "Patch notes and updates", icon: "export" },
    {
      key: "changelog",
      label: "Patch notes",
      type: "list",
      itemLabel: "Version",
      addLabel: "Add a version",
      make: () => ({
        version: manifest().version || "1.0.0",
        date: today(),
        notes: [],
      }),
      fields: [
        {
          key: "version",
          label: "Version",
          type: "text",
          placeholder: "1.1.0",
        },
        { key: "date", label: "Date", type: "text", placeholder: today() },
        {
          ...notesField,
          render: (entry, rerender) =>
            notesField.render(entry, rerender, changed),
        },
      ],
      title: (entry) =>
        `v${entry.version || "?"}${entry.date ? " · " + entry.date : ""}`,
      hint: 'Players see the notes of every version since theirs once, after the update is installed ("What\'s new in ...").',
    },
    {
      key: "updateUrl",
      label: "Update address (GitHub)",
      type: "text",
      placeholder: "https://github.com/you/my-mod",
      hint: 'Updates come from GitHub only. Easiest: your mod\'s GitHub repository; publish each version as a release tagged v1.2.0 with the mod ZIP attached. Or an update file on GitHub. The game checks once a day and offers newer versions in its Mod Manager (or installs them, if the player turned on "Update automatically").',
    },
    {
      key: "_updateFile",
      type: "custom",
      render: () => {
        const modJson = manifest(),
          repo = repoOf(modJson.updateUrl),
          zip = el("input", {
            type: "text",
            placeholder: `https://github.com/you/${modJson.id || "my-mod"}/releases/download/v${modJson.version || "1.0.0"}/${modJson.id || "my-mod"}.zip`,
          });
        zip.value = zipAddresses()[modJson.id] || "";
        zip.onchange = () => {
          const all = zipAddresses();
          all[modJson.id] = zip.value.trim();
          localStorage.setItem(ZIP_KEY, JSON.stringify(all));
        };
        const button = el("button", {
          type: "button",
          class: "primary",
          text: repo ? "Get the release ZIP…" : "Write the update file…",
          onclick: async () => {
            button.disabled = true;
            try {
              zip.onchange();
              await writeUpdateFile(changed);
            } catch (error) {
              toast(error.message, { level: "error" });
            } finally {
              button.disabled = false;
            }
          },
        });
        if (repo)
          return el(
            "div",
            { class: "field wide" },
            el("div", { class: "row wrap" }, button),
            el("small", {
              class: "hint",
              text: `Exports the mod as it is now. Make a GitHub release in ${repo[1]}/${repo[2]} tagged v${modJson.version || "1.0.0"} and attach the ZIP; its text becomes the update notes. Raise the version and add its notes first.`,
            }),
          );
        return el(
          "div",
          { class: "field wide" },
          el("label", { text: "Where this version's ZIP will be on GitHub" }),
          zip,
          el("div", { class: "row wrap" }, button),
          el("small", {
            class: "hint",
            text: "Exports the mod as it is now and downloads the ZIP and the update file (version, ZIP address, this version's notes and the ZIP's SHA-256). Raise the version and add its notes first.",
          }),
        );
      },
    },
  ];
}

// Checks before export (added to store.js's CHECKS list when this file loads): the update address is on GitHub; the
// current version has notes when others do.
CHECKS.push((files, err, warn) => {
  const modJson = manifest();
  if (modJson.updateUrl && !onGitHub(modJson.updateUrl))
    err(
      "Mod info: the update address must be on GitHub (your repository, https://github.com/you/my-mod, or a file on GitHub); the game cannot reach other sites.",
    );
  if (
    (modJson.changelog || []).length &&
    !(modJson.changelog || []).some(
      (release) => String(release.version) === String(modJson.version),
    )
  )
    warn(`Mod info: the patch notes have no entry for v${modJson.version}.`);
});
