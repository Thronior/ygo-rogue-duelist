# Shadow Run online rooms

The public endpoint is configured in `android/web/public/multiplayer-config.json`. Players select a character, host or join with a five-character code, and can reconnect with that code on the same device. No player account, URL input, port forwarding, or TURN subscription is needed.

Every room has one hibernating WebSocket hub per room code. Rooms never poll: an idle socket costs nothing, a connect is one Worker request, and the runtime answers `ping` without waking the object.

- **Tag:** `TagHub` forwards frames and WebRTC signalling, and stores nothing. Both clients run the duel from one shared response log, so a player's own answer applies at once. The host keeps the journal and answers for the CPU. Play starts on the hub immediately and moves to a direct WebRTC channel when one opens. Frames are numbered and acknowledged, so a change of route or a dropped socket loses nothing. Either Android or the webapp can host.
- **Draft and Collector:** `MatchHub` orders each duel's responses, runs the turn clock and disconnect allowance from socket presence, and reports results to the registry, which still owns players, decks and match state. Registry changes reach clients as a nudge followed by one poll. With the hub open, polls are a 120 s safety net. Rooms made by clients before this change have no `hub` flag and keep the old polled path until `LEGACY_MULTIPLAYER` retires them.

Existing TURN secrets remain optional, not required.

## Owner deployment

Deploy `wrangler.jsonc` using Wrangler on Workers Free. `/health` reports `relayConfigured: true` and `relayTransport: websocket`. The two SQLite Durable Object classes implement room discovery and per-room relay. Hibernation keeps idle relay connections out of active compute billing. Free account limits still apply; no paid subscription is enabled automatically.

Seat tokens authenticate reconnects and relay sockets; knowing a room code cannot steal an occupied seat. Rooms expire after one day of inactivity. Creation/join rate limits, room capacity, signaling queues and packet sizes are bounded. Worker observability is disabled. No user passwords or Cloudflare keys are shipped with the game.

Checks: `node --test test.mjs`; `_legacy/tests/android/test_tag_peer.cjs --endpoint=<public HTTPS URL>` with and without `--relay`. Tests use isolated saves.

## Netcode deployment

The hubs add Durable Object migration `v7` (`TagHub`, `MatchHub`). Deploy this Worker before publishing clients: new clients need `/v3/*`, and old clients keep working through `/v2`. Tag rooms refuse mixed versions in the `hello` handshake (protocol 4), and Draft/Collector rooms refuse them at join. A Draft or Collector match already running when a player updates cannot move to the hub, so publish when few matches are live.

Tests: `npm test` here, then with a local `wrangler dev --port 8799`: `_legacy/tests/android/test_tag_peer.cjs` (with and without `--relay`) and `_legacy/tests/android/test_online_browser.cjs --mode=draft|tag|collector`. `_legacy/tests/android/test_tag_lockstep.mjs` needs no services.

## Online play versions

Current clients use `/v2/...` for tag rooms and the relay, `/v2/draft/...` and `/v2/collector/...`. Older clients call `/v1/...`, `/draft/...` and `/collector/...`. `LEGACY_MULTIPLAYER` in `wrangler.jsonc` decides whether those older clients may still play online: `allow`, or `block` (also the behaviour when the value is missing), which answers 426 "update to keep playing multiplayer" without touching a Durable Object. `/progress/` (device sync) and `/backup/` stay unversioned for every version, and the statistics and replay Workers are separate.

Release order when online play changes version: deploy this Worker with `allow`, publish the web, itch and Android clients, then set `block`, deploy again and check that `/health` reports `legacyClients: blocked` and `POST /v1/poll` returns 426. `tools/refresh_fallen_collectors.py` tries `/v2/collector/fallen` first and falls back to the legacy path on a Worker that predates it. Already-open old tabs keep retrying refused calls until they reload; each retry still counts as a Worker request but no longer reaches a Durable Object. The gate itself takes effect at once, but a busy Durable Object can keep running the previous code for a few minutes after a deploy (about five minutes for the room registry on 2026-10-26), so re-check `/v2/relay` before calling a deploy verified.

## 2v2 Draft rooms

A normal Draft host option since 2026-11-26 ("2v2 (4 players)"). A Draft host with draft protocol 5 can ask for `size: 4`. The room then takes four players in join order, and seats never move. The lobby has four slots: slots 1–2 are always Team A and 3–4 Team B (`room.slots`, slot → seat). Joiners fill the first open slot, and before the draft the host drags a player to another slot (the `move` call, `{from, to}`). `room.teams` (seat → team) follows the slots. `room.first`, `room.winner` and `room.score` count teams. The helpers live in `android/web/src/collector/collector-rules.js` (`teamOf`, `teamSeats`, `duelOrder`).

- The Draft Screen offers 5 relics and 5 packs. The teams alternate picks, losing team first.
- A surrender loses the duel for the team. Leaving, or one player running out of disconnect time or turn time, loses the match for the team.
- `MatchHub` reads `size` from the registry summary. It takes seats 0–3. Clock and result votes need every seat that is online, and at least two.
- The clients play EDOPro's tag duel in TagDuel's `team` mode.
- Random Pack ids for seats 2 and 3 sit in the upper halves of seat 0's and seat 1's blocks.
- Tests: `draft-2v2.test.mjs`, `_legacy/tests/android/test_draft_2v2_duel.mjs`, and `_legacy/tests/android/test_draft_2v2_browser.cjs`, which runs four Chrome clients against `wrangler dev`.

## Room tool route

`POST /v3/admin` (`admin.mjs`) serves the local developer tool in `tools/room-admin`.

- It needs `Authorization: Bearer <ADMIN_TOKEN>`. `ADMIN_TOKEN` is a Worker secret, and its only local copy is the
  ignored `.admin-token`. Without the secret the route answers 401.
- Tag rooms: the action goes to `TagHub`, which sends it to both seats. The host applies duel changes as a shared
  duel-log entry and run changes through `tag-admin`. It then reports back with an `adminReport` frame, which the hub
  stores and never forwards.
- Draft rooms: `DraftRegistry` changes pool cards and relics itself. `MatchHub` adds duel changes to the event list
  (seat -1) and broadcasts text and emotes.
- Tests: `admin.test.mjs`, `_legacy/tests/android/test_room_admin.mjs` and `_legacy/tests/game/test_tag_room_admin.py`.
- Deploy: this Worker goes out before the clients. Then set the secret once, on stdin (see `tools/room-admin/README.md`).

## Quick Match (2026-12-10)

`MatchQueue` (`queue.mjs`) adds Durable Object migration `v9` and the `QUEUE` binding. Waiting players hold one hibernating WebSocket on `/v3/queue?mode=tag|draft|collector&q=<ticket JSON>`, one object per mode. Tickets meet only with the same signed build ID (the `b` parameter the Worker checked), the same room version (game version plus the mods mark) and the same group: Tag Easy / LVL -1 / mod mode / normal, Draft 1v1 / 2v2, Collector anyone. The first queued player gets `{t:'host',settings}` and hosts a private room the normal way, then sends `{t:'room',code}`; the others get `{t:'match'}`, then the code, and join normally. A player leaving before the code, a host's `{t:'fail'}`, or no code within 30 s puts the others back in the queue in their old place. Nothing is stored. Deploy this Worker before clients that show the Quick Match button. Tests: `queue.test.mjs`.
