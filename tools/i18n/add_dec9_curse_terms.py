"""The two boss curses of 2026-12-09 (Discord, with the user's changes): Ashen Droll (UberTrainer3000) and Ojamagic
(Xaddgx). Their names and their base and amplified (Challenge Level 2+) texts, in every language, Arabic included.

"Ojama Token" uses each language's card name (data/i18n/cards, 29843092), and the Summon, Tribute, Phase and draw terms
the language's card texts use. After this, run tools/i18n/build_bundles.py. Existing translations are never overwritten.
Re-running changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
ASHEN = "You cannot add cards from your Deck to your hand, except by drawing them."
ASHEN_AMP = "You cannot add cards to your hand, except by drawing them, and you cannot draw cards, except for your normal draw (1 card) in your Draw Phase."
OJAMA = 'During each of your Standby Phases: Special Summon 1 "Ojama Token" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. It cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 500 damage.'
OJAMA_AMP = 'During each of your Standby Phases: Special Summon 3 "Ojama Tokens" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage.'

TERMS = {
    "Ashen Droll": (
        "Aschen-Droll",
        "Droll de Ceniza",
        "Droll Cendré",
        "Droll Cinereo",
        "Droll de Cinzas",
        "灰流ドロール",
        "잿빛 드롤",
        "灰烬封锁鸟",
        "درول الرماد",
    ),
    "Ojamagic": (
        "Ojamagie",
        "Ojamagia",
        "Ojamagie",
        "Ojamagia",
        "Ojamagia",
        "おジャマジック",
        "방해꾼 매직",
        "扰乱魔法",
        "أوجاماجيك",
    ),
    ASHEN: (
        "Du kannst keine Karten aus deinem Deck auf deine Hand nehmen, außer indem du sie ziehst.",
        "No puedes añadir cartas de tu Deck a tu mano, excepto robándolas.",
        "Vous ne pouvez pas ajouter de cartes depuis votre Deck à votre main, sauf en les piochant.",
        "Non puoi aggiungere carte dal tuo Deck alla tua mano, eccetto pescandole.",
        "Você não pode adicionar cards do seu Deck à sua mão, exceto comprando-os.",
        "自分はドロー以外の方法でデッキからカードを手札に加える事ができない。",
        "자신은 드로우 이외의 방법으로 덱에서 카드를 패에 넣을 수 없다.",
        "自己不能用抽卡以外的方法从卡组把卡加入手卡。",
        "لا يمكنك إضافة بطاقات من مجموعتك إلى يدك، إلا بسحبها.",
    ),
    ASHEN_AMP: (
        "Du kannst keine Karten auf deine Hand nehmen, außer indem du sie ziehst, und du kannst keine Karten ziehen, außer deinem normalen Ziehen (1 Karte) in deiner Draw Phase.",
        "No puedes añadir cartas a tu mano, excepto robándolas, y no puedes robar cartas, excepto tu robo normal (1 carta) en tu Draw Phase.",
        "Vous ne pouvez pas ajouter de cartes à votre main, sauf en les piochant, et vous ne pouvez pas piocher de cartes, sauf votre pioche normale (1 carte) durant votre Draw Phase.",
        "Non puoi aggiungere carte alla tua mano, eccetto pescandole, e non puoi pescare carte, eccetto la tua pescata normale (1 carta) nella tua Draw Phase.",
        "Você não pode adicionar cards à sua mão, exceto comprando-os, e não pode comprar cards, exceto sua compra normal (1 card) na sua Fase de Compra.",
        "自分はドロー以外の方法でカードを手札に加える事ができず、自分のドローフェイズの通常のドロー（１枚）以外でカードをドローできない。",
        "자신은 드로우 이외의 방법으로 카드를 패에 넣을 수 없으며, 자신 드로우 페이즈의 통상 드로우(1장) 이외에는 카드를 드로우할 수 없다.",
        "自己不能用抽卡以外的方法把卡加入手卡，自己的抽卡阶段的通常抽卡（1张）以外不能抽卡。",
        "لا يمكنك إضافة بطاقات إلى يدك، إلا بسحبها، ولا يمكنك سحب بطاقات، إلا سحبك العادي (بطاقة واحدة) في مرحلة السحب الخاصة بك.",
    ),
    OJAMA: (
        "Während jeder deiner Standby Phasen: Beschwöre 1 „Ojama-Spielmarke“ (Ungeheuer/LICHT/Stufe 2/ATK 0/DEF 1000) als Spezialbeschwörung in Verteidigungsposition auf deine Spielfeldseite. Sie kann nicht als Tribut für eine Tributbeschwörung verwendet werden. Jedes Mal, wenn eine dieser Spielmarken das Spielfeld verlässt, erhält ihr Beherrscher 500 Schaden.",
        'Durante cada una de tus Standby Phases: Invoca de Modo Especial 1 "Ficha de Ojama" (Bestia/LUZ/Nivel 2/ATK 0/DEF 1000) en tu Campo en Posición de Defensa. No puede ser usada como Sacrificio para una Invocación por Sacrificio. Cada vez que una de estas Fichas deja el Campo, su controlador recibe 500 puntos de daño.',
        'Durant chacune de vos Standby Phases : Invoquez Spécialement 1 "Jeton Ojama" (Bête/LUMIÈRE/Niveau 2/ATK 0/DEF 1000) sur votre Terrain en Position de Défense. Il ne peut pas être Sacrifié pour une Invocation Sacrifice. Chaque fois qu\'un de ces Jetons quitte le Terrain, son contrôleur reçoit 500 points de dommages.',
        'Durante ognuna delle tue Standby Phase: Evoca Specialmente 1 "Segna-Ojama" (Bestia/LUCE/Livello 2/ATK 0/DEF 1000) sul tuo Terreno in Posizione di Difesa. Non può essere offerto come Tributo per un\'Evocazione tramite Tributo. Ogni volta che uno di questi Segna-Mostro lascia il Terreno, il suo controllore subisce 500 danni.',
        'Durante cada uma das suas Fases de Apoio: Invoque por Especial 1 "Ficha de Ojama" (Besta/LUZ/Nível 2/ATK 0/DEF 1000) no seu campo em Posição de Defesa. Ela não pode ser oferecida como Tributo para uma Invocação-Tributo. Cada vez que uma dessas Fichas deixar o campo, o controlador dela sofre 500 de dano.',
        "自分のスタンバイフェイズ毎に、「おジャマトークン」（獣族・光・星２・攻０/守１０００）１体を自分フィールドに守備表示で特殊召喚する。このトークンはアドバンス召喚のためにはリリースできない。このトークンがフィールドから離れる度に、このトークンのコントローラーは５００ダメージを受ける。",
        '자신 스탠바이 페이즈마다, "방해꾼 토큰"(야수족 / 빛 속성 / 레벨 2 / 공 0 / 수 1000) 1장을 자신 필드에 수비 표시로 특수 소환한다. 이 토큰은 어드밴스 소환을 위해서는 릴리스할 수 없다. 이 토큰이 필드에서 벗어날 때마다, 이 토큰의 컨트롤러는 500 데미지를 받는다.',
        "自己的每次准备阶段，把1只「扰乱衍生物」（兽族·光·2星·攻0/守1000）在自己场上守备表示特殊召唤。这个衍生物不能用于上级召唤的解放。每次这个衍生物从场上离开，这个衍生物的控制者受到500伤害。",
        'خلال كل مرحلة استعداد خاصة بك: استدعِ استدعاءً خاصًا 1 "رمز أوجاما" (وحش/نور/المستوى 2/هجوم 0/دفاع 1000) إلى ملعبك في وضعية الدفاع. لا يمكن التضحية به من أجل استدعاء بالتضحية. في كل مرة يغادر فيها أحد هذه الرموز الملعب، يتلقى المتحكم به 500 ضرر.',
    ),
    OJAMA_AMP: (
        "Während jeder deiner Standby Phasen: Beschwöre 3 „Ojama-Spielmarken“ (Ungeheuer/LICHT/Stufe 2/ATK 0/DEF 1000) als Spezialbeschwörung in Verteidigungsposition auf deine Spielfeldseite. Sie können nicht als Tribut für eine Tributbeschwörung verwendet werden. Jedes Mal, wenn eine dieser Spielmarken das Spielfeld verlässt, erhält ihr Beherrscher 1000 Schaden.",
        'Durante cada una de tus Standby Phases: Invoca de Modo Especial 3 "Fichas de Ojama" (Bestia/LUZ/Nivel 2/ATK 0/DEF 1000) en tu Campo en Posición de Defensa. No pueden ser usadas como Sacrificio para una Invocación por Sacrificio. Cada vez que una de estas Fichas deja el Campo, su controlador recibe 1000 puntos de daño.',
        'Durant chacune de vos Standby Phases : Invoquez Spécialement 3 "Jetons Ojama" (Bête/LUMIÈRE/Niveau 2/ATK 0/DEF 1000) sur votre Terrain en Position de Défense. Ils ne peuvent pas être Sacrifiés pour une Invocation Sacrifice. Chaque fois qu\'un de ces Jetons quitte le Terrain, son contrôleur reçoit 1000 points de dommages.',
        'Durante ognuna delle tue Standby Phase: Evoca Specialmente 3 "Segna-Ojama" (Bestia/LUCE/Livello 2/ATK 0/DEF 1000) sul tuo Terreno in Posizione di Difesa. Non possono essere offerti come Tributo per un\'Evocazione tramite Tributo. Ogni volta che uno di questi Segna-Mostro lascia il Terreno, il suo controllore subisce 1000 danni.',
        'Durante cada uma das suas Fases de Apoio: Invoque por Especial 3 "Fichas de Ojama" (Besta/LUZ/Nível 2/ATK 0/DEF 1000) no seu campo em Posição de Defesa. Elas não podem ser oferecidas como Tributo para uma Invocação-Tributo. Cada vez que uma dessas Fichas deixar o campo, o controlador dela sofre 1000 de dano.',
        "自分のスタンバイフェイズ毎に、「おジャマトークン」（獣族・光・星２・攻０/守１０００）３体を自分フィールドに守備表示で特殊召喚する。このトークンはアドバンス召喚のためにはリリースできない。このトークンがフィールドから離れる度に、このトークンのコントローラーは１０００ダメージを受ける。",
        '자신 스탠바이 페이즈마다, "방해꾼 토큰"(야수족 / 빛 속성 / 레벨 2 / 공 0 / 수 1000) 3장을 자신 필드에 수비 표시로 특수 소환한다. 이 토큰은 어드밴스 소환을 위해서는 릴리스할 수 없다. 이 토큰이 필드에서 벗어날 때마다, 이 토큰의 컨트롤러는 1000 데미지를 받는다.',
        "自己的每次准备阶段，把3只「扰乱衍生物」（兽族·光·2星·攻0/守1000）在自己场上守备表示特殊召唤。这些衍生物不能用于上级召唤的解放。每次这些衍生物从场上离开，那个衍生物的控制者受到1000伤害。",
        'خلال كل مرحلة استعداد خاصة بك: استدعِ استدعاءً خاصًا 3 "رموز أوجاما" (وحش/نور/المستوى 2/هجوم 0/دفاع 1000) إلى ملعبك في وضعية الدفاع. لا يمكن التضحية بها من أجل استدعاء بالتضحية. في كل مرة يغادر فيها أحد هذه الرموز الملعب، يتلقى المتحكم به 1000 ضرر.',
    ),
}
assert all(len(v) == len(LANGS) for v in TERMS.values())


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
                "group": "curse",
                "en": key,
                "kind": "exact",
                "ctx": "boss curse text added 2026-12-09",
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
