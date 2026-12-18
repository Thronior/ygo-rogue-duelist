"""Nov 28 UI fixes in all 8 languages: the Controller Input setting, the deck editor's LP, and relic/curse texts that
showed in English (IceRain, Discord 2026-11-28: Berserker's Pact and Scorching Strikes on the shadow relic choice). Shadow
relics show their benefit and drawback apart (experience-ui.js cursedParts), so each half needs its own entry; the
Challenge LV2+ curse texts (curseDescription) and Final Message's text had none either. Real card templating per
language, reusing each table's wording for the full texts. Never overwrites a translation.
"""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def t(*values):
    return dict(zip(L, values))


TERMS = {
    "Controller Input": t(
        "Controller-Eingabe",
        "Entrada del mando",
        "Saisie à la manette",
        "Input del controller",
        "コントローラー入力",
        "컨트롤러 입력",
        "Entrada do controle",
        "手柄输入",
    ),
    "Turn off to ignore gamepads and controllers.": t(
        "Ausschalten, um Gamepads und Controller zu ignorieren.",
        "Desactívalo para ignorar los mandos.",
        "Désactivez pour ignorer les manettes.",
        "Disattiva per ignorare gamepad e controller.",
        "オフにするとゲームパッドとコントローラーの入力を無視します。",
        "끄면 게임패드와 컨트롤러 입력을 무시합니다.",
        "Desative para ignorar gamepads e controles.",
        "关闭后将忽略手柄和控制器的输入。",
    ),
    "Life Points": t(
        "Lebenspunkte",
        "Puntos de Vida",
        "Points de Vie",
        "Life Points",
        "ライフポイント",
        "라이프 포인트",
        "Pontos de Vida",
        "基本分",
    ),
    # Final Message (relic text).
    'At the start of each Duel, add 1 "Destiny Board" from your Deck to your hand. "Destiny Board" and "Spirit Message" cards you control cannot be targeted by card effects.': t(
        "Zu Beginn jedes Duells: Füge deiner Hand 1 „Schicksalstafel“ von deinem Deck hinzu. „Schicksalstafel“- und „Geisternachricht“-Karten, die du kontrollierst, können nicht als Ziel von Karteneffekten gewählt werden.",
        'Al comienzo de cada Duelo, añade a tu mano 1 "Tablero del Destino" desde tu Deck. Las cartas "Tablero del Destino" y "Mensaje Espiritual" que controlas no pueden ser seleccionadas por efectos de cartas.',
        'Au début de chaque Duel, ajoutez 1 "Tableau de la Destinée" depuis votre Deck à votre main. Les cartes "Tableau de la Destinée" et "Message Spirituel" que vous contrôlez ne peuvent pas être ciblées par des effets de carte.',
        'All\'inizio di ogni Duello, aggiungi 1 "Tavola del Destino" dal tuo Deck alla tua mano. Le carte "Tavola del Destino" e "Messaggio dello Spirito" che controlli non possono essere scelte come bersaglio dagli effetti delle carte.',
        "各デュエルの開始時に、デッキから「ウィジャ盤」1枚を手札に加える。自分フィールドの「ウィジャ盤」及び「死のメッセージ」カードはカードの効果の対象にならない。",
        '각 듀얼 개시시에, 덱에서 "위저 보드" 1장을 패에 넣는다. 자신 필드의 "위저 보드" 및 "죽음의 메시지" 카드는 카드의 효과의 대상이 되지 않는다.',
        'No início de cada Duelo, adicione 1 "Tábua do Destino" do seu Deck à sua mão. Os cards "Tábua do Destino" e "Mensagem do Espírito" que você controla não podem ser alvo de efeitos de card.',
        "每场决斗开始时，从卡组把1张「通灵盘」加入手卡。自己场上的「通灵盘」以及「死之信息」卡不会成为卡的效果的对象。",
    ),
    # Berserker's Pact, benefit half (the drawback half already had entries).
    "Monsters you control can make 1 more attack during each Battle Phase than they otherwise could.": t(
        "Alle Monster, die du kontrollierst, können während jeder Battle Phase 1 Angriff mehr durchführen, als sie sonst könnten.",
        "Los monstruos que controles pueden hacer 1 ataque más durante cada Battle Phase de los que podrían hacer normalmente.",
        "Les monstres que vous contrôlez peuvent effectuer 1 attaque de plus durant chaque Battle Phase qu'ils ne le pourraient autrement.",
        "I mostri che controlli possono effettuare 1 attacco in più durante ogni Battle Phase rispetto a quanto potrebbero normalmente.",
        "自分フィールドのモンスターは、1度のバトルフェイズ中に本来の攻撃回数より1回多く攻撃できる。",
        "자신 필드의 몬스터는 각 배틀 페이즈 중에 원래 공격할 수 있는 횟수보다 1번 더 공격할 수 있다.",
        "Os monstros que você controla podem realizar 1 ataque a mais durante cada Fase de Batalha do que poderiam normalmente.",
        "自己场上的怪兽在每次战斗阶段中可以比原本多作1次攻击。",
    ),
    # Scorching Strikes, both halves.
    "Battle damage your opponent would take is inflicted as effect damage instead.": t(
        "Kampfschaden, den dein Gegner erhalten würde, wird stattdessen als Effektschaden zugefügt.",
        "El daño de batalla que recibiría tu adversario se inflige como daño de efecto en su lugar.",
        "Les dommages de combat que recevrait votre adversaire sont infligés comme dommages d'effet à la place.",
        "Il danno da combattimento che subirebbe il tuo avversario viene invece inflitto come danno da effetto.",
        "相手が受ける戦闘ダメージは、代わりに効果ダメージとして与えられる。",
        "상대가 받을 전투 데미지는, 대신에 효과 데미지로서 준다.",
        "O dano de batalha que seu oponente sofreria é causado como dano de efeito em vez disso.",
        "对方受到的战斗伤害改为作为效果伤害给与。",
    ),
    "Halve that damage (rounded down).": t(
        "Halbiere diesen Schaden (abgerundet).",
        "Reduce ese daño a la mitad (redondeando hacia abajo).",
        "Divisez ces dommages par deux (arrondis à l'inférieur).",
        "Dimezza quel danno (arrotondato per difetto).",
        "そのダメージは半分（端数切り捨て）になる。",
        "그 데미지는 절반(소수점 이하 버림)이 된다.",
        "Reduza esse dano à metade (arredondado para baixo).",
        "那个伤害变成一半（向下取整）。",
    ),
    # Challenge LV2+ curse texts (experience-ui.js curseDescription).
    "You take twice as much battle damage during this duel.": t(
        "Du erhältst in diesem Duell doppelten Kampfschaden.",
        "Recibes el doble de daño de batalla durante este duelo.",
        "Vous recevez le double de dommages de combat durant ce duel.",
        "Subisci il doppio del danno da combattimento durante questo Duello.",
        "このデュエル中、自分が受ける戦闘ダメージは倍になる。",
        "이 듀얼 동안, 자신이 받는 전투 데미지는 배가 된다.",
        "Você sofre o dobro de dano de batalha durante este duelo.",
        "这场决斗中，自己受到的战斗伤害变成2倍。",
    ),
    "You cannot recover LP during this duel.": t(
        "Du kannst in diesem Duell keine LP wiederherstellen.",
        "No puedes recuperar LP durante este duelo.",
        "Vous ne pouvez pas gagner de LP durant ce duel.",
        "Non puoi recuperare LP durante questo Duello.",
        "このデュエル中、自分はLPを回復できない。",
        "이 듀얼 동안, 자신은 LP를 회복할 수 없다.",
        "Você não pode ganhar PV durante este duelo.",
        "这场决斗中，自己不能回复基本分。",
    ),
    "Your opponent takes no effect damage during this duel.": t(
        "Dein Gegner erhält in diesem Duell keinen Effektschaden.",
        "Tu adversario no recibe daño de efecto durante este duelo.",
        "Votre adversaire ne subit aucun dommage d'effet durant ce duel.",
        "Il tuo avversario non subisce danni da effetto durante questo Duello.",
        "このデュエル中、相手は効果ダメージを受けない。",
        "이 듀얼 동안, 상대는 효과 데미지를 받지 않는다.",
        "Seu oponente não sofre dano de efeito durante este duelo.",
        "这场决斗中，对方不会受到效果伤害。",
    ),
    "Your opponent gets 4 random relics you have during this duel.": t(
        "Dein Gegner erhält in diesem Duell 4 zufällige Relikte, die du besitzt.",
        "Tu adversario obtiene 4 reliquias aleatorias de las que tienes durante este duelo.",
        "Votre adversaire obtient 4 reliques aléatoires que vous possédez durant ce duel.",
        "Il tuo avversario ottiene 4 reliquie casuali che possiedi durante questo Duello.",
        "このデュエル中、相手は自分が所持するレリックからランダムに4つを得る。",
        "이 듀얼 동안, 상대는 자신이 가진 유물 중 무작위 4개를 얻는다.",
        "Seu oponente recebe 4 relíquias aleatórias que você tem durante este duelo.",
        "这场决斗中，对方获得自己持有的随机4个遗物。",
    ),
}


def main():
    for lang in L:
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, tr in TERMS.items():
            table.setdefault(en, tr[lang])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )


if __name__ == "__main__":
    main()
