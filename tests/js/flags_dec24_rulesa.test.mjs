// Review Dec 24 (rulesa): rules bugs from the flags and Discord after v0.2.67.
//  5. Ocean Dominion (Discord Nocturne): the relic placed Umi in the player's Field Zone while the CPU's Field Spell was
//     face-up, and both stayed active. The game duels under Master Rule 1 (DUEL_1_FIELD: 1 Field Spell on the whole field),
//     so the opponent's is destroyed by the game rule first, as Duel.ActivateFieldSpell does (relic_fusions.nov29).
//  9. The hand's "On the field" figure (Discord Xaddgx) left out Nightmare Penguin's 200 ATK for WATER monsters, and
//     Fairy King Truesdale's 500 ATK/DEF for Plants while it is in Defense Position (smart_policy.ownMonsterAura).
// 10. Japanese names on (Discord snezhinkas): "Win a run with Bonz" kept the dub name, as only whole text runs were
//     swapped (i18n.originalNamesInside).
// 14. Flag 254b9d85: a randomized "place the opponent's monster destroyed by this card on top of their Deck" (Magical
//     Merchant) left it in the GY: a monster in the GY no longer relates to the battle (randomizer.lua decktop_battle_target).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, L } from "../../android/web/src/engine/duel.js";
import { smartContext } from "../../android/web/src/ai/smart_policy.js";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const json = (p) =>
  JSON.parse(
    fs.readFileSync(path.join(ROOT, p), "utf8").replace(/^\uFEFF/, ""),
  );
const meta = json("android/web/public/content.json");
const cards = [...meta.cards, ...(meta.tokenCards || [])];
const id = (name) => meta.cards.find((c) => c.name === name).id;
const KURIBOH = id("Kuriboh");
const UMI = id("Umi");
const SZONE = 0x08;
const GRAVE = 0x10;

const script = (keys) =>
  execFileSync(
    path.join(ROOT, "python/python.exe"),
    [
      "-B",
      "-c",
      "import sys;sys.path.insert(0,'game');import game_path;game_path.install();import passives\n" +
        `sys.stdout.write(passives.script({'curses':[],'challenge_level':0,'character':0,'artifacts':${JSON.stringify(keys)}},telemetry=False))`,
    ],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 },
  );

// Places cards before the duel starts.
function withCards(duel, list) {
  const core = duel.core,
    startDuel = core.startDuel;
  core.startDuel = function (h) {
    core.startDuel = startDuel;
    for (const c of list)
      core.duelNewCard(h, { team: c.controller, duelist: 0, ...c });
    return startDuel.call(this, h);
  };
}
const codes = (duel, p, l) =>
  duel
    .query(p, l)
    .filter(Boolean)
    .map((c) => c.code);

describe("Ocean Dominion follows the one Field Spell rule", () => {
  for (const name of ["Yami", "The Seal of Orichalcos"])
    it(`the opponent's ${name} is destroyed when Umi is placed`, async () => {
      const field = id(name);
      const duel = await new MobileDuel(cards).init([
        json("android/web/public/engine-data.json"),
        json("android/web/public/scripts.json"),
      ]);
      withCards(duel, [
        {
          controller: 1,
          owner: 1,
          code: field,
          location: SZONE,
          sequence: 5,
          position: 1,
        },
      ]);
      duel.start(
        [UMI, ...Array(39).fill(KURIBOH)],
        Array(40).fill(KURIBOH),
        8000,
        8000,
        5,
        5,
        [],
        [],
        script(["ocean_dominion"]),
      );
      expect(codes(duel, 0, SZONE)).toContain(UMI);
      expect(codes(duel, 1, SZONE)).not.toContain(field);
      expect(codes(duel, 1, GRAVE)).toContain(field);
    });
});

