"""Adds the Tag save slot text (user, 2026-11-29): Host opens a save slot window; an empty slot starts a new Tag run there,
a slot holding a run asks Continue (a new room where whoever joins plays Player 2) or Overwrite. Slot cards reuse the solo
save slot strings (Slot {0}, Start here, Last played: {0}, Loop {0} · Duel {1}/9). Existing translations are never
overwritten; REMOVED drops the two strings of the first version's Resume window, which never shipped. Running it again
changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
PATTERN = "pattern"
REMOVED = (
    "Resume a saved Tag run",
    "This opens a new room with a new code. Whoever joins plays Player 2 and continues their deck.",
)
TERMS = {
    "Continue or overwrite": (
        "Fortsetzen oder überschreiben",
        "Continuar o sobrescribir",
        "Continuer ou écraser",
        "Continua o sovrascrivi",
        "Continuar ou substituir",
        "続ける／上書き",
        "이어하기 또는 덮어쓰기",
        "继续或覆盖",
    ),
    "Overwrite": (
        "Überschreiben",
        "Sobrescribir",
        "Écraser",
        "Sovrascrivi",
        "Substituir",
        "上書き",
        "덮어쓰기",
        "覆盖",
    ),
    "Save slot {0}": (
        "Speicherplatz {0}",
        "Ranura {0}",
        "Emplacement {0}",
        "Slot di salvataggio {0}",
        "Espaço {0}",
        "セーブスロット{0}",
        "저장 슬롯 {0}",
        "存档位{0}",
    ),
    "This slot already holds a Tag run. Continue it, or overwrite it with a new run?": (
        "In diesem Speicherplatz liegt schon ein Tag-Durchlauf. Fortsetzen oder mit einem neuen Durchlauf überschreiben?",
        "Esta ranura ya tiene una partida Tag. ¿Continuarla o sobrescribirla con una partida nueva?",
        "Cet emplacement contient déjà une partie Tag. La continuer, ou l'écraser avec une nouvelle partie ?",
        "Questo slot contiene già una partita Tag. Continuarla o sovrascriverla con una nuova partita?",
        "Este espaço já tem uma jornada Tag. Continuar ou substituir por uma nova jornada?",
        "このスロットにはタッグランが保存されています。続けますか？それとも新しいランで上書きしますか？",
        "이 슬롯에는 이미 태그 런이 있습니다. 이어하시겠습니까, 아니면 새 런으로 덮어쓰시겠습니까?",
        "该存档位已有一个双打冒险。要继续，还是用新的冒险覆盖？",
    ),
    "Continuing opens a new room with a new code. Whoever joins plays Player 2 and continues their deck.": (
        "Beim Fortsetzen wird ein neuer Raum mit neuem Code geöffnet. Wer beitritt, spielt als Spieler 2 und übernimmt dessen Deck.",
        "Al continuar se abre una sala nueva con un código nuevo. Quien se una jugará como Jugador 2 y continuará con su Deck.",
        "Continuer ouvre une nouvelle salle avec un nouveau code. Celui qui la rejoint joue le Joueur 2 et reprend son Deck.",
        "Continuando si apre una nuova stanza con un nuovo codice. Chi entra gioca come Giocatore 2 e continua con il suo Deck.",
        "Ao continuar, uma nova sala é aberta com um novo código. Quem entrar joga como Jogador 2 e continua com o Deck dele.",
        "続けると、新しいコードで新しいルームを開きます。参加した人がプレイヤー2としてそのデッキを引き継ぎます。",
        "이어하면 새 코드로 새 방을 엽니다. 참가한 사람이 플레이어 2로 그 덱을 이어받습니다.",
        "继续时将以新代码开启一个新房间。加入者将作为玩家2继续使用其卡组。",
    ),
    "Your Tag run is saved on your device in this slot. Only the host keeps the save.": (
        "Dein Tag-Durchlauf wird in diesem Slot auf deinem Gerät gespeichert. Nur der Host behält den Spielstand.",
        "Tu partida Tag se guarda en esta ranura de tu dispositivo. Solo el anfitrión conserva la partida guardada.",
        "Votre partie Tag est enregistrée sur votre appareil dans cet emplacement. Seul l'hôte conserve la sauvegarde.",
        "La tua partita Tag viene salvata sul tuo dispositivo in questo slot. Solo chi ospita conserva il salvataggio.",
        "Sua jornada Tag é salva no seu dispositivo neste espaço. Só o anfitrião guarda o save.",
        "タッグランはこのスロットに端末内で保存されます。セーブデータはホストだけが持ちます。",
        "태그 런은 이 슬롯에 기기 내로 저장됩니다. 저장 데이터는 호스트만 가집니다.",
        "双打冒险会保存在你设备上的这个存档位中。只有房主保留存档。",
    ),
    "Resuming the run in save slot {0}. Whoever joins plays Player 2 ({1}).": (
        "Der Durchlauf aus Speicherplatz {0} wird fortgesetzt. Wer beitritt, spielt als Spieler 2 ({1}).",
        "Reanudando la partida de la ranura {0}. Quien se una jugará como Jugador 2 ({1}).",
        "Reprise de la partie de l'emplacement {0}. Celui qui rejoint joue le Joueur 2 ({1}).",
        "Ripresa della partita dello slot {0}. Chi entra gioca come Giocatore 2 ({1}).",
        "Retomando a jornada do espaço {0}. Quem entrar joga como Jogador 2 ({1}).",
        "スロット{0}のランを再開します。参加した人がプレイヤー2（{1}）になります。",
        "슬롯 {0}의 런을 이어갑니다. 참가한 사람이 플레이어 2({1})가 됩니다.",
        "正在继续存档位{0}的冒险。加入者将成为玩家2（{1}）。",
    ),
    "Resuming the run in save slot {0}. Whoever joins plays Player 2.": (
        "Der Durchlauf aus Speicherplatz {0} wird fortgesetzt. Wer beitritt, spielt als Spieler 2.",
        "Reanudando la partida de la ranura {0}. Quien se una jugará como Jugador 2.",
        "Reprise de la partie de l'emplacement {0}. Celui qui rejoint joue le Joueur 2.",
        "Ripresa della partita dello slot {0}. Chi entra gioca come Giocatore 2.",
        "Retomando a jornada do espaço {0}. Quem entrar joga como Jogador 2.",
        "スロット{0}のランを再開します。参加した人がプレイヤー2になります。",
        "슬롯 {0}의 런을 이어갑니다. 참가한 사람이 플레이어 2가 됩니다.",
        "正在继续存档位{0}的冒险。加入者将成为玩家2。",
    ),
    "That save slot has no Tag run to resume.": (
        "In diesem Speicherplatz gibt es keinen Tag-Durchlauf zum Fortsetzen.",
        "Esa ranura de guardado no tiene ninguna partida Tag que reanudar.",
        "Cet emplacement de sauvegarde n'a aucune partie Tag à reprendre.",
        "Questo slot di salvataggio non ha nessuna partita Tag da riprendere.",
        "Esse espaço de salvamento não tem nenhuma jornada Tag para retomar.",
        "このスロットには再開できるタッグランがありません。",
        "이 슬롯에는 이어할 태그 런이 없습니다.",
        "该存档位没有可继续的双打冒险。",
    ),
}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key in REMOVED:
            if key in table:
                del table[key]
                count += 1
        for key, values in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    before = len(rows)
    rows[:] = [r for r in rows if r.get("en") not in REMOVED]
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": PATTERN if "{0}" in key else "exact",
                "ctx": "Tag save slots (2026-11-29)",
            }
        )
    if fresh or len(rows) != before + len(fresh):
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("changed", added, "catalog rows added", len(fresh))


if __name__ == "__main__":
    main()
