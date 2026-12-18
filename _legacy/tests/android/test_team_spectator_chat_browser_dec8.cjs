// Team chat in 2v2 Draft rooms (POKE2950 on Discord, user 2026-12-08) and spectator chat (user, 2026-12-08) in a real
// browser: the Team/All switch shows only for a 2v2 Draft player, sends team:true, and team lines carry a [Team] tag;
// a spectator's window sends through its hub socket as its hub number and spectators' lines show as [Spectator] #n,
// all as text nodes. No server needed: android/web files are served to Chrome through Playwright routes.
// node android/test_team_spectator_chat_browser_dec8.cjs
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
        out = {},
        tick = () => new Promise((r) => setTimeout(r, 0));
      window.sent = [];
      chat.configureChat({
        enabled: () => true,
        sound: () => {},
        report: async (p) => {
          window.reported = JSON.parse(JSON.stringify(p));
          return { ok: true };
        },
      });
      const panel = () => document.querySelector(".online-chat-window"),
        switcher = () => panel().querySelector(".online-chat-channel"),
        input = () => panel().querySelector("input");
      const say = (text) => {
        input().value = text;
        panel().querySelector("form").requestSubmit();
      };
      const lines = () =>
        [...panel().querySelectorAll(".online-chat-messages li")].map((li) => ({
          cls: li.className,
          who: li.querySelector("b").textContent,
          text: li.querySelector(".online-chat-text").textContent,
        }));
      // A two-seat Draft room: no switch, lines go to All as before.
      const two = {
        isCollector: true,
        isDraft: true,
        alive: true,
        mode: "waiting",
        seat: 0,
        room: { code: "TWO22", players: [{ name: "Me" }, { name: "Rival" }] },
        hub: { isOpen: true },
        hubChat: true,
        hubSend: (d) => {
          window.sent.push(d);
          return true;
        },
        root: document.getElementById("app"),
      };
      chat.syncOnlineChat(two);
      await tick();
      chat.openChat();
      out.twoSwitchHidden = switcher().hidden;
      say("hello");
      out.twoSent = window.sent.at(-1);
      // A 2v2 Draft room: the switch shows on All; Team sends team:true and draws a [Team] tag; All again sends no team.
      chat.closeChat();
      window.sent = [];
      const four = {
        ...two,
        room: {
          code: "FOUR4",
          size: 4,
          players: [
            { name: "Me" },
            { name: "Rival A" },
            { name: "Partner" },
            { name: "Rival B" },
          ],
        },
      };
      // A hub that does not say teamChat:1 (an older Worker) never gets offered Team.
      chat.syncOnlineChat(four);
      await tick();
      chat.openChat();
      out.oldHubSwitchHidden = switcher().hidden;
      four.hubTeamChat = true;
      chat.syncOnlineChat(four);
      out.fourSwitch = {
        hidden: switcher().hidden,
        text: switcher().textContent,
        pressed: switcher().getAttribute("aria-pressed"),
        title: switcher().getAttribute("title"),
      };
      switcher().click();
      out.teamOn = {
        text: switcher().textContent,
        pressed: switcher().getAttribute("aria-pressed"),
        placeholder: input().getAttribute("placeholder"),
      };
      say("push left");
      out.teamSent = window.sent.at(-1);
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 0,
        frame: { id: window.sent.at(-1).id, seq: 1, text: "push left" },
        team: true,
      });
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 2,
        frame: { id: "p1", seq: 1, text: "<i>ok</i>" },
        team: true,
      });
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 1,
        frame: { id: "r1", seq: 1, text: "gl" },
      });
      switcher().click();
      say("gg all");
      out.allSent = window.sent.at(-1);
      out.fourLines = lines();
      out.teamTag = panel().querySelector(
        "li.team .online-chat-tag",
      ).textContent;
      // Spectators: a spectator line in the players' window, marked [Spectator] #2, and mutable.
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: core.hubChatSender({ watch: 2 }),
        frame: { id: "s1", seq: 1, text: "<b>nice</b>" },
      });
      out.spectatorLine = lines().at(-1);
      out.spectatorMute = [
        ...panel().querySelectorAll(".online-chat-mute"),
      ].map((b) => b.textContent);
      [...panel().querySelectorAll(".online-chat-mute")].at(-1).click();
      out.afterMute = lines().some((l) => l.text === "<b>nice</b>");
      out.mutedArrival = chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 102,
        frame: { id: "s2", seq: 2, text: "again" },
      });
      // A spectator's own window (spectate-ui.js): no switch, sends through chatSend, its own line comes back as "You".
      chat.closeChat();
      window.watchSent = [];
      const watcher = {
        spectating: true,
        alive: true,
        kind: "draft",
        code: "FOUR4",
        mode: "watching",
        chatReady: true,
        chatMe: 3,
        hub: { isOpen: true },
        root: document.getElementById("app"),
        chatNames: () => ["Ann", "Bob", "Cy", "Di"],
        chatSend: (f) => {
          window.watchSent.push(f);
          return true;
        },
      };
      chat.syncOnlineChat(watcher);
      await tick();
      out.watcherButton = !!document.querySelector(".online-chat-button");
      chat.openChat();
      out.watcherSwitchHidden = switcher().hidden;
      say("go team");
      out.watchSent = window.watchSent.at(-1);
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 103,
        frame: { id: window.watchSent.at(-1).id, seq: 1, text: "go team" },
      });
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 1,
        frame: { id: "b1", seq: 1, text: "thanks" },
      });
      // A team line can never be shown in a spectator's window even if one arrived.
      chat.receiveChatFrame({
        via: "hub",
        room: "FOUR4",
        seat: 2,
        frame: { id: "c1", seq: 1, text: "psst" },
        team: true,
      });
      out.watcherLines = lines();
      out.watcherMute = [...panel().querySelectorAll(".online-chat-mute")].map(
        (b) => b.textContent,
      );
      // An old hub without spectator chat: the box is off and says so.
      watcher.chatReady = false;
      chat.syncOnlineChat(watcher);
      out.oldNote = panel().querySelector(".online-chat-note").textContent;
      out.oldOff = input().disabled;
      out.onlyText = [
        ...panel().querySelectorAll(".online-chat-messages *"),
      ].every((e) =>
        [...e.childNodes].every(
          (n) =>
            n.nodeType === 3 ||
            (n.nodeType === 1 && ["SPAN", "B"].includes(n.tagName)),
        ),
      );
      out.dangerous = document.querySelectorAll(
        'img,script:not([type="module"]),iframe,style,a,i',
      ).length;
      return out;
    });
    assert.equal(result.twoSwitchHidden, true, "two-seat rooms have no switch");
    assert.equal(
      result.oldHubSwitchHidden,
      true,
      "no switch until the hub routes team lines",
    );
    assert.equal(result.twoSent.team, undefined);
    assert.deepEqual(result.fourSwitch, {
      hidden: false,
      text: "All",
      pressed: "false",
      title:
        "Who sees your message: everyone (All) or only your partner (Team)",
    });
    assert.deepEqual(result.teamOn, {
      text: "Team",
      pressed: "true",
      placeholder: "Message your team",
    });
    assert.equal(result.teamSent.team, true);
    assert.deepEqual(Object.keys(result.teamSent).sort(), [
      "id",
      "seq",
      "t",
      "team",
      "text",
    ]);
    assert.equal(
      result.allSent.team,
      undefined,
      "All again sends a normal line",
    );
    assert.deepEqual(
      result.fourLines.map((l) => [l.cls, l.who, l.text]),
      [
        ["mine team", "Team You", "push left"],
        ["theirs team", "Team Partner", "<i>ok</i>"],
        ["theirs", "Rival A", "gl"],
        ["mine pending", "You", "gg all"],
      ],
    );
    assert.equal(
      result.teamTag,
      "Team",
      "the tag word (mobile.css draws the brackets)",
    );
    assert.deepEqual(
      [
        result.spectatorLine.cls,
        result.spectatorLine.who,
        result.spectatorLine.text,
      ],
      ["theirs spectator", "Spectator #2", "<b>nice</b>"],
    );
    assert(
      result.spectatorMute.includes("Mute Spectator #2"),
      "a spectator who spoke can be muted: " + result.spectatorMute,
    );
    assert.equal(result.afterMute, false);
    assert.equal(result.mutedArrival, false);
    assert.equal(result.watcherButton, true);
    assert.equal(
      result.watcherSwitchHidden,
      true,
      "spectators have no Team switch",
    );
    assert.deepEqual(Object.keys(result.watchSent).sort(), [
      "id",
      "seq",
      "text",
    ]);
    assert.deepEqual(
      result.watcherLines.map((l) => [l.cls, l.who, l.text]),
      [
        ["mine spectator", "You", "go team"],
        ["theirs", "Bob", "thanks"],
        ["theirs", "Cy", "psst"],
      ],
    );
    assert.deepEqual(result.watcherMute, [
      "Mute Ann",
      "Mute Bob",
      "Mute Cy",
      "Mute Di",
    ]);
    assert.match(result.oldNote, /not available in this room yet/);
    assert.equal(result.oldOff, true);
    assert.equal(result.onlyText, true);
    assert.equal(result.dangerous, 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS team and spectator chat in Chrome: Team/All only in 2v2 Draft (team:true on Team), [Team] and [Spectator] #n tags, spectators send as their hub number and can be muted, text nodes only",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
