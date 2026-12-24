"""Dec 24b duel log: the lines for an activation and for LP lost or gained (engine.js logs), in all 12 languages.

They showed in English in every language (Mario Camporeale's screenshot, Discord Dec 24). After this, run
tools/i18n/build_bundles.py (the release build does). Existing translations are never overwritten.
Re-running changes nothing.
usage: add_dec24b_duel_log_terms.py [root]   (root defaults to the repository)"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar", "tr", "id")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar, tr, id)
TERMS = {
    "{0} activates.": (
        "{0} wird aktiviert.",
        "Se activa {0}.",
        "{0} s'active.",
        "Si attiva {0}.",
        "{0} é ativado.",
        "{0}が発動した。",
        "{0} 발동.",
        "{0}发动。",
        "{0}發動。",
        "تم تفعيل {0}.",
        "{0} etkinleşti.",
        "{0} aktif.",
    ),
    "You take {0} LP.": (
        "Du verlierst {0} LP.",
        "Pierdes {0} LP.",
        "Vous perdez {0} LP.",
        "Perdi {0} LP.",
        "Você perde {0} LP.",
        "あなたは{0}LPを失った。",
        "당신은 {0} LP를 잃었습니다.",
        "你失去{0}LP。",
        "你失去{0}LP。",
        "تخسر {0} LP.",
        "{0} LP kaybettin.",
        "Kamu kehilangan {0} LP.",
    ),
    "Opponent takes {0} LP.": (
        "Der Gegner verliert {0} LP.",
        "El adversario pierde {0} LP.",
        "L'adversaire perd {0} LP.",
        "L'avversario perde {0} LP.",
        "O oponente perde {0} LP.",
        "相手は{0}LPを失った。",
        "상대가 {0} LP를 잃었습니다.",
        "对手失去{0}LP。",
        "對手失去{0}LP。",
        "يخسر الخصم {0} LP.",
        "Rakip {0} LP kaybetti.",
        "Lawan kehilangan {0} LP.",
    ),
    "You pay {0} LP.": (
        "Du zahlst {0} LP.",
        "Pagas {0} LP.",
        "Vous payez {0} LP.",
        "Paghi {0} LP.",
        "Você paga {0} LP.",
        "あなたは{0}LPを払った。",
        "당신은 {0} LP를 지불했습니다.",
        "你支付{0}LP。",
        "你支付{0}LP。",
        "تدفع {0} LP.",
        "{0} LP ödedin.",
        "Kamu membayar {0} LP.",
    ),
    "Opponent pays {0} LP.": (
        "Der Gegner zahlt {0} LP.",
        "El adversario paga {0} LP.",
        "L'adversaire paie {0} LP.",
        "L'avversario paga {0} LP.",
        "O oponente paga {0} LP.",
        "相手は{0}LPを払った。",
        "상대가 {0} LP를 지불했습니다.",
        "对手支付{0}LP。",
        "對手支付{0}LP。",
        "يدفع الخصم {0} LP.",
        "Rakip {0} LP ödedi.",
        "Lawan membayar {0} LP.",
    ),
    "You recover {0} LP.": (
        "Du erhältst {0} LP.",
        "Ganas {0} LP.",
        "Vous gagnez {0} LP.",
        "Guadagni {0} LP.",
        "Você ganha {0} LP.",
        "あなたは{0}LP回復した。",
        "당신은 {0} LP를 회복했습니다.",
        "你回复{0}LP。",
        "你回復{0}LP。",
        "تستعيد {0} LP.",
        "{0} LP kazandın.",
        "Kamu mendapat {0} LP.",
    ),
    "Opponent recovers {0} LP.": (
        "Der Gegner erhält {0} LP.",
        "El adversario gana {0} LP.",
        "L'adversaire gagne {0} LP.",
        "L'avversario guadagna {0} LP.",
        "O oponente ganha {0} LP.",
        "相手は{0}LP回復した。",
        "상대가 {0} LP를 회복했습니다.",
        "对手回复{0}LP。",
        "對手回復{0}LP。",
        "يستعيد الخصم {0} LP.",
        "Rakip {0} LP kazandı.",
        "Lawan mendapat {0} LP.",
    ),
}
CTX = "Dec 24b: duel log lines (engine/engine.js); {0} = card name or LP amount"


def main(base=ROOT):
    for values in TERMS.values():
        assert len(values) == len(LANGS)
    added = {}
    for index, lang in enumerate(LANGS):
        path = base / f"assets/data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        if fresh:
            table.update(fresh)
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = len(fresh)
    catalog_path = base / "assets/data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        kind = "pattern" if "{0}" in key else "exact"
        rows.append({"group": "ui", "en": key, "kind": kind, "ctx": CTX})
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT)
