"""Draft Duels loop: Draft Screen, match point and growing deck minimum (android/web/src/draft/draft-ui.js, rooms Worker
DraftRegistry, user 2026-11-13), all 8 languages. Never overwrites an existing translation.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]
HELP = "Choose a character, open their four starting boosters and build a deck of at least 20 cards. After each duel both players draft: the loser picks one relic and one character pack (two boosters) first, then the winner. The minimum deck grows to 30, then 40 cards. Relics are active in every later duel. First to 3 wins takes the match; if both agree, play on to 6, 9 and more. Maximum three copies by card name, no banned list or siding, 8,000 LP each."
SAVED = "Your match is saved. Reopen Draft Duels within the five-minute reconnect allowance to continue."
SAVED_LEAVE = "Your match is saved. Reopen Draft Duels within the five-minute reconnect allowance to continue, or leave the match now and give your opponent the win."
# de, es, fr, it, ja, ko, pt, zh
TERMS = {
    "Draft {0}": (
        "Draft {0}",
        "Draft {0}",
        "Draft {0}",
        "Draft {0}",
        "ドラフト{0}",
        "드래프트 {0}",
        "Draft {0}",
        "第{0}轮抽",
    ),
    "{0} · First to {1} wins": (
        "{0} · Wer zuerst {1} Siege hat",
        "{0} · Gana quien llegue a {1} victorias",
        "{0} · Le premier à {1} victoires",
        "{0} · Vince chi arriva a {1} vittorie",
        "{0} · 先に{1}勝で勝利",
        "{0} · 먼저 {1}승 달성 시 승리",
        "{0} · Vence quem chegar a {1} vitórias",
        "{0} · 先赢{1}场者胜",
    ),
    "First to {0} wins": (
        "Zuerst {0} Siege",
        "Primero en llegar a {0} victorias",
        "Premier à {0} victoires",
        "Primo a {0} vittorie",
        "先に{0}勝",
        "먼저 {0}승 달성",
        "Primeiro a {0} vitórias",
        "先赢{0}场",
    ),
    "Draft Duels · First to 3 wins": (
        "Draft-Duelle · Wer zuerst 3 Siege hat",
        "Duelos de Draft · Gana quien llegue a 3 victorias",
        "Duels Draft · Le premier à 3 victoires",
        "Duelli Draft · Vince chi arriva a 3 vittorie",
        "ドラフトデュエル · 先に3勝で勝利",
        "드래프트 듀얼 · 먼저 3승 달성 시 승리",
        "Duelos de Draft · Vence quem chegar a 3 vitórias",
        "轮抽决斗 · 先赢3场者胜",
    ),
    "Character packs": (
        "Charakter-Packs",
        "Sobres de personaje",
        "Boosters de personnage",
        "Buste personaggio",
        "キャラクターパック",
        "캐릭터 팩",
        "Pacotes de personagem",
        "角色补充包",
    ),
    "Waiting for your opponent…": (
        "Warte auf deinen Gegner…",
        "Esperando a tu adversario…",
        "En attente de l'adversaire…",
        "In attesa dell'avversario…",
        "相手を待っています…",
        "상대를 기다리는 중…",
        "Aguardando o oponente…",
        "正在等待对手…",
    ),
    "Opponent is picking…": (
        "Gegner wählt…",
        "El adversario está eligiendo…",
        "L'adversaire choisit…",
        "L'avversario sta scegliendo…",
        "相手が選択中…",
        "상대가 선택하는 중…",
        "O oponente está escolhendo…",
        "对手正在选择…",
    ),
    "Deck {0}+": (
        "Deck {0}+",
        "Mazo {0}+",
        "Deck {0}+",
        "Mazzo {0}+",
        "デッキ{0}枚以上",
        "덱 {0}장+",
        "Deck {0}+",
        "卡组{0}+",
    ),
    "You reached {0} wins first.": (
        "Du hast zuerst {0} Siege erreicht.",
        "Llegaste primero a {0} victorias.",
        "Vous avez atteint {0} victoires en premier.",
        "Sei arrivato per primo a {0} vittorie.",
        "先に{0}勝しました。",
        "먼저 {0}승을 달성했습니다.",
        "Você chegou primeiro a {0} vitórias.",
        "你率先赢得{0}场。",
    ),
    "Your opponent reached {0} wins first.": (
        "Dein Gegner hat zuerst {0} Siege erreicht.",
        "Tu adversario llegó primero a {0} victorias.",
        "L'adversaire a atteint {0} victoires en premier.",
        "L'avversario è arrivato per primo a {0} vittorie.",
        "相手が先に{0}勝しました。",
        "상대가 먼저 {0}승을 달성했습니다.",
        "O oponente chegou primeiro a {0} vitórias.",
        "对手率先赢得{0}场。",
    ),
    "Keep playing? If you both agree, the goal becomes {0} wins and the drafts go on.": (
        "Weiterspielen? Wenn ihr beide zustimmt, liegt das Ziel bei {0} Siegen und die Drafts gehen weiter.",
        "¿Seguir jugando? Si los dos estáis de acuerdo, el objetivo pasa a {0} victorias y los drafts continúan.",
        "Continuer ? Si vous êtes tous les deux d'accord, l'objectif passe à {0} victoires et les drafts continuent.",
        "Continuare? Se siete entrambi d'accordo, l'obiettivo diventa {0} vittorie e i draft proseguono.",
        "続けますか？両者が同意すると目標は{0}勝になり、ドラフトが続きます。",
        "계속하시겠습니까? 둘 다 동의하면 목표가 {0}승이 되고 드래프트가 이어집니다.",
        "Continuar jogando? Se os dois concordarem, a meta passa a {0} vitórias e os drafts continuam.",
        "继续吗？如果双方都同意，目标变为{0}胜，轮抽继续。",
    ),
    "You want to continue. Waiting for your opponent…": (
        "Du willst weiterspielen. Warte auf deinen Gegner…",
        "Quieres continuar. Esperando a tu adversario…",
        "Vous voulez continuer. En attente de l'adversaire…",
        "Vuoi continuare. In attesa dell'avversario…",
        "続行を希望しました。相手を待っています…",
        "계속하기를 선택했습니다. 상대를 기다리는 중…",
        "Você quer continuar. Aguardando o oponente…",
        "你想继续。正在等待对手…",
    ),
    "Your opponent wants to continue!": (
        "Dein Gegner will weiterspielen!",
        "¡Tu adversario quiere continuar!",
        "L'adversaire veut continuer !",
        "L'avversario vuole continuare!",
        "相手は続行を希望しています！",
        "상대가 계속하기를 원합니다!",
        "O oponente quer continuar!",
        "对手想要继续！",
    ),
    "Continue to {0} wins": (
        "Weiter bis {0} Siege",
        "Continuar hasta {0} victorias",
        "Continuer jusqu'à {0} victoires",
        "Continua fino a {0} vittorie",
        "{0}勝まで続ける",
        "{0}승까지 계속",
        "Continuar até {0} vitórias",
        "继续到{0}胜",
    ),
    "Maximum three copies of {0}.": (
        "Höchstens drei Exemplare von {0}.",
        "Máximo tres copias de {0}.",
        "Trois exemplaires maximum de {0}.",
        "Massimo tre copie di {0}.",
        "{0}は3枚までです。",
        "{0}은(는) 최대 3장까지입니다.",
        "No máximo três cópias de {0}.",
        "{0}最多三张。",
    ),
    "Main Deck may contain up to 60 cards.": (
        "Das Main Deck darf höchstens 60 Karten enthalten.",
        "El Main Deck puede tener hasta 60 cartas.",
        "Le Main Deck peut contenir jusqu'à 60 cartes.",
        "Il Main Deck può contenere fino a 60 carte.",
        "メインデッキは60枚までです。",
        "메인 덱은 최대 60장까지입니다.",
        "O Main Deck pode ter até 60 cartas.",
        "主卡组最多60张。",
    ),
    "End match": (
        "Match beenden",
        "Terminar enfrentamiento",
        "Terminer le match",
        "Termina il match",
        "対戦を終了",
        "매치 종료하기",
        "Encerrar partida",
        "结束比赛",
    ),
    "Waiting…": (
        "Warte…",
        "Esperando…",
        "En attente…",
        "In attesa…",
        "待機中…",
        "기다리는 중…",
        "Aguardando…",
        "等待中…",
    ),
    "Open your boosters and build your deck (at least {0} cards).": (
        "Öffne deine Booster und baue dein Deck (mindestens {0} Karten).",
        "Abre tus sobres y construye tu mazo (al menos {0} cartas).",
        "Ouvrez vos boosters et construisez votre deck (au moins {0} cartes).",
        "Apri le tue buste e costruisci il mazzo (almeno {0} carte).",
        "ブースターを開封してデッキを組みましょう（{0}枚以上）。",
        "부스터를 개봉하고 덱을 만드세요(최소 {0}장).",
        "Abra seus pacotes e monte seu deck (pelo menos {0} cartas).",
        "开启补充包并组建卡组（至少{0}张）。",
    ),
    "Leave match": (
        "Match verlassen",
        "Abandonar enfrentamiento",
        "Quitter le match",
        "Abbandona il match",
        "対戦から退出",
        "매치 나가기",
        "Sair da partida",
        "离开比赛",
    ),
    "Leave the match?": (
        "Match verlassen?",
        "¿Abandonar el enfrentamiento?",
        "Quitter le match ?",
        "Abbandonare il match?",
        "対戦から退出しますか？",
        "매치에서 나가시겠습니까?",
        "Sair da partida?",
        "离开比赛？",
    ),
    "Leaving now gives your opponent the match win.": (
        "Wenn du jetzt gehst, gewinnt dein Gegner das Match.",
        "Si sales ahora, tu adversario gana el enfrentamiento.",
        "Partir maintenant donne la victoire du match à l'adversaire.",
        "Se esci ora, l'avversario vince il match.",
        "今退出すると相手の勝利になります。",
        "지금 나가면 상대가 매치에서 승리합니다.",
        "Se sair agora, o oponente vence a partida.",
        "现在离开将判对手赢得比赛。",
    ),
    "Left the match": (
        "Match verlassen",
        "Abandonó el enfrentamiento",
        "A quitté le match",
        "Ha abbandonato il match",
        "対戦から退出",
        "매치에서 나감",
        "Saiu da partida",
        "离开了比赛",
    ),
    SAVED: (
        "Dein Match ist gespeichert. Öffne Draft-Duelle innerhalb der fünfminütigen Wiederverbindungszeit erneut, um weiterzuspielen.",
        "Tu enfrentamiento está guardado. Vuelve a abrir Duelos de Draft dentro de los cinco minutos de reconexión para continuar.",
        "Votre match est sauvegardé. Rouvrez Duels Draft dans le délai de reconnexion de cinq minutes pour continuer.",
        "Il tuo match è salvato. Riapri Duelli Draft entro i cinque minuti di riconnessione per continuare.",
        "対戦は保存されています。5分の再接続猶予内にドラフトデュエルを開き直すと続けられます。",
        "매치가 저장되었습니다. 5분의 재접속 시간 안에 드래프트 듀얼을 다시 열면 계속할 수 있습니다.",
        "Sua partida está salva. Reabra Duelos de Draft dentro dos cinco minutos de reconexão para continuar.",
        "比赛已保存。在五分钟重连时限内重新打开轮抽决斗即可继续。",
    ),
    SAVED_LEAVE: (
        "Dein Match ist gespeichert. Öffne Draft-Duelle innerhalb der fünfminütigen Wiederverbindungszeit erneut, um weiterzuspielen, oder verlasse das Match jetzt und überlasse deinem Gegner den Sieg.",
        "Tu enfrentamiento está guardado. Vuelve a abrir Duelos de Draft dentro de los cinco minutos de reconexión para continuar, o abandona ahora y dale la victoria a tu adversario.",
        "Votre match est sauvegardé. Rouvrez Duels Draft dans le délai de reconnexion de cinq minutes pour continuer, ou quittez le match maintenant et donnez la victoire à l'adversaire.",
        "Il tuo match è salvato. Riapri Duelli Draft entro i cinque minuti di riconnessione per continuare, oppure abbandona ora e lascia la vittoria all'avversario.",
        "対戦は保存されています。5分の再接続猶予内にドラフトデュエルを開き直すと続けられます。今退出すると相手の勝利になります。",
        "매치가 저장되었습니다. 5분의 재접속 시간 안에 드래프트 듀얼을 다시 열면 계속할 수 있으며, 지금 나가면 상대가 승리합니다.",
        "Sua partida está salva. Reabra Duelos de Draft dentro dos cinco minutos de reconexão para continuar, ou saia agora e dê a vitória ao oponente.",
        "比赛已保存。在五分钟重连时限内重新打开轮抽决斗即可继续，或现在离开并判对手获胜。",
    ),
    "Main Deck must contain 20–60 cards.": (
        "Das Main Deck muss 20–60 Karten enthalten.",
        "El Main Deck debe tener entre 20 y 60 cartas.",
        "Le Main Deck doit contenir de 20 à 60 cartes.",
        "Il Main Deck deve contenere da 20 a 60 carte.",
        "メインデッキは20～60枚にしてください。",
        "메인 덱은 20~60장이어야 합니다.",
        "O Main Deck deve ter de 20 a 60 cartas.",
        "主卡组必须为20–60张。",
    ),
    "Main Deck must contain 30–60 cards.": (
        "Das Main Deck muss 30–60 Karten enthalten.",
        "El Main Deck debe tener entre 30 y 60 cartas.",
        "Le Main Deck doit contenir de 30 à 60 cartes.",
        "Il Main Deck deve contenere da 30 a 60 carte.",
        "メインデッキは30～60枚にしてください。",
        "메인 덱은 30~60장이어야 합니다.",
        "O Main Deck deve ter de 30 a 60 cartas.",
        "主卡组必须为30–60张。",
    ),
    "Wait for your opponent to pick.": (
        "Warte, bis dein Gegner gewählt hat.",
        "Espera a que tu adversario elija.",
        "Attendez que l'adversaire choisisse.",
        "Attendi che l'avversario scelga.",
        "相手の選択を待ってください。",
        "상대가 고를 때까지 기다리세요.",
        "Espere o oponente escolher.",
        "请等待对手选择。",
    ),
    "Choose one relic and one pack that are still available.": (
        "Wähle ein Relikt und ein Pack, die noch verfügbar sind.",
        "Elige una reliquia y un sobre que sigan disponibles.",
        "Choisissez une relique et un booster encore disponibles.",
        "Scegli una reliquia e una busta ancora disponibili.",
        "まだ残っているレリックとパックを1つずつ選んでください。",
        "아직 남아 있는 유물과 팩을 하나씩 고르세요.",
        "Escolha uma relíquia e um pacote ainda disponíveis.",
        "请选择仍可选的一个遗物和一个补充包。",
    ),
    "Choose one relic and one character pack.": (
        "Wähle ein Relikt und ein Charakter-Pack.",
        "Elige una reliquia y un sobre de personaje.",
        "Choisissez une relique et un booster de personnage.",
        "Scegli una reliquia e una busta personaggio.",
        "レリック1つとキャラクターパック1つを選んでください。",
        "유물 1개와 캐릭터 팩 1개를 고르세요.",
        "Escolha uma relíquia e um pacote de personagem.",
        "请选择一个遗物和一个角色补充包。",
    ),
    HELP: (
        "Wähle einen Charakter, öffne seine vier Start-Booster und baue ein Deck aus mindestens 20 Karten. Nach jedem Duell wird gedraftet: Der Verlierer wählt zuerst ein Relikt und ein Charakter-Pack (zwei Booster), dann der Gewinner. Das Mindestdeck wächst auf 30, dann 40 Karten. Relikte wirken in jedem weiteren Duell. Wer zuerst 3 Siege hat, gewinnt das Match; wenn beide zustimmen, geht es weiter bis 6, 9 und mehr. Höchstens drei Exemplare pro Kartenname, keine Bannliste, kein Siding, je 8.000 LP.",
        "Elige un personaje, abre sus cuatro sobres iniciales y construye un mazo de al menos 20 cartas. Tras cada duelo, ambos jugadores hacen draft: el perdedor elige primero una reliquia y un sobre de personaje (dos sobres), luego el ganador. El mazo mínimo sube a 30 y luego a 40 cartas. Las reliquias están activas en todos los duelos siguientes. Gana el enfrentamiento quien llegue a 3 victorias; si ambos quieren, seguid hasta 6, 9 y más. Máximo tres copias por nombre de carta, sin lista de prohibidas ni siding, 8000 LP cada uno.",
        "Choisissez un personnage, ouvrez ses quatre boosters de départ et construisez un deck d'au moins 20 cartes. Après chaque duel, les deux joueurs draftent : le perdant choisit d'abord une relique et un booster de personnage (deux boosters), puis le gagnant. Le deck minimum passe à 30, puis 40 cartes. Les reliques sont actives dans tous les duels suivants. Le premier à 3 victoires remporte le match ; si les deux le veulent, continuez jusqu'à 6, 9 et plus. Trois exemplaires maximum par nom de carte, sans liste d'interdiction ni side, 8 000 LP chacun.",
        "Scegli un personaggio, apri le sue quattro buste iniziali e costruisci un mazzo di almeno 20 carte. Dopo ogni duello entrambi fanno il draft: chi perde sceglie per primo una reliquia e una busta personaggio (due buste), poi chi vince. Il mazzo minimo sale a 30, poi a 40 carte. Le reliquie sono attive in ogni duello successivo. Chi arriva per primo a 3 vittorie vince il match; se siete d'accordo, continuate fino a 6, 9 e oltre. Massimo tre copie per nome, nessuna lista bandita né side, 8.000 LP a testa.",
        "キャラクターを選び、4つの初期ブースターを開封して20枚以上のデッキを組みます。各デュエルの後は両者がドラフト：敗者が先にレリック1つとキャラクターパック1つ（ブースター2つ）を選び、次に勝者が選びます。最低デッキ枚数は30枚、そして40枚に増えます。レリックはその後のすべてのデュエルで有効です。先に3勝した方が対戦に勝利。両者が同意すれば6勝、9勝…と続けられます。同名カードは3枚まで、禁止リストやサイデッキングはなし、LPは各8000。",
        "캐릭터를 고르고 시작 부스터 4개를 개봉해 최소 20장 덱을 만드세요. 듀얼이 끝날 때마다 두 사람이 드래프트합니다: 패자가 먼저 유물 1개와 캐릭터 팩 1개(부스터 2개)를 고르고, 다음에 승자가 고릅니다. 최소 덱 매수는 30장, 그다음 40장으로 늘어납니다. 유물은 이후 모든 듀얼에서 적용됩니다. 먼저 3승하면 매치 승리이며, 둘 다 동의하면 6승, 9승 이상으로 계속할 수 있습니다. 같은 이름 카드는 3장까지, 금지 리스트와 사이드 덱 교체 없음, 각자 8,000 LP.",
        "Escolha um personagem, abra seus quatro pacotes iniciais e monte um deck de pelo menos 20 cartas. Após cada duelo, os dois fazem draft: quem perdeu escolhe primeiro uma relíquia e um pacote de personagem (dois pacotes), depois quem venceu. O deck mínimo sobe para 30 e depois 40 cartas. As relíquias ficam ativas em todos os duelos seguintes. Quem chegar primeiro a 3 vitórias vence a partida; se ambos concordarem, continuem até 6, 9 e mais. No máximo três cópias por nome, sem lista de banidas nem side, 8.000 LP cada.",
        "选择一名角色，开启其四个初始补充包，组建至少20张的卡组。每场决斗后双方轮抽：败者先选一个遗物和一个角色补充包（两个补充包），然后胜者再选。最低卡组张数增至30张，再到40张。遗物在之后的每场决斗中生效。先赢3场者赢得比赛；若双方同意，可继续到6胜、9胜乃至更多。同名卡最多三张，无禁卡表和换副卡组，各8000基本分。",
    ),
}


def main():
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        path.write_text(
            json.dumps(table, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf-8-sig"))
    known = {r["en"] for r in catalog}
    for en in TERMS:
        if en not in known:
            catalog.append(
                {
                    "group": "ui",
                    "en": en,
                    "kind": "pattern" if "{0}" in en else "exact",
                    "ctx": "draft-ui.js draft loop (2026-11-13)",
                }
            )
    catalog_path.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )
    print("ok", len(TERMS))


if __name__ == "__main__":
    main()
