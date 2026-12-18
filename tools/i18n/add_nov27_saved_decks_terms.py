"""Saved decks within a run (user, 2026-11-27): the floppy icon's window on the deck screen (android/web/src/deck/deck-slots.js).
All 8 languages, using each language's existing Deck / Main Deck / Extra Deck / Save / Cancel wording. Never overwrites an
existing translation."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]
TERMS = {
    "Saved decks": (
        "Gespeicherte Decks",
        "Decks guardados",
        "Decks enregistrés",
        "Deck salvati",
        "保存したデッキ",
        "저장한 덱",
        "Decks salvos",
        "已保存的卡组",
    ),
    "For this run only. A new run starts with empty slots.": (
        "Nur für diesen Run. Ein neuer Run beginnt mit leeren Plätzen.",
        "Solo para esta partida. Una partida nueva empieza con las ranuras vacías.",
        "Pour cette partie uniquement. Une nouvelle partie commence avec des emplacements vides.",
        "Solo per questa partita. Una nuova partita inizia con gli slot vuoti.",
        "このランのみ有効です。新しいランは空のスロットから始まります。",
        "이번 런에서만 쓸 수 있습니다. 새 런은 빈 슬롯으로 시작합니다.",
        "Só para esta partida. Uma nova partida começa com os espaços vazios.",
        "仅限本局。新的一局从空槽位开始。",
    ),
    "Empty slot": (
        "Leerer Platz",
        "Ranura vacía",
        "Emplacement vide",
        "Slot vuoto",
        "空きスロット",
        "빈 슬롯",
        "Espaço vazio",
        "空槽位",
    ),
    "Save the deck you are editing": (
        "Das Deck speichern, das du bearbeitest",
        "Guarda el deck que estás editando",
        "Enregistre le Deck que tu modifies",
        "Salva il Deck che stai modificando",
        "編集中のデッキを保存",
        "편집 중인 덱을 저장",
        "Salve o deck que você está editando",
        "保存正在编辑的卡组",
    ),
    "Deck {0}": (
        "Deck {0}",
        "Deck {0}",
        "Deck {0}",
        "Deck {0}",
        "デッキ{0}",
        "덱 {0}",
        "Deck {0}",
        "卡组 {0}",
    ),
    "Same as now": (
        "Wie jetzt",
        "Igual que ahora",
        "Identique",
        "Come ora",
        "現在と同じ",
        "현재와 같음",
        "Igual ao atual",
        "与当前相同",
    ),
    "{0} main": (
        "{0} Main",
        "{0} principal",
        "{0} Main",
        "{0} Main",
        "メイン{0}",
        "메인 {0}",
        "{0} principal",
        "主卡组 {0}",
    ),
    "{0} Extra": (
        "{0} Extra",
        "{0} Extra",
        "{0} Extra",
        "{0} Extra",
        "エクストラ{0}",
        "엑스트라 {0}",
        "{0} Adicional",
        "额外 {0}",
    ),
    "Load": (
        "Laden",
        "Cargar",
        "Charger",
        "Carica",
        "読み込む",
        "불러오기",
        "Carregar",
        "载入",
    ),
    "Save over": (
        "Überschreiben",
        "Sobrescribir",
        "Remplacer",
        "Sovrascrivi",
        "上書き",
        "덮어쓰기",
        "Substituir",
        "覆盖",
    ),
    "Save over Deck {0}?": (
        "Deck {0} überschreiben?",
        "¿Sobrescribir el Deck {0}?",
        "Remplacer le Deck {0} ?",
        "Sovrascrivere il Deck {0}?",
        "デッキ{0}に上書きしますか？",
        "덱 {0}에 덮어쓸까요?",
        "Substituir o Deck {0}?",
        "要覆盖卡组 {0} 吗？",
    ),
    "Deck {0} will be replaced by the deck you are editing.": (
        "Deck {0} wird durch das Deck ersetzt, das du bearbeitest.",
        "El Deck {0} se sustituirá por el deck que estás editando.",
        "Le Deck {0} sera remplacé par le Deck que tu modifies.",
        "Il Deck {0} sarà sostituito dal Deck che stai modificando.",
        "デッキ{0}は編集中のデッキに置き換わります。",
        "덱 {0}이(가) 편집 중인 덱으로 바뀝니다.",
        "O Deck {0} será substituído pelo deck que você está editando.",
        "卡组 {0} 将被正在编辑的卡组替换。",
    ),
    "Deck {0} saved.": (
        "Deck {0} gespeichert.",
        "Deck {0} guardado.",
        "Deck {0} enregistré.",
        "Deck {0} salvato.",
        "デッキ{0}を保存しました。",
        "덱 {0}을(를) 저장했습니다.",
        "Deck {0} salvo.",
        "已保存卡组 {0}。",
    ),
    "Deck {0} loaded.": (
        "Deck {0} geladen.",
        "Deck {0} cargado.",
        "Deck {0} chargé.",
        "Deck {0} caricato.",
        "デッキ{0}を読み込みました。",
        "덱 {0}을(를) 불러왔습니다.",
        "Deck {0} carregado.",
        "已载入卡组 {0}。",
    ),
}


def main():
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main()
