"""The user's three decisions of 2026-12-10, in every language, Arabic included.

1. Ojamagic, amplified: 3 "Ojama Tokens" once, at the start of the Duel (no more in the Standby Phases); the base text is
   unchanged. Each language starts like its other "At the start of the Duel:" Special Summon texts (Harpie's Pet Dragon
   relic); the rest is the Dec 9 translation (tools/i18n/add_dec9_curse_terms.py).
2. Court Audience: "Once per turn, "Jack's Knight" can be Normal Summoned without Tributing." instead of "... this way
   ...", the rest as the Dec 9 translation (tools/i18n/add_dec9b_relic_terms.py).
3. The Type/Attribute shop categories are "X cards", not "X monsters" (they also hold the Spells and Traps that support
   the Type or Attribute), like "Toon cards" (tools/i18n/add_dec10_ui_terms.py). Each language follows its own "X monsters"
   label with its word for cards; Arabic uses its Type/Attribute names.

The old English keys keep their old translations. After this, run tools/i18n/build_bundles.py. Existing translations are
never overwritten, except a new Court Audience text that still carries the old translation (add_dec9b_relic_terms.py reads
the English from relics_dec9b.py, so running it first would file the new text under the old wording). Re-running changes
nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar")
OJAMA_AMP = 'At the start of the Duel: Special Summon 3 "Ojama Tokens" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage.'
COURT_OLD = 'During your Main Phase, you can Normal Summon 1 "Queen\'s Knight", "King\'s Knight" or "Jack\'s Knight" in addition to your Normal Summon or Set. (You can only gain this effect once per turn.) "Jack\'s Knight" can be Normal Summoned this way without Tributing.'
COURT = 'During your Main Phase, you can Normal Summon 1 "Queen\'s Knight", "King\'s Knight" or "Jack\'s Knight" in addition to your Normal Summon or Set. (You can only gain this effect once per turn.) Once per turn, "Jack\'s Knight" can be Normal Summoned without Tributing.'

TEXTS = {
    OJAMA_AMP: (
        "Zu Beginn des Duells: Beschwöre 3 „Ojama-Spielmarken“ (Ungeheuer/LICHT/Stufe 2/ATK 0/DEF 1000) als Spezialbeschwörung in Verteidigungsposition auf deine Spielfeldseite. Sie können nicht als Tribut für eine Tributbeschwörung verwendet werden. Jedes Mal, wenn eine dieser Spielmarken das Spielfeld verlässt, erhält ihr Beherrscher 1000 Schaden.",
        'Al comienzo del Duelo: Invoca de Modo Especial 3 "Fichas de Ojama" (Bestia/LUZ/Nivel 2/ATK 0/DEF 1000) en tu Campo en Posición de Defensa. No pueden ser usadas como Sacrificio para una Invocación por Sacrificio. Cada vez que una de estas Fichas deja el Campo, su controlador recibe 1000 puntos de daño.',
        'Au début du Duel : Invoquez Spécialement 3 "Jetons Ojama" (Bête/LUMIÈRE/Niveau 2/ATK 0/DEF 1000) sur votre Terrain en Position de Défense. Ils ne peuvent pas être Sacrifiés pour une Invocation Sacrifice. Chaque fois qu\'un de ces Jetons quitte le Terrain, son contrôleur reçoit 1000 points de dommages.',
        "All'inizio del Duello: Evoca Specialmente 3 \"Segna-Ojama\" (Bestia/LUCE/Livello 2/ATK 0/DEF 1000) sul tuo Terreno in Posizione di Difesa. Non possono essere offerti come Tributo per un'Evocazione tramite Tributo. Ogni volta che uno di questi Segna-Mostro lascia il Terreno, il suo controllore subisce 1000 danni.",
        'No início do Duelo: Invoque por Especial 3 "Fichas de Ojama" (Besta/LUZ/Nível 2/ATK 0/DEF 1000) no seu campo em Posição de Defesa. Elas não podem ser oferecidas como Tributo para uma Invocação-Tributo. Cada vez que uma dessas Fichas deixar o campo, o controlador dela sofre 1000 de dano.',
        "デュエル開始時に、「おジャマトークン」（獣族・光・星２・攻０/守１０００）３体を自分フィールドに守備表示で特殊召喚する。このトークンはアドバンス召喚のためにはリリースできない。このトークンがフィールドから離れる度に、このトークンのコントローラーは１０００ダメージを受ける。",
        '듀얼 개시시에, "방해꾼 토큰"(야수족 / 빛 속성 / 레벨 2 / 공 0 / 수 1000) 3장을 자신 필드에 수비 표시로 특수 소환한다. 이 토큰은 어드밴스 소환을 위해서는 릴리스할 수 없다. 이 토큰이 필드에서 벗어날 때마다, 이 토큰의 컨트롤러는 1000 데미지를 받는다.',
        "决斗开始时，把3只「扰乱衍生物」（兽族·光·2星·攻0/守1000）在自己场上守备表示特殊召唤。这些衍生物不能用于上级召唤的解放。每次这些衍生物从场上离开，那个衍生物的控制者受到1000伤害。",
        'في بداية المبارزة: استدعِ استدعاءً خاصًا 3 "رموز أوجاما" (وحش/نور/المستوى 2/هجوم 0/دفاع 1000) إلى ملعبك في وضعية الدفاع. لا يمكن التضحية بها من أجل استدعاء بالتضحية. في كل مرة يغادر فيها أحد هذه الرموز الملعب، يتلقى المتحكم به 1000 ضرر.',
    ),
    COURT: (
        'Während deiner Main Phase kannst du zusätzlich zu deiner Normalbeschwörung oder deinem Setzen 1 "Ritterin der Königin", "Ritter des Königs" oder "Ritter des Buben" als Normalbeschwörung beschwören. (Du kannst diesen Effekt nur einmal pro Spielzug erhalten.) Einmal pro Spielzug kann "Ritter des Buben" ohne Tribut als Normalbeschwörung beschworen werden.',
        'Durante tu Main Phase, puedes Invocar de Modo Normal 1 "Escolta de la Reina", "Escolta del Rey" o "Escolta de la Sota", además de tu Invocación Normal o Colocación. (Solo puedes obtener este efecto una vez por turno.) Una vez por turno, "Escolta de la Sota" puede ser Invocada de Modo Normal sin Sacrificar.',
        'Durant votre Main Phase, vous pouvez Invoquer Normalement 1 "Chevalier de la Reine", "Chevalier du Roi" ou "Chevalier du Valet", en plus de votre Invocation Normale ou Pose. (Vous ne pouvez gagner cet effet qu\'une fois par tour.) Une fois par tour, "Chevalier du Valet" peut être Invoqué Normalement sans Sacrifice.',
        'Durante la tua Main Phase, puoi Evocare Normalmente 1 "Cavaliere della Regina", "Cavaliere del Re" o "Cavaliere del Jack", in aggiunta alla tua Evocazione Normale o Posizionamento. (Puoi ottenere questo effetto solo una volta per turno.) Una volta per turno, "Cavaliere del Jack" può essere Evocato Normalmente senza offrire Tributi.',
        'Durante sua Main Phase, você pode Invocar por Invocação-Normal 1 "O Cavaleiro da Rainha", "O Cavaleiro do Rei" ou "O Cavaleiro do Valete", além da sua Invocação-Normal ou Baixa. (Você só pode ganhar este efeito uma vez por turno.) Uma vez por turno, "O Cavaleiro do Valete" pode ser Invocado por Invocação-Normal sem Tributo.',
        "自分メインフェイズに、自分は通常召喚・セットに加えて1度だけ、「クィーンズ・ナイト」「キングス・ナイト」「ジャックス・ナイト」のいずれか1体を召喚できる（この効果は1ターンに1度しか得られない）。1ターンに1度、「ジャックス・ナイト」はリリースなしで召喚できる。",
        '자신 메인 페이즈에, 자신은 통상의 일반 소환 / 세트에 더해서 1번만, "퀸즈 나이트", "킹스 나이트", "잭스 나이트" 중 1장을 일반 소환할 수 있다(이 효과는 1턴에 1번만 얻을 수 있다). 1턴에 1번, "잭스 나이트"는 릴리스 없이 일반 소환할 수 있다.',
        "自己主要阶段，自己在通常的召唤·盖放外加上只有1次，可以把1只「王后骑士」「国王骑士」「卫兵骑士」召唤（这个效果1回合只能得到1次）。1回合1次，「卫兵骑士」可以不用解放作召唤。",
        'خلال المرحلة الرئيسية الخاصة بك، يمكنك القيام باستدعاء عادي لبطاقة واحدة من "ملكة الفرسان" أو "ملك الفرسان" أو "قائد الفرسان" بالإضافة إلى استدعائك العادي أو وضعك. (يمكنك الحصول على هذا التأثير مرة واحدة فقط في كل دور.) مرة واحدة في كل دور، يمكن استدعاء "قائد الفرسان" استدعاءً عاديًا دون تقديم قرابين.',
    ),
}
# de, es, fr, it, pt, ja, ko, zh (Arabic below).
LABELS = {
    "Aqua cards": (
        "Aqua-Karten",
        "Cartas Aqua",
        "Cartes Aqua",
        "Carte Aqua",
        "Cards Aqua",
        "水族カード",
        "물족 카드",
        "水族卡",
    ),
    "Beast cards": (
        "Ungeheuer-Karten",
        "Cartas Bestia",
        "Cartes Bête",
        "Carte Bestia",
        "Cards Besta",
        "獣族カード",
        "야수족 카드",
        "兽族卡",
    ),
    "Beast-Warrior cards": (
        "Ungeheuer-Krieger-Karten",
        "Cartas Guerrero-Bestia",
        "Cartes Bête-Guerrier",
        "Carte Guerriero-Bestia",
        "Cards Besta-Guerreira",
        "獣戦士族カード",
        "야수전사족 카드",
        "兽战士族卡",
    ),
    "Dinosaur cards": (
        "Dinosaurier-Karten",
        "Cartas Dinosaurio",
        "Cartes Dinosaure",
        "Carte Dinosauro",
        "Cards Dinossauro",
        "恐竜族カード",
        "공룡족 카드",
        "恐龙族卡",
    ),
    "Dragon cards": (
        "Drache-Karten",
        "Cartas Dragón",
        "Cartes Dragon",
        "Carte Drago",
        "Cards Dragão",
        "ドラゴン族カード",
        "드래곤족 카드",
        "龙族卡",
    ),
    "Fairy cards": (
        "Fee-Karten",
        "Cartas Hada",
        "Cartes Elfe",
        "Carte Fata",
        "Cards Fada",
        "天使族カード",
        "천사족 카드",
        "天使族卡",
    ),
    "Fiend cards": (
        "Unterweltler-Karten",
        "Cartas Demonio",
        "Cartes Démon",
        "Carte Demone",
        "Cards Demônio",
        "悪魔族カード",
        "악마족 카드",
        "恶魔族卡",
    ),
    "Fish cards": (
        "Fisch-Karten",
        "Cartas Pez",
        "Cartes Poisson",
        "Carte Pesce",
        "Cards Peixe",
        "魚族カード",
        "어류족 카드",
        "鱼族卡",
    ),
    "Insect cards": (
        "Insekt-Karten",
        "Cartas Insecto",
        "Cartes Insecte",
        "Carte Insetto",
        "Cards Inseto",
        "昆虫族カード",
        "곤충족 카드",
        "昆虫族卡",
    ),
    "Machine cards": (
        "Maschine-Karten",
        "Cartas Máquina",
        "Cartes Machine",
        "Carte Macchina",
        "Cards Máquina",
        "機械族カード",
        "기계족 카드",
        "机械族卡",
    ),
    "Plant cards": (
        "Pflanze-Karten",
        "Cartas Planta",
        "Cartes Plante",
        "Carte Pianta",
        "Cards Planta",
        "植物族カード",
        "식물족 카드",
        "植物族卡",
    ),
    "Pyro cards": (
        "Pyro-Karten",
        "Cartas Piro",
        "Cartes Pyro",
        "Carte Pyro",
        "Cards Piro",
        "炎族カード",
        "화염족 카드",
        "炎族卡",
    ),
    "Reptile cards": (
        "Reptil-Karten",
        "Cartas Reptil",
        "Cartes Reptile",
        "Carte Rettile",
        "Cards Réptil",
        "爬虫類族カード",
        "파충류족 카드",
        "爬虫类族卡",
    ),
    "Rock cards": (
        "Fels-Karten",
        "Cartas Roca",
        "Cartes Rocher",
        "Carte Roccia",
        "Cards Rocha",
        "岩石族カード",
        "암석족 카드",
        "岩石族卡",
    ),
    "Sea Serpent cards": (
        "Seeschlange-Karten",
        "Cartas Serpiente Marina",
        "Cartes Serpent de Mer",
        "Carte Serpente Marino",
        "Cards Serpente Marinha",
        "海竜族カード",
        "해룡족 카드",
        "海龙族卡",
    ),
    "Spellcaster cards": (
        "Hexer-Karten",
        "Cartas Lanzador de Conjuros",
        "Cartes Magicien",
        "Carte Incantatore",
        "Cards Mago",
        "魔法使い族カード",
        "마법사족 카드",
        "魔法师族卡",
    ),
    "Thunder cards": (
        "Donner-Karten",
        "Cartas Trueno",
        "Cartes Tonnerre",
        "Carte Tuono",
        "Cards Trovão",
        "雷族カード",
        "번개족 카드",
        "雷族卡",
    ),
    "Warrior cards": (
        "Krieger-Karten",
        "Cartas Guerrero",
        "Cartes Guerrier",
        "Carte Guerriero",
        "Cards Guerreiro",
        "戦士族カード",
        "전사족 카드",
        "战士族卡",
    ),
    "Winged Beast cards": (
        "Geflügeltes-Ungeheuer-Karten",
        "Cartas Bestia Alada",
        "Cartes Bête Ailée",
        "Carte Bestia Alata",
        "Cards Besta Alada",
        "鳥獣族カード",
        "비행야수족 카드",
        "鸟兽族卡",
    ),
    "Zombie cards": (
        "Zombie-Karten",
        "Cartas Zombi",
        "Cartes Zombie",
        "Carte Zombie",
        "Cards Zumbi",
        "アンデット族カード",
        "언데드족 카드",
        "不死族卡",
    ),
    "LIGHT cards": (
        "LICHT-Karten",
        "Cartas de LUZ",
        "Cartes LUMIÈRE",
        "Carte LUCE",
        "Cards de LUZ",
        "光属性カード",
        "빛 속성 카드",
        "光属性卡",
    ),
    "DARK cards": (
        "FINSTERNIS-Karten",
        "Cartas de OSCURIDAD",
        "Cartes TÉNÈBRES",
        "Carte OSCURITÀ",
        "Cards de TREVAS",
        "闇属性カード",
        "어둠 속성 카드",
        "暗属性卡",
    ),
    "EARTH cards": (
        "ERDE-Karten",
        "Cartas de TIERRA",
        "Cartes TERRE",
        "Carte TERRA",
        "Cards de TERRA",
        "地属性カード",
        "땅 속성 카드",
        "地属性卡",
    ),
    "WIND cards": (
        "WIND-Karten",
        "Cartas de VIENTO",
        "Cartes VENT",
        "Carte VENTO",
        "Cards de VENTO",
        "風属性カード",
        "바람 속성 카드",
        "风属性卡",
    ),
    "WATER cards": (
        "WASSER-Karten",
        "Cartas de AGUA",
        "Cartes EAU",
        "Carte ACQUA",
        "Cards de ÁGUA",
        "水属性カード",
        "물 속성 카드",
        "水属性卡",
    ),
    "FIRE cards": (
        "FEUER-Karten",
        "Cartas de FUEGO",
        "Cartes FEU",
        "Carte FUOCO",
        "Cards de FOGO",
        "炎属性カード",
        "화염 속성 카드",
        "炎属性卡",
    ),
    "DIVINE cards": (
        "GÖTTLICH-Karten",
        "Cartas de DIVINIDAD",
        "Cartes DIVIN",
        "Carte DIVINO",
        "Cards de DIVINO",
        "神属性カード",
        "신 속성 카드",
        "神属性卡",
    ),
    "Divine-Beast cards": (
        "Göttliches-Ungeheuer-Karten",
        "Cartas Bestia Divina",
        "Cartes Bête Divine",
        "Carte Divinità-Bestia",
        "Cards Besta-Divina",
        "幻神獣族カード",
        "환신야수족 카드",
        "幻神兽族卡",
    ),
}
LABELS_AR = {
    "Aqua cards": "بطاقات مائي",
    "Beast cards": "بطاقات حيوان",
    "Beast-Warrior cards": "بطاقات حيوان محارب",
    "Dinosaur cards": "بطاقات ديناصور",
    "Dragon cards": "بطاقات تنين",
    "Fairy cards": "بطاقات جنية",
    "Fiend cards": "بطاقات شيطان",
    "Fish cards": "بطاقات سمكة",
    "Insect cards": "بطاقات حشرة",
    "Machine cards": "بطاقات آلة",
    "Plant cards": "بطاقات نبات",
    "Pyro cards": "بطاقات ناري",
    "Reptile cards": "بطاقات زاحف",
    "Rock cards": "بطاقات صخري",
    "Sea Serpent cards": "بطاقات ثعبان بحر",
    "Spellcaster cards": "بطاقات ساحر",
    "Thunder cards": "بطاقات رعد",
    "Warrior cards": "بطاقات محارب",
    "Winged Beast cards": "بطاقات وحش مجنح",
    "Zombie cards": "بطاقات زومبي",
    "LIGHT cards": "بطاقات نور",
    "DARK cards": "بطاقات ظلام",
    "EARTH cards": "بطاقات أرض",
    "WIND cards": "بطاقات ريح",
    "WATER cards": "بطاقات ماء",
    "FIRE cards": "بطاقات نار",
    "DIVINE cards": "بطاقات إلهي",
    "Divine-Beast cards": "بطاقات وحش إلهي",
}
assert set(LABELS_AR) == set(LABELS) and all(
    len(v) == len(LANGS) - 1 for v in LABELS.values()
)
assert all(len(v) == len(LANGS) for v in TEXTS.values())
# A new key filed under its old wording's translation (see the docstring) is replaced.
STALE = {COURT: COURT_OLD}
CATALOG = [
    (
        OJAMA_AMP,
        "curse",
        "Ojamagic amplified text, Dec 10: 3 Tokens once at the start of the Duel",
    ),
    (
        COURT,
        "relic",
        "relic effect (court_audience), Dec 10: once per turn Jack's Knight without Tributing",
    ),
]
CATALOG += [
    (en, "ui", 'Dec 10: Type/Attribute shop category label (was "X monsters")')
    for en in LABELS
]


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        terms = {en: values[index] for en, values in TEXTS.items()}
        terms.update(
            LABELS_AR
            if lang == "ar"
            else {en: values[index] for en, values in LABELS.items()}
        )
        fresh = {
            en: text
            for en, text in terms.items()
            if en not in table
            or (en in STALE and table[en] != text and table[en] == table.get(STALE[en]))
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
    rows = json.loads(catalog_path.read_text(encoding="utf-8-sig"))
    known = {(r["group"], r["en"]) for r in rows}
    fresh = [(en, group, ctx) for en, group, ctx in CATALOG if (group, en) not in known]
    for en, group, ctx in fresh:
        rows.append({"group": group, "en": en, "kind": "exact", "ctx": ctx})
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
