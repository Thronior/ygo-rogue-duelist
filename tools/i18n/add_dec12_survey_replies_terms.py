"""Translations for the 50K survey results page: my replies to the 6 most asked-for things, the community thank-you at
the top, and the wish count line (survey-50k-results.js, user 2026-12-12).

The replies are the user's own words (lowercase "i" and small typos fixed); the thank-you was asked for as "a message
thanking all the feedback support from the community and shaped this game into what it is today". Each language uses
the game's own terms (shadow relic, fused relic, archetype, run, deck). Never overwrites an existing translation.

Run: python -B tools/i18n/add_dec12_survey_replies_terms.py, then tools/i18n/build_bundles.py.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from safe_write import (
    write_text,
)  # a plain write fails while a scanner maps the file (Errno 22)

LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar")

THANKS = "Thank you to the whole community for all the feedback and support. You shaped this game into what it is today."
DISCORD_LINE = "Join the Discord"
WISHES_LINE = "The 6 things players asked for most, out of {0} wishes"
# Theme (tools/survey_report.py WISH_THEMES label) -> my reply, in English.
REPLIES = {
    "GX, 5D's and later eras": "Once v1.0 of this game is finished, I'm planning to make a GX sequel, followed by another sequel covering 5D's and beyond.",
    "Archetype and card support": "I'm not planning to add any more cards to this game. Instead, I've given many archetypes extra support through relics. Archetypes that had no support in the DM era and only got it later will be playable in the sequel once this game is done, so look forward to that!",
    "More cards and packs": "Same as above: I'm not adding any more cards to this game, but you can look forward to the cards from later eras in the sequel.",
    "Balance, difficulty and luck": "I got a lot of feedback saying the game is either too hard or too easy. It definitely has a learning curve: players who come from roguelike deckbuilders tend to pick it up faster than competitive Yu-Gi-Oh! players, since this game plays very differently from regular Yu-Gi-Oh! Once you get used to its systems and learn how to prepare your deck for a run, it gets a lot easier, especially on the lower difficulties. I believe the balance is in a good spot right now, but if you disagree, please tell me on the Discord. I really appreciate all the feedback I get, and I try to reply to everyone there and talk through their feedback and suggestions to see whether they fit the game.",
    "More relics and relic ideas": "This game is nearing its final stages, and with almost 400 relics already in it, I'm not planning to add many more so the pool doesn't get diluted. That said, if I get an exceptionally good idea, especially for a new fused relic or shadow relic, I'm happy to add it, so please send yours on the Discord. The new mod support also makes adding relics very easy: if you want more, make your own or try someone else's mod. For now, the Discord is also the only place to find mods.",
    "More playable characters": "I'm absolutely not planning to add any more playable characters to this game. 36 is already a lot, and I'm still fine-tuning the balance of each one. That said, the Mod Maker and mod loader make it extremely easy to add your own character ideas to the game, so give them a try!",
}

R = list(REPLIES.values())
TERMS = {
    THANKS: (
        "Danke an die ganze Community für all das Feedback und die Unterstützung. Ihr habt dieses Spiel zu dem gemacht, was es heute ist.",
        "Gracias a toda la comunidad por todos los comentarios y el apoyo. Gracias a ella, este juego es lo que es hoy.",
        "Merci à toute la communauté pour tous vos retours et votre soutien. C'est grâce à vous que ce jeu est devenu ce qu'il est aujourd'hui.",
        "Grazie a tutta la community per tutti i feedback e il supporto. Questo gioco è diventato quello che è oggi grazie a voi.",
        "Obrigado a toda a comunidade por todo o feedback e apoio. Foi graças a vocês que este jogo se tornou o que é hoje.",
        "フィードバックと応援をくださったコミュニティの皆さん、本当にありがとうございます。このゲームが今の形になったのは皆さんのおかげです。",
        "피드백과 응원을 보내 주신 커뮤니티 여러분 모두 감사합니다. 이 게임이 지금의 모습이 된 건 여러분 덕분입니다.",
        "感谢整个社区的所有反馈和支持。是你们让这款游戏成为了今天的样子。",
        "感謝整個社群的所有回饋與支持。是你們讓這款遊戲成為今天的樣子。",
        "شكرًا لكل المجتمع على كل الملاحظات والدعم. أنتم من جعل هذه اللعبة على ما هي عليه اليوم.",
    ),
    WISHES_LINE: (
        "Die 6 Dinge, die sich Spieler am häufigsten gewünscht haben, von {0} Wünschen",
        "Las 6 cosas que más pidieron los jugadores, de {0} deseos",
        "Les 6 choses les plus demandées par les joueurs, sur {0} souhaits",
        "Le 6 cose più richieste dai giocatori, su {0} desideri",
        "As 6 coisas que os jogadores mais pediram, de {0} pedidos",
        "プレイヤーが最も多く求めた6つ（{0}件の要望より）",
        "플레이어가 가장 많이 요청한 6가지 ({0}개의 요청 중)",
        "玩家最想要的 6 件事（共 {0} 条愿望）",
        "玩家最想要的 6 件事（共 {0} 則願望）",
        "أكثر 6 أشياء طلبها اللاعبون، من أصل {0} أمنية",
    ),
    R[0]: (
        "Sobald v1.0 dieses Spiels fertig ist, plane ich einen GX-Nachfolger und danach einen weiteren Nachfolger, der 5D's und alles Weitere abdeckt.",
        "Cuando la v1.0 de este juego esté terminada, planeo hacer una secuela de GX y, después, otra secuela que cubra 5D's y lo que vino después.",
        "Une fois la v1.0 de ce jeu terminée, je prévois une suite GX, puis une autre suite qui couvrira 5D's et les séries suivantes.",
        "Una volta finita la v1.0 di questo gioco, ho in programma un seguito su GX e poi un altro seguito che coprirà 5D's e le serie successive.",
        "Quando a v1.0 deste jogo estiver pronta, pretendo fazer uma sequência de GX e, depois, outra sequência cobrindo 5D's e as séries seguintes.",
        "このゲームのv1.0が完成したら、GXの続編を作る予定です。その後は5D's以降を扱うさらに次の続編も作るつもりです。",
        "이 게임의 v1.0이 완성되면 GX 후속작을 만들 계획이고, 그다음에는 5D's 이후를 다루는 또 다른 후속작을 만들 생각입니다.",
        "这款游戏的 v1.0 完成后，我计划制作一部 GX 续作，之后再做一部涵盖 5D's 及以后时代的续作。",
        "這款遊戲的 v1.0 完成後，我計畫製作一部 GX 續作，之後再做一部涵蓋 5D's 及之後時代的續作。",
        "بعد الانتهاء من الإصدار v1.0 لهذه اللعبة، أخطط لصنع جزء ثانٍ عن GX، يليه جزء آخر يغطي 5D's وما بعده.",
    ),
    R[1]: (
        "Ich plane nicht, diesem Spiel weitere Karten hinzuzufügen. Stattdessen habe ich vielen Archetypen über Relikte zusätzliche Unterstützung gegeben. Archetypen, die in der DM-Ära keine Unterstützung hatten und sie erst später bekamen, werden im Nachfolger spielbar sein, sobald dieses Spiel fertig ist – freu dich darauf!",
        "No planeo añadir más cartas a este juego. En su lugar, he dado apoyo extra a muchos arquetipos mediante reliquias. Los arquetipos que no tenían apoyo en la era DM y lo recibieron más tarde se podrán jugar en la secuela cuando este juego esté terminado, ¡así que espéralo con ganas!",
        "Je ne prévois pas d'ajouter d'autres cartes à ce jeu. À la place, j'ai donné à beaucoup d'archétypes un soutien supplémentaire grâce aux reliques. Les archétypes qui n'avaient aucun soutien à l'époque DM et n'en ont reçu que plus tard seront jouables dans la suite, une fois ce jeu terminé, alors reste à l'affût !",
        "Non ho in programma di aggiungere altre carte a questo gioco. Ho invece dato a molti archetipi un supporto extra tramite le reliquie. Gli archetipi che non avevano supporto nell'era DM e lo hanno ricevuto solo dopo saranno giocabili nel seguito, una volta finito questo gioco, quindi non perderlo!",
        "Não pretendo adicionar mais cartas a este jogo. Em vez disso, dei suporte extra a muitos arquétipos por meio de relíquias. Os arquétipos que não tinham suporte na era DM e só o receberam depois poderão ser jogados na sequência, quando este jogo estiver pronto, então fique de olho!",
        "このゲームにこれ以上カードを追加する予定はありません。その代わり、多くのカテゴリにレリックで追加のサポートを用意しました。DMの時代にはサポートがなく、後から強化されたカテゴリは、このゲームが完成した後の続編で遊べるようになるので、楽しみにしていてください！",
        "이 게임에 카드를 더 추가할 계획은 없습니다. 대신 많은 아키타입에 유물로 추가 지원을 주었습니다. DM 시절에는 지원이 없다가 나중에 지원을 받은 아키타입은 이 게임이 완성된 뒤 후속작에서 플레이할 수 있으니 기대해 주세요!",
        "我不打算再为这款游戏添加卡片了。作为替代，我通过遗物为很多字段提供了额外支援。那些在 DM 时代没有支援、后来才得到支援的字段，会在这款游戏完成后的续作中登场，敬请期待！",
        "我不打算再為這款遊戲加入卡片了。作為替代，我透過遺物為許多字段提供了額外支援。那些在 DM 時代沒有支援、後來才得到支援的字段，會在這款遊戲完成後的續作中登場，敬請期待！",
        "لا أخطط لإضافة المزيد من البطاقات إلى هذه اللعبة. بدلًا من ذلك، منحت كثيرًا من الأنماط دعمًا إضافيًا عبر الآثار. أما الأنماط التي لم يكن لها دعم في عصر DM وحصلت عليه لاحقًا، فستكون قابلة للعب في الجزء الثاني بعد اكتمال هذه اللعبة، فترقّبوها!",
    ),
    R[2]: (
        "Wie oben: Ich füge diesem Spiel keine weiteren Karten hinzu, aber auf die Karten späterer Ären kannst du dich im Nachfolger freuen.",
        "Igual que arriba: no voy a añadir más cartas a este juego, pero las cartas de eras posteriores llegarán en la secuela.",
        "Même réponse que ci-dessus : je n'ajoute plus de cartes à ce jeu, mais les cartes des époques suivantes t'attendent dans la suite.",
        "Come sopra: non aggiungerò altre carte a questo gioco, ma le carte delle ere successive ti aspettano nel seguito.",
        "Mesma resposta de cima: não vou adicionar mais cartas a este jogo, mas as cartas das eras seguintes estarão na sequência.",
        "上と同じです。このゲームにカードはもう追加しませんが、後の時代のカードは続編で登場するので楽しみにしていてください。",
        "위와 같습니다. 이 게임에 카드를 더 추가하지는 않지만, 이후 시대의 카드는 후속작에서 만나볼 수 있으니 기대해 주세요.",
        "同上：我不会再为这款游戏添加卡片，但之后时代的卡片会在续作中登场，敬请期待。",
        "同上：我不會再為這款遊戲加入卡片，但之後時代的卡片會在續作中登場，敬請期待。",
        "نفس الإجابة السابقة: لن أضيف المزيد من البطاقات إلى هذه اللعبة، لكن بطاقات العصور اللاحقة ستأتي في الجزء الثاني، فترقّبوها.",
    ),
    R[3]: (
        "Ich habe viel Feedback bekommen, dass das Spiel entweder zu schwer oder zu leicht ist. Es hat definitiv eine Lernkurve: Spieler, die von Roguelike-Deckbuildern kommen, finden sich meist schneller zurecht als Spieler aus dem kompetitiven Yu-Gi-Oh!, denn dieses Spiel spielt sich ganz anders als normales Yu-Gi-Oh! Sobald du dich an die Systeme gewöhnt hast und weißt, wie du dein Deck auf einen Durchlauf vorbereitest, wird es viel leichter, besonders auf den niedrigeren Schwierigkeitsgraden. Ich finde, die Balance ist gerade an einem guten Punkt, aber wenn du das anders siehst, sag es mir bitte auf dem Discord. Ich schätze all das Feedback sehr und versuche, dort allen zu antworten und ihr Feedback und ihre Vorschläge zu besprechen, um zu sehen, ob sie ins Spiel passen.",
        "He recibido muchos comentarios de que el juego es demasiado difícil o demasiado fácil. Sin duda tiene una curva de aprendizaje: quienes vienen de los roguelike de construcción de decks suelen aprenderlo más rápido que los jugadores de Yu-Gi-Oh! competitivo, porque este juego se juega de forma muy distinta al Yu-Gi-Oh! normal. Cuando te acostumbres a sus sistemas y aprendas a preparar tu deck para una partida, será mucho más fácil, sobre todo en las dificultades más bajas. Creo que ahora mismo el equilibrio está en un buen punto, pero si no estás de acuerdo, dímelo en el Discord. Agradezco mucho todos los comentarios que recibo e intento responder a todo el mundo allí y hablar de sus comentarios y sugerencias para ver si encajan en el juego.",
        "J'ai reçu beaucoup de retours disant que le jeu est soit trop dur, soit trop facile. Il a clairement une courbe d'apprentissage : les joueurs qui viennent des roguelikes de deckbuilding s'y font en général plus vite que ceux du Yu-Gi-Oh! compétitif, car ce jeu se joue très différemment du Yu-Gi-Oh! classique. Une fois habitué à ses systèmes, quand tu sauras préparer ton deck pour une partie, ça devient beaucoup plus facile, surtout dans les difficultés les plus basses. Je pense que l'équilibrage est à un bon niveau en ce moment, mais si tu n'es pas d'accord, dis-le-moi sur le Discord. J'apprécie vraiment tous les retours que je reçois, et j'essaie de répondre à tout le monde là-bas et de discuter de leurs retours et suggestions pour voir s'ils ont leur place dans le jeu.",
        "Ho ricevuto molti feedback secondo cui il gioco è troppo difficile o troppo facile. Ha sicuramente una curva di apprendimento: chi viene dai roguelike deckbuilder di solito lo impara più in fretta di chi viene dallo Yu-Gi-Oh! competitivo, perché questo gioco si gioca in modo molto diverso dallo Yu-Gi-Oh! normale. Una volta abituato ai suoi sistemi e imparato a preparare il tuo Deck per una partita, diventa molto più facile, soprattutto alle difficoltà più basse. Credo che il bilanciamento sia a un buon punto, ma se non sei d'accordo dimmelo sul Discord. Apprezzo davvero tutti i feedback che ricevo e cerco di rispondere a tutti lì e di parlare dei loro feedback e suggerimenti per capire se si adattano al gioco.",
        "Recebi muito feedback dizendo que o jogo é difícil demais ou fácil demais. Ele com certeza tem uma curva de aprendizado: quem vem de roguelikes de construção de deck costuma aprender mais rápido do que quem vem do Yu-Gi-Oh! competitivo, porque este jogo funciona de um jeito muito diferente do Yu-Gi-Oh! normal. Quando você se acostumar com os sistemas e aprender a preparar seu deck para uma jornada, vai ficar muito mais fácil, principalmente nas dificuldades mais baixas. Acredito que o equilíbrio está num bom ponto agora, mas, se você discordar, me diga no Discord. Agradeço muito todo o feedback que recebo e tento responder a todos lá e conversar sobre o feedback e as sugestões para ver se elas combinam com o jogo.",
        "ゲームが難しすぎる、あるいは簡単すぎるというフィードバックをたくさんいただきました。このゲームには確かに慣れが必要です。普通の遊戯王とは遊び方がかなり違うため、ローグライクのデッキ構築ゲーム出身のプレイヤーの方が、競技遊戯王出身のプレイヤーよりも早く馴染む傾向があります。システムに慣れてランに向けたデッキの準備の仕方がわかれば、特に低い難易度ではずっと簡単になります。今のバランスはちょうど良いところにあると思っていますが、そう思わない方はぜひDiscordで教えてください。いただくフィードバックにはとても感謝していて、Discordでは全員に返信し、フィードバックや提案がゲームに合うかどうかを話し合うようにしています。",
        "게임이 너무 어렵다거나 너무 쉽다는 피드백을 많이 받았습니다. 이 게임은 분명 익숙해지는 데 시간이 걸립니다. 일반 유희왕과 플레이 방식이 많이 달라서, 로그라이크 덱빌딩 게임을 해 본 플레이어가 경쟁 유희왕 플레이어보다 더 빨리 적응하는 편입니다. 시스템에 익숙해지고 런에 맞춰 덱을 준비하는 법을 익히면 특히 낮은 난이도에서는 훨씬 쉬워집니다. 지금 밸런스는 좋은 지점에 있다고 생각하지만, 동의하지 않는다면 Discord에서 알려 주세요. 받는 피드백 하나하나에 정말 감사하고, Discord에서 모든 분께 답장하며 피드백과 제안이 게임에 맞는지 함께 이야기하려고 합니다.",
        "我收到了很多反馈，说游戏要么太难，要么太简单。这款游戏确实有学习曲线：由于它和普通游戏王的玩法很不一样，有肉鸽卡组构筑游戏经验的玩家通常比竞技游戏王玩家上手更快。一旦熟悉了这些系统，并学会如何为一次冒险准备卡组，游戏就会简单很多，尤其是在较低难度下。我认为目前的平衡处在一个不错的位置，但如果你不同意，请在 Discord 上告诉我。我非常感谢收到的每一条反馈，我会尽量在那里回复每个人，并和大家讨论他们的反馈和建议，看看是否适合这款游戏。",
        "我收到很多回饋，說遊戲不是太難就是太簡單。這款遊戲確實有學習曲線：由於它和一般遊戲王的玩法很不一樣，有 Roguelike 牌組構築遊戲經驗的玩家，通常比競技遊戲王玩家上手更快。只要熟悉這些系統，並學會如何為一次冒險準備牌組，遊戲就會簡單許多，尤其是在較低難度。我認為目前的平衡處在不錯的位置，但如果你不同意，請在 Discord 上告訴我。我非常感謝收到的每一則回饋，我會盡量在那裡回覆每個人，並和大家討論他們的回饋和建議，看看是否適合這款遊戲。",
        "وصلتني ملاحظات كثيرة بأن اللعبة إما صعبة جدًا أو سهلة جدًا. للعبة بالتأكيد منحنى تعلّم: فاللاعبون القادمون من ألعاب بناء المجموعات من نوع roguelike يتعلّمونها عادةً أسرع من لاعبي Yu-Gi-Oh! التنافسية، لأن هذه اللعبة تُلعب بطريقة مختلفة جدًا عن Yu-Gi-Oh! العادية. بمجرد أن تعتاد على أنظمتها وتتعلّم كيف تجهّز مجموعتك للجولة، ستصبح أسهل بكثير، خاصةً في مستويات الصعوبة الأدنى. أعتقد أن التوازن في وضع جيد حاليًا، لكن إن كنت لا توافق فأخبرني على Discord. أقدّر حقًا كل الملاحظات التي تصلني، وأحاول الرد على الجميع هناك ومناقشة ملاحظاتهم واقتراحاتهم لمعرفة ما إذا كانت تناسب اللعبة.",
    ),
    R[4]: (
        "Dieses Spiel ist in der Endphase, und mit fast 400 Relikten plane ich nicht, noch viele hinzuzufügen, damit der Pool nicht verwässert. Wenn ich aber eine außergewöhnlich gute Idee bekomme, besonders für ein neues fusioniertes Relikt oder Schattenrelikt, füge ich sie gern hinzu – schick deine also auf Discord. Die neue Mod-Unterstützung macht das Hinzufügen von Relikten außerdem sehr einfach: Wenn du mehr willst, erstelle eigene oder probiere den Mod von jemand anderem aus. Der einzige Ort, um Mods zu finden, ist vorerst auch der Discord.",
        "Este juego está en su recta final y, con casi 400 reliquias ya incluidas, no planeo añadir muchas más para no diluir el conjunto. Dicho esto, si recibo una idea excepcionalmente buena, sobre todo para una nueva reliquia fusionada o reliquia de las sombras, la añadiré con gusto, así que envía las tuyas por Discord. Además, el nuevo soporte de mods hace que añadir reliquias sea muy fácil: si quieres más, crea las tuyas o prueba el mod de otra persona. Por ahora, el único sitio para encontrar mods también es el Discord.",
        "Ce jeu arrive à ses dernières étapes et, avec déjà près de 400 reliques, je ne prévois pas d'en ajouter beaucoup plus pour ne pas trop diluer le pool. Cela dit, si on me propose une idée exceptionnelle, surtout pour une nouvelle relique fusionnée ou relique de l'ombre, je l'ajouterai volontiers, alors envoie les tiennes sur le Discord. Le nouveau support des mods rend aussi l'ajout de reliques très simple : si tu en veux plus, crée les tiennes ou essaie le mod de quelqu'un d'autre. Pour l'instant, le Discord est aussi le seul endroit pour trouver des mods.",
        "Questo gioco è nelle fasi finali e, con già quasi 400 reliquie, non ho in programma di aggiungerne molte altre per non diluire troppo il pool. Detto questo, se ricevo un'idea eccezionale, soprattutto per una nuova reliquia fusa o reliquia dell'ombra, la aggiungo volentieri, quindi manda le tue sul Discord. Il nuovo supporto ai mod rende inoltre facilissimo aggiungere reliquie: se ne vuoi di più, creale tu o prova il mod di qualcun altro. Per ora, il Discord è anche l'unico posto dove trovare mod.",
        "Este jogo está na reta final e, com quase 400 relíquias, não pretendo adicionar muitas mais para não diluir demais o conjunto. Dito isso, se eu receber uma ideia excepcionalmente boa, principalmente para uma nova relíquia fundida ou relíquia das sombras, vou adorar adicioná-la, então mande as suas no Discord. O novo suporte a mods também deixa muito fácil adicionar relíquias: se quiser mais, crie as suas ou experimente o mod de outra pessoa. Por enquanto, o Discord também é o único lugar para encontrar mods.",
        "このゲームは最終段階に入っていて、すでに400近くのレリックがあるため、プールを薄めすぎないよう、これ以上たくさん追加する予定はありません。とはいえ、特に良いアイデア、とりわけ新しい融合レリックや影のレリックのアイデアがあれば喜んで追加するので、ぜひDiscordで送ってください。また、新しいModサポートでレリックの追加がとても簡単になりました。もっとレリックが欲しい方は自分で作るか、他の人のModを試してみてください。今のところ、Modを探せる場所もDiscordだけです。",
        "이 게임은 마무리 단계에 있고 이미 400개 가까운 유물이 있어서, 풀이 너무 희석되지 않도록 유물을 많이 더 추가할 계획은 없습니다. 그래도 정말 뛰어난 아이디어, 특히 새로운 합성 유물이나 그림자 유물 아이디어가 있다면 기꺼이 추가할 테니 Discord로 보내 주세요. 또 새로운 모드 지원으로 유물 추가가 아주 쉬워졌습니다. 유물이 더 필요하다면 직접 만들거나 다른 사람의 모드를 사용해 보세요. 지금은 모드를 찾을 수 있는 곳도 Discord뿐입니다.",
        "这款游戏已接近收尾阶段，而且已有将近 400 个遗物，为了不让遗物池过于稀释，我不打算再添加很多了。话虽如此，如果有特别好的点子，尤其是新的融合遗物或暗影遗物，我很乐意加入，所以请在 Discord 上发给我。另外，新的模组支持让添加遗物变得非常简单：如果你想要更多遗物，可以自己制作，或者试试别人的模组。目前，寻找模组的唯一地方也是 Discord。",
        "這款遊戲已接近收尾階段，而且已有將近 400 個遺物，為了不讓遺物池過度稀釋，我不打算再加入很多了。話雖如此，如果有特別好的點子，尤其是新的融合遺物或暗影遺物，我很樂意加入，所以請在 Discord 上傳給我。另外，新的模組支援讓加入遺物變得非常簡單：如果你想要更多遺物，可以自己製作，或試試別人的模組。目前，尋找模組的唯一地方也是 Discord。",
        "هذه اللعبة في مراحلها الأخيرة، ومع وجود ما يقارب 400 أثر فيها بالفعل، لا أخطط لإضافة الكثير حتى لا تضعف مجموعة الآثار. ومع ذلك، إن وصلتني فكرة جيدة بشكل استثنائي، خاصةً لأثر مدمج جديد أو أثر ظل، فسأضيفها بكل سرور، لذا أرسل أفكارك على Discord. كما أن دعم التعديلات الجديد يجعل إضافة الآثار سهلة جدًا: إن أردت المزيد فاصنع آثارك بنفسك أو جرّب تعديل شخص آخر. حاليًا، Discord هو أيضًا المكان الوحيد للعثور على التعديلات.",
    ),
    R[5]: (
        "Ich werde diesem Spiel auf keinen Fall weitere spielbare Charaktere hinzufügen. 36 sind schon eine Menge, und ich stimme die Balance jedes einzelnen noch fein ab. Mit dem Mod Maker und dem Mod-Loader ist es aber extrem einfach, eigene Charakterideen ins Spiel zu bringen – probier es aus!",
        "No voy a añadir más personajes jugables a este juego. 36 ya son muchos, y todavía estoy ajustando el equilibrio de cada uno. Dicho esto, el Mod Maker y el cargador de mods hacen que sea facilísimo añadir tus propias ideas de personajes al juego. ¡Pruébalos!",
        "Je n'ajouterai plus aucun personnage jouable à ce jeu. 36, c'est déjà beaucoup, et je suis encore en train d'affiner l'équilibrage de chacun. Cela dit, le Mod Maker et le chargeur de mods permettent très facilement d'ajouter tes propres idées de personnages au jeu, alors essaie-les !",
        "Non aggiungerò altri personaggi giocabili a questo gioco. 36 sono già tanti, e sto ancora rifinendo il bilanciamento di ciascuno. Detto questo, il Mod Maker e il loader dei mod rendono facilissimo aggiungere al gioco le tue idee per nuovi personaggi, quindi provali!",
        "Não vou adicionar mais personagens jogáveis a este jogo. 36 já é bastante, e ainda estou ajustando o balanceamento de cada um. Dito isso, o Mod Maker e o carregador de mods deixam extremamente fácil adicionar suas próprias ideias de personagens ao jogo, então experimente!",
        "このゲームにプレイアブルキャラクターをこれ以上追加することはありません。36人でもすでに多く、今も一人ひとりのバランスを調整しているところです。とはいえ、Mod MakerとModローダーを使えば自分のキャラクターのアイデアをとても簡単にゲームに追加できるので、ぜひ試してみてください！",
        "이 게임에 플레이 가능한 캐릭터를 더 추가하지는 않을 겁니다. 36명도 이미 많고, 아직 캐릭터마다 밸런스를 세밀하게 조정하고 있습니다. 그래도 Mod Maker와 모드 로더를 사용하면 자신만의 캐릭터 아이디어를 아주 쉽게 게임에 추가할 수 있으니 꼭 해 보세요!",
        "我绝对不会再为这款游戏添加可玩角色了。36 个已经很多了，而且我仍在微调每个角色的平衡。话虽如此，有了 Mod Maker 和模组加载器，把你自己的角色创意加入游戏非常容易，快去试试吧！",
        "我絕對不會再為這款遊戲加入可玩角色了。36 個已經很多了，而且我仍在微調每個角色的平衡。話雖如此，有了 Mod Maker 和模組載入器，把你自己的角色點子加入遊戲非常容易，快去試試吧！",
        "لن أضيف بالتأكيد أي شخصيات قابلة للعب أخرى إلى هذه اللعبة. 36 شخصية عدد كبير أصلًا، وما زلت أضبط توازن كل واحدة منها. ومع ذلك، يجعل Mod Maker ومُحمّل التعديلات إضافة أفكار شخصياتك الخاصة إلى اللعبة سهلًا للغاية، فجرّبهما!",
    ),
}
# Older wordings of the replies, taken out of the tables (user, 2026-12-12: "I forgot to say 'a GX sequel'", then
# "make my replies sound more coherent").
RETIRED = (
    "I'm planning to work on a sequel for this game once I'm finished with v1.0, and then a sequel for that afterwards that covers 5D's and so on.",
    "I'm planning to work on a GX sequel for this game once I'm finished with v1.0, and then a sequel for that afterwards that covers 5D's and so on.",
    "I'm not planning to add any more cards to the game. I've given a lot of archetypes extra support through relics, and for those archetypes that just didn't have any support in DM but got it later on, you can look forward to playing them in the sequel once I'm done with this game!",
    "Same as the previous answer.",
    "I got a lot of feedback about the game being too hard or too easy. The game definitely has a learning curve to it, and players that come from a roguelike deck builder background tend to have an easier time with it than players that come from competitive Yu-Gi-Oh! This game is very different from normal Yu-Gi-Oh!, and I promise that once you get used to the systems in place and know how to better prepare your decks for runs, it will become a lot easier, especially on the lower difficulties. I personally believe I've currently hit a good sweet spot in balancing, but if you disagree, feel free to voice that in the Discord. I really appreciate all the feedback I get, and I try to reply to everyone on there and have conversations about their feedback and suggestions to see if they fit in the game.",
    "I am nearing the end stages for this game, so I'm not planning to add many more relics to it in order to not dilute the pool too much: there are already almost 400 relics in the game. That being said, if I get an exceptionally good idea I'm happy to add it, especially if it's for new fused relics or shadow relics. Please send them on Discord for me to look at. Also, the new mod support makes adding relics very easy, so if you want more relics, feel free to add them yourself or try someone else's mod out. For now the only hub for finding mods is also the Discord.",
    "For playable characters, I'm absolutely not planning to add any more to this game. 36 is already a lot, and I'm still not done fine-tuning the balancing on each one of them. That being said, the Mod Maker and loader make it extremely easy for people to add their own character ideas to the game, please try it!",
)
CTX = "Dec 12 (survey reveal): 50K survey results page, my replies to the most asked-for things and the community thank-you"


def main():
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        fresh = {
            key: values[index] for key, values in TERMS.items() if key not in table
        }
        gone = [key for key in RETIRED if key in table]
        for key in gone:
            del table[key]
        if fresh or gone:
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
    gone = [r for r in rows if r["en"] in RETIRED]
    rows = [r for r in rows if r["en"] not in RETIRED]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": CTX,
            }
        )
    if fresh or gone:
        write_text(
            catalog_path,
            json.dumps(rows, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    assert all(len(v) == len(LANGS) for v in TERMS.values())
    main()