// A board without a core: query answers from the zones below (as flags_dec23c_cpu's board()).
function board() {
  const data = json("android/web/public/engine-data.json");
  const e = new MobileDuel(cards);
  Object.assign(e, {
    data,
    lp: [8000, 8000],
    turn: 3,
    player: 0,
    phase: 4,
    events: [],
    visuals: [],
    pendingSummons: [],
    activeChain: [],
    aiModifiers: { activeRelics: [[], []], statRelics: [[], []] },
  });
  const zones = [{}, {}];
  e.query = (s, l) => {
    const z = zones[s][l] || [];
    return l === L.MZONE || l === L.SZONE
      ? Array.from(
          { length: l === L.MZONE ? 5 : 6 },
          (_, i) => z.find((c) => c.sequence === i) || null,
        )
      : z;
  };
  const put = (cardName, loc, position = loc === L.MZONE ? 1 : 0) => {
    const list = zones[0][loc] || (zones[0][loc] = []);
    const code = id(cardName),
      d = data[code] || {};
    const c = {
      code,
      controller: 0,
      owner: 0,
      location: loc,
      sequence: list.length,
      position,
      attack: d.attack,
      defense: d.defense,
      level: d.level,
      attribute: d.attribute,
      race: d.race,
      status: 0,
    };
    list.push(c);
    return c;
  };
  return { put, ctx: () => smartContext(e, 0, L) };
}

describe("The hand's On the field figure counts our monsters' boosts", () => {
  it("Nightmare Penguin gives WATER monsters 200 ATK, itself included", () => {
    const b = board();
    b.put("Nightmare Penguin", L.MZONE);
    const flying = b.put("Flying Penguin", L.HAND),
      second = b.put("Nightmare Penguin", L.HAND),
      flower = b.put("Abyss Flower", L.HAND);
    const ctx = b.ctx();
    expect(ctx.projectedAttack(flying, { equips: false })).toBe(1400);
    // Two face-up Nightmare Penguins: 900 + 200 + 200.
    expect(ctx.projectedAttack(second, { equips: false })).toBe(1300);
    expect(ctx.projectedAttack(flower, { equips: false })).toBe(750);
  });
  it("Fairy King Truesdale in Defense Position gives Plants 500 ATK and DEF", () => {
    const b = board();
    b.put("Fairy King Truesdale", L.MZONE, 4);
    const flower = b.put("Abyss Flower", L.HAND);
    const ctx = b.ctx();
    expect(ctx.projectedAttack(flower, { equips: false })).toBe(1250);
    expect(ctx.projectedDefense(flower, { equips: false })).toBe(900);
    const attack = board();
    attack.put("Fairy King Truesdale", L.MZONE, 1);
    const other = attack.put("Abyss Flower", L.HAND);
    expect(attack.ctx().projectedAttack(other, { equips: false })).toBe(750);
  });
});

describe("Japanese names also replace a duelist named inside a sentence", () => {
  it("English, German and Korean unlock texts use the original name", async () => {
    globalThis.MutationObserver ??= class {
      observe() {}
      disconnect() {}
    };
    // translateTree is given no body; the page is not under test.
    globalThis.document ??= {
      documentElement: {},
      head: null,
      body: null,
      title: "",
      createTreeWalker: () => ({ nextNode: () => null }),
    };
    globalThis.NodeFilter ??= { SHOW_TEXT: 4 };
    globalThis.fetch = async (url) => ({
      ok: true,
      json: async () =>
        json(`android/web/public/${String(url).replace(/^\.?\//, "")}`),
    });
    const i18n = await import("../../android/web/src/core/i18n.js");
    const { japaneseNames } =
      await import("../../android/web/src/campaign/character-names.js");
    i18n.setJapaneseNames(true, japaneseNames);
    await i18n.setLanguage("en", { remember: false });
    expect(i18n.t("Win a run with Bonz")).toBe(
      "Win a run with Ghost Kotsuzuka",
    );
    expect(i18n.t("Bonz")).toBe("Ghost Kotsuzuka");
    // A card name with a duelist's word in it stays.
    expect(i18n.t("Dragon Seeker")).toBe("Dragon Seeker");
    await i18n.setLanguage("de", { remember: false });
    expect(i18n.t("Win a run with Bonz")).toBe(
      "Gewinne einen Durchlauf mit Ghost Kotsuzuka.",
    );
    await i18n.setLanguage("ko", { remember: false });
    expect(i18n.t("Win a run with Bonz")).toBe(
      "고스트 코츠즈카와 함께 런에서 승리하기.",
    );
    i18n.setJapaneseNames(false);
    expect(i18n.t("Win a run with Bonz")).toBe(
      "해골수스와 함께 런에서 승리하기.",
    );
  });
});

