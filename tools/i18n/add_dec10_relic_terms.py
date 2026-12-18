"""The user's Dec 10 and Dec 11 fused relic picks (relics_dec10.py): name and text in de, es, fr, it, ja, ko, pt, zh and ar, plus the
catalog rows. The English keys are read from relics_dec10.py, so they always match the game's text. Wording follows the
pieces' existing translations (Ominous Clock, Fire Extinguisher). Never overwrites an existing translation.
"""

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
import relics_dec10

LANGS = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh", "ar"]
NAME = {k: n for k, n, *_ in relics_dec10.FUSED}
TEXT = {k: t for k, _, t, *_ in relics_dec10.FUSED}
BY_KEY = {
    "doomsday_clock": (
        (
            "Weltuntergangsuhr",
            "Reloj del Juicio Final",
            "Horloge de l'Apocalypse",
            "Orologio del Giorno del Giudizio",
            "終末の時計",
            "종말의 시계",
            "Relógio do Juízo Final",
            "末日之钟",
            "ساعة يوم القيامة",
        ),
        (
            "Zu Beginn der Standby Phase deines Gegners: Füge ihm 300 Schaden zu. Jedes Mal, wenn dieser Effekt Schaden zufügt, erhöht sich der Schaden, den er während dieses Duells zufügt, um 100. Einmal pro Spielzug, wenn du zum ersten Mal Effektschaden erhalten würdest, erhältst du stattdessen keinen Schaden, und der nächste Schaden, den dieser Effekt zufügt, erhöht sich um diesen Betrag.",
            "Al principio de la Standby Phase de tu adversario, inflígele 300 puntos de daño. Cada vez que este efecto inflija daño, el daño que inflige durante este Duelo aumenta en 100. Una vez por turno, la primera vez que fueras a recibir daño de efecto, en su lugar no recibes daño, y el siguiente daño que inflija este efecto aumenta en esa cantidad.",
            "Au début de la Standby Phase de votre adversaire, infligez-lui 300 points de dommages. Chaque fois que cet effet inflige des dommages, les dommages qu'il inflige durant ce Duel augmentent de 100. Une fois par tour, la première fois que vous devriez subir des dommages d'effet, vous ne subissez aucun dommage à la place, et les prochains dommages infligés par cet effet augmentent de ce montant.",
            "All'inizio della Standby Phase del tuo avversario, infliggigli 300 danni. Ogni volta che questo effetto infligge danni, i danni che infligge durante questo Duello aumentano di 100. Una volta per turno, la prima volta che dovresti subire danni da effetto, invece non subisci danni, e i prossimi danni inflitti da questo effetto aumentano di quell'ammontare.",
            "相手スタンバイフェイズ開始時に、相手に300ダメージを与える。この効果でダメージを与える度に、このデュエル中にこの効果で与えるダメージは100アップする。1ターンに1度、自分が効果ダメージを受ける最初の場合、代わりにダメージを受けず、次にこの効果で与えるダメージはその数値分アップする。",
            "상대 스탠바이 페이즈 개시시에, 상대에게 300 데미지를 준다. 이 효과로 데미지를 줄 때마다, 이 듀얼 중에 이 효과로 주는 데미지는 100 올라간다. 1턴에 1번, 자신이 처음으로 효과 데미지를 받을 경우, 대신에 데미지를 받지 않고, 다음에 이 효과로 주는 데미지는 그 수치만큼 올라간다.",
            "No começo da Fase de Apoio do seu oponente, cause 300 de dano a ele. Cada vez que este efeito causar dano, o dano que ele causa durante este Duelo aumenta em 100. Uma vez por turno, na primeira vez que você sofreria dano de efeito, em vez disso você não sofre dano, e o próximo dano causado por este efeito aumenta nesse valor.",
            "对方准备阶段开始时，给与对方300伤害。这个效果每次给与伤害，这次决斗中这个效果给与的伤害上升100。1回合1次，自己第一次要受到效果伤害的场合，作为代替不受到伤害，下次这个效果给与的伤害上升那个数值。",
            "في بداية مرحلة الاستعداد لخصمك، ألحق 300 ضرر به. في كل مرة يُلحق فيها هذا التأثير ضررًا، يزداد الضرر الذي يُلحقه خلال هذه المبارزة بمقدار 100. مرة واحدة كل دور، في أول مرة كنت ستتلقى فيها ضرر تأثير، لا تتلقى أي ضرر بدلاً من ذلك، ويزداد الضرر التالي الذي يُلحقه هذا التأثير بذلك المقدار.",
        ),
    ),
    "retribution_ward": (
        (
            "Vergeltungsschild",
            "Guarda del Castigo",
            "Garde du Châtiment",
            "Guardia del Castigo",
            "報復の守り",
            "응보의 수호",
            "Guarda da Retribuição",
            "报复之守护",
            "درع القصاص",
        ),
        (
            "Jedes Mal, wenn du Effektschaden erhalten würdest, verringere diesen Schaden um 400 (min. 0) und füge deinem Gegner Schaden in Höhe des verringerten Betrags zu. Halbiere den Kampfschaden, den du erhältst (abgerundet). Du erhältst jedes Mal 7 Münzen, wenn du LP verlierst, ausgezahlt nach jedem Sieg.",
            "Cada vez que fueras a recibir daño de efecto, reduce ese daño en 400 (mín. 0), e inflige a tu adversario daño igual a la cantidad reducida. Reduce a la mitad el daño de batalla que recibes (redondeado hacia abajo). Gana 7 monedas cada vez que pierdas LP, que se pagan después de cada victoria.",
            "Chaque fois que vous allez recevoir des dommages d'effet, réduisez ces dommages de 400 (min. 0), et infligez à votre adversaire des dommages égaux au montant réduit. Divisez par deux les dommages de combat que vous subissez (arrondis à l'inférieur). Gagnez 7 pièces chaque fois que vous perdez des LP, versées après chaque victoire.",
            "Ogni volta che dovresti subire danni da effetto, riduci quei danni di 400 (min. 0) e infliggi al tuo avversario danni pari all'ammontare ridotto. Dimezza i danni da combattimento che subisci (arrotondati per difetto). Guadagni 7 monete ogni volta che perdi LP, pagate dopo ogni vittoria.",
            "自分が効果ダメージを受ける度に、そのダメージは400少なくなり（最低0）、減った数値分のダメージを相手に与える。自分が受ける戦闘ダメージは半分になる（端数切り捨て）。自分のLPが減る度に7コインを得る（勝利するたびに支払われる）。",
            "자신이 효과 데미지를 받을 때마다, 그 데미지를 400 줄이고(최소 0), 줄어든 수치만큼의 데미지를 상대에게 준다. 자신이 받는 전투 데미지는 반이 된다(소수점 이하 버림). 자신의 LP가 줄어들 때마다 코인을 7 얻는다. 코인은 승리할 때마다 지급된다.",
            "Sempre que você for sofrer dano de efeito, reduza esse dano em 400 (mín. 0) e cause dano ao seu oponente igual ao valor reduzido. Reduza pela metade o dano de batalha que você sofre (arredondado para baixo). Ganhe 7 moedas cada vez que você perder PV, pagas após cada vitória.",
            "每次自己要受到效果伤害时，那个伤害减少400（最少为0），给与对方减少的数值的伤害。自己受到的战斗伤害变成一半（小数舍去）。自己每次失去基本分时获得7金币，在每次胜利后发放。",
            "في كل مرة تتعرض فيها لضرر مفعول، قلل هذا الضرر بمقدار 400 (الحد الأدنى 0)، وألحق بخصمك ضررًا يساوي المقدار المخفَّض. اجعل ضرر المعركة الذي تتلقاه نصفًا (مقرّبًا للأسفل). اربح 7 عملات معدنية في كل مرة تخسر فيها نقاط الحياة، تُدفع بعد كل انتصار.",
        ),
    ),
    "royal_guard": (
        (
            "Königliche Garde",
            "Guardia Real",
            "Garde Royale",
            "Guardia Reale",
            "近衛兵",
            "근위대",
            "Guarda Real",
            "皇家近卫",
            "الحرس الملكي",
        ),
        (
            "Dein Gegner kann nicht die Kontrolle über Monster übernehmen, die du kontrollierst. Einmal pro Duell: Annulliere die erste Aktivierung eines Zaubers, einer Falle oder eines Monstereffekts deines Gegners, die annulliert werden kann; für den Rest des Duells kann dein Gegner keine Karten oder Effekte mit dem Namen jener Karte aktivieren. Falls Flüche aktiv sind, werden 2 zufällige Flüche bis zum Ende des Duells deaktiviert.",
            "Tu adversario no puede tomar el control de los monstruos que controles. Una vez por Duelo, niega la primera activación de una Mágica, Trampa o efecto de monstruo de tu adversario que pueda ser negada; durante el resto del Duelo, tu adversario no puede activar cartas ni efectos con el nombre de esa carta. Si hay maldiciones activas, 2 maldiciones aleatorias se desactivan hasta el final del Duelo.",
            "Votre adversaire ne peut pas prendre le contrôle des monstres que vous contrôlez. Une fois par Duel, annulez la première activation d'une Magie, d'un Piège ou d'un effet de monstre de votre adversaire qui peut être annulée ; pendant le reste du Duel, votre adversaire ne peut pas activer de cartes ou d'effets portant le nom de cette carte. Si des malédictions sont actives, 2 malédictions aléatoires sont désactivées jusqu'à la fin du Duel.",
            "Il tuo avversario non può prendere il controllo dei mostri che controlli. Una volta per Duello, annulla la prima attivazione di una Magia, di una Trappola o dell'effetto di un mostro del tuo avversario che può essere annullata; per il resto del Duello, il tuo avversario non può attivare carte o effetti con il nome di quella carta. Se ci sono maledizioni attive, 2 maledizioni casuali vengono disattivate fino alla fine del Duello.",
            "相手は自分フィールドのモンスターのコントロールを得られない。デュエル中に1度、相手が最初に発動した、無効にできる魔法・罠・モンスターの効果の発動を無効にする。このデュエル中、相手はそのカードと同名のカード・効果を発動できない。呪いが有効な場合、ランダムな呪い2つをデュエル終了時まで無効にする。",
            "상대는 자신 필드의 몬스터의 컨트롤을 얻을 수 없다. 듀얼 중에 1번, 무효로 할 수 있는 상대의 첫 마법 / 함정 카드 또는 몬스터 효과의 발동을 무효로 한다. 이 듀얼 중, 상대는 그 카드와 같은 이름의 카드 / 효과를 발동할 수 없다. 저주가 적용 중인 경우, 무작위 저주 2개가 듀얼 종료시까지 비활성화된다.",
            "Seu oponente não pode tomar o controle dos monstros que você controla. Uma vez por Duelo, negue a primeira ativação de Magia, Armadilha ou efeito de monstro do seu oponente que possa ser negada; pelo resto do Duelo, seu oponente não pode ativar cards ou efeitos com o nome desse card. Se houver maldições ativas, 2 maldições aleatórias são desativadas até o final do Duelo.",
            "对方不能得到自己场上的怪兽的控制权。每场决斗1次，对方最先发动的可以被无效的魔法·陷阱卡或怪兽效果的发动无效。这场决斗中，对方不能把那张卡的同名卡和效果发动。有诅咒生效的场合，随机2个诅咒直到决斗结束时无效。",
            "لا يستطيع خصمك السيطرة على الوحوش التي تتحكم فيها. مرة واحدة في كل مبارزة، أبطل أول تفعيل سحري أو فخ أو تأثير وحش لخصمك والذي يمكن إبطاله؛ لبقية المبارزة، لا يستطيع خصمك تفعيل بطاقات أو تأثيرات تحمل اسم تلك البطاقة. إذا كانت اللعنات نشطة، فسيتم تعطيل لعنتين عشوائيتين حتى نهاية المبارزة.",
        ),
    ),
    "copycat_mirror": (
        (
            "Nachahmerspiegel",
            "Espejo Imitador",
            "Miroir Imitateur",
            "Specchio Imitatore",
            "模倣の鏡",
            "모방의 거울",
            "Espelho Imitador",
            "模仿之镜",
            "مرآة المقلِّد",
        ),
        (
            "Wähle vor jedem Duell 1 anderes Relikt, das du besitzt, außer „Leeres Relikt“; kopiere während jenes Duells seine Effekte. Einmal pro Spielzug, wenn dein Gegner ein offenes Monster als Normal- oder Spezialbeschwörung beschwört: Du kannst 1 Kopie jenes Monsters von außerhalb des Duells als Spezialbeschwörung auf dein Spielfeld beschwören, wobei du seine Beschwörungsbedingungen ignorierst.",
            'Antes de cada Duelo, elige otra reliquia que tengas, excepto "Reliquia en Blanco"; copia sus efectos durante ese Duelo. Una vez por turno, cuando tu adversario Invoque de Modo Normal o Especial un monstruo boca arriba: puedes Invocar de Modo Especial a tu Campo 1 copia de ese monstruo desde fuera del Duelo, ignorando sus condiciones de Invocación.',
            "Avant chaque Duel, choisissez 1 autre relique que vous possédez (\"Relique Vierge\" exclue) ; copiez ses effets pendant ce Duel. Une fois par tour, lorsque votre adversaire Invoque Normalement ou Spécialement un monstre face recto : vous pouvez Invoquer Spécialement sur votre Terrain 1 exemplaire de ce monstre depuis l'extérieur du Duel, en ignorant ses conditions d'Invocation.",
            'Prima di ogni Duello, scegli 1 altra reliquia che possiedi, eccetto "Reliquia Vuota"; copiane gli effetti durante quel Duello. Una volta per turno, quando il tuo avversario Evoca Normalmente o Specialmente un mostro scoperto: puoi Evocare Specialmente sul tuo Terreno 1 copia di quel mostro da fuori dal Duello, ignorando le sue condizioni di Evocazione.',
            "各デュエルの前に、自分が所持する「空白のレリック」以外の他のレリック1つを選ぶ。そのデュエル中、その効果をコピーする。1ターンに1度、相手がモンスターを表側表示で通常召喚・特殊召喚した時に発動できる。デュエル外からそのモンスターと同名のカード1枚を、召喚条件を無視して自分フィールドに特殊召喚する。",
            "각 듀얼 전에, 자신이 보유한 「빈 유물」 이외의 다른 유물 1개를 고른다. 그 듀얼 중에, 그 효과를 복사한다. 1턴에 1번, 상대가 몬스터를 앞면 표시로 일반 소환 / 특수 소환했을 때에 발동할 수 있다. 듀얼 밖에서 그 몬스터와 같은 카드 1장을, 소환 조건을 무시하고 자신 필드에 특수 소환한다.",
            'Antes de cada Duelo, escolha 1 outra relíquia que você possui, exceto "Relíquia em Branco"; copie os efeitos dela durante esse Duelo. Uma vez por turno, quando seu oponente Invocar por Invocação-Normal ou Invocação-Especial um monstro com a face para cima: você pode Invocar por Invocação-Especial 1 cópia desse monstro de fora do Duelo para o seu campo, ignorando as condições de Invocação dele.',
            "每场决斗前，选择自己持有的【空白遗物】以外的1个其他遗物。那场决斗中，复制那个遗物的效果。1回合1次，对方把怪兽表侧表示通常召唤·特殊召唤时才能发动。从决斗外把1张那只怪兽的同名卡无视召唤条件在自己场上特殊召唤。",
            'قبل كل مبارزة، اختر أثرًا آخر واحدًا تمتلكه، باستثناء "الأثر الفارغ"؛ انسخ تأثيراته خلال تلك المبارزة. مرة واحدة كل دور، عندما يستدعي خصمك وحشًا مكشوفًا استدعاءً عاديًا أو خاصًا: يمكنك استدعاء نسخة واحدة من ذلك الوحش استدعاءً خاصًا من خارج المبارزة إلى ملعبك، متجاهلًا شروط استدعائه.',
        ),
    ),
    "spell_ambush": (
        (
            "Zauberhinterhalt",
            "Emboscada Mágica",
            "Embuscade Magique",
            "Imboscata Magica",
            "魔法の待ち伏せ",
            "마법 매복",
            "Emboscada Mágica",
            "魔法伏击",
            "كمين السحر",
        ),
        (
            "Du kannst gesetzte Zauberkarten während des Spielzugs deines Gegners aktivieren, auch in dem Spielzug, in dem sie gesetzt wurden. Einmal pro Spielzug, wenn eine gesetzte Zauberkarte, die du während des Spielzugs deines Gegners aktiviert hast, aufgelöst wird und auf den Friedhof gelegt würde: Gib sie stattdessen auf deine Hand zurück. Einmal pro Spielzug, zu Beginn deiner Standby Phase: Du kannst 1 Zauber-/Fallenkarte, die dein Gegner kontrolliert, auf die Hand zurückgeben.",
            "Puedes activar Cartas Mágicas Colocadas durante el turno de tu adversario, incluido el turno en que fueron Colocadas. Una vez por turno, cuando una Carta Mágica Colocada que activaste durante el turno de tu adversario se resuelva y fuera a ser enviada al Cementerio: devuélvela a tu mano en su lugar. Una vez por turno, al principio de tu Standby Phase: puedes devolver a la mano 1 Carta Mágica/de Trampa que controle tu adversario.",
            "Vous pouvez activer des Cartes Magie Posées pendant le tour de votre adversaire, y compris le tour où elles ont été Posées. Une fois par tour, lorsqu'une Carte Magie Posée que vous avez activée pendant le tour de votre adversaire se résout et serait envoyée au Cimetière : renvoyez-la à la place dans votre main. Une fois par tour, au début de votre Standby Phase : vous pouvez renvoyer à la main 1 Carte Magie/Piège contrôlée par votre adversaire.",
            "Puoi attivare Carte Magia Posizionate durante il turno del tuo avversario, incluso il turno in cui sono state Posizionate. Una volta per turno, quando una Carta Magia Posizionata che hai attivato durante il turno del tuo avversario si risolve e verrebbe mandata al Cimitero: falla invece ritornare nella tua mano. Una volta per turno, all'inizio della tua Standby Phase: puoi far ritornare nella mano 1 Carta Magia/Trappola controllata dal tuo avversario.",
            "自分はセットされた魔法カードを相手ターンに発動できる（セットしたターンでも発動できる）。1ターンに1度、自分が相手ターンに発動したセットされていた魔法カードが効果処理後に墓地へ送られる場合、代わりに自分の手札に戻る。1ターンに1度、自分スタンバイフェイズ開始時に発動できる。相手フィールドの魔法・罠カード1枚を持ち主の手札に戻す。",
            "자신은 세트된 마법 카드를 상대 턴에 발동할 수 있다(세트한 턴에도 발동할 수 있다). 1턴에 1번, 자신이 상대 턴에 발동한 세트되어 있던 마법 카드가 효과 처리 후 묘지로 보내질 경우, 대신에 자신의 패로 되돌린다. 1턴에 1번, 자신 스탠바이 페이즈 개시시에 발동할 수 있다. 상대 필드의 마법 / 함정 카드 1장을 패로 되돌린다.",
            "Você pode ativar Cards de Magia Baixados durante o turno do seu oponente, incluindo o turno em que foram Baixados. Uma vez por turno, quando um Card de Magia Baixado que você ativou durante o turno do seu oponente for resolvido e for ser enviado para o Cemitério: em vez disso, devolva-o para a sua mão. Uma vez por turno, no começo da sua Fase de Apoio: você pode devolver para a mão 1 Card de Magia/Armadilha que seu oponente controla.",
            "自己可以在对方回合把盖放的魔法卡发动（盖放的回合也能发动）。1回合1次，自己在对方回合发动的盖放的魔法卡效果处理后要送去墓地的场合，作为代替回到自己手卡。1回合1次，自己准备阶段开始时才能发动。对方场上1张魔法·陷阱卡回到持有者手卡。",
            "يمكنك تفعيل بطاقات السحر الموضوعة خلال دور خصمك، بما في ذلك الدور الذي وُضعت فيه. مرة واحدة كل دور، عندما تُحسم بطاقة سحر موضوعة فعّلتها خلال دور خصمك وكانت ستُرسل إلى المقبرة: أعدها إلى يدك بدلاً من ذلك. مرة واحدة كل دور، في بداية مرحلة الاستعداد: يمكنك إرجاع بطاقة سحر/فخ واحدة يتحكم فيها خصمك إلى اليد.",
        ),
    ),
    "thousand_hand_rite": (
        (
            "Ritus der Tausend Hände",
            "Rito de las Mil Manos",
            "Rite des Mille Mains",
            "Rito delle Mille Mani",
            "千手の儀",
            "천수의 의식",
            "Rito das Mil Mãos",
            "千手之仪",
            "طقس الألف يد",
        ),
        (
            "Ritualmonster in deinem Main Deck werden stattdessen in dein Extra Deck gelegt. Zu Beginn des Duells: Beschwöre 1 zufälliges Ritualmonster von deinem Extra Deck als Spezialbeschwörung, wobei du seine Beschwörungsbedingungen ignorierst. Du kannst Ritualmonster von deinem Extra Deck mit Ritualzauberkarten in deiner Hand als Ritualbeschwörung beschwören, indem du anstatt Tribute anzubieten Monster von deiner Hand oder deinem Friedhof verbannst, deren Gesamtstufen gleich oder höher als seine Stufe sind. Jedes Mal, wenn ein Ritualmonster als Spezialbeschwörung auf dein Spielfeld beschworen wird: Ziehe 2 Karten.",
            "Los Monstruos de Ritual de tu Deck Principal se colocan en tu Deck Extra en su lugar. Al principio del Duelo, Invoca de Modo Especial 1 Monstruo de Ritual aleatorio desde tu Deck Extra, ignorando sus condiciones de Invocación. Puedes Invocar por Ritual Monstruos de Ritual desde tu Deck Extra con Cartas Mágicas de Ritual de tu mano, desterrando de tu mano o Cementerio monstruos cuyos Niveles totales sean iguales o mayores que su Nivel en vez de Sacrificar. Cada vez que un Monstruo de Ritual sea Invocado de Modo Especial a tu Campo: roba 2 cartas.",
            "Les Monstres Rituels de votre Main Deck sont placés dans votre Extra Deck à la place. Au début du Duel, Invoquez Spécialement 1 Monstre Rituel aléatoire depuis votre Extra Deck, en ignorant ses conditions d'Invocation. Vous pouvez Invoquer Rituellement des Monstres Rituels depuis votre Extra Deck avec des Cartes Magie Rituelle de votre main, en bannissant depuis votre main ou Cimetière des monstres dont le total des Niveaux est égal ou supérieur à son Niveau au lieu de Sacrifier. Chaque fois qu'un Monstre Rituel est Invoqué Spécialement sur votre Terrain : piochez 2 cartes.",
            "I Mostri Rituale nel tuo Main Deck vengono invece posti nel tuo Extra Deck. All'inizio del Duello, Evoca Specialmente 1 Mostro Rituale casuale dal tuo Extra Deck, ignorando le sue condizioni di Evocazione. Puoi Evocare tramite Rituale Mostri Rituale dal tuo Extra Deck con Carte Magia Rituale nella tua mano, bandendo dalla tua mano o dal Cimitero mostri i cui Livelli totali siano uguali o superiori al suo Livello invece di offrire Tributi. Ogni volta che un Mostro Rituale viene Evocato Specialmente sul tuo Terreno: pesca 2 carte.",
            "自分のメインデッキの儀式モンスターは、代わりにEXデッキに置かれる。デュエル開始時に、自分のEXデッキからランダムな儀式モンスター1体を召喚条件を無視して特殊召喚する。自分は手札の儀式魔法カードで、自分のEXデッキから儀式モンスターを儀式召喚できる。その場合、リリースの代わりに、レベルの合計がその儀式モンスターのレベル以上になるように自分の手札・墓地のモンスターを除外できる。儀式モンスターが自分フィールドに特殊召喚される度に、自分はデッキから2枚ドローする。",
            "자신의 메인 덱의 의식 몬스터는, 대신에 엑스트라 덱에 놓인다. 듀얼 개시시에, 자신의 엑스트라 덱에서 무작위 의식 몬스터 1장을 소환 조건을 무시하고 특수 소환한다. 자신은 패의 의식 마법 카드로, 자신의 엑스트라 덱에서 의식 몬스터를 의식 소환할 수 있다. 그 경우, 릴리스하는 대신에, 레벨의 합계가 그 레벨 이상이 되도록 자신의 패 / 묘지의 몬스터를 제외할 수 있다. 의식 몬스터가 자신 필드에 특수 소환될 때마다, 자신은 덱에서 2장 드로우한다.",
            "Os Monstros de Ritual no seu Deck Principal são colocados no seu Deck Adicional em vez disso. No começo do Duelo, Invoque por Invocação-Especial 1 Monstro de Ritual aleatório do seu Deck Adicional, ignorando as condições de Invocação dele. Você pode Invocar por Invocação-Ritual Monstros de Ritual do seu Deck Adicional com Cards de Magia de Ritual na sua mão, banindo monstros da sua mão ou Cemitério cujos Níveis totais sejam iguais ou maiores que o Nível dele, em vez de oferecer Tributos. Sempre que um Monstro de Ritual for Invocado por Invocação-Especial no seu campo: compre 2 cards.",
            "自己主卡组的仪式怪兽作为代替放置在额外卡组。决斗开始时，从自己的额外卡组把随机1只仪式怪兽无视召唤条件特殊召唤。自己可以用手卡的仪式魔法卡从额外卡组把仪式怪兽仪式召唤，那个场合，可以把等级合计直到那只仪式怪兽的等级以上的自己的手卡·墓地的怪兽除外来代替解放。每次仪式怪兽在自己场上特殊召唤，自己抽2张。",
            "توضع وحوش الطقوس الموجودة في مجموعتك الرئيسية في مجموعتك الإضافية بدلاً من ذلك. في بداية المبارزة، استدعِ وحش طقوس عشوائيًا واحدًا استدعاءً خاصًا من مجموعتك الإضافية، متجاهلًا شروط استدعائه. يمكنك استدعاء وحوش الطقوس استدعاء طقوس من مجموعتك الإضافية باستخدام بطاقات سحر الطقوس في يدك، عن طريق إبعاد وحوش من يدك أو مقبرتك يساوي مجموع مستوياتها مستواه أو يزيد عليه بدلاً من تقديم القرابين. في كل مرة يُستدعى فيها وحش طقوس استدعاءً خاصًا إلى ملعبك: اسحب بطاقتين.",
        ),
    ),
    "sudden_death": (
        (
            "Plötzlicher Tod",
            "Muerte Súbita",
            "Mort Subite",
            "Morte Improvvisa",
            "サドンデス",
            "서든 데스",
            "Morte Súbita",
            "突然死亡",
            "الموت المفاجئ",
        ),
        (
            "Beide Spieler beginnen jedes Duell mit genau 2000 LP; LP-Änderungen durch Bosse und Herausforderungsstufen gelten nicht. Falls du ein Duell gewinnst, verdreifache seine Siegesmünzen (x6, falls du bis zum 6. Spielzug gewinnst).",
            "Ambos jugadores empiezan cada Duelo con exactamente 2000 LP; no se aplican los cambios de LP de los jefes ni de los niveles de desafío. Si ganas un Duelo, triplica sus monedas de victoria (x6 si ganas en el turno 6 o antes).",
            "Les deux joueurs commencent chaque Duel avec exactement 2000 LP ; les changements de LP des boss et des niveaux de défi ne s'appliquent pas. Si vous gagnez un Duel, triplez ses pièces de victoire (x6 si vous gagnez au plus tard au tour 6).",
            "Entrambi i giocatori iniziano ogni Duello con esattamente 2000 LP; le modifiche ai LP dei Boss e dei livelli di sfida non si applicano. Se vinci un Duello, triplica le sue monete di vittoria (x6 se vinci entro il turno 6).",
            "各デュエル、お互いのLPはちょうど2,000で開始する（ボスやチャレンジレベルによるLPの変更は適用されない）。デュエルに勝利した場合、その勝利コインは3倍になる（6ターン目までに勝利した場合は6倍）。",
            "각 듀얼에서, 서로의 LP는 정확히 2,000으로 시작한다(보스 및 챌린지 레벨에 의한 LP 변경은 적용되지 않는다). 듀얼에서 승리했을 경우, 그 승리 코인은 3배가 된다(6턴째까지 승리했을 경우 6배).",
            "Ambos os jogadores começam cada Duelo com exatamente 2000 PV; as mudanças de PV de chefes e de níveis de desafio não se aplicam. Se você vencer um Duelo, triplique as moedas de vitória dele (x6 se você vencer até o turno 6).",
            "每场决斗，双方以正好2,000基本分开始（首领和挑战等级的基本分变化不适用）。赢得决斗的场合，那场决斗的胜利金币变成3倍（第6回合以前获胜的场合变成6倍）。",
            "يبدأ كلا اللاعبين كل مبارزة بـ 2000 نقطة حياة بالضبط؛ لا تنطبق تغييرات نقاط الحياة الخاصة بالزعماء ومستويات التحدي. إذا فزت بمبارزة، فضاعف عملات النصر الخاصة بها ثلاث مرات (×6 إذا فزت بحلول الدور 6).",
        ),
    ),
    "destiny_draw": (
        (
            "Schicksalsziehung",
            "Robo del Destino",
            "Pioche du Destin",
            "Pescata del Destino",
            "運命のドロー",
            "운명의 드로우",
            "Compra do Destino",
            "命运抽卡",
            "سحبة القدر",
        ),
        (
            "Deine Starthand enthält 2 zusätzliche Karten. Einmal pro Duell, während deiner Draw Phase, anstatt deinen normalen Draw durchzuführen: Du kannst 1 Karte deiner Wahl von deinem Deck auf deine Hand nehmen.",
            "Tu mano inicial contiene 2 cartas adicionales. Una vez por Duelo, durante tu Draw Phase, en vez de realizar tu robo normal: puedes añadir a tu mano 1 carta de tu elección desde tu Deck.",
            "Votre main de départ contient 2 cartes supplémentaires. Une fois par Duel, pendant votre Draw Phase, au lieu d'effectuer votre pioche normale : vous pouvez ajouter à votre main 1 carte de votre choix depuis votre Deck.",
            "La tua mano iniziale contiene 2 carte aggiuntive. Una volta per Duello, durante la tua Draw Phase, invece di effettuare la tua pescata normale: puoi aggiungere alla tua mano 1 carta a tua scelta dal tuo Deck.",
            "自分の初期手札は2枚多くなる。デュエル中に1度、自分ドローフェイズに通常のドローを行う代わりに発動できる。自分のデッキから好きなカード1枚を手札に加える。",
            "자신의 첫 패는 2장 많아진다. 듀얼 중에 1번, 자신 드로우 페이즈에 일반 드로우를 하는 대신에 발동할 수 있다. 자신의 덱에서 원하는 카드 1장을 패에 넣는다.",
            "Sua mão inicial contém 2 cards adicionais. Uma vez por Duelo, durante sua Fase de Compra, em vez de realizar sua compra normal: você pode adicionar à sua mão 1 card de sua escolha do seu Deck.",
            "自己的起手手卡多2张。每场决斗1次，自己抽卡阶段代替进行通常抽卡才能发动。从自己卡组把自己选择的1张卡加入手卡。",
            "تحتوي يدك الافتتاحية على بطاقتين إضافيتين. مرة واحدة في كل مبارزة، خلال مرحلة السحب، بدلاً من إجراء سحبك العادي: يمكنك إضافة بطاقة واحدة من اختيارك من مجموعتك إلى يدك.",
        ),
    ),
}
TERMS = {}
for key, (names, texts) in BY_KEY.items():
    TERMS[NAME[key]] = names
    TERMS[TEXT[key]] = texts
