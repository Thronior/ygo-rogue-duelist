"""Randomized card clauses that now say their Level / ATK limits (flag Dec 7, 17b689cb43): randomizer._type_filter
writes "Level 2 or lower Spellcaster monster" and "monster with 1500 or less ATK" where it used to leave the limit out,
so these clauses are new in the clause table (data/i18n/random/<lang>.json). Existing translations are never replaced.
  python/python.exe -B tools/i18n/add_dec7_randomizer_limit_terms.py"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools" / "i18n"))
import add_nov29_randomizer_terms as R

TERMS = {
    "Special Summon {n1} {a1} {r1} monster with {n2} or less ATK from your Deck in face-up Attack Position.": {
        "de": "Beschwöre {n1} {a1}-{r1}-Monster mit {n2} oder weniger ATK von deinem Deck in offener Angriffsposition als Spezialbeschwörung.",
        "es": "Invoca de Modo Especial {n1} monstruo {r1} de {a1} con {n2} o menos de ATK desde tu Deck en Posición de Ataque boca arriba.",
        "fr": "Invoquez Spécialement {n1} monstre {r1} {a1} avec {n2} ATK ou moins depuis votre Deck en Position d'Attaque face recto.",
        "it": "Evoca Specialmente {n1} mostro {r1} {a1} con {n2} ATK o meno dal tuo Deck in Posizione di Attacco scoperta.",
        "pt": "Invoque por Invocação-Especial {n1} monstro {r1} de {a1} com {n2} de ATK ou menos do seu Deck em Posição de Ataque com a face para cima.",
        "ja": "デッキから攻撃力{n2}以下の{a1}属性{r1}モンスター{n1}体を攻撃表示で特殊召喚する。",
        "ko": "덱에서 공격력 {n2} 이하의 {a1} 속성 {r1} 몬스터 {n1}장을 공격 표시로 특수 소환한다.",
        "zh": "从卡组把{n1}只攻击力{n2}以下的{a1}属性{r1}怪兽攻击表示特殊召唤。",
    },
    "You can Special Summon {n1} {a1} {r1} monster with {n2} or less ATK from your Deck in face-up Attack Position.": {
        "de": "Du kannst {n1} {a1}-{r1}-Monster mit {n2} oder weniger ATK von deinem Deck in offener Angriffsposition als Spezialbeschwörung beschwören.",
        "es": "Puedes Invocar de Modo Especial {n1} monstruo {r1} de {a1} con {n2} o menos de ATK desde tu Deck en Posición de Ataque boca arriba.",
        "fr": "Vous pouvez Invoquer Spécialement {n1} monstre {r1} {a1} avec {n2} ATK ou moins depuis votre Deck en Position d'Attaque face recto.",
        "it": "Puoi Evocare Specialmente {n1} mostro {r1} {a1} con {n2} ATK o meno dal tuo Deck in Posizione di Attacco scoperta.",
        "pt": "Você pode Invocar por Invocação-Especial {n1} monstro {r1} de {a1} com {n2} de ATK ou menos do seu Deck em Posição de Ataque com a face para cima.",
        "ja": "デッキから攻撃力{n2}以下の{a1}属性{r1}モンスター{n1}体を攻撃表示で特殊召喚できる。",
        "ko": "덱에서 공격력 {n2} 이하의 {a1} 속성 {r1} 몬스터 {n1}장을 공격 표시로 특수 소환할 수 있다.",
        "zh": "可以从卡组把{n1}只攻击力{n2}以下的{a1}属性{r1}怪兽攻击表示特殊召唤。",
    },
    "Special Summon {n1} {a1} {r1} monster with {n2} or less ATK from your Deck in face-up Attack Position, then": {
        "de": "Beschwöre {n1} {a1}-{r1}-Monster mit {n2} oder weniger ATK aus deinem Deck in offener Angriffsposition als Spezialbeschwörung, dann",
        "es": "Invoca de Modo Especial {n1} monstruo {r1} de {a1} con {n2} o menos de ATK desde tu Deck en Posición de Ataque boca arriba y después",
        "fr": "Invoquez Spécialement {n1} monstre {a1} {r1} avec {n2} ATK ou moins depuis votre Deck en Position d'Attaque face recto, puis",
        "it": "Evoca Specialmente {n1} mostro {r1} {a1} con {n2} ATK o meno dal tuo Deck in Posizione di Attacco scoperta, poi",
        "pt": "Invoque por Invocação-Especial {n1} monstro {r1} de {a1} com {n2} de ATK ou menos do seu Deck em Posição de Ataque com a face para cima e, depois,",
        "ja": "デッキから攻撃力{n2}以下の{a1}属性{r1}モンスター{n1}体を攻撃表示で特殊召喚し、",
        "ko": "덱에서 공격력 {n2} 이하의 {a1} 속성 {r1} 몬스터 {n1}장을 공격 표시로 특수 소환하고,",
        "zh": "从卡组把{n1}只攻击力{n2}以下的{a1}属性{r1}怪兽表侧攻击表示特殊召唤，",
    },
    "Special Summon {n1} Level {n2} or lower {r1} monster from your Deck in face-down Defense Position.": {
        "de": "Beschwöre {n1} {r1}-Monster der Stufe {n2} oder niedriger von deinem Deck in verdeckter Verteidigungsposition als Spezialbeschwörung.",
        "es": "Invoca de Modo Especial {n1} monstruo {r1} de Nivel {n2} o menos desde tu Deck en Posición de Defensa boca abajo.",
        "fr": "Invoquez Spécialement {n1} monstre {r1} de Niveau {n2} ou moins depuis votre Deck en Position de Défense face verso.",
        "it": "Evoca Specialmente {n1} mostro {r1} di Livello {n2} o inferiore dal tuo Deck in Posizione di Difesa coperta.",
        "pt": "Invoque por Invocação-Especial {n1} monstro {r1} de Nível {n2} ou menos do seu Deck em Posição de Defesa com a face para baixo.",
        "ja": "デッキからレベル{n2}以下の{r1}モンスター{n1}体を裏側守備表示で特殊召喚する。",
        "ko": "덱에서 레벨 {n2} 이하의 {r1} 몬스터 {n1}장을 뒷면 수비 표시로 특수 소환한다.",
        "zh": "从卡组把{n1}只{n2}星以下的{r1}怪兽里侧守备表示特殊召唤。",
    },
    "You can Special Summon {n1} Level {n2} or lower {r1} monster from your Deck in face-down Defense Position.": {
        "de": "Du kannst {n1} {r1}-Monster der Stufe {n2} oder niedriger von deinem Deck in verdeckter Verteidigungsposition als Spezialbeschwörung beschwören.",
        "es": "Puedes Invocar de Modo Especial {n1} monstruo {r1} de Nivel {n2} o menos desde tu Deck en Posición de Defensa boca abajo.",
        "fr": "Vous pouvez Invoquer Spécialement {n1} monstre {r1} de Niveau {n2} ou moins depuis votre Deck en Position de Défense face verso.",
        "it": "Puoi Evocare Specialmente {n1} mostro {r1} di Livello {n2} o inferiore dal tuo Deck in Posizione di Difesa coperta.",
        "pt": "Você pode Invocar por Invocação-Especial {n1} monstro {r1} de Nível {n2} ou menos do seu Deck em Posição de Defesa com a face para baixo.",
        "ja": "デッキからレベル{n2}以下の{r1}モンスター{n1}体を裏側守備表示で特殊召喚できる。",
        "ko": "덱에서 레벨 {n2} 이하의 {r1} 몬스터 {n1}장을 뒷면 수비 표시로 특수 소환할 수 있다.",
        "zh": "可以从卡组把{n1}只{n2}星以下的{r1}怪兽里侧守备表示特殊召唤。",
    },
    "Tribute {n1} Level {n2} or lower monster;": {
        "de": "Biete {n1} Monster der Stufe {n2} oder niedriger als Tribut an;",
        "es": "Sacrifica {n1} monstruo de Nivel {n2} o menos;",
        "fr": "Sacrifiez {n1} monstre de Niveau {n2} ou moins;",
        "it": "Offri come Tributo {n1} mostro di Livello {n2} o inferiore;",
        "pt": "Ofereça {n1} monstro de Nível {n2} ou menos como Tributo;",
        "ja": "レベル{n2}以下のモンスター{n1}体をリリースして発動する。",
        "ko": "자신 필드의 레벨 {n2} 이하의 몬스터 {n1}장을 릴리스하고 발동할 수 있다.",
        "zh": "解放{n1}只{n2}星以下的怪兽才能发动。",
    },
    "Tribute {n1} Level {n2} or lower monster, then": {
        "de": "Biete {n1} Monster der Stufe {n2} oder niedriger als Tribut an, dann",
        "es": "Sacrifica {n1} monstruo de Nivel {n2} o menos y después",
        "fr": "Sacrifiez {n1} monstre de Niveau {n2} ou moins, puis",
        "it": "Offri come Tributo {n1} mostro di Livello {n2} o inferiore, poi",
        "pt": "Ofereça {n1} monstro de Nível {n2} ou menos como Tributo e, depois,",
        "ja": "レベル{n2}以下のモンスター{n1}体をリリースし、",
        "ko": "자신 필드의 레벨 {n2} 이하의 몬스터 {n1}장을 릴리스하고,",
        "zh": "解放{n1}只{n2}星以下的怪兽，",
    },
    "You can Tribute {n1} Level {n2} or lower monster;": {
        "de": "Du kannst {n1} Monster der Stufe {n2} oder niedriger als Tribut anbieten;",
        "es": "Puedes Sacrificar {n1} monstruo de Nivel {n2} o menos;",
        "fr": "Vous pouvez Sacrifier {n1} monstre de Niveau {n2} ou moins;",
        "it": "Puoi offrire come Tributo {n1} mostro di Livello {n2} o inferiore;",
        "pt": "Você pode oferecer {n1} monstro de Nível {n2} ou menos como Tributo;",
        "ja": "レベル{n2}以下のモンスター{n1}体をリリースして発動できる。",
        "ko": "자신 필드의 레벨 {n2} 이하의 몬스터 {n1}장을 릴리스하고 발동할 수 있다.",
        "zh": "可以解放{n1}只{n2}星以下的怪兽才能发动。",
    },
    "You can Tribute {n1} Level {n2} or lower monster, then": {
        "de": "Du kannst {n1} Monster der Stufe {n2} oder niedriger als Tribut anbieten, dann",
        "es": "Puedes Sacrificar {n1} monstruo de Nivel {n2} o menos y después",
        "fr": "Vous pouvez Sacrifier {n1} monstre de Niveau {n2} ou moins, puis",
        "it": "Puoi offrire come Tributo {n1} mostro di Livello {n2} o inferiore, poi",
        "pt": "Você pode oferecer {n1} monstro de Nível {n2} ou menos como Tributo e, depois,",
        "ja": "レベル{n2}以下のモンスター{n1}体をリリースし、",
        "ko": "레벨 {n2} 이하의 몬스터 {n1}장을 릴리스하고,",
        "zh": "可以解放{n1}只{n2}星以下的怪兽，",
    },
    "You can Tribute {n1} Level {n2} or lower monster and Tribute {n3} monster you control;": {
        "de": "Du kannst {n1} Monster der Stufe {n2} oder niedriger als Tribut anbieten und {n3} Monster, das du kontrollierst, als Tribut anbieten;",
        "es": "Puedes Sacrificar {n1} monstruo de Nivel {n2} o menos y Sacrificar {n3} monstruo que controles;",
        "fr": "Vous pouvez Sacrifier {n1} monstre de Niveau {n2} ou moins et Sacrifier {n3} monstre que vous contrôlez;",
        "it": "Puoi offrire come Tributo {n1} mostro di Livello {n2} o inferiore e offrire come Tributo {n3} mostro che controlli;",
        "pt": "Você pode oferecer {n1} monstro de Nível {n2} ou menos como Tributo e oferecer {n3} monstro que você controla como Tributo;",
        "ja": "レベル{n2}以下のモンスター{n1}体と自分フィールドのモンスター{n3}体をリリースして発動できる。",
        "ko": "자신 필드의 레벨 {n2} 이하의 몬스터 {n1}장과 다른 몬스터 {n3}장을 릴리스하고 발동할 수 있다.",
        "zh": "可以把{n1}只{n2}星以下的怪兽解放，把自己场上{n3}只怪兽解放才能发动。",
    },
    "When your opponent Normal or Special Summons a monster with {n1} or less ATK:": {
        "de": "Wenn dein Gegner ein Monster mit {n1} oder weniger ATK als Normalbeschwörung oder Spezialbeschwörung beschwört:",
        "es": "Cuando tu adversario Invoca de Modo Normal o de Modo Especial un monstruo con {n1} o menos de ATK:",
        "fr": "Lorsque votre adversaire Invoque Normalement ou Spécialement un monstre avec {n1} ATK ou moins:",
        "it": "Quando il tuo avversario Evoca Normalmente o Specialmente un mostro con {n1} ATK o meno:",
        "pt": "Quando o seu oponente Invocar um monstro com {n1} de ATK ou menos por Invocação-Normal ou Invocação-Especial:",
        "ja": "相手が攻撃力{n1}以下のモンスターを通常召喚・特殊召喚した時、",
        "ko": "상대가 공격력 {n1} 이하의 몬스터를 일반 소환 / 특수 소환했을 때,",
        "zh": "对方把攻击力{n1}以下的怪兽通常召唤·特殊召唤时，",
    },
    "When your opponent Normal or Special Summons a monster with {n1} or less ATK,": {
        "de": "Wenn dein Gegner ein Monster mit {n1} oder weniger ATK als Normalbeschwörung oder Spezialbeschwörung beschwört,",
        "es": "Cuando tu adversario Invoca de Modo Normal o de Modo Especial un monstruo con {n1} o menos de ATK,",
        "fr": "Lorsque votre adversaire Invoque Normalement ou Spécialement un monstre avec {n1} ATK ou moins,",
        "it": "Quando il tuo avversario Evoca Normalmente o Specialmente un mostro con {n1} ATK o meno,",
        "pt": "Quando o seu oponente Invocar um monstro com {n1} de ATK ou menos por Invocação-Normal ou Invocação-Especial,",
        "ja": "相手が攻撃力{n1}以下のモンスターを通常召喚または特殊召喚した時、",
        "ko": "상대가 공격력 {n1} 이하의 몬스터를 일반 소환 또는 특수 소환했을 때,",
        "zh": "对方把攻击力{n1}以下的怪兽通常召唤或者特殊召唤时，",
    },
    "when your opponent Normal or Special Summons a monster with {n1} or less ATK:": {
        "de": "wenn dein Gegner ein Monster mit {n1} oder weniger ATK als Normal- oder Spezialbeschwörung beschwört:",
        "es": "cuando tu adversario Invoca de Modo Normal o de Modo Especial un monstruo con {n1} o menos de ATK:",
        "fr": "lorsque votre adversaire Invoque Normalement ou Spécialement un monstre avec {n1} ATK ou moins:",
        "it": "quando il tuo avversario Evoca Normalmente o Specialmente un mostro con {n1} ATK o meno:",
        "pt": "quando o seu oponente Invocar um monstro com {n1} de ATK ou menos por Invocação-Normal ou Invocação-Especial:",
        "ja": "相手が攻撃力{n1}以下のモンスターの通常召喚または特殊召喚に成功した時、",
        "ko": "상대가 공격력 {n1} 이하의 몬스터를 일반 소환 또는 특수 소환했을 때,",
        "zh": "对方把攻击力{n1}以下的怪兽通常召唤·特殊召唤时，",
    },
    "When either player Normal, Flip or Special Summons a monster with {n1} or less ATK:": {
        "de": "Wenn ein Spieler ein Monster mit {n1} oder weniger ATK als Normalbeschwörung, Flippbeschwörung oder Spezialbeschwörung beschwört:",
        "es": "Cuando cualquiera de los jugadores Invoca de Modo Normal, por Volteo o de Modo Especial un monstruo con {n1} o menos de ATK:",
        "fr": "Lorsque l'un ou l'autre joueur Invoque Normalement, par Flip ou Spécialement un monstre avec {n1} ATK ou moins:",
        "it": "Quando uno dei giocatori Evoca Normalmente, per Scoperta o Specialmente un mostro con {n1} ATK o meno:",
        "pt": "Quando qualquer duelista Invocar um monstro com {n1} de ATK ou menos por Invocação-Normal, Invocação-Virar ou Invocação-Especial:",
        "ja": "どちらかのプレイヤーが攻撃力{n1}以下のモンスターを通常召喚・反転召喚・特殊召喚した時、",
        "ko": "어느 쪽 플레이어가 공격력 {n1} 이하의 몬스터를 일반 소환 / 반전 소환 / 특수 소환했을 때,",
        "zh": "任一玩家把攻击力{n1}以下的怪兽通常召唤·反转召唤·特殊召唤成功时，",
    },
    "When either player Normal, Flip or Special Summons a monster with {n1} or less ATK,": {
        "de": "Wenn ein Spieler ein Monster mit {n1} oder weniger ATK als Normal-, Flipp- oder Spezialbeschwörung beschwört,",
        "es": "Cuando cualquiera de los jugadores Invoca de Modo Normal, por Volteo o de Modo Especial un monstruo con {n1} o menos de ATK,",
        "fr": "Lorsque l'un ou l'autre joueur Invoque Normalement, par Flip ou Spécialement un monstre avec {n1} ATK ou moins,",
        "it": "Quando uno dei giocatori Evoca Normalmente, per Scoperta o Specialmente un mostro con {n1} ATK o meno,",
        "pt": "Quando qualquer duelista Invocar um monstro com {n1} de ATK ou menos por Invocação-Normal, Invocação-Virar ou Invocação-Especial,",
        "ja": "どちらかのプレイヤーが攻撃力{n1}以下のモンスターの通常召喚・反転召喚・特殊召喚に成功した時、",
        "ko": "어느 플레이어든 공격력 {n1} 이하의 몬스터를 일반 소환 / 반전 소환 / 특수 소환했을 때,",
        "zh": "任一玩家把攻击力{n1}以下的怪兽通常召唤·反转召唤·特殊召唤时，",
    },
    "banish that monster(s), then": {
        "de": "verbanne jene(s) Monster, dann",
        "es": "destierra ese/esos monstruo(s) y después",
        "fr": "bannissez ce(s) monstre(s), puis",
        "it": "bandisci quel/quei mostro/i, poi",
        "pt": "bana esse(s) monstro(s) e, depois,",
        "ja": "そのモンスターを除外し、",
        "ko": "그 몬스터를 제외하고,",
        "zh": "把那些怪兽除外，",
    },
}


def main():
    for lang in R.LANGS:
        path = R.SOURCE / f"{lang}.json"
        source = R._read(path, {"units": {}})
        added = 0
        for en, by_lang in TERMS.items():
            local = by_lang[lang]
            assert R.placeholders(local) == R.placeholders(en), (lang, en)
            if en not in source["units"]:
                source["units"][en] = local
                added += 1
        source["units"] = dict(sorted(source["units"].items()))
        R._dump(path, source)
        print(lang, "added", added)
    units_path = R.SOURCE / "units.json"
    units = R._read(units_path, [])
    known = {u["key"] for u in units}
    units += [{"key": en, "count": 0, "example": en} for en in TERMS if en not in known]
    # the layout tools/i18n/random_units.mjs writes: one clause per line
    text = (
        "[\n"
        + ",\n".join(
            json.dumps(u, ensure_ascii=False, separators=(",", ":")) for u in units
        )
        + "\n]\n"
    )
    R.write_bytes(units_path, text.encode("utf8"))
    R.build()


if __name__ == "__main__":
    main()
