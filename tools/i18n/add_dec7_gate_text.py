"""Ultimate Gate Combination's opening now takes 1 of each trio card from the Deck only, never one already in the hand
(user, 2026-12-07). The relic text's first sentence changed, so every language gets the new text: its old translation
with the first sentence replaced. The catalog row follows the new English. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
OLD_FIRST = 'At the start of each Duel, add "Sanga of the Thunder", "Kazejin" and "Suijin" to your hand. '
NEW_FIRST = (
    'At the start of each Duel, add 1 "Sanga of the Thunder", 1 "Kazejin" and 1 "Suijin" from your Deck to your '
    "hand, except any already in your hand. "
)
FIRST = {
    "de": "Füge zu Beginn jedes Duells je 1 „Sanga des Donners“, „Kazejin“ und „Suijin“ von deinem Deck deiner Hand hinzu, außer denen, die sich bereits auf deiner Hand befinden. ",
    "es": 'Al principio de cada Duelo, añade 1 "Sanga del Trueno", 1 "Kazejin" y 1 "Suijin" de tu Deck a tu mano, excepto los que ya estén en tu mano. ',
    "fr": "Au début de chaque Duel, ajoutez 1 « Sanga du Tonnerre », 1 « Kazejin » et 1 « Suijin » depuis votre Deck à votre main, sauf ceux déjà dans votre main. ",
    "it": 'All\'inizio di ogni Duello, aggiungi 1 "Sanga del Tuono", 1 "Kazejin" e 1 "Suijin" dal tuo Deck alla tua mano, eccetto quelli già nella tua mano. ',
    "pt": 'No começo de cada Duelo, adicione 1 "Sanga do Trovão", 1 "Kazejin" e 1 "Suijin" do seu Deck à sua mão, exceto os que já estiverem na sua mão. ',
    "ja": "各デュエル開始時に、デッキから「雷魔神－サンガ」「風魔神－ヒューガ」「水魔神－スーガ」を1枚ずつ手札に加える（既に手札にあるものは除く）。",
    "ko": '각 듀얼 개시시에, 덱에서 "번개 마신－썬가", "풍 마신－휴가", "수 마신－스가"를 1장씩 패에 넣는다(이미 패에 있는 카드는 제외). ',
    "zh": "每场决斗开始时，从卡组把「雷魔神-桑迦」「风魔神-修迦」「水魔神-斯迦」各1张加入手卡（已在手卡的除外）。",
}


def first_end(text, lang):
    """Index just past the first sentence of an old translation."""
    if lang in ("ja", "zh"):
        return text.index("。") + 1
    return text.index(". ") + 2


def main():
    sys.path.insert(0, str(ROOT))
    sys.path.insert(0, str(ROOT / "game"))
    import game_path

    game_path.install()
    import content

    new = content.ARTIFACTS["ultimate_gate_combination"][2]
    assert new.startswith(NEW_FIRST), (
        "relic_fusions.py text changed; update this script"
    )
    old = OLD_FIRST + new[len(NEW_FIRST) :]
    changed = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        if new in table:
            changed[lang] = 0
            continue
        before = table.pop(old)
        table[new] = FIRST[lang] + before[first_end(before, lang) :]
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
        changed[lang] = 1
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    moved = 0
    for row in rows:
        if row.get("en") == old:
            row["en"] = new
            moved += 1
    if moved:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("changed", changed, "catalog rows", moved)


if __name__ == "__main__":
    main()
