"""Deds' second sleeve batch of 2026-12-07 (tools/add_dec7_deds_sleeves.py): every new sleeve name that is not a card in
the pool, and every new unlock condition, in all 8 languages. The Achievements rows show the same name and condition, so
they are translated too. Duelist names inside a sentence come from the UI table (most stay as written). Existing
translations are never overwritten; safe to run again."""

import json
import re
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def colour(en, values):
    """'<name> (<colour>)' in every language; Japanese and Chinese use full-width brackets."""
    return {
        f"{en} ({c})": tuple(
            f"{base}（{v}）" if i in (4, 7) else f"{base} ({v})"
            for i, (base, v) in enumerate(zip(values[0], vals))
        )
        for c, vals in values[1].items()
    }


RD = ("Rogue Duelist",) * 8
MANGA = (
    "Manga-Rückseite",
    "Dorso manga",
    "Dos manga",
    "Retro manga",
    "漫画版カード裏",
    "만화판 카드 뒷면",
    "Verso mangá",
    "漫画版卡背",
)
NAMES = {
    "Rogue Duelist Logo": (
        "Rogue-Duelist-Logo",
        "Logo de Rogue Duelist",
        "Logo Rogue Duelist",
        "Logo di Rogue Duelist",
        "Rogue Duelistロゴ",
        "Rogue Duelist 로고",
        "Logo do Rogue Duelist",
        "Rogue Duelist标志",
    ),
    "Rogue Duelist Logo (Pikeru)": (
        "Rogue-Duelist-Logo (Pikeru)",
        "Logo de Rogue Duelist (Pikeru)",
        "Logo Rogue Duelist (Pikeru)",
        "Logo di Rogue Duelist (Pikeru)",
        "Rogue Duelistロゴ（ピケル）",
        "Rogue Duelist 로고 (피켈)",
        "Logo do Rogue Duelist (Pikeru)",
        "Rogue Duelist标志（皮凯尔）",
    ),
    "Anime Back": (
        "Anime-Rückseite",
        "Dorso anime",
        "Dos anime",
        "Retro anime",
        "アニメ版カード裏",
        "애니판 카드 뒷면",
        "Verso anime",
        "动画版卡背",
    ),
    "Obelisk Card Back": (
        "Obelisk-Kartenrückseite",
        "Dorso de Obelisk",
        "Dos de carte Obelisk",
        "Retro di Obelisk",
        "オベリスクのカード裏",
        "오벨리스크 카드 뒷면",
        "Verso de Obelisk",
        "欧贝利斯克卡背",
    ),
    "Slifer Card Back": (
        "Slifer-Kartenrückseite",
        "Dorso de Slifer",
        "Dos de carte Slifer",
        "Retro di Slifer",
        "オシリスのカード裏",
        "오시리스 카드 뒷면",
        "Verso de Slifer",
        "欧西里斯卡背",
    ),
    "Ra Card Back": (
        "Ra-Kartenrückseite",
        "Dorso de Ra",
        "Dos de carte Ra",
        "Retro di Ra",
        "ラーのカード裏",
        "라 카드 뒷면",
        "Verso de Rá",
        "拉卡背",
    ),
    "DARK Attribute": (
        "Attribut FINSTERNIS",
        "Atributo OSCURIDAD",
        "Attribut TÉNÈBRES",
        "Attributo OSCURITÀ",
        "闇属性",
        "어둠 속성",
        "Atributo TREVAS",
        "暗属性",
    ),
    "LIGHT Attribute": (
        "Attribut LICHT",
        "Atributo LUZ",
        "Attribut LUMIÈRE",
        "Attributo LUCE",
        "光属性",
        "빛 속성",
        "Atributo LUZ",
        "光属性",
    ),
    "EARTH Attribute": (
        "Attribut ERDE",
        "Atributo TIERRA",
        "Attribut TERRE",
        "Attributo TERRA",
        "地属性",
        "땅 속성",
        "Atributo TERRA",
        "地属性",
    ),
    "WATER Attribute": (
        "Attribut WASSER",
        "Atributo AGUA",
        "Attribut EAU",
        "Attributo ACQUA",
        "水属性",
        "물 속성",
        "Atributo ÁGUA",
        "水属性",
    ),
    "FIRE Attribute": (
        "Attribut FEUER",
        "Atributo FUEGO",
        "Attribut FEU",
        "Attributo FUOCO",
        "炎属性",
        "화염 속성",
        "Atributo FOGO",
        "炎属性",
    ),
    "WIND Attribute": (
        "Attribut WIND",
        "Atributo VIENTO",
        "Attribut VENT",
        "Attributo VENTO",
        "風属性",
        "바람 속성",
        "Atributo VENTO",
        "风属性",
    ),
    # Cards that are not in the pool (the pool's own names translate by themselves).
    "Book of Eclipse": (
        "Buch der Sonnenfinsternis",
        "Libro del Eclipse",
        "Livre de l'Éclipse",
        "Libro dell'Eclissi",
        "皆既日蝕の書",
        "개기일식의 서",
        "Livro do Eclipse",
        "皆既日蚀之书",
    ),
    "Book of Lunar Eclipse": (
        "Buch der Mondfinsternis",
        "Libro del Eclipse Lunar",
        "Livre de l'Éclipse Lunaire",
        "Libro dell'Eclissi Lunare",
        "皆既月蝕の書",
        "개기월식의 서",
        "Livro do Eclipse Lunar",
        "皆既月蚀之书",
    ),
    "Doitsu": (
        "Doitsu",
        "Doitsu",
        "Doitsu",
        "Doitsu",
        "ドイツ",
        "도이츠",
        "Doitsu",
        "多伊茨",
    ),
    "Soitsu": (
        "Soitsu",
        "Soitsu",
        "Soitsu",
        "Soitsu",
        "ソイツ",
        "소이츠",
        "Soitsu",
        "索伊茨",
    ),
    "Treaty on Uniform Nomenclature": (
        "Vertrag über einheitliche Namensgebung",
        "Tratado de Nomenclatura Uniforme",
        "Traité de Nomenclature Uniforme",
        "Trattato di Nomenclatura Uniforme",
        "名称統一協定",
        "명칭 통일 협정",
        "Tratado de Nomenclatura Uniforme",
        "名称统一协定",
    ),
    "Triggered Summon": (
        "Ausgelöste Beschwörung",
        "Invocación Desencadenada",
        "Invocation Déclenchée",
        "Evocazione Innescata",
        "誘発召喚",
        "유발 소환",
        "Invocação Acionada",
        "诱发召唤",
    ),
    "Cosmos Channeling": (
        "Kosmos-Channeling",
        "Canalización del Cosmos",
        "Canalisation du Cosmos",
        "Canalizzazione del Cosmo",
        "コスモス・チャネリング",
        "코스모스 채널링",
        "Canalização do Cosmos",
        "宇宙通灵",
    ),
    "Law of the Cosmos": (
        "Gesetz des Kosmos",
        "Ley del Cosmos",
        "Loi du Cosmos",
        "Legge del Cosmo",
        "宇宙の法則",
        "우주의 법칙",
        "Lei do Cosmos",
        "宇宙法则",
    ),
    "Eye of Illusion": (
        "Auge der Illusion",
        "Ojo de la Ilusión",
        "Œil de l'Illusion",
        "Occhio dell'Illusione",
        "幻惑の眼",
        "환혹의 눈",
        "Olho da Ilusão",
        "幻惑之眼",
    ),
    "Witness of the Dragon Destroyer": (
        "Zeuge des Drachenzerstörers",
        "Testigo del Destructor de Dragones",
        "Témoin du Destructeur de Dragons",
        "Testimone del Distruttore di Draghi",
        "竜破壊の証人",
        "용 파괴의 증인",
        "Testemunha do Destruidor de Dragões",
        "破坏龙的证人",
    ),
    "Sentence of Doom": (
        "Urteil des Untergangs",
        "Sentencia de Perdición",
        "Sentence Funeste",
        "Sentenza di Rovina",
        "破滅の宣告",
        "파멸의 선고",
        "Sentença da Perdição",
        "破灭的宣告",
    ),
    "Penguin Soljersey": (
        "Penguin Soljersey",
        "Penguin Soljersey",
        "Penguin Soljersey",
        "Penguin Soljersey",
        "ペンギンソルジャージ",
        "펭귄 솔저지",
        "Penguin Soljersey",
        "企鹅战士球衣",
    ),
    "Cannon Soljersey": (
        "Cannon Soljersey",
        "Cannon Soljersey",
        "Cannon Soljersey",
        "Cannon Soljersey",
        "キャノンソルジャージ",
        "캐논 솔저지",
        "Cannon Soljersey",
        "加农战士球衣",
    ),
    "Bean Soljersey": (
        "Bean Soljersey",
        "Bean Soljersey",
        "Bean Soljersey",
        "Bean Soljersey",
        "ビーンソルジャージ",
        "빈 솔저지",
        "Bean Soljersey",
        "豆子战士球衣",
    ),
    "Heart of Gaia": (
        "Herz von Gaia",
        "Corazón de Gaia",
        "Cœur de Gaïa",
        "Cuore di Gaia",
        "ガイアの心",
        "가이아의 마음",
        "Coração de Gaia",
        "盖亚之心",
    ),
    "Comrade Swordsman of Landstar": (
        "Kamerad Schwertkämpfer von Landstar",
        "Espadachín Camarada de Landstar",
        "Camarade Épéiste de Landstar",
        "Spadaccino Compagno di Landstar",
        "戦友の剣士ランドスター",
        "랜드스타의 전우 검사",
        "Espadachim Camarada de Landstar",
        "兰德斯塔的战友剑士",
    ),
    "Gadget Trio": (
        "Gadget-Trio",
        "Trío Gadget",
        "Trio Gadget",
        "Trio Gadget",
        "ガジェット・トリオ",
        "가젯 트리오",
        "Trio Gadget",
        "机械组件三人组",
    ),
    "Reshef the Dark Being": (
        "Reshef das dunkle Wesen",
        "Reshef el Ser Oscuro",
        "Reshef le Sombre Être",
        "Reshef l'Essere Oscuro",
        "闇の存在レシェフ",
        "어둠의 존재 레셰프",
        "Reshef, o Ser Sombrio",
        "黑暗存在 雷谢夫",
    ),
    "Unlocked from the start.": (
        "Von Anfang an freigeschaltet.",
        "Desbloqueado desde el principio.",
        "Débloqué dès le départ.",
        "Sbloccato dall'inizio.",
        "最初から解放されている。",
        "처음부터 해금되어 있다.",
        "Desbloqueado desde o início.",
        "从一开始就已解锁。",
    ),
}
for en, words in {
    "Rogue Duelist": (
        RD,
        {
            "Purple": ("Lila", "Morado", "Violet", "Viola", "紫", "보라", "Roxo", "紫"),
            "Red": ("Rot", "Rojo", "Rouge", "Rosso", "赤", "빨강", "Vermelho", "红"),
            "Checkered": (
                "Kariert",
                "A cuadros",
                "À damier",
                "A scacchi",
                "チェック",
                "체크",
                "Xadrez",
                "格纹",
            ),
        },
    ),
    "Manga Back": (
        MANGA,
        {
            "Blue": ("Blau", "Azul", "Bleu", "Blu", "青", "파랑", "Azul", "蓝"),
            "Magenta": (
                "Magenta",
                "Magenta",
                "Magenta",
                "Magenta",
                "マゼンタ",
                "마젠타",
                "Magenta",
                "品红",
            ),
            "Yellow": (
                "Gelb",
                "Amarillo",
                "Jaune",
                "Giallo",
                "黄",
                "노랑",
                "Amarelo",
                "黄",
            ),
            "Grey": ("Grau", "Gris", "Gris", "Grigio", "灰", "회색", "Cinza", "灰"),
            "Brown": (
                "Braun",
                "Marrón",
                "Marron",
                "Marrone",
                "茶",
                "갈색",
                "Marrom",
                "棕",
            ),
        },
    ),
}.items():
    NAMES.update(colour(en, words))

