// Used by mobile.js and background-assets.js.
// Every opponent duels in front of one backdrop, spread evenly across the eight. Keyed by name, so alternate
// forms of an opponent share theirs. android/test_opponent_backgrounds.mjs keeps this complete and even.
// scene id (also the assets/backgrounds/<scene>.jpg name and the data-scene value in vector-backgrounds.css) -> opponent display names. A name missing here falls back to "duel".
const SCENES = {
  duel: [
    "Yami Bakura",
    "Ryou Bakura",
    "Bonz",
    "PaniK",
    "Weevil Underwood",
    "Weevil's helper",
    "The Masked Beast",
    "Sussyboy",
    "Boner",
    "Joeyboy",
    "Man i forgor",
  ],
  "duel-summoning": [
    "Yami Yugi",
    "Dark Magician",
    "Dartz",
    "Rafael",
    "Valon",
    "Alister",
    "Arkana",
    "Lumis and Umbra",
    "Paradox Brothers",
    "Darkbishop Archfiend",
    "Yami Alexander",
  ],
  "duel-glyphs": [
    "Ishizu Ishtar",
    "Odion",
    "Marik Ishtar",
    "Shadi",
    "Aknadin",
    "Shimon Muran / Simon",
    "Mahad",
    "Anubis",
    "Obelisk the Tormentor",
    "Kisara",
    "Arthur Hawkins",
  ],
  "duel-embers": [
    "Zorc Necrophades",
    "Yami Marik",
    "Thestalos",
    "Bandit Keith",
    "Joey Wheeler",
    "Rex Raptor",
    "Strings",
    "Breaker",
    "Stepdad",
    "Sid",
  ],
  "duel-stars": [
    "Seto Kaiba",
    "Mokuba Kaiba",
    "Noah Kaiba",
    "Roland",
    "Dueling Engine",
    "Leon von Schroeder",
    "Siegfried von Schroeder",
    "Level 5 Survivor",
    "Seeker",
    "Copycat",
  ],
  "duel-aurora": [
    "Mai Valentine",
    "Harpie Lady Sisters",
    "Cecelia Pegasus",
    "Serenity Wheeler",
    "Tea Gardner",
    "Rebecca Hawkins",
    "Maximillion Pegasus",
    "Amazoness Paladin",
    "Princess Adena",
    "Maya HeHee",
  ],
  "duel-ripples": [
    "Mako Tsunami",
    "Espa Roba",
    "Tristan Taylor",
    "Solomon Muto",
    "Lady Ninja Yae",
    "Cosy",
    "Kemo",
    "Leichter",
    "Nezbitt",
    "Crump",
  ],
  "duel-rays": [
    "Yugi Muto",
    "Duke Devlin",
    "Gansley",
    "Johnson",
    "Big Y",
    "Millerino",
    "Yang",
    "Two Boys 1 Deck",
    "Test 1",
    "Ojama King",
  ],
};
// name -> scene lookup.
const byName = new Map(
  Object.entries(SCENES).flatMap(([scene, names]) =>
    names.map((name) => [name, scene]),
  ),
);
// The scene names, in order (used by background-assets.js and the gallery in mobile.js).
export const duelScenes = Object.keys(SCENES);
// The backdrop scene for an opponent name.
export const opponentScene = (name) => byName.get(name) || "duel";
// A mod can pick an opponent's backdrop (characters.json "duel_background" on a new character, or "duel_backgrounds"
// for any opponent; user, Dec 15: "change the duel background for each opponent in the modmaker"): one of the eight
// scenes above, or a picture of the mod, returned as {picture: "assets/..."} for the caller to look up. Anything else
// keeps the game's own backdrop.
const PICTURE = /^[^"'\\()<>:\n\r]+\.(png|jpe?g|webp|gif|avif)$/i;
export function duelBackgroundOf(character) {
  const value = character?.duel_background;
  if (typeof value === "string") {
    if (Object.hasOwn(SCENES, value)) return value;
    const path = value.replace(/^assets\//, "");
    if (PICTURE.test(path) && !path.split("/").includes(".."))
      return { picture: "assets/" + path };
  }
  return opponentScene(character?.name);
}
