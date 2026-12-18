"""Sample Pure Chaos effects for the user's review (pure_chaos.py; user, 2026-12-14: "produce 20 sample effects").

Rolls one effect per Deck over a varied set of real Decks: starter Decks of new runs (campaign.new_run, the Deck a run
really begins with) and opponents' Tier 2/3 Decks (content.opponent_record). Each template is shown once at most, so the
20 cover as many kinds of effect as possible. Writes samples.md (+ sheet.html for the picture) to the folder given.

  python/python.exe tools/pure_chaos_samples.py "D:/Codex Exports/Pure Chaos/2026-12-14" [seed]
"""

import html
import random
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
import campaign as g
import storage

TMP = Path(tempfile.mkdtemp(prefix="pure-chaos-"))
storage.ROOT = TMP
g.SAVE = TMP / "run.json"
import content
import pure_chaos

# (label, how): a starter Deck (character index) or an opponent's Deck (index, tier round).
STARTERS = [0, 1, 2, 3, 8, 9, 10, 18]
OPPONENTS = [
    (7, 6),
    (6, 6),
    (27, 6),
    (14, 3),
    (15, 6),
    (16, 3),
    (17, 6),
    (11, 6),
    (20, 3),
    (4, 6),
    (5, 3),
    (12, 6),
]


def starter(index, rng):
    run = g.new_run(index, rng)
    g.auto_deck(run)  # the starting Deck as "Auto" builds it from the run's first packs
    return (
        f"{content.CHARACTERS[index]['name']} — starting Deck (new run, Auto)",
        pure_chaos.deck_ids(run),
    )


def opponent(index, round_index):
    record = content.opponent_record(round_index, index)
    deck = [c for c in record["main"] + record.get("extra", []) if c in g.BY_ID]
    return (
        f"{content.CHARACTERS[index]['name']} — opponent Deck, Tier {record.get('tier', round_index // 3 + 1)}",
        deck,
    )


def touched(effect, deck):
    copies = Counter(deck)
    return [(g.BY_ID[c]["name"], copies[c]) for c in effect["touches"]]


def main(out, seed=1214):
    rng = random.Random(seed)
    profile = storage.profile()
    profile["unlocked"] = list(content.PLAYABLE_IDS)
    storage.write(storage.ROOT / "profile.json", profile)
    decks = [starter(i, rng) for i in STARTERS] + [opponent(i, r) for i, r in OPPONENTS]
    used, rows = set(), []
    for label, deck in decks:
        effect = None
        for _ in range(60):
            effect = pure_chaos.generate(deck, rng)
            if effect["template"] not in used:
                break
        used.add(effect["template"])
        rows.append((label, deck, effect))
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    lines = [
        "# Pure Chaos — 20 sample effects (2026-12-14)",
        "",
        "Relic text: *" + pure_chaos.TEXT + "*",
        "",
        "Each effect below was rolled by `pure_chaos.generate` for the Deck named (Main + Extra Deck), from the relic blocks "
        'the Mod Maker uses. "Touches" lists every card of that Deck the effect works with (×copies). One sample per kind '
        f"of effect, so these 20 show 20 of the {len(pure_chaos.TEMPLATES)} kinds. Seed {seed}.",
        "",
    ]
    for i, (label, deck, effect) in enumerate(rows, 1):
        names = touched(effect, deck)
        lines += [
            f"## {i}. {effect['text']}",
            "",
            f"- **Deck:** {label} ({len(deck)} cards)",
            f"- **Kind:** `{effect['template']}`",
            f"- **Touches {sum(n for _, n in names)} of {len(deck)} cards:** "
            + ", ".join(f"{n} ×{k}" if k > 1 else n for n, k in names),
            f"- **Blocks:** `{effect['blocks']}`",
            "",
        ]
    # The kinds the 20 did not show: one example each, from the first of these Decks that can roll it.
    lines += ["## The other kinds (one example each)", ""]
    for key in pure_chaos.TEMPLATES:
        if key in used:
            continue
        for label, deck in decks:
            effect = next(
                (
                    e
                    for e in (pure_chaos.generate(deck, rng) for _ in range(300))
                    if e["template"] == key
                ),
                None,
            )
            if effect:
                lines.append(
                    f"- `{key}`: {effect['text']} *({label}; touches {len(effect['touches'])} card(s))*"
                )
                break
    lines += [
        "",
        "## Rules every roll follows",
        "",
        "- Built only from the relic blocks the Mod Maker uses (`mod_relic_blocks.py`); the game writes the Lua from them.",
        "- Each effect works with at least one card of the current Deck (Main + Extra): a Type, Attribute, archetype "
        "(set code, as `IsSetCard` checks it), card kind, Level, or one named card that is in it. A group needs 2+ "
        "Deck cards when the Deck has any such group.",
        "- Only blocks that help the owner: no costs, no LP loss, nothing for the opponent, no coin tosses or chances.",
        "- Narrower groups get bigger numbers (e.g. +500-700 ATK for an archetype that is 30% or less of the monsters, "
        "+200-300 for one that is most of them). Archetypes come up most often, card kinds least.",
        "- A new effect after every duel (the same kind as the last one is 85% less likely); kept in the "
        "save, so a reload rolls nothing. If the Deck is changed so no card fits the kept effect, the next duel rolls "
        'a new one first. The relic shows "Current effect" with the full text under its own text.',
        f'- Art for now: "{pure_chaos.ART}" (no other relic uses it). Not in shops or any relic pool yet.',
    ]
    (out / "samples.md").write_text("\n".join(lines), encoding="utf8")
    cards = "".join(
        f'<article><b>{i}</b><p class="fx">{html.escape(e["text"])}</p><p class="deck">{html.escape(label)}</p>'
        f'<p class="hits">{html.escape(", ".join(f"{n} ×{k}" if k > 1 else n for n, k in touched(e, deck)[:8]))}'
        f"{' …' if len(e['touches']) > 8 else ''}</p></article>"
        for i, (label, deck, e) in enumerate(rows, 1)
    )
    (out / "sheet.html").write_text(
        f"""<!doctype html><meta charset="utf-8"><style>
body{{margin:0;padding:28px;width:1544px;background:#0d1724;color:#fff;font:15px/1.35 "Segoe UI",sans-serif}}
h1{{margin:0 0 4px;color:#bcdff6;font-size:30px}} .sub{{margin:0 0 20px;color:#c9d6e2}}
main{{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}}
article{{background:#16263a;border-radius:10px;padding:12px 14px;position:relative}}
article b{{position:absolute;top:10px;right:12px;color:#bcdff6;font-size:18px}}
.fx{{margin:0 24px 8px 0;font-weight:600}} .deck{{margin:0 0 4px;color:#bcdff6;font-size:13px}}
.hits{{margin:0;color:#aab8c6;font-size:12px}}
</style><h1>Pure Chaos — 20 sample effects</h1><p class="sub">{html.escape(pure_chaos.TEXT)} Each was rolled for the Deck under it; grey: the Deck's cards it works with.</p><main>{cards}</main>""",
        encoding="utf8",
    )
    for i, (label, deck, effect) in enumerate(rows, 1):
        print(
            f"{i:2}. [{effect['template']}] {effect['text']}\n    {label}: {len(effect['touches'])} card(s)"
        )


if __name__ == "__main__":
    main(
        sys.argv[1] if len(sys.argv) > 1 else str(ROOT / "temp/pure-chaos"),
        int(sys.argv[2]) if len(sys.argv) > 2 else 1214,
    )