# 'Lose N runs before beating the first boss.' (singular for 1).
LOST = (
    (
        "Verliere 1 Durchlauf, bevor du den ersten Boss besiegt hast.",
        "Verliere {n} Durchläufe, bevor du den ersten Boss besiegt hast.",
    ),
    (
        "Pierde 1 partida antes de derrotar al primer jefe.",
        "Pierde {n} partidas antes de derrotar al primer jefe.",
    ),
    (
        "Perdez 1 partie avant de battre le premier boss.",
        "Perdez {n} parties avant de battre le premier boss.",
    ),
    (
        "Perdi 1 partita prima di battere il primo boss.",
        "Perdi {n} partite prima di battere il primo boss.",
    ),
    (
        "最初のボスを倒す前にランで1回敗北する。",
        "最初のボスを倒す前にランで{n}回敗北する。",
    ),
    (
        "첫 번째 보스를 쓰러뜨리기 전에 런에서 1번 패배한다.",
        "첫 번째 보스를 쓰러뜨리기 전에 런에서 {n}번 패배한다.",
    ),
    (
        "Perca 1 Jornada antes de derrotar o primeiro chefe.",
        "Perca {n} Jornadas antes de derrotar o primeiro chefe.",
    ),
    ("在击败第一个首领之前输掉1次冒险。", "在击败第一个首领之前输掉{n}次冒险。"),
)
# 'Beat the <first|second|final> boss once / twice / N times.'
WHICH = {
    "first": (
        "ersten",
        "primer",
        "premier",
        "primo",
        "最初の",
        "첫 번째",
        "primeiro",
        "第一个",
    ),
    "second": (
        "zweiten",
        "segundo",
        "deuxième",
        "secondo",
        "2番目の",
        "두 번째",
        "segundo",
        "第二个",
    ),
    "final": (
        "letzten",
        "último",
        "dernier",
        "ultimo",
        "最後の",
        "마지막",
        "último",
        "最终",
    ),
}
BEAT = (
    "Besiege den {w} Boss {t}.",
    "Derrota al {w} jefe {t}.",
    "Battez le {w} boss {t}.",
    "Sconfiggi il {w} boss {t}.",
    "{w}ボスを{t}倒す。",
    "{w} 보스를 {t} 쓰러뜨린다.",
    "Derrote o {w} chefe {t}.",
    "击败{w}首领{t}。",
)
TIMES = (
    ("einmal", "zweimal", "{n}-mal"),
    ("una vez", "dos veces", "{n} veces"),
    ("une fois", "deux fois", "{n} fois"),
    ("una volta", "due volte", "{n} volte"),
    ("1回", "2回", "{n}回"),
    ("1번", "2번", "{n}번"),
    ("uma vez", "duas vezes", "{n} vezes"),
    ("1次", "2次", "{n}次"),
)
# 'Win|Lose N duel(s) against <duelist>.'
AGAINST = {
    "Win": (
        ("Gewinne 1 Duell gegen {D}.", "Gewinne {n} Duelle gegen {D}."),
        ("Gana 1 Duelo contra {D}.", "Gana {n} Duelos contra {D}."),
        ("Gagnez 1 Duel contre {D}.", "Gagnez {n} Duels contre {D}."),
        ("Vinci 1 Duello contro {D}.", "Vinci {n} Duelli contro {D}."),
        ("{D}とのデュエルに1回勝利する。", "{D}とのデュエルに{n}回勝利する。"),
        ("{D}과(와)의 듀얼에서 1번 승리한다.", "{D}과(와)의 듀얼에서 {n}번 승리한다."),
        ("Vença 1 Duelo contra {D}.", "Vença {n} Duelos contra {D}."),
        ("在与{D}的决斗中获胜1次。", "在与{D}的决斗中获胜{n}次。"),
    ),
    "Lose": (
        ("Verliere 1 Duell gegen {D}.", "Verliere {n} Duelle gegen {D}."),
        ("Pierde 1 Duelo contra {D}.", "Pierde {n} Duelos contra {D}."),
        ("Perdez 1 Duel contre {D}.", "Perdez {n} Duels contre {D}."),
        ("Perdi 1 Duello contro {D}.", "Perdi {n} Duelli contro {D}."),
        ("{D}とのデュエルに1回敗北する。", "{D}とのデュエルに{n}回敗北する。"),
        ("{D}과(와)의 듀얼에서 1번 패배한다.", "{D}과(와)의 듀얼에서 {n}번 패배한다."),
        ("Perca 1 Duelo contra {D}.", "Perca {n} Duelos contra {D}."),
        ("在与{D}的决斗中落败1次。", "在与{D}的决斗中落败{n}次。"),
    ),
}


