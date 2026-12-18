/* Presentation-only UI. No engine, save bridge, HTML rendering from data, or network. */
(() => {
  "use strict";
  const content = document.getElementById("content"),
    status = document.getElementById("status");
  const copy = document.getElementById("copy"),
    tabs = [...document.querySelectorAll("nav [data-mode]")];
  const list = (x) => (Array.isArray(x) ? x : []);
  let snapshot = {},
    mode = "card",
    battleTab = "Overview",
    runTab = "Deck",
    manual = null,
    pinned = "",
    prior = "";
  // The game sends its language's labels (dual-screen-model.js PANEL_TEXT); a missing one stays English.
  let labels = {},
    lang = "en";
  const L = (text) => (typeof labels[text] === "string" ? labels[text] : text);
  const F = (text, ...values) =>
    L(text).replace(/\{(\d+)\}/g, (all, n) => String(values[n] ?? ""));
  const MAX_JSON = 350000;

  // Android hands over RogueDualPanelNative (DualScreenCompanion.java). In a desktop browser this page is a popup the
  // game opened (dual-screen-web.js): the same three calls go to the game window by postMessage, same origin only,
  // and the game's 'render' messages come back the same way.
  let native = window.RogueDualPanelNative,
    heard = Date.now();
  const opener = (() => {
    try {
      return !native &&
        window.opener &&
        window.opener.location.origin === location.origin
        ? window.opener
        : null;
    } catch {
      return null;
    }
  })();
  if (opener) {
    const post = (op, extra) => {
      try {
        opener.postMessage({ rogueDual: 1, op, ...extra }, location.origin);
      } catch {}
    };
    native = {
      loaded: () => post("loaded"),
      setMode: (m) => post("setMode", { mode: m }),
      exportSnapshot: () => post("exportSnapshot"),
    };
    window.addEventListener("message", (e) => {
      if (e.origin !== location.origin || e.source !== window.opener) return;
      const d = e.data;
      if (!d || typeof d !== "object" || d.rogueDual !== 1) return;
      heard = Date.now();
      if (
        d.op === "render" &&
        typeof d.json === "string" &&
        d.json.length <= MAX_JSON
      )
        window.RogueDualPanel.render(d.json);
    });
    window.addEventListener("pagehide", () => post("closed"));
    // The game pings every 2 s. Silence means it reloaded: say hello until it answers; close with the game window.
    setInterval(() => {
      if (!window.opener || window.opener.closed) {
        window.close();
        return;
      }
      if (Date.now() - heard > 5000) {
        status.textContent = L("Waiting for the game…");
        post("loaded");
      }
    }, 2000);
  }

  const add = (p, tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = String(text);
    if (cls) e.className = cls;
    p.append(e);
    return e;
  };
  const hint = (p, t) => add(p, "p", t, "hint");
  const section = (p, t) => add(p, "h2", t);
  // Bundled pictures only, relative to this page (Android's asset host, or the web game's own folder).
  const art = (src) => {
    if (typeof src !== "string") return "";
    const path = src.replace(/^\//, "");
    return /^(assets|textures)\/[\w./ -]+\.(png|jpe?g|webp|gif)$/i.test(path) &&
      !path.split("/").some((s) => s === "." || s === "..")
      ? path
      : "";
  };
  const coins = (price, currency) =>
    currency === "LP" ? F("{0} LP", price) : F("{0} coins", price);
  function showCard(p, c) {
    if (!c?.name) {
      hint(p, L("Highlight a card on the main screen, or choose one below."));
      return;
    }
    const box = add(p, "article", null, "card");
    const src = art(c.art);
    if (src) {
      const i = add(box, "img");
      i.src = src;
      i.alt = c.name;
      i.onerror = () => {
        i.remove();
        box.classList.add("no-art");
      };
    } else box.classList.add("no-art");
    const detail = add(box, "div");
    add(detail, "p", L("Card details"), "eyebrow");
    add(detail, "h2", c.name);
    const facts = [
      c.type,
      c.race,
      c.attribute,
      c.level != null ? F("Level {0}", c.level) : "",
      c.atk != null ? F("ATK {0}", c.atk) : "",
      c.def != null ? F("DEF {0}", c.def) : "",
      c.count > 1 ? "×" + c.count : "",
      c.price != null ? coins(c.price, c.currency) : "",
      c.position,
    ].filter(Boolean);
    add(detail, "p", facts.join(" · "), "facts");
    add(detail, "p", c.text || L("No card text available."), "effect");
    if (list(c.archetypes).length)
      add(detail, "p", c.archetypes.join(" · "), "facts");
  }
  function grid(p, title, rows, onSelect) {
    section(p, title);
    if (!list(rows).length) {
      hint(p, L("No cards to display."));
      return;
    }
    const g = add(p, "div", null, "grid");
    rows.forEach((c) => {
      if (!c?.name) return;
      const b = add(g, "button", null, "tile");
      b.type = "button";
      const src = art(c.art);
      if (src) {
        const i = add(b, "img");
        i.src = src;
        i.alt = "";
        i.loading = "lazy";
        i.onerror = () => i.remove();
      }
      add(b, "span", c.name);
      if (c.count > 1) add(b, "small", "×" + c.count);
      if (c.price != null)
        add(
          b,
          "small",
          coins(c.price, c.currency) +
            (c.affordable ? "" : " · " + L("unavailable")),
        );
      b.onclick = () => onSelect(c);
    });
  }
  function choose(c) {
    manual = c;
    select("card");
  }
  function cardView() {
    const c = manual || snapshot.selected;
    if (c) {
      showCard(content, c);
      const b = add(content, "button", L("Back to card list"));
      b.type = "button";
      b.onclick = () => {
        manual = null;
        cardList();
      };
      return;
    }
    cardList();
  }
  function cardList() {
    content.replaceChildren();
    native?.setMode("other");
    if (snapshot.screen === "online-duel") {
      hint(
        content,
        L(
          "Highlight a card on the main screen. Online mode mirrors the game’s visible card reader only.",
        ),
      );
      return;
    }
    if (snapshot.screen === "unavailable") {
      hint(
        content,
        L(
          "Companion is not available for this game mode. Use the main screen.",
        ),
      );
      return;
    }
    hint(
      content,
      L(
        "Highlight a card on the main screen for full artwork and effect text.",
      ),
    );
    if (snapshot.screen === "duel")
      grid(content, L("Your hand"), snapshot.hand, choose);
    else if (list(snapshot.offers).length)
      grid(content, L("Shop offers"), snapshot.offers, choose);
    else if (list(snapshot.deck).length)
      grid(content, L("Current deck"), snapshot.deck, choose);
    else hint(content, L("Open a deck, shop, or duel to get started."));
  }
  // Sub-tabs keep English keys; only their labels are translated.
  function subnav(keys, selected, fn) {
    const b = add(content, "div", null, "tabs");
    for (const key of keys) {
      const btn = add(b, "button", L(key));
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(key === selected));
      btn.onclick = () => {
        fn(key);
        paint();
      };
    }
  }
  function runView() {
    add(content, "h1", L("Run reference"));
    if (snapshot.minimum == null) {
      hint(content, L("Open a solo campaign run."));
      return;
    }
    const main = list(snapshot.deck)
      .filter((x) => !x.extra)
      .reduce((n, c) => n + c.count, 0);
    const extra = list(snapshot.deck)
      .filter((x) => x.extra)
      .reduce((n, c) => n + c.count, 0);
    add(
      content,
      "p",
      F(
        "Main {0} / {1}–{2} · Extra {3} / {4}",
        main,
        snapshot.minimum,
        snapshot.maximum,
        extra,
        snapshot.extraLimit,
      ),
      "facts",
    );
    subnav(
      ["Deck", "Archetypes", "Relics", "Shop"],
      runTab,
      (x) => (runTab = x),
    );
    if (runTab === "Deck")
      grid(content, L("Current deck"), snapshot.deck, choose);
    if (runTab === "Relics")
      for (const r of list(snapshot.relics)) {
        const box = add(content, "article", null, "stack");
        add(box, "h3", r.name);
        add(box, "p", r.text);
      }
    if (runTab === "Shop") {
      grid(content, L("Currently available stock"), snapshot.offers, choose);
      for (const r of list(snapshot.rewards)) add(content, "p", r, "stack");
    }
    if (runTab === "Archetypes") {
      const inventory = list(snapshot.inventory),
        counts = new Map(),
        inDeck = new Map();
      for (const c of inventory)
        for (const key of list(c.archetypes))
          counts.set(key, (counts.get(key) || 0) + c.count);
      for (const c of list(snapshot.deck))
        for (const key of list(c.archetypes))
          inDeck.set(key, (inDeck.get(key) || 0) + c.count);
      hint(
        content,
        L(
          "Track cards by their actual game set codes. This is not a deck recommendation.",
        ),
      );
      if (snapshot.inventoryTruncated)
        hint(
          content,
          L(
            "Large inventory: panel shows a partial list. Copy snapshot for all copies.",
          ),
        );
      for (const [name, count] of [...counts].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )) {
        const row = add(content, "div", null, "row"),
          b = add(row, "button", name);
        b.type = "button";
        b.setAttribute("aria-pressed", String(pinned === name));
        add(
          row,
          "span",
          F("{0} owned · {1} in deck", count, inDeck.get(name) || 0),
          "pill",
        );
        b.onclick = () => {
          pinned = pinned === name ? "" : name;
          paint();
        };
      }
      if (pinned) {
        grid(
          content,
          F("Owned · {0}", pinned),
          inventory.filter((c) => list(c.archetypes).includes(pinned)),
          choose,
        );
        grid(
          content,
          L("Matching shop singles"),
          list(snapshot.offers).filter(
            (c) => c.id && list(c.archetypes).includes(pinned),
          ),
          choose,
        );
      }
      if (!counts.size) hint(content, L("No set-coded archetypes in view."));
    }
  }
  function battleView() {
    add(content, "h1", L("Battle hub"));
    subnav(
      ["Overview", "Graveyards", "Effects", "History"],
      battleTab,
      (x) => (battleTab = x),
    );
    if (snapshot.screen !== "duel") {
      hint(content, L("Open a solo duel."));
      return;
    }
    if (battleTab === "Overview") {
      const counters = add(content, "div", null, "counter");
      for (const [name, num] of [
        [L("Your LP"), snapshot.lp],
        [L("Turn"), snapshot.turn],
        [L("Opponent LP"), snapshot.enemyLp],
      ]) {
        const d = add(counters, "div");
        add(d, "small", name);
        add(d, "strong", num ?? "—");
      }
      add(
        content,
        "p",
        [
          snapshot.phase,
          snapshot.player === 0 ? L("Your turn") : L("Opponent turn"),
        ]
          .filter(Boolean)
          .join(" · "),
        "facts",
      );
      grid(content, L("Your field"), snapshot.ownField, choose);
      grid(content, L("Opponent face-up cards"), snapshot.enemyField, choose);
      if (snapshot.enemyFacedown)
        hint(content, F("{0} face-down card(s).", snapshot.enemyFacedown));
    } else if (battleTab === "Graveyards") {
      grid(content, L("Your graveyard"), snapshot.ownGrave, choose);
      grid(content, L("Opponent graveyard"), snapshot.enemyGrave, choose);
    } else if (battleTab === "Effects") {
      hint(
        content,
        L(
          "Visible continuous / equip / field cards and negated cards; follow the actual game prompt.",
        ),
      );
      for (const e of list(snapshot.activeEffects)) {
        const b = add(content, "article", null, "stack");
        add(b, "h3", e.name);
        add(b, "small", e.owner, "facts");
        add(b, "p", e.text);
      }
    } else {
      if (!list(snapshot.duelLog).length) hint(content, L("No actions yet."));
      for (const e of [...list(snapshot.duelLog)].reverse())
        add(content, "p", e.text, "stack");
    }
  }
  const SCREEN_NAMES = {
    draft: "Deck",
    shop: "Shop",
    routes: "Route",
    reward: "Reward",
    duel: "Duel",
    "online-duel": "Online · card reader only",
  };
  // The page's own texts (header, tabs, the Copy button) in the game's language.
  function applyLabels() {
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll("[data-label]"))
      el.textContent = L(el.dataset.label);
    for (const el of document.querySelectorAll("[data-label-aria]"))
      el.setAttribute("aria-label", L(el.dataset.labelAria));
  }
  function paint(reset = false) {
    const scroll = reset ? 0 : content.scrollTop;
    content.replaceChildren();
    if (mode === "battle") battleView();
    else if (mode === "run") runView();
    else cardView();
    content.scrollTop = scroll;
    tabs.forEach((b) => {
      b.hidden = b.dataset.mode === "battle" && snapshot.screen !== "duel";
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    });
    const screenName = SCREEN_NAMES[snapshot.screen];
    status.textContent = [
      snapshot.character,
      screenName ? L(screenName) : "",
      snapshot.gold != null ? F("{0} coins", snapshot.gold) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    // Export opens a confirmation/preview on the primary screen; it never sends anything.
    copy.disabled = !["draft", "shop", "routes", "reward", "duel"].includes(
      snapshot.screen,
    );
    native?.setMode(
      mode === "card" && !manual && snapshot.selected ? "card" : "other",
    );
  }
  function select(next) {
    mode = next;
    paint(true);
  }
  for (const b of tabs) b.onclick = () => select(b.dataset.mode);
  copy.onclick = () => native?.exportSnapshot();
  window.RogueDualPanel = {
    render(json) {
      try {
        const next = typeof json === "string" ? JSON.parse(json) : json;
        if (!next || typeof next.screen !== "string") return;
        const nextLang =
          typeof next.lang === "string" &&
          /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(next.lang)
            ? next.lang
            : "en";
        const nextLabels =
          next.labels && typeof next.labels === "object" ? next.labels : {};
        if (
          nextLang !== lang ||
          JSON.stringify(nextLabels) !== JSON.stringify(labels)
        ) {
          lang = nextLang;
          labels = nextLabels;
          applyLabels();
        }
        const key = JSON.stringify([
          next.screen,
          next.duelIdentity,
          next.character,
          next.selected,
        ]);
        if (prior !== key) manual = null;
        if (next.runKey != null && next.runKey !== snapshot.runKey) pinned = "";
        prior = key;
        snapshot = next;
        if (mode === "battle" && next.screen !== "duel") mode = "card";
        paint();
      } catch {
        content.replaceChildren();
        hint(
          content,
          L("Companion could not read the game state. Use the main screen."),
        );
        native?.setMode("other");
      }
    },
  };
  paint();
  native?.loaded();
})();
