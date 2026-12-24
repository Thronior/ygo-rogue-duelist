// A code mod's JavaScript entry: the default export receives the game's mod API (docs/modding/DESIGN.md).
export default function start(api) {
  globalThis.codeTestModRan = api.mod.id;
  api.on("ready", () => api.showText(`${api.mod.name} is on`, 3));
}