describe("Randomized: the monster this card destroyed goes on top of their Deck", () => {
  it("Magical Merchant's piece moves the destroyed monster from the GY to the Deck top", async () => {
    const { M, R, I, B } = await import("../../android/web/src/engine/duel.js");
    const { installRandomCards } =
      await import("../../android/web/src/replays/replays.js");
    const CODE = 191000646,
      data = {
        code: CODE,
        alias: 0,
        setcodes: [],
        type: 33,
        level: 4,
        attribute: 16,
        race: "32",
        attack: 2300,
        defense: 1700,
        lscale: 0,
        rscale: 0,
        link_marker: 0,
      };
    const scripts = json("android/web/public/scripts.json");
    scripts["randomizer.lua"] = fs
      .readFileSync(
        path.join(ROOT, "assets/data/randomizer/randomizer.lua"),
        "utf8",
      )
      .replace(/^\uFEFF/, "");
    const e = await new MobileDuel(cards).init([
      json("android/web/public/engine-data.json"),
      scripts,
    ]);
    // The piece as flag 254b9d85's card has it.
    installRandomCards(e, {
      randomCards: [
        {
          card: {
            id: CODE,
            name: "Magical Merchant",
            desc: "If this card destroys an opponent's monster by battle: You can place the monster this card destroyed on top of your opponent's Deck, then this card permanently gains 1000 ATK.",
            type: "Effect Monster",
            race: "Machine",
            attribute: "LIGHT",
            level: 4,
            atk: 2300,
            defense: 1700,
            strings: Array(16).fill(""),
          },
          data,
          script: `if not Randomizer then Duel.LoadScript("randomizer.lua") end
local s,id=GetID()
s.rand={slot="m_main",frame="effect",effects={{conds={{k="battle_destroying"}},costs={},acts={{k="decktop_battle_target"},{k="self_atk_permanent",n=1000}},limits={},others={}}}}
function s.initial_effect(c) Randomizer.BuildReal(c,s,id) end`,
        },
      ],
    });
    // Their Flying Penguin waits face-up on the field; their Deck holds only Mystical Elf.
    const PENGUIN = id("Flying Penguin"),
      ELF = id("Mystical Elf");
    withCards(e, [
      {
        controller: 1,
        owner: 1,
        code: PENGUIN,
        location: 0x04,
        sequence: 2,
        position: 1,
      },
    ]);
    let st = e.start(
      Array(40).fill(CODE),
      Array(40).fill(ELF),
      8000,
      8000,
      5,
      7,
    );
    let attacked = false;
    for (let i = 0; i < 400 && !st.finished && e.turn <= 3; i++) {
      const m = e.pending;
      if (!m) break;
      let a;
      if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
        if (e.turn === 1 && m.summons?.length)
          a = { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: 0 };
        else if (e.turn === 3 && m.to_bp && !attacked)
          a = { type: R.SELECT_IDLECMD, action: I.TO_BP, index: null };
        else a = { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
      } else if (m.player === 0 && m.type === M.SELECT_BATTLECMD) {
        if (m.attacks?.length && !attacked) {
          attacked = true;
          a = { type: R.SELECT_BATTLECMD, action: B.SELECT_BATTLE, index: 0 };
        } else a = { type: R.SELECT_BATTLECMD, action: B.TO_EP, index: null };
      } else if (m.player === 0 && m.type === M.SELECT_EFFECTYN)
        a = { type: R.SELECT_EFFECTYN, yes: true };
      else a = e.auto();
      st = e.respond(a);
      if (attacked && e.pending?.type === M.SELECT_BATTLECMD) break;
    }
    expect(attacked).toBe(true);
    expect(codes(e, 1, GRAVE)).not.toContain(PENGUIN);
    const deck = e.query(1, 0x01).filter(Boolean);
    expect(deck.at(-1).code).toBe(PENGUIN);
    expect(e.query(0, 0x04).filter(Boolean)[0].attack).toBe(3300);
  });
});
