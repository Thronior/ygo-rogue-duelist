"""Harpie's Call (the user's relic, Discord 2026-12-01) and Harpie Lady Sisters' Nest, which takes it in as a third piece and
also Special Summons a Harpie's Pet Dragon at the start of the Duel. The relic name, its text and the Nest's new text in the
8 game languages: card names as the game's card translations give them ("Harpie Lady": Harpyie / Dama Arpía / Dame Harpie /
Lady Arpia / Lady Harpia / ハーピィ・レディ / 해피 레이디 / 鹰身女郎), wording as Gadget Stronghold's starting-hand text and
My Pride and Soul's start-of-Duel Special Summon. The Nest's old sentences reuse its existing translation. Existing
translations are never overwritten; running it again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
NAME = "Harpie's Call"
CALL = 'Add up to 3 random "Harpie Lady" from your Deck to your starting hand.'
DRAGON = 'At the start of the Duel: Special Summon 1 "Harpie\'s Pet Dragon" from your Deck in Attack Position.'
NEST_OLD = (
    "Your Harpie monsters gain 800 ATK. The first time each turn that one or more of your Harpie monsters would be "
    "destroyed by battle or card effect, they are not destroyed."
)
NEST_NEW = CALL + " " + DRAGON + " " + NEST_OLD
NAMES = (
    "Ruf der Harpyien",
    "Llamada de la Arpía",
    "Appel des Harpies",
    "Richiamo delle Arpie",
    "Chamado da Harpia",
    "ハーピィの呼び声",
    "해피의 부름",
    "鹰身的呼唤",
)
CALLS = (
    "Füge deiner Starthand bis zu 3 zufällige „Harpyie“ von deinem Deck hinzu.",
    'Añade a tu mano inicial hasta 3 "Dama Arpía" aleatorias de tu Deck.',
    'Ajoutez jusqu\'à 3 "Dame Harpie" aléatoires depuis votre Deck à votre main de départ.',
    'Aggiungi alla tua mano iniziale fino a 3 "Lady Arpia" casuali dal tuo Deck.',
    'Adicione até 3 "Lady Harpia" aleatórias do seu Deck à sua mão inicial.',
    "自分のデッキからランダムに「ハーピィ・レディ」を3枚まで初期手札に加える。",
    "자신의 덱에서 무작위 「해피 레이디」를 3장까지 자신의 첫 패에 넣는다.",
    "从自己卡组把随机最多3张「鹰身女郎」加入自己的起手手卡。",
)
DRAGONS = (
    "Zu Beginn des Duells: Beschwöre 1 „Spieldrache der Harpyien“ als Spezialbeschwörung in Angriffsposition von deinem Deck.",
    'Al comienzo del Duelo: Invoca de Modo Especial 1 "Dragón Mascota de Arpía" desde tu Deck en Posición de Ataque.',
    'Au début du Duel : Invoquez Spécialement 1 "Dragon de harpie" depuis votre Deck en Position d\'Attaque.',
    'All\'inizio del Duello: Evoca Specialmente 1 "Draghetto delle Arpie" dal tuo Deck in Posizione di Attacco.',
    'No início do Duelo: faça a Invocação-Especial de 1 "Dragão de Estimação da Harpia" do seu Deck em Posição de Ataque.',
    "デュエル開始時に、デッキから「ハーピィズペット竜」1体を攻撃表示で特殊召喚する。",
    "듀얼 개시시에, 덱에서 「해피의 애완 드래곤」 1장을 공격 표시로 특수 소환한다.",
    "决斗开始时，从卡组把1只「鹰身女妖的宠物龙」攻击表示特殊召唤。",
)


def nest(lang, index, table):
    old = table.get(NEST_OLD)
    if not old:
        return None
    if (
        lang == "zh"
    ):  # The Nest's zh text numbers its effects: the two new ones come first.
        return (
            "①："
            + CALLS[index]
            + "②："
            + DRAGONS[index]
            + old.replace("②：", "④：").replace("①：", "③：")
        )
    sep = "" if lang == "ja" else " "
    return CALLS[index] + sep + DRAGONS[index] + sep + old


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
        terms = {NAME: NAMES[index], CALL: CALLS[index], DRAGON: DRAGONS[index]}
        text = nest(lang, index, table)
        assert text, (lang, "the Nest has no translation to build on")
        terms[NEST_NEW] = text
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
    ctx = {
        NAME: "relic name (approved_relics.py harpies_call), 2026-12-01",
        CALL: "relic text (approved_relics.py harpies_call), 2026-12-01",
        DRAGON: "Harpie Lady Sisters' Nest sentence (relic_fusions.py), 2026-12-01",
        NEST_NEW: "relic_fusions.py Harpie Lady Sisters' Nest text (Harpie's Call joined, 2026-12-01)",
    }
    fresh = [key for key in ctx if key not in known]
    for key in fresh:
        rows.append({"group": "relic", "en": key, "kind": "exact", "ctx": ctx[key]})
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