def condition(i, text, table):
    """The translation of one new condition, or None when it is not one of the new families."""
    m = re.fullmatch(r"Lose (\d+) runs? before beating the first boss\.", text)
    if m:
        n = int(m.group(1))
        return LOST[i][n != 1].replace("{n}", str(n))
    m = re.fullmatch(
        r"Beat the (first|second|final) boss (once|twice|(\d+) times)\.", text
    )
    if m:
        n = {"once": 1, "twice": 2}.get(m.group(2)) or int(m.group(3))
        times = TIMES[i][min(n, 3) - 1].replace("{n}", str(n))
        return BEAT[i].replace("{w}", WHICH[m.group(1)][i]).replace("{t}", times)
    m = re.fullmatch(r"(Win|Lose) (\d+) duels? against (.+)\.", text)
    if m:
        n = int(m.group(2))
        return (
            AGAINST[m.group(1)][i][n != 1]
            .replace("{n}", str(n))
            .replace("{D}", table.get(m.group(3)) or m.group(3))
        )
    return None


def main():
    sleeves = json.loads((ROOT / "data/card-sleeves.json").read_text(encoding="utf8"))[
        "sleeves"
    ]
    import importlib.util

    spec = importlib.util.spec_from_file_location(
        "batch", ROOT / "tools/add_dec7_deds_sleeves.py"
    )
    batch = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(batch)
    ids = {r[0] for r in batch.ROWS}
    rows = [s for s in sleeves if s["id"] in ids]
    assert len(rows) == 121
    pool = {
        c["name"]
        for c in json.loads(
            (ROOT / "android/web/public/content.json").read_text(encoding="utf-8-sig")
        )["cards"]
    }
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8-sig"))
    known = {r["en"] for r in catalog}
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        new = {en: values[i] for en, values in NAMES.items()}
        for s in rows:
            # Every new sleeve's name and condition must be covered (a pool card name translates by itself).
            assert s["art"] in pool or s["art"] in new, s["art"]
            text = new.get(s["text"]) or condition(i, s["text"], table)
            assert text, s["text"]
            new[s["text"]] = text
        for en, value in new.items():
            table.setdefault(en, value)
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
        if i == 0:
            for en in new:
                if en not in known:
                    catalog.append(
                        {
                            "group": "ui",
                            "en": en,
                            "kind": "exact",
                            "ctx": "Deds' card sleeve name or unlock condition (Cosmetics, Achievements), 2026-12-07",
                        }
                    )
                    known.add(en)
    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )
    print("ok", len(new))


if __name__ == "__main__":
    main()
