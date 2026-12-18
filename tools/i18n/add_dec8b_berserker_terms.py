"""Berserker's Pact's new drawback clauses (user, 2026-12-08): "Monsters you control must attack, if able. You must conduct
your Battle Phase, if able." The joined relic text (approved_relics.py), the shadow relic screen's drawback part
(experience-ui.js cursedParts splits after the first sentence) and the two phase-bar notices (mobile.js
forcedBattleNotice), in the 9 game languages. Each translation builds on the relic's existing text, so its terms stay the
same. Existing translations are never overwritten; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
UPSIDE = "Monsters you control can make 1 more attack during each Battle Phase than they otherwise could."
OLD_DRAWBACK = "You cannot Set monsters or Special Summon them in Defense Position."
OLD_TEXT = UPSIDE + " " + OLD_DRAWBACK
NEW = "Monsters you control must attack, if able. You must conduct your Battle Phase, if able."
DRAWBACK = OLD_DRAWBACK + " " + NEW
TEXT = UPSIDE + " " + DRAWBACK
MAIN_NOTICE = "You must enter the Battle Phase this turn."
BATTLE_NOTICE = "A monster you control must attack, if able."
NEWS = {
    "de": "Alle Monster, die du kontrollierst, müssen angreifen, falls möglich. Du musst deine Battle Phase durchführen, falls möglich.",
    "es": "Los monstruos que controles deben atacar, si pueden. Debes llevar a cabo tu Battle Phase, si puedes.",
    "fr": "Les monstres que vous contrôlez doivent attaquer, si possible. Vous devez effectuer votre Battle Phase, si possible.",
    "it": "I mostri che controlli devono attaccare, se possibile. Devi effettuare la tua Battle Phase, se possibile.",
    "pt": "Os monstros que você controla devem atacar, se possível. Você deve realizar sua Fase de Batalha, se possível.",
    "ja": "自分フィールドのモンスターは可能な限り攻撃しなければならない。自分は可能な限りバトルフェイズを行わなければならない。",
    "ko": "자신 필드의 몬스터는 가능하면 공격해야 한다. 자신은 가능하면 배틀 페이즈를 진행해야 한다.",
    "zh": "自己场上的怪兽在可以攻击的场合必须作出攻击。自己在可以进行战斗阶段的场合必须进行战斗阶段。",
    "ar": "يجب على الوحوش التي تتحكم فيها أن تهاجم، إن أمكن. يجب عليك إجراء مرحلة المعركة الخاصة بك، إن أمكن.",
}
# The Chinese relic text numbers its clauses (①：...②：...), so the new ones continue the count there.
ZH_TEXT_TAIL = "③：自己场上的怪兽在可以攻击的场合必须作出攻击。④：自己在可以进行战斗阶段的场合必须进行战斗阶段。"
MAIN_NOTICES = {
    "de": "Du musst in diesem Spielzug in die Battle Phase eintreten.",
    "es": "Debes entrar en la Battle Phase este turno.",
    "fr": "Vous devez entrer en Battle Phase ce tour-ci.",
    "it": "Devi entrare nella Battle Phase in questo turno.",
    "pt": "Você deve entrar na Fase de Batalha neste turno.",
    "ja": "このターン、バトルフェイズに入らなければならない。",
    "ko": "이번 턴에는 배틀 페이즈에 들어가야 한다.",
    "zh": "这个回合必须进入战斗阶段。",
    "ar": "يجب عليك دخول مرحلة المعركة في هذا الدور.",
}
BATTLE_NOTICES = {
    "de": "Ein Monster, das du kontrollierst, muss angreifen, falls möglich.",
    "es": "Un monstruo que controlas debe atacar, si puede.",
    "fr": "Un monstre que vous contrôlez doit attaquer, si possible.",
    "it": "Un mostro che controlli deve attaccare, se possibile.",
    "pt": "Um monstro que você controla deve atacar, se possível.",
    "ja": "自分フィールドのモンスターは可能な限り攻撃しなければならない。",
    "ko": "자신 필드의 몬스터는 가능하면 공격해야 한다.",
    "zh": "自己场上的怪兽在可以攻击的场合必须作出攻击。",
    "ar": "يجب على وحش تتحكم فيه أن يهاجم، إن أمكن.",
}


def main():
    added = {}
    for lang in LANGS:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        assert table.get(OLD_TEXT) and table.get(OLD_DRAWBACK), (
            lang,
            "Berserker's Pact has no translation to build on",
        )
        join = "" if lang in ("ja", "zh") else " "
        tail = ZH_TEXT_TAIL if lang == "zh" else NEWS[lang]
        terms = {
            TEXT: table[OLD_TEXT] + join + tail,
            DRAWBACK: table[OLD_DRAWBACK] + join + NEWS[lang],
            NEW: NEWS[lang],
            MAIN_NOTICE: MAIN_NOTICES[lang],
            BATTLE_NOTICE: BATTLE_NOTICES[lang],
        }
        count = 0
        for key, value in terms.items():
            if key not in table:
                table[key] = value
                count += 1
        if count:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
    ctx = {
        TEXT: "relic text (approved_relics.py berserkers_pact), 2026-12-08",
        DRAWBACK: "relic effect part (cursed_berserkers_pact), 2026-12-08",
        NEW: "relic effect part (cursed_berserkers_pact), 2026-12-08",
        MAIN_NOTICE: "duel phase bar notice (mobile.js forcedBattleNotice), 2026-12-08",
        BATTLE_NOTICE: "duel phase bar notice (mobile.js forcedBattleNotice), 2026-12-08",
    }
    fresh = [key for key in ctx if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui" if key in (MAIN_NOTICE, BATTLE_NOTICE) else "relic",
                "en": key,
                "kind": "exact",
                "ctx": ctx[key],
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
