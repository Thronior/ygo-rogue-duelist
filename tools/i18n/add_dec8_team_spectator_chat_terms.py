"""Online chat text for 2026-12-08, in every language:
- Team chat in 2v2 Draft rooms (POKE2950 on Discord: "is it possible have option to chat in 2v2 drafts with only
  ally"; the user chose a Team/All switch). The switch shows "All" (already translated) or "Team"; team lines carry a
  bracketed "Team" tag; the text box says "Message your team" while Team is on.
- Spectator chat (user: "also allow spectators to join the chat of a room they are spectating"): a spectator's line
  carries a bracketed "Spectator" tag and the room hub's number for that spectator.
Then run tools/i18n/build_bundles.py. Existing translations are never overwritten. Re-running changes nothing.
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
TERMS = {
    "Team": (
        "exact",
        "online-chat.js: the Team/All switch label in 2v2 Draft chat, and the [Team] tag on a team-only line",
        ("Team", "Equipo", "Équipe", "Squadra", "Equipe", "チーム", "팀", "队伍"),
    ),
    "Spectator": (
        "exact",
        "online-chat.js: the [Spectator] tag before a spectator's number on a chat line and on its Mute button",
        (
            "Zuschauer",
            "Espectador",
            "Spectateur",
            "Spettatore",
            "Espectador",
            "観戦者",
            "관전자",
            "观众",
        ),
    ),
    "Message your team": (
        "exact",
        "online-chat.js: chat text box placeholder while the Team switch is on (2v2 Draft)",
        (
            "Nachricht an dein Team",
            "Mensaje para tu equipo",
            "Message pour votre équipe",
            "Messaggio per la tua squadra",
            "Mensagem para sua equipe",
            "チームへのメッセージ",
            "팀에게 보낼 메시지",
            "发给队友的消息",
        ),
    ),
    "Who sees your message: everyone (All) or only your partner (Team)": (
        "exact",
        "online-chat.js: tooltip of the Team/All switch; the words in brackets match the switch labels",
        (
            "Wer deine Nachricht sieht: alle (Alle) oder nur dein Partner (Team)",
            "Quién ve tu mensaje: todos (Todos) o solo tu compañero (Equipo)",
            "Qui voit votre message : tout le monde (Tous) ou seulement votre partenaire (Équipe)",
            "Chi vede il tuo messaggio: tutti (Tutte) o solo il tuo compagno (Squadra)",
            "Quem vê sua mensagem: todos (Todos) ou só seu parceiro (Equipe)",
            "メッセージの送信先：全員（すべて）またはパートナーのみ（チーム）",
            "메시지를 볼 사람: 모두(전체) 또는 파트너만(팀)",
            "谁能看到你的消息：所有人（全部）或仅你的队友（队伍）",
        ),
    ),
}


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, (_, _, values) in TERMS.items():
            if key not in table:
                table[key] = values[index]
                count += 1
        if count:
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(catalog_path.read_text(encoding="utf8"))
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": TERMS[key][0],
                "ctx": TERMS[key][1] + " (2026-12-08)",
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
