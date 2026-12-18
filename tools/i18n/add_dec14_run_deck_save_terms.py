"""Dec 14 (run deck save): the run end screen's "Add to saved decks" button and its name window (android/web/mobile.js
runDeckSaveButton, askRunDeckName), in every language.

After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")
# English: (de, es, fr, it, pt, ja, ko, zh, zh-tw, ar). My decks, Free Duels and Watch CPU duel use each language's
# existing names for them.
TERMS = {
    "Add to saved decks": (
        "Zu gespeicherten Decks hinzufügen",
        "Añadir a decks guardados",
        "Ajouter aux decks enregistrés",
        "Aggiungi ai Deck salvati",
        "Adicionar aos decks salvos",
        "保存したデッキに追加",
        "저장한 덱에 추가",
        "添加到已保存的卡组",
        "加入已儲存的牌組",
        "أضف إلى المجموعات المحفوظة",
    ),
    "It joins My decks in Free Duels and Watch CPU duel.": (
        "Es erscheint unter Meine Decks in Freie Duelle und CPU-Duell ansehen.",
        "Aparecerá en Mis decks en Duelos libres y Ver duelo de CPU.",
        "Il rejoint Mes Decks dans Duels libres et Regarder un duel CPU.",
        "Comparirà in I miei Deck in Duelli liberi e Guarda un Duello della CPU.",
        "Ele aparece em Meus Decks em Duelos livres e Assistir duelo da CPU.",
        "フリーデュエルとCPUデュエルを観戦のマイデッキに追加されます。",
        "프리 듀얼과 CPU 듀얼 관전의 내 덱에 추가됩니다.",
        "它会出现在自由决斗和观看CPU决斗的我的卡组中。",
        "它會出現在自由決鬥和觀看電腦對戰的我的牌組中。",
        "ستظهر في مجموعاتي في المبارزات الحرة وشاهد مبارزة وحدة المعالجة المركزية.",
    ),
    "1 randomized card is left out.": (
        "1 zufällige Karte wird weggelassen.",
        "Se deja fuera 1 carta aleatoria.",
        "1 carte aléatoire est laissée de côté.",
        "1 carta casuale viene esclusa.",
        "1 carta aleatória fica de fora.",
        "ランダム化カード1枚は含まれません。",
        "무작위 카드 1장은 제외됩니다.",
        "1张随机卡不会包含在内。",
        "1張隨機卡不會包含在內。",
        "تُستبعد بطاقة عشوائية واحدة.",
    ),
    "{0} randomized cards are left out.": (
        "{0} zufällige Karten werden weggelassen.",
        "Se dejan fuera {0} cartas aleatorias.",
        "{0} cartes aléatoires sont laissées de côté.",
        "{0} carte casuali vengono escluse.",
        "{0} cartas aleatórias ficam de fora.",
        "ランダム化カード{0}枚は含まれません。",
        "무작위 카드 {0}장은 제외됩니다.",
        "{0}张随机卡不会包含在内。",
        "{0}張隨機卡不會包含在內。",
        "تُستبعد {0} بطاقات عشوائية.",
    ),
    "Saved to My decks.": (
        "In Meine Decks gespeichert.",
        "Guardado en Mis decks.",
        "Enregistré dans Mes Decks.",
        "Salvato in I miei Deck.",
        "Salvo em Meus Decks.",
        "マイデッキに保存しました。",
        "내 덱에 저장했습니다.",
        "已保存到我的卡组。",
        "已儲存到我的牌組。",
        "حُفظت في مجموعاتي.",
    ),
    # Already in most languages; filled where missing.
    "Deck name": (
        "Deckname",
        "Nombre del deck",
        "Nom du Deck",
        "Nome del Deck",
        "Nome do Deck",
        "デッキ名",
        "덱 이름",
        "卡组名称",
        "牌組名稱",
        "اسم المجموعة",
    ),
    "Saved": (
        "Gespeichert",
        "Guardado",
        "Enregistré",
        "Salvato",
        "Salvo",
        "保存済み",
        "저장됨",
        "已保存",
        "已儲存",
        "محفوظ",
    ),
}
CTX = 'Dec 14 (run deck save): run end screen "Add to saved decks" and its name window'


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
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
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
            }
        )
    if fresh:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
