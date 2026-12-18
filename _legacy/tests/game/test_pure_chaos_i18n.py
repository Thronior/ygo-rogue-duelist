"""Pure Chaos in the 10 languages (tools/i18n/add_dec14_pure_chaos_terms.py): every rolled effect text translates whole,
the way android/web/i18n.js does it (exact entry, else the heaviest matching {n} pattern with each capture translated
again; card and archetype names from the language bundle). A subject phrase or sentence left in English fails; a card
or archetype name the language has no name for may stay English, as everywhere in the game. Reads the built bundles
(android/web/i18n/<lang>.json): run tools/i18n/build_bundles.py first."""

import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import campaign as g
import content
import pure_chaos as pc

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"]
TERMS = json.loads(
    (ROOT / "tools/i18n/dec14_pure_chaos_terms.json").read_text(encoding="utf-8")
)
WEB = json.loads((ROOT / "android/web/content.json").read_text(encoding="utf-8"))
LETTER = re.compile("[A-Za-z]")
norm = lambda s: re.sub(r"\s+", " ", str(s)).strip()


def compile_pattern(en, local):
    parts, order, source = re.split(r"(\{\d+\})", en), [], "^"
    for p in parts:
        m = re.fullmatch(r"\{(\d+)\}", p)
        if m:
            order.append(int(m[1]))
            source += "(.*?)"
        else:
            source += re.escape(p)
    literal = "".join(p for p in parts if not re.fullmatch(r"\{\d+\}", p))
    anchor = (
        sorted(re.split(r"\{\d+\}| ", literal), key=len, reverse=True)[0]
        if literal
        else ""
    )
    return dict(
        re=re.compile(source + "$", re.S),
        order=order,
        local=local,
        anchor=anchor,
        weight=len(literal),
        en=en,
    )


class Lang:
    def __init__(self, code):
        bundle = json.loads(
            (ROOT / f"android/web/i18n/{code}.json").read_text(encoding="utf-8")
        )
        self.ui, patterns = {}, []
        for en, local in (bundle.get("ui") or {}).items():
            (
                patterns.append(compile_pattern(en, local))
                if re.search(r"\{\d+\}", en)
                else self.ui.__setitem__(en, local)
            )
        self.patterns = sorted(
            patterns, key=lambda p: -p["weight"]
        )  # stable, as Array.sort
        cards, self.names = bundle.get("cards") or {}, {}
        for c in WEB["cards"] + WEB.get("tokenCards", []):
            local = cards.get(str(c["id"]))
            if (
                local
                and norm(c["name"]) not in self.names
                and norm(c["name"]) not in self.ui
            ):
                self.names[norm(c["name"])] = local[0]
        for a in WEB.get("archetypes") or []:
            local = (bundle.get("setnames") or {}).get(str(a["setcode"]))
            if local and a["name"] not in self.names and a["name"] not in self.ui:
                self.names[a["name"]] = local

    def exact(self, s):
        return self.ui.get(s, self.names.get(s))

    def lookup(self, s, misses):
        out = self.exact(s)
        if out is not None:
            return out
        for p in self.patterns:
            if p["anchor"] and p["anchor"] not in s:
                continue
            m = p["re"].match(s)
            if not m:
                continue

            def put(x):
                v = (m[p["order"].index(int(x[1])) + 1] or "").strip()
                if v == "s" or v == s:
                    return "" if v == "s" else v
                got = self.lookup(v, misses)
                if got is None and LETTER.search(v):
                    misses.append(v)
                return v if got is None else got

            return re.sub(r"\{(\d+)\}", put, p["local"])
        return None


def names_english():
    """English card and archetype names: a capture equal to one may stay English (no name in that language)."""
    out = {c["name"] for c in WEB["cards"]} | set(pc.archetype_names().values())
    return out


def effects():
    rng = random.Random(1214)
    decks = []
    for key in content.OPPONENT_TIERS:
        for tier in range(3):
            record = content.opponent_record(tier * 3, int(key))
            decks.append(
                [c for c in record["main"] + record.get("extra", []) if c in g.BY_ID]
            )
    every = sorted(g.BY_ID)
    decks += [
        [rng.choice(every) for _ in range(rng.choice((8, 20, 40)))] for _ in range(60)
    ]
    seen = {}
    for deck in decks:
        for _ in range(8):
            e = pc.generate(deck, rng)
            if e:
                seen.setdefault(e["text"], e["template"])
    return seen


texts = effects()
english = names_english()
assert len({t for t in texts.values()}) == len(pc.TEMPLATES), sorted(
    set(pc.TEMPLATES) - set(texts.values())
)
for key in ["Pure Chaos", pc.TEXT, "Current effect"]:
    assert key in TERMS["de"], key
for code in LANGS:
    lang, bad = Lang(code), []
    for en in TERMS[code]:
        local = (
            lang.ui.get(en)
            if "{" not in en
            else next((p["local"] for p in lang.patterns if p["en"] == en), None)
        )
        assert local is not None, (code, en)
        if "{" in en:
            for ph in set(re.findall(r"\{\d+\}", en)):
                assert ph in local, (code, en, local)
    for text, template in texts.items():
        misses = []
        out = lang.lookup(text, misses)
        left = [m for m in misses if m.strip('"') not in english]
        if out is None or left:
            bad.append((template, text, out, left))
    assert not bad, f"{code}: {len(bad)} untranslated, e.g. {bad[:3]}"
    print(f"{code}: {len(texts)} rolled texts translate whole")
print(f"Pure Chaos i18n: {len(texts)} texts, {len(LANGS)} languages; ok")
