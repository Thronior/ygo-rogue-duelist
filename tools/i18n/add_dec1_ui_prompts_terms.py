"""UI decisions from the developer (2026-12-01): a mandatory effect's card pops up as "Mandatory effect" before the card
choice it asks for (The Unfriendly Amazon's Standby Phase Tribute), tapping a locked Battle Phase button says why in the
top-right toast, and Ghost Destruction's banish gets a Random button. The new strings in the 8 game languages, worded like
the game's existing terms (Battle Phase stays "Battle Phase" in de/es/fr/it, as the phase button does). Existing
translations are never overwritten. Run once; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
EXACT = {
    "Mandatory effect": (
        "Pflichteffekt",
        "Efecto obligatorio",
        "Effet obligatoire",
        "Effetto obbligatorio",
        "Efeito obrigatório",
        "強制効果",
        "강제 효과",
        "强制效果",
    ),
    "Random": (
        "Zufällig",
        "Al azar",
        "Au hasard",
        "Casuale",
        "Aleatório",
        "ランダム",
        "무작위",
        "随机",
    ),
    "Choose one at random": (
        "Zufällig eine auswählen",
        "Elegir una al azar",
        "En choisir une au hasard",
        "Scegline una a caso",
        "Escolher uma aleatoriamente",
        "ランダムに1枚選ぶ",
        "무작위로 1장 선택",
        "随机选择1张",
    ),
    "You can't enter the Battle Phase right now.": (
        "Du kannst die Battle Phase gerade nicht betreten.",
        "Ahora no puedes entrar en la Battle Phase.",
        "Tu ne peux pas entrer dans la Battle Phase pour le moment.",
        "Al momento non puoi entrare nella Battle Phase.",
        "Você não pode entrar na Fase de Batalha agora.",
        "今はバトルフェイズに入れません。",
        "지금은 배틀 페이즈에 들어갈 수 없습니다.",
        "现在无法进入战斗阶段。",
    ),
    "No Battle Phase on the first turn.": (
        "Im ersten Spielzug gibt es keine Battle Phase.",
        "No hay Battle Phase en el primer turno.",
        "Pas de Battle Phase au premier tour.",
        "Nessuna Battle Phase nel primo turno.",
        "Não há Fase de Batalha no primeiro turno.",
        "最初のターンはバトルフェイズを行えません。",
        "첫 턴에는 배틀 페이즈를 할 수 없습니다.",
        "第一回合不能进行战斗阶段。",
    ),
    "The Battle Phase is over for this turn.": (
        "Die Battle Phase ist für diesen Spielzug vorbei.",
        "La Battle Phase de este turno ya terminó.",
        "La Battle Phase de ce tour est terminée.",
        "La Battle Phase di questo turno è finita.",
        "A Fase de Batalha deste turno já terminou.",
        "このターンのバトルフェイズは終了しました。",
        "이번 턴의 배틀 페이즈는 끝났습니다.",
        "本回合的战斗阶段已经结束。",
    ),
    "You can only enter the Battle Phase during your turn.": (
        "Du kannst die Battle Phase nur in deinem Spielzug betreten.",
        "Solo puedes entrar en la Battle Phase durante tu turno.",
        "Tu ne peux entrer dans la Battle Phase que pendant ton tour.",
        "Puoi entrare nella Battle Phase solo durante il tuo turno.",
        "Você só pode entrar na Fase de Batalha durante o seu turno.",
        "バトルフェイズに入れるのは自分のターンだけです。",
        "배틀 페이즈는 자신의 턴에만 들어갈 수 있습니다.",
        "只能在自己的回合进入战斗阶段。",
    ),
    "You skip this Battle Phase.": (
        "Du überspringst diese Battle Phase.",
        "Te saltas esta Battle Phase.",
        "Tu passes cette Battle Phase.",
        "Salti questa Battle Phase.",
        "Você pula esta Fase de Batalha.",
        "このバトルフェイズはスキップされます。",
        "이번 배틀 페이즈는 스킵됩니다.",
        "跳过这次战斗阶段。",
    ),
}
PATTERN = {
    "{0}: you can't enter the Battle Phase this turn.": (
        "{0}: Du kannst in diesem Spielzug die Battle Phase nicht betreten.",
        "{0}: no puedes entrar en la Battle Phase este turno.",
        "{0} : tu ne peux pas entrer dans la Battle Phase ce tour-ci.",
        "{0}: non puoi entrare nella Battle Phase in questo turno.",
        "{0}: você não pode entrar na Fase de Batalha neste turno.",
        "{0}：このターン、バトルフェイズに入れません。",
        "{0}: 이번 턴에는 배틀 페이즈에 들어갈 수 없습니다.",
        "{0}：这个回合不能进入战斗阶段。",
    ),
    "{0}: you skip this Battle Phase.": (
        "{0}: Du überspringst diese Battle Phase.",
        "{0}: te saltas esta Battle Phase.",
        "{0} : tu passes cette Battle Phase.",
        "{0}: salti questa Battle Phase.",
        "{0}: você pula esta Fase de Batalha.",
        "{0}：このバトルフェイズはスキップされます。",
        "{0}: 이번 배틀 페이즈는 스킵됩니다.",
        "{0}：跳过这次战斗阶段。",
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
    terms = {**EXACT, **PATTERN}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key, values in terms.items():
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
    fresh = [key for key in terms if key not in known]
    for key in fresh:
        ctx = (
            "mandatory effect card pop-up (selection-feedback.js)"
            if key == "Mandatory effect"
            else (
                "Ghost Destruction's Random button (mobile.js)"
                if "andom" in key
                else "Battle Phase lock toast when the Battle Phase button is tapped (mobile.js battlePhaseNotice)"
            )
        )
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if key in PATTERN else "exact",
                "ctx": ctx + ", 2026-12-01",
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
