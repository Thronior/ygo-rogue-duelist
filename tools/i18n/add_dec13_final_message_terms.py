"""Dec 13, Final Message gives the full Destiny Board set when it is made (dev on Discord: "I'll make it give you the
full set on fusion instead"): its relic text (relic_fusions.py) gains a "When acquired" sentence in front, in every
language. Each translation is that sentence followed by the relic's earlier text in that language.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
Pass a folder to work on its data/i18n files instead of this checkout's."""

import json
import sys
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
OLD = 'At the start of each Duel, add 1 "Destiny Board" from your Deck to your hand. "Destiny Board" and "Spirit Message" cards you control cannot be targeted by card effects.'
FIRST = 'When acquired, add each "Destiny Board" and "Spirit Message" card your card pool is missing to your card pool.'
NEW = FIRST + " " + OLD
# The new sentence in (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar), worded like Destiny Hourglass's "When acquired" text.
SENTENCE = (
    "Wenn dieses Relikt erworben wird: Füge deinem Kartenvorrat jede „Schicksalstafel“- und „Geisternachricht“-Karte hinzu, die ihm noch fehlt.",
    'Cuando obtengas esta reliquia, añade a tu reserva de cartas cada carta "Tablero del Destino" y "Mensaje Espiritual" que le falte.',
    'Lorsque cette relique est obtenue: ajoutez à votre réserve de cartes chaque carte "Tableau de la Destinée" et "Message Spirituel" qui en est absente.',
    'Quando viene ottenuta, aggiungi alla tua riserva di carte ogni carta "Tavola del Destino" e "Messaggio dello Spirito" che le manca.',
    'Quando for adquirida, adicione à sua reserva de cards cada card "Tábua do Destino" e "Mensagem do Espírito" que faltar nela.',
    "入手時、自分のカードプールにない「ウィジャ盤」及び「死のメッセージ」カードを全て自分のカードプールに加える。",
    '이 유물을 얻었을 때, 자신의 카드 풀에 없는 "위저 보드" 및 "죽음의 메시지" 카드를 전부 자신의 카드 풀에 넣는다.',
    "获得这个遗物时，把自己的卡池中缺少的「通灵盘」以及「死之信息」卡全部加入自己的卡池。",
    "獲得這個遺物時，把自己的卡池中缺少的「通靈盤」以及「死之資訊」卡全部加入自己的卡池。",
    'عند الحصول عليها، أضف كل بطاقات "لوحة القدر" و"رسالة الروح" التي تفتقدها مجموعة البطاقات الخاصة بك إلى مجموعة البطاقات الخاصة بك.',
)
assert len(SENTENCE) == len(LANGS)
# Languages that write sentences without a space between them.
NO_SPACE = {"ja", "zh", "zh-tw"}
CTX = "relic effect (final_message)"


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        if NEW in table or OLD not in table:
            added[lang] = 0
            continue
        table[NEW] = SENTENCE[index] + ("" if lang in NO_SPACE else " ") + table[OLD]
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
        added[lang] = 1
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    fresh = NEW not in {r["en"] for r in rows}
    if fresh:
        rows.append({"group": "relic", "en": NEW, "kind": "exact", "ctx": CTX})
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", int(fresh))


if __name__ == "__main__":
    main()
