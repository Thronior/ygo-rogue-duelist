"""Fusion Gate's new text (user, 2026-12-13: Fusion Monsters +500 ATK, any monster as any Fusion Material) in de, es, fr, it,
ja, ko, pt, zh, zh-tw and ar, plus its catalog row. The English key is read from relic_fusions.py; the old Standby Phase
sentence keeps its existing translations, and the Fusion Monster wording follows Fusion Weapon's. Never overwrites an
existing translation. Pass a folder to write into another copy of data/i18n."""

import json
import re
import runpy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "game"))
import game_path

game_path.install()
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
import relic_fusions

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "zh-tw", "ar"]
OLD = "During your Standby Phase, if you control no monsters, Special Summon 1 monster from your Fusion Deck."
TEXT = next(t for k, _, t, *_ in relic_fusions.FUSED if k == "fusion_gate")
NEW = (
    "Alle Fusionsmonster, die du kontrollierst, erhalten 500 ATK. Jedes Monster kann als jedes beliebige Fusionsmaterial für deine Fusionsbeschwörungen verwendet werden. ",
    "Los Monstruos de Fusión que controles ganan 500 ATK. Cualquier monstruo puede usarse como cualquier Material de Fusión para tus Invocaciones por Fusión. ",
    "Les Monstres Fusion que vous contrôlez gagnent 500 ATK. N'importe quel monstre peut être utilisé comme n'importe quel Matériel de Fusion pour vos Invocations Fusion. ",
    "I Mostri Fusione che controlli guadagnano 500 ATK. Qualsiasi mostro può essere usato come qualsiasi Materiale da Fusione per le tue Evocazioni Fusione. ",
    "自分フィールドの融合モンスターの攻撃力は500アップする。自分の融合召喚では、どのモンスターもあらゆる融合素材として使用できる。",
    "자신 필드의 융합 몬스터의 공격력은 500 올린다. 자신의 융합 소환에서는, 어떤 몬스터라도 모든 융합 소재로 사용할 수 있다. ",
    "Os Monstros de Fusão que você controla ganham 500 de ATK. Qualquer monstro pode ser usado como qualquer Matéria de Fusão para suas Invocações-Fusão. ",
    "自己场上的融合怪兽的攻击力上升500。自己的融合召唤中，任何怪兽都能作为任何融合素材使用。",
    "自己場上的融合怪獸的攻擊力上升500。自己的融合召喚中，任何怪獸都能作為任何融合素材使用。",
    "تكسب وحوش الاندماج التي تتحكم فيها 500 هجوم. يمكن استخدام أي وحش كأي مادة اندماج لاستدعاءات الاندماج الخاصة بك. ",
)


def main(base=ROOT / "data/i18n"):
    base = Path(base)
    assert TEXT.endswith(OLD) and len(NEW) == len(LANGS), TEXT
    for i, lang in enumerate(LANGS):
        path = base / f"ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        if TEXT not in table:
            table[TEXT] = NEW[i] + table[OLD]
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
    path = base / "catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    en = re.sub(r"\s+", " ", TEXT).strip()
    if ("relic", en) not in {(r["group"], r["en"]) for r in rows}:
        rows.append(
            {
                "group": "relic",
                "en": en,
                "kind": "exact",
                "ctx": "relic effect (fusion_gate)",
            }
        )
        path.write_text(
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main(*sys.argv[1:])
