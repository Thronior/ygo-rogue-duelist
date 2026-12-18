"""Tag rooms (user, 2026-11-30): opening Tag no longer reconnects to a room left mid-run by itself; a window asks
"Rejoin your Tag run?" (tag-ui.js autoRejoin). Existing translations are never overwritten. Running it again changes nothing.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Rejoin your Tag run?": (
        "Deinem Tag-Run wieder beitreten?",
        "¿Volver a tu partida Tag?",
        "Rejoindre votre partie Tag ?",
        "Rientrare nella tua partita Tag?",
        "Voltar para sua partida Tag?",
        "タッグランに戻りますか？",
        "태그 런에 다시 참가할까요?",
        "重新加入你的双打挑战？",
    ),
    "You left this Tag room before the run was over. Rejoin it, or leave it and start something new?": (
        "Du hast diesen Tag-Raum vor dem Ende des Runs verlassen. Wieder beitreten oder ihn verlassen und etwas Neues starten?",
        "Saliste de esta sala Tag antes de que terminara la partida. ¿Volver a entrar o dejarla y empezar algo nuevo?",
        "Vous avez quitté ce salon Tag avant la fin de la partie. Le rejoindre, ou le laisser et commencer autre chose ?",
        "Hai lasciato questa stanza Tag prima della fine della partita. Rientrare o lasciarla e iniziare qualcosa di nuovo?",
        "Você saiu desta sala Tag antes de a partida terminar. Voltar para ela ou deixá-la e começar algo novo?",
        "ランが終わる前にこのタッグルームを抜けました。戻りますか？それともこのルームを離れて新しく始めますか？",
        "런이 끝나기 전에 이 태그 방을 나갔습니다. 다시 참가할까요, 아니면 나가고 새로 시작할까요?",
        "你在挑战结束前离开了这个双打房间。要重新加入，还是放弃它并开始新的内容？",
    ),
    "Rejoin": (
        "Wieder beitreten",
        "Volver a entrar",
        "Rejoindre",
        "Rientra",
        "Voltar",
        "戻る",
        "다시 참가",
        "重新加入",
    ),
    "Leave it": (
        "Verlassen",
        "Dejarla",
        "Le laisser",
        "Lasciala",
        "Deixar",
        "離れる",
        "나가기",
        "放弃",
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
    known = {r["en"] for r in rows}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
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
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "tag-ui.js rejoin window instead of auto-reconnect (2026-11-30)",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
