"""The three boss curses of 2026-12-08 (Time Limit, Junk, Tribute Payment; UberTrainer3000 on Discord, the user's numbers):
their names and their base and amplified (Challenge Level 2+) texts, in every language. The stacked "×N" name and the
" Applies N times." line are the game's existing patterns.

"Final Countdown" uses each language's card name (data/i18n/cards), Stinkers the pack name of add_nov18_names_terms.py,
and Tribute Summon/Set the terms the language's card texts use. After this, run tools/i18n/build_bundles.py. Existing
translations are never overwritten. Re-running changes nothing."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
FC_TEXT = 'At the start of your opponent\'s first turn, they apply the effect of "Final Countdown" without paying its cost: after 20 turns have passed (counting that turn as the {} turn), they win the Duel.'
FC = {
    "1st": (
        "Zu Beginn des ersten Spielzugs deines Gegners wendet er den Effekt von „Letzter Countdown“ an, ohne dessen Kosten zu bezahlen: Nachdem 20 Spielzüge vergangen sind (dieser Spielzug zählt als 1. Spielzug), gewinnt er das Duell.",
        'Al principio del primer turno de tu adversario, aplica el efecto de "Cuenta Atrás Final" sin pagar su coste: después de que hayan pasado 20 turnos (contando ese turno como el 1er turno), gana el Duelo.',
        "Au début du premier tour de votre adversaire, il applique l'effet de « Compte à Rebours Final » sans payer son coût : après que 20 tours soient passés (en comptant ce tour comme le 1er tour), il gagne le Duel.",
        "All'inizio del primo turno del tuo avversario, applica l'effetto di \"Conto alla Rovescia\" senza pagarne il costo: dopo che sono passati 20 turni (contando quel turno come il 1° turno), vince il Duello.",
        'No começo do primeiro turno do seu oponente, ele aplica o efeito de "Contagem Final" sem pagar o custo: depois de terem passado 20 turnos (contando esse turno como o 1º turno), ele ganha o Duelo.',
        "相手の最初のターン開始時に、相手はコストを払わずに「終焉のカウントダウン」の効果を適用する：20ターン後（そのターンを1ターン目とする）、相手はデュエルに勝利する。",
        '상대의 첫 턴 개시시에, 상대는 코스트를 지불하지 않고 "종언의 카운트 다운"의 효과를 적용한다: 20턴 후(그 턴을 1턴째로 센다), 상대는 듀얼에서 승리한다.',
        "对方的最初回合开始时，对方不支付代价适用「终焉的倒计时」的效果：20回合后（那个回合作为第1回合计算），对方赢得决斗。",
    ),
    "6th": (
        "Zu Beginn des ersten Spielzugs deines Gegners wendet er den Effekt von „Letzter Countdown“ an, ohne dessen Kosten zu bezahlen: Nachdem 20 Spielzüge vergangen sind (dieser Spielzug zählt als 6. Spielzug), gewinnt er das Duell.",
        'Al principio del primer turno de tu adversario, aplica el efecto de "Cuenta Atrás Final" sin pagar su coste: después de que hayan pasado 20 turnos (contando ese turno como el 6º turno), gana el Duelo.',
        "Au début du premier tour de votre adversaire, il applique l'effet de « Compte à Rebours Final » sans payer son coût : après que 20 tours soient passés (en comptant ce tour comme le 6e tour), il gagne le Duel.",
        "All'inizio del primo turno del tuo avversario, applica l'effetto di \"Conto alla Rovescia\" senza pagarne il costo: dopo che sono passati 20 turni (contando quel turno come il 6° turno), vince il Duello.",
        'No começo do primeiro turno do seu oponente, ele aplica o efeito de "Contagem Final" sem pagar o custo: depois de terem passado 20 turnos (contando esse turno como o 6º turno), ele ganha o Duelo.',
        "相手の最初のターン開始時に、相手はコストを払わずに「終焉のカウントダウン」の効果を適用する：20ターン後（そのターンを6ターン目とする）、相手はデュエルに勝利する。",
        '상대의 첫 턴 개시시에, 상대는 코스트를 지불하지 않고 "종언의 카운트 다운"의 효과를 적용한다: 20턴 후(그 턴을 6턴째로 센다), 상대는 듀얼에서 승리한다.',
        "对方的最初回合开始时，对方不支付代价适用「终焉的倒计时」的效果：20回合后（那个回合作为第6回合计算），对方赢得决斗。",
    ),
}
JUNK_TEXT = "At the start of the Duel, shuffle {} random cards from the Stinkers pack into your Deck. They are only in your Deck for this Duel."
JUNK = (
    "Zu Beginn des Duells mische {} zufällige Karten aus dem Stinker-Pack in dein Deck. Sie sind nur für dieses Duell in deinem Deck.",
    "Al principio del Duelo, baraja {} cartas aleatorias del sobre Apestosos en tu Deck. Solo están en tu Deck durante este Duelo.",
    "Au début du Duel, mélangez {} cartes aléatoires du paquet Les Puants dans votre Deck. Elles ne sont dans votre Deck que pour ce Duel.",
    "All'inizio del Duello, mescola {} carte casuali della busta Puzzoni nel tuo Deck. Sono nel tuo Deck solo per questo Duello.",
    "No começo do Duelo, embaralhe {} cards aleatórios do pacote Fedorentos no seu Deck. Eles só ficam no seu Deck durante este Duelo.",
    "デュエル開始時に、「ハズレカード」パックからランダムなカード{}枚を自分のデッキに加えてシャッフルする。それらはこのデュエルの間だけデッキに入る。",
    '듀얼 개시시에, "꽝 카드" 팩에서 랜덤한 카드 {}장을 자신의 덱에 넣고 셔플한다. 그 카드는 이 듀얼 동안만 덱에 들어간다.',
    "决斗开始时，从「烂卡」卡包随机把{}张卡加入自己卡组洗切。那些卡只在这次决斗中在卡组里。",
)
TERMS = {
    "Time Limit": (
        "Zeitlimit",
        "Límite de Tiempo",
        "Limite de Temps",
        "Tempo Limite",
        "Limite de Tempo",
        "時間制限",
        "시간 제한",
        "时间限制",
    ),
    "Junk": (
        "Ramsch",
        "Chatarra",
        "Camelote",
        "Ciarpame",
        "Tralha",
        "ガラクタ",
        "잡동사니",
        "垃圾",
    ),
    "Tribute Payment": (
        "Tributzahlung",
        "Pago de Sacrificio",
        "Paiement en Sacrifices",
        "Pagamento in Tributi",
        "Pagamento em Tributos",
        "リリースの代償",
        "릴리스의 대가",
        "解放的代价",
    ),
    "You must Tribute 1 additional monster to Tribute Summon or Tribute Set a monster.": (
        "Du musst 1 zusätzliches Monster als Tribut anbieten, um ein Monster als Tributbeschwörung zu beschwören oder als Tributsetzen zu setzen.",
        "Debes Sacrificar 1 monstruo adicional para Invocar o Colocar un monstruo mediante Sacrificio.",
        "Vous devez Sacrifier 1 monstre supplémentaire pour Invoquer par Sacrifice ou Poser par Sacrifice un monstre.",
        "Devi offrire come Tributo 1 mostro aggiuntivo per Evocare tramite Tributo o Posizionare tramite Tributo un mostro.",
        "Você precisa oferecer 1 monstro adicional como Tributo para Invocar-por-Tributo ou Baixar-por-Tributo um monstro.",
        "モンスターをアドバンス召喚・アドバンスセットするには、追加でモンスター1体をリリースしなければならない。",
        "몬스터를 어드밴스 소환 / 어드밴스 세트하려면, 추가로 몬스터 1장을 릴리스해야 한다.",
        "把怪兽上级召唤·上级盖放需要追加解放1只怪兽。",
    ),
    "You cannot Tribute Summon or Tribute Set monsters.": (
        "Du kannst keine Monster als Tributbeschwörung beschwören oder als Tributsetzen setzen.",
        "No puedes Invocar ni Colocar monstruos mediante Sacrificio.",
        "Vous ne pouvez pas Invoquer par Sacrifice ni Poser par Sacrifice de monstres.",
        "Non puoi Evocare tramite Tributo né Posizionare tramite Tributo mostri.",
        "Você não pode Invocar-por-Tributo nem Baixar-por-Tributo monstros.",
        "自分はモンスターをアドバンス召喚・アドバンスセットできない。",
        "자신은 몬스터를 어드밴스 소환 / 어드밴스 세트할 수 없다.",
        "自己不能把怪兽上级召唤·上级盖放。",
    ),
}
for turn, values in FC.items():
    TERMS[FC_TEXT.format(turn)] = values
for count in (5, 10):
    TERMS[JUNK_TEXT.format(count)] = tuple(text.format(count) for text in JUNK)
# Arabic (the ninth interface language, mostly machine-translated by translate_ar.py): written here so the curses never
# wait for that pipeline. Card and pack names as in data/i18n/cards/ar.json and ui/ar.json.
AR = {
    "Time Limit": "الوقت المحدد",
    "Junk": "خردة",
    "Tribute Payment": "دفع التضحية",
    "You must Tribute 1 additional monster to Tribute Summon or Tribute Set a monster.": "يجب أن تضحي بوحش إضافي واحد لاستدعاء وحش بالتضحية أو وضعه بالتضحية.",
    FC_TEXT.format(
        "1st"
    ): 'في بداية الدور الأول لخصمك، يطبق تأثير "العد التنازلي الأخير" دون دفع تكلفته: بعد مرور 20 دورًا (مع احتساب ذلك الدور كالدور الأول)، يفوز بالمبارزة.',
    FC_TEXT.format(
        "6th"
    ): 'في بداية الدور الأول لخصمك، يطبق تأثير "العد التنازلي الأخير" دون دفع تكلفته: بعد مرور 20 دورًا (مع احتساب ذلك الدور كالدور السادس)، يفوز بالمبارزة.',
    JUNK_TEXT.format(
        5
    ): "في بداية المبارزة، اخلط 5 بطاقات عشوائية من حزمة كريهون في مجموعتك. تبقى في مجموعتك خلال هذه المبارزة فقط.",
    JUNK_TEXT.format(
        10
    ): "في بداية المبارزة، اخلط 10 بطاقات عشوائية من حزمة كريهون في مجموعتك. تبقى في مجموعتك خلال هذه المبارزة فقط.",
}
assert set(AR) == set(TERMS) - {"You cannot Tribute Summon or Tribute Set monsters."}


def main():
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
            write_text(
                path,
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    path = ROOT / "data/i18n/ui/ar.json"
    table = json.loads(path.read_text(encoding="utf8"))
    fresh_ar = {key: text for key, text in AR.items() if key not in table}
    if fresh_ar:
        table.update(fresh_ar)
        write_text(
            path,
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    added["ar"] = len(fresh_ar)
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
                "ctx": "boss curse text added 2026-12-08",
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