# Copycat Mirror's pick window (android/web/src/relics/copycat-mirror-ui.js).
TERMS[
    "Choose 1 other relic you own. Copycat Mirror copies its effects during your next Duel."
] = (
    "Wähle 1 anderes Relikt, das du besitzt. Nachahmerspiegel kopiert während deines nächsten Duells seine Effekte.",
    "Elige otra reliquia que tengas. Espejo Imitador copia sus efectos durante tu siguiente Duelo.",
    "Choisissez 1 autre relique que vous possédez. Miroir Imitateur copie ses effets pendant votre prochain Duel.",
    "Scegli 1 altra reliquia che possiedi. Specchio Imitatore ne copia gli effetti durante il tuo prossimo Duello.",
    "自分が所持する他のレリック1つを選ぶ。模倣の鏡は次のデュエル中、その効果をコピーする。",
    "자신이 보유한 다른 유물 1개를 고른다. 모방의 거울은 다음 듀얼 중에 그 효과를 복사한다.",
    "Escolha 1 outra relíquia que você possui. Espelho Imitador copia os efeitos dela durante seu próximo Duelo.",
    "选择自己持有的1个其他遗物。模仿之镜在下一场决斗中复制那个遗物的效果。",
    "اختر أثرًا آخر واحدًا تمتلكه. تنسخ مرآة المقلِّد تأثيراته خلال مبارزتك التالية.",
)
TERMS["Copy this relic"] = (
    "Dieses Relikt kopieren",
    "Copiar esta reliquia",
    "Copier cette relique",
    "Copia questa reliquia",
    "このレリックをコピー",
    "이 유물을 복사",
    "Copiar esta relíquia",
    "复制这个遗物",
    "انسخ هذا الأثر",
)


def main():
    assert set(BY_KEY) == set(NAME), sorted(set(NAME) ^ set(BY_KEY))
    assert all(len(v) == len(LANGS) for v in TERMS.values())
    for i, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf-8-sig"))
        before = len(table)
        for en, values in TERMS.items():
            table.setdefault(en, values[i])
        if len(table) != before:
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
    path = ROOT / "data/i18n/catalog.json"
    rows = json.loads(path.read_text(encoding="utf-8-sig"))
    have = {(r["group"], r["en"]) for r in rows}
    for key in BY_KEY:
        for en, ctx in (
            (NAME[key], f"relic name ({key})"),
            (TEXT[key], f"relic effect ({key})"),
        ):
            en = re.sub(r"\s+", " ", en).strip()
            if ("relic", en) not in have:
                rows.append({"group": "relic", "en": en, "kind": "exact", "ctx": ctx})
    path.write_text(
        json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
        encoding="utf8",
        newline="\n",
    )


if __name__ == "__main__":
    main()
