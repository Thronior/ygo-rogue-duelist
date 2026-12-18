const {
  chromium,
} = require("C:/Users/Win/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
const fs = require("fs"),
  path = require("path");
const out =
  "C:/Users/Win/Documents/Codex/2026-09-16/bui/ultimate-collector-screens";
const shots = [];
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: ["--mute-audio", "--disable-features=LocalNetworkAccessChecks"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.on("pageerror", (e) => console.log("PAGE", e.message));
    await page.route("**/multiplayer-config.json", (r) =>
      r.fulfill({ json: { signalingUrl: "http://127.0.0.1:8791" } }),
    );
    await page.route("**/card-assets.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: "export const cardImages=new Map();export async function preloadCards(){}",
      }),
    );
    await page.goto("http://127.0.0.1:4393/");
    await page.waitForFunction(() => window.shadowTest, null, {
      timeout: 60000,
    });
    async function shot(name, label) {
      await page.evaluate(async () => {
        await Promise.all(
          [...document.images]
            .filter(
              (im) =>
                im.getBoundingClientRect().top < innerHeight &&
                im.getBoundingClientRect().bottom > 0,
            )
            .map((im) => {
              im.loading = "eager";
              return im.decode().catch(() => {});
            }),
        );
      });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(out, name + ".png") });
      shots.push({ name, label });
      console.log(label);
    }
    await page.evaluate(() =>
      document.querySelector('[data-menu="0"]').click(),
    );
    await page.waitForTimeout(900);
    await shot("01-menu", "Main menu — Confiscation artwork");
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.dataset.do = "collector";
      document.body.append(b);
      b.click();
      b.remove();
    });
    await page.waitForSelector(".collector-roster");
    await shot("02-introduction", "First visit — collapsible guide");
    await page.setViewportSize({ width: 932, height: 430 });
    await shot(
      "02-introduction-landscape",
      "First visit — landscape guide and import slots",
    );
    await page.setViewportSize({ width: 390, height: 844 });
    for (let i = 0; i < 6; i++) {
      await page.evaluate((i) => {
        document
          .querySelectorAll(".collector-guide-panel")
          .forEach((el, n) => (el.open = n === i));
        document.querySelector(".collector-content").scrollTop = 0;
      }, i);
      await shot(
        "03-guide-" + (i + 1),
        [
          "Bring your collection",
          "Build your decks",
          "Play a match",
          "Rewards and ranks",
          "Permanent defeat",
          "Reconnection and timers",
        ][i],
      );
    }
    await page.evaluate(async () => {
      window.u = shadowTest.collector();
      window.meta = u.content;
      const normals = meta.cards
        .filter((c) => c.type === "Normal Monster" && c.level <= 4)
        .slice(0, 20)
        .map((c) => c.id);
      const side = meta.cards
        .filter((c) => c.type === "Spell Card")
        .slice(0, 5)
        .map((c) => c.id);
      const extra = meta.cards
        .filter((c) => c.data.type & 64)
        .slice(0, 5)
        .map((c) => c.id);
      window.d = {
        id: "preview-yugi",
        token: "preview".repeat(12),
        slot: 1,
        name: "Preview — Yugi",
        character: 0,
        status: "alive",
        wins: 0,
        pool: [...normals, ...normals, ...side, ...extra],
        deck: { main: [...normals, ...normals], side, extra },
        history: [
          {
            room: "PREVW",
            won: true,
            opponent: "Preview — Kaiba",
            reason: "Match victory",
            games: [
              { game: 1, result: "Won", turns: 9 },
              { game: 2, result: "Lost", turns: 12 },
              { game: 3, result: "Won", turns: 7 },
            ],
            cards: side,
          },
        ],
      };
      u.data = {
        duelists: Array.from({ length: 9 }, (_, i) => ({
          ...structuredClone(d),
          id: "preview-" + i,
          slot: i + 1,
          name: [
            "Yugi",
            "Kaiba",
            "Joey",
            "Mai",
            "Pegasus",
            "Ishizu",
            "Bakura",
            "Marik",
            "Tea",
          ][i],
          character: meta.playable[i],
          wins: [0, 1, 2, 3, 4, 0, 1, 3, 4][i],
        })),
      };
      u.duelist = d;
      u.room = null;
      u.mode = "roster";
      u.render();
    });
    await shot("04-roster", "Nine imported duelists — all five rank styles");
    await page.evaluate(() => {
      u.mode = "import";
      u.getSlots = () => [
        { slot: 1, run: { character: 0 } },
        { slot: 2, run: { character: 1 } },
        { slot: 3, run: { character: 37 } },
      ];
      u.render();
    });
    await shot("05-import", "Import — saved-run slot cards");
    await page.locator('[data-collector="select-import"]').first().click();
    await shot("05-import-name", "Import — name the selected duelist");
    await page.evaluate(() => {
      u.duelist = structuredClone(d);
      u.duelist.deck = { main: [], side: [], extra: [] };
      u.mode = "home";
      u.render();
    });
    await shot("06-home-locked", "Home — legal deck required");
    await page.evaluate(() => {
      u.duelist = structuredClone(d);
      u.mode = "home";
      u.render();
    });
    await shot("07-home", "Home — Edit deck, History, Host, Join");
    await page.evaluate(() => {
      u.draft = structuredClone(d.deck);
    });
    for (const section of ["main", "side", "extra"]) {
      await page.evaluate((section) => {
        u.section = section;
        u.mode = "editor";
        u.render();
      }, section);
      await shot(
        "09-deck-" + section,
        section === "extra" ? "Fusion Deck editor" : section + " Deck editor",
      );
    }
    await page.evaluate(() => u.inspect(d.deck.main[0]));
    await shot("10-inspect", "Card inspection");
    await page.locator('#modal [data-do="close"]').click();
    await page.evaluate(() => {
      u.mode = "history";
      u.render();
    });
    await shot("11-history", "Duelist history, rank, and prize cards");
    await page.evaluate(() => {
      u.room = {
        code: "PREVW",
        phase: "waiting",
        players: [{ name: d.name, character: 0 }],
      };
      u.mode = "waiting";
      u.render();
    });
    await shot("12-host", "Host — waiting room and room code");
    await page.evaluate(() => {
      u.room = null;
      u.mode = "join";
      u.render();
    });
    await shot("13-join", "Join — room-code entry");
    await page.evaluate(async () => {
      u.room = {
        code: "PREVW",
        phase: "siding",
        players: [
          { name: d.name, character: 0 },
          { name: "Kaiba", character: 1 },
        ],
        startDecks: [structuredClone(d.deck), structuredClone(d.deck)],
        decks: [structuredClone(d.deck), structuredClone(d.deck)],
        chooser: 0,
        ready: [false, true],
      };
      u.seat = 0;
      u.draft = structuredClone(d.deck);
      u.mode = "siding";
      u.section = "side";
      u.render();
    });
    await shot("14-siding", "Between duels — side cards");
    await page.evaluate(() => {
      u.room.ready = [true, true];
      u.render();
    });
    await shot("14-first", "After siding — choose who starts");
    await page.evaluate(async () => {
      const { TagDuel } = await import("./src/engine/tag-duel.js");
      u.mode = "duel";
      u.session.connected = true;
      u.session.code = "PREVW";
      u.view = {
        phase: "duel",
        characters: [0, 1],
        modifiers: [],
        run: {
          character: 0,
          opponent: 1,
          pool: d.pool,
          selected: [],
          artifacts: [],
          curses: [],
          challenge_level: 0,
          lp: 8000,
          gold: 0,
          round: 1,
          stats: {},
          duel: { id: "preview" },
        },
      };
      u.onView(u.view);
      window.previewEngine = new TagDuel([...meta.cards, ...meta.tokenCards]);
      await previewEngine.init();
      previewEngine.startTag({
        teams: [
          [{ main: d.deck.main, extra: d.deck.extra }],
          [{ main: d.deck.main, extra: d.deck.extra }],
        ],
        lp: 8000,
        enemyLP: 8000,
        seed: 77,
        mode: "pvp",
        rules: 2,
        names: [["Yami Yugi"], ["Seto Kaiba"]],
      });
      await u.onDuel(previewEngine.snapshotFor(0), []);
      u.room = {
        code: "PREVW",
        phase: "duel",
        players: [{}, {}],
        seen: [Date.now(), Date.now()],
        turnLeft: [180000, 180000],
        clockAt: Date.now(),
        actor: 0,
      };
      u.updateReconnectTimer();
    });
    await shot("15-duel", "Duel — shared solo/tag interface and turn timers");
    await page.locator('[data-do="duel-options"]').click();
    await shot("16-duel-options", "Duel options");
    await page.locator('[data-do="surrender"]').click();
    await shot("16-surrender", "Surrender confirmation — permanent defeat");
    await page.locator('#modal [data-do="close"]').click();
    await page.evaluate(() => u.action("exit"));
    await shot("16-exit", "Exit — reconnect reminder");
    await page.locator('#modal [data-do="close"]').click();
    await page.evaluate(() => {
      u.room.seen[1] = Date.now() - 30000;
      u.room.disconnectLeft = [300000, 270000];
      u.room.charged = [0, 30000];
      u.updateReconnectTimer();
    });
    await shot(
      "17-disconnected",
      "Opponent disconnected — cumulative budget and paused clocks",
    );
    await page.evaluate(() => {
      clearInterval(u.countdown);
      document.getElementById("collector-reconnect-timer")?.remove();
      document.getElementById("collector-turn-timer")?.remove();
      u.room.phase = "complete";
      u.view = { phase: "gameover" };
      u.onView(u.view);
      u.mode = "shadow";
      u.render();
    });
    await page.waitForTimeout(1600);
    await shot("18-defeat", "Defeat — sent to the Shadow Realm");
    await page.evaluate(() => {
      u.duelist.wins = 1;
      u.mode = "victory";
      u.render();
    });
    await page.waitForTimeout(1600);
    await shot("19-victory", "Victory — The Gods favored you");
    await page.evaluate(() => {
      u.room = {
        phase: "complete",
        code: "PREVW",
        claimed: false,
        prizes: [...d.deck.main.slice(0, 5), ...d.deck.side, ...d.deck.extra],
      };
      u.prizeSet = new Set([0, 1, 2, 3, 4]);
      u.mode = "prizes";
      u.render();
    });
    await shot(
      "20-prizes",
      "Choose five prizes — Main, Side, and Fusion copies",
    );
    await page.evaluate(() => {
      u.mode = "roster";
      u.room = null;
      u.render();
      u.action("help");
    });
    await shot("21-help", "Help — same collapsible explainer");
    await page.locator('#modal [data-do="close"]').click();
    await page.setViewportSize({ width: 932, height: 430 });
    await page.evaluate(() => {
      u.mode = "roster";
      u.render();
    });
    await shot("22-roster-landscape", "Roster — landscape");
    await page.evaluate(() => {
      u.mode = "editor";
      u.section = "main";
      u.draft = structuredClone(d.deck);
      u.render();
    });
    await shot("23-editor-landscape", "Deck editor — landscape");
    await page.evaluate(() => {
      u.mode = "victory";
      u.render();
    });
    await page.waitForTimeout(1500);
    await shot(
      "23-victory-landscape",
      "Victory — landscape, portrait on the left",
    );
    if (
      !(await page.evaluate(() => {
        const el = document.querySelector(".collector-content");
        return el.scrollHeight <= el.clientHeight + 1;
      }))
    )
      throw Error("Landscape result requires scrolling");
    await page.evaluate(() => {
      u.mode = "shadow";
      u.render();
    });
    await page.waitForTimeout(1500);
    await shot(
      "23-defeat-landscape",
      "Defeat — landscape, floating red particles",
    );
    await page.evaluate(() => {
      u.destroy();
      shadowTest.go("tutorial");
    });
    await page.locator('[data-do="tutorial-page"]').last().click();
    await shot("24-tutorial", "Tutorial — Ultimate Collector guide");
    await page.route("**/collector/leaderboard", async (route) => {
      const deck = await page.evaluate(() => d.deck);
      await route.fulfill({
        json: {
          leaderboard: [
            {
              name: "Preview — Yugi",
              wins: 18,
              rank: "God",
              character: 0,
              deck,
            },
            {
              name: "Preview — Kaiba",
              wins: 12,
              rank: "God",
              character: 1,
              deck,
            },
            {
              name: "Preview — Mai",
              wins: 3,
              rank: "Legend",
              character: 3,
              deck,
            },
          ],
        },
      });
    });
    await page.evaluate(() => shadowTest.go("collection"));
    await page.locator('[data-kind="collectors"]').click();
    await page.waitForSelector('[data-do="collector-decklist"]');
    await shot(
      "25-leaderboard",
      "Collection — Ultimate Collectors leaderboard",
    );
    await page.locator('[data-do="collector-decklist"]').first().click();
    await shot("26-leader-deck", "Leaderboard — view a duelist’s decks");
    fs.writeFileSync(
      path.join(out, "manifest.json"),
      JSON.stringify(shots, null, 2),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
