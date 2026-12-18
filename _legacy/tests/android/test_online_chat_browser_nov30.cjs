// Online chat in a real browser (2026-11-30): the window draws every message, name and the room only as text nodes
// (user: "make sure the chat can't be used for injecting code"), plus send, the rate note, mute, the unread badge and
// its once-per-10-seconds sound, the "Online chat" setting, an old hub without chat, and the report payload.
// No server needed: android/web files are served to Chrome through Playwright routes.
// node android/test_online_chat_browser_nov30.cjs
const { chromium } = require("../tools/require-module.cjs").requireModule(
  "playwright",
);
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const WEB = path.join(__dirname, "web"),
  ORIGIN = "http://chat.test";
const PAGE =
  '<!doctype html><meta charset="utf-8"><body><div id="app"></div><script type="module">import * as chat from "./online-chat.js";import * as core from "./chat-core.js";window.chat=chat;window.core=core;window.ready=true;</script>';
(async () => {
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route(ORIGIN + "/**", (route) => {
      const p = new URL(route.request().url()).pathname;
      if (p === "/" || p === "/index.html")
        return route.fulfill({ contentType: "text/html", body: PAGE });
      const file = path.join(WEB, path.normalize(p).replace(/^[\\/]+/, ""));
      if (!file.startsWith(WEB) || !fs.existsSync(file))
        return route.fulfill({ status: 404, body: "" });
      return route.fulfill({
        contentType: file.endsWith(".js")
          ? "text/javascript"
          : "application/octet-stream",
        body: fs.readFileSync(file),
      });
    });
    await page.goto(ORIGIN + "/");
    await page.waitForFunction(() => window.ready);
    const result = await page.evaluate(async () => {
      const { chat, core } = window,
        C = String.fromCharCode,
        RLO = C(0x202e),
        PDI = C(0x2069),
        NUL = C(0),
        out = {};
      const payloads = [
        '<img src=x onerror="window.__xss=1">',
        "<script>window.__xss=2</script>",
        '<svg onload="window.__xss=3"></svg>',
        '<a href="javascript:window.__xss=4">click</a>',
        "javascript:window.__xss=5",
        '"><b>bold</b><i x="',
        "{0}{1} %s ${window.__xss=6}",
        "`${document.cookie}`",
        '<iframe srcdoc="<script>parent.__xss=7</script>">',
        `a${RLO}moc.evil${PDI}b${NUL}c`,
        "__proto__",
        "constructor",
        "x".repeat(10000),
      ];
      window.sent = [];
      window.sounds = 0;
      window.chatOn = true;
      const ui = {
        isCollector: true,
        isDraft: true,
        alive: true,
        mode: "waiting",
        seat: 0,
        room: {
          code: "ABCDE",
          players: [
            { name: "Me" },
            { name: 'Jo<img src=x onerror="window.__xss=8">ey' + RLO },
          ],
        },
        hub: { isOpen: true },
        hubChat: true,
        hubSend: (d) => {
          window.sent.push(d);
          return true;
        },
        root: document.getElementById("app"),
      };
      chat.configureChat({
        enabled: () => window.chatOn !== false,
        sound: () => {
          window.sounds++;
        },
        report: async (p) => {
          window.reported = JSON.parse(JSON.stringify(p));
          return { ok: true };
        },
      });
      chat.syncOnlineChat(ui);
      await new Promise((r) => setTimeout(r, 0));
      out.button = !!document.querySelector(".online-chat-button");
      // Incoming payloads while the window is closed: badge count, one sound for the whole burst.
      payloads.forEach((text, i) =>
        chat.receiveChatFrame({
          via: "hub",
          room: "ABCDE",
          seat: 1,
          frame: { id: "p" + i, seq: i, text },
          at: Date.now(),
        }),
      );
      out.badge = document.querySelector(".online-chat-badge").textContent;
      out.sounds = window.sounds;
      // Forged or odd senders and frames are refused.
      out.refused = [
        { seat: 7 },
        { seat: "1" },
        { seat: -1 },
        { seat: 1.5 },
        { room: "OTHER" },
        { via: "tag" },
        { frame: { id: "q", seq: 1, text: { toString: () => "x" } } },
        { frame: { id: "q", seq: "1", text: "x" } },
        { frame: { id: "<b>", seq: 1, text: "x" } },
        { frame: { id: "q", seq: 1, text: "x".repeat(5000) } },
        {
          frame: JSON.parse(
            '{"id":"q2","seq":1,"text":"ok","__proto__":{"polluted":1}}',
          ),
          seat: 9,
        },
      ].map((f) =>
        chat.receiveChatFrame({
          via: "hub",
          room: "ABCDE",
          seat: 1,
          frame: { id: "okid", seq: 1, text: "x" },
          ...f,
        }),
      );
      out.polluted = {}.polluted;
      chat.openChat();
      await new Promise((r) => setTimeout(r, 400));
      const list = document.querySelector(".online-chat-messages"),
        panel = document.querySelector(".online-chat-window");
      const elements = [...list.querySelectorAll("*")];
      out.tags = [...new Set(elements.map((e) => e.tagName))];
      out.onlyTextInside = elements
        .filter((e) => e.tagName !== "LI")
        .every((e) => [...e.childNodes].every((n) => n.nodeType === 3));
      out.attrs = [
        ...new Set(
          elements.flatMap((e) => [...e.attributes].map((a) => a.name)),
        ),
      ];
      out.attrValuesWithMarkup = [...panel.querySelectorAll("*")]
        .flatMap((e) => [...e.attributes])
        .filter((a) => /[<>"`]|javascript:/i.test(a.value))
        .map((a) => a.name + "=" + a.value);
      out.dangerous = document.querySelectorAll(
        'img,script:not([type="module"]),iframe,style,a,object,embed,link,meta[http-equiv]',
      ).length;
      out.texts = [...list.querySelectorAll("li.theirs .online-chat-text")].map(
        (e) => e.textContent,
      );
      out.expected = payloads
        .filter((p) => p.length <= core.CHAT_MAX * 4)
        .map((p) => core.cleanChat(p))
        .filter(Boolean);
      out.dropped = payloads.length - out.expected.length;
      out.names = [...list.querySelectorAll("li.theirs b")].map(
        (e) => e.textContent,
      );
      out.nameNoI18n = [
        ...list.querySelectorAll("li.theirs b, .online-chat-text"),
      ].every((e) => e.hasAttribute("data-no-i18n"));
      out.muteName = document.querySelector(
        ".online-chat-mute .online-chat-name",
      )?.textContent;
      out.expectedName = core.cleanName(ui.room.players[1].name);
      out.xss = window.__xss;
      out.badgeAfterOpen = document.querySelector(".online-chat-badge").hidden;
      // Sending: the box text is cleaned, sent with an id and seq, and drawn as text; the sixth in a burst waits.
      const input = panel.querySelector("input"),
        form = panel.querySelector("form");
      for (const text of [
        '<img src=x onerror="window.__xss=9">',
        "two",
        "three",
        "four",
        "five",
        "six",
      ]) {
        input.value = text;
        form.requestSubmit();
      }
      out.sent = window.sent.map((s) => ({
        t: s.t,
        text: s.text,
        keys: Object.keys(s).sort().join(","),
      }));
      out.note = panel.querySelector(".online-chat-note").textContent;
      out.mine = [...list.querySelectorAll("li.mine .online-chat-text")].map(
        (e) => e.textContent,
      );
      // Mute: the player's lines go and new ones are dropped; the label word and the name are separate nodes.
      panel.querySelector(".online-chat-mute").click();
      out.afterMute = list.querySelectorAll("li.theirs").length;
      out.mutedArrival = chat.receiveChatFrame({
        via: "hub",
        room: "ABCDE",
        seat: 1,
        frame: { id: "m1", seq: 50, text: "hello?" },
      });
      panel.querySelector(".online-chat-mute").click();
      chat.receiveChatFrame({
        via: "hub",
        room: "ABCDE",
        seat: 1,
        frame: { id: "m2", seq: 51, text: "back" },
      });
      // Report: the payload holds plain strings only.
      panel.querySelector(".online-chat-report").click();
      panel.querySelector('[data-online-chat="report-send"]').click();
      await new Promise((r) => setTimeout(r, 50));
      out.report = window.reported;
      out.reportNote = panel.querySelector(".online-chat-note").textContent;
      // An old hub (no chat:1): the window says so and the box is off.
      await new Promise((r) => setTimeout(r, 4200));
      ui.hubChat = false;
      chat.syncOnlineChat(ui);
      out.oldNote = panel.querySelector(".online-chat-note").textContent;
      out.inputOff = panel.querySelector("input").disabled;
      // The "Online chat" setting off: incoming lines are dropped and the button goes.
      ui.hubChat = true;
      window.chatOn = false;
      out.offArrival = chat.receiveChatFrame({
        via: "hub",
        room: "ABCDE",
        seat: 1,
        frame: { id: "o1", seq: 60, text: "x" },
      });
      chat.syncOnlineChat(ui);
      await new Promise((r) => setTimeout(r, 0));
      out.buttonOff =
        !document.querySelector(".online-chat-button") &&
        !document.querySelector(".online-chat-window");
      out.xssEnd = window.__xss;
      return out;
    });
    assert(result.button, "the button shows in a room");
    assert.equal(
      result.badge,
      String(result.expected.length),
      "the badge counts unread lines",
    );
    assert.equal(result.sounds, 1, "one sound for a burst");
    assert(
      result.refused.every((x) => x === false),
      "forged seats, other rooms and malformed frames are refused",
    );
    assert.equal(result.polluted, undefined);
    assert.deepEqual(
      result.tags.sort(),
      ["B", "LI", "SPAN"],
      "only our own elements are in the list",
    );
    assert(result.onlyTextInside, "names and messages hold text nodes only");
    assert.deepEqual(
      result.attrs.sort(),
      ["class", "data-no-i18n"],
      "no attribute comes from message data",
    );
    assert.deepEqual(
      result.attrValuesWithMarkup,
      [],
      "no attribute value carries markup",
    );
    assert.equal(
      result.dangerous,
      0,
      "nothing was parsed into elements anywhere on the page",
    );
    assert.deepEqual(
      result.texts,
      result.expected,
      "every payload shows as its own characters",
    );
    assert(
      result.expectedName.startsWith("Jo<img") &&
        !result.expectedName.includes(String.fromCharCode(0x202e)) &&
        result.names.every((n) => n === result.expectedName),
      "a name shows as text without its bidi override",
    );
    assert(result.nameNoI18n, "player text is kept away from the translator");
    assert.equal(result.muteName, result.expectedName);
    assert.equal(result.xss, undefined, "no payload ran");
    assert.equal(result.badgeAfterOpen, true, "opening clears the badge");
    assert.equal(result.sent.length, 5, "a burst of five, the sixth waits");
    assert.match(result.note, /Slow down/);
    assert(
      result.sent.every((s) => s.t === "chat" && s.keys === "id,seq,t,text"),
    );
    assert.equal(result.sent[0].text, '<img src=x onerror="window.__xss=9">');
    assert.deepEqual(result.mine, [
      '<img src=x onerror="window.__xss=9">',
      "two",
      "three",
      "four",
      "five",
    ]);
    assert.equal(result.afterMute, 0);
    assert.equal(result.mutedArrival, false);
    assert.equal(result.report.kind, "chat-report");
    assert(
      result.report.messages.length > 0 &&
        result.report.messages.every(
          (m) =>
            typeof m.text === "string" &&
            typeof m.name === "string" &&
            Number.isInteger(m.seat),
        ),
    );
    assert.match(result.reportNote, /Report sent/);
    assert.match(result.oldNote, /not available in this room yet/);
    assert.equal(result.inputOff, true);
    assert.equal(result.offArrival, false);
    assert(result.buttonOff, "the setting off hides the chat");
    assert.equal(result.xssEnd, undefined);
    assert.deepEqual(errors, []);
    console.log(
      "PASS online chat in Chrome: " +
        result.expected.length +
        " injection payloads and a hostile name drawn as text nodes only, no attributes from data, forged frames refused, send/rate/mute/badge/report/old hub/setting all behave",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
