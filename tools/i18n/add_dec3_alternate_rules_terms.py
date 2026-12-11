"""Alternate Rules (alternate_rules.py, 2026-12-03): the Alternate Rules button and its choice of Best of 3 or Legacy,
the match score toasts and modifier rows, the surrender text, the end screen note, the run card labels and the run
history label. All 8 languages; existing translations are never overwritten. Run once; running it again changes
nothing. Legacy itself reuses the existing "Legacy" translation."""
import json, runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / 'tools/safe_write.py'))['install']()
LANGS = ('de', 'es', 'fr', 'it', 'pt', 'ja', 'ko', 'zh')
TERMS = {
 'Alternate Rules': (
    'Alternative Regeln', 'Reglas alternativas', 'Règles alternatives', 'Regole alternative', 'Regras Alternativas',
    '特殊ルール', '대체 규칙', '替代规则'),
 'Best of 3': (
    'Best of 3', 'Al mejor de 3', 'Au meilleur des 3', 'Al meglio di 3', 'Melhor de 3', '3本勝負', '3판 2선승', '三局两胜'),
 'Best-of-3 matches, or carry your cards to the next run.': (
    'Best-of-3-Matches oder nimm deine Karten in den nächsten Durchlauf mit.',
    'Encuentros al mejor de 3, o lleva tus cartas a la siguiente partida.',
    'Matchs au meilleur des 3, ou gardez vos cartes pour la partie suivante.',
    'Incontri al meglio di 3, o porta le tue carte nella prossima partita.',
    'Partidas melhor de 3, ou leve suas cartas para a próxima jornada.',
    '3本勝負、またはカードを次のランへ持ち越し。', '3판 2선승 매치, 또는 카드를 다음 런으로 가져가기.',
    '三局两胜的对局，或把卡牌带到下一次冒险。'),
 'Achievements and unlocks count, like a Normal run.': (
    'Erfolge und Freischaltungen zählen wie in einem normalen Durchlauf.',
    'Cuentan los logros y desbloqueos, como en una partida Normal.',
    'Les succès et déblocages comptent, comme dans une partie Normale.',
    'Obiettivi e sblocchi contano, come in una partita Normale.',
    'Conquistas e desbloqueios contam, como numa jornada Normal.',
    '通常のランと同じく、実績とアンロックが有効。', '일반 런처럼 업적과 해금이 적용됩니다.', '与通常冒险一样，成就和解锁有效。'),
 'Every opponent is a best-of-3 match: win two duels to advance, lose two and the run ends. Every won duel pays its '
 'coins; the other rewards come when you win the match.': (
    'Jeder Gegner ist ein Best-of-3-Match: Gewinne zwei Duelle, um weiterzukommen; verlierst du zwei, endet der '
    'Durchlauf. Jedes gewonnene Duell zahlt seine Münzen aus; die übrigen Belohnungen gibt es, wenn du das Match gewinnst.',
    'Cada rival es un encuentro al mejor de 3: gana dos duelos para avanzar; si pierdes dos, la partida termina. Cada '
    'duelo ganado paga sus monedas; las demás recompensas llegan al ganar el encuentro.',
    'Chaque adversaire est un match au meilleur des 3 : gagnez deux duels pour avancer ; perdez-en deux et la partie se '
    'termine. Chaque duel gagné rapporte ses pièces ; les autres récompenses arrivent quand vous gagnez le match.',
    "Ogni avversario è un incontro al meglio di 3: vinci due duelli per avanzare; se ne perdi due, la partita finisce. "
    "Ogni duello vinto paga le sue monete; le altre ricompense arrivano quando vinci l'incontro.",
    'Cada oponente é uma partida melhor de 3: vença dois duelos para avançar; perca dois e a jornada acaba. Cada duelo '
    'vencido paga suas moedas; as outras recompensas vêm quando você vence a partida.',
    '各対戦相手とは3本勝負：2勝で先へ進み、2敗するとランは終了します。勝ったデュエルごとにコインを獲得し、その他の報酬は勝負に勝ったときに得られます。',
    '모든 상대와 3판 2선승 매치를 치릅니다. 듀얼 2번을 이기면 다음으로 진행하고, 2번 지면 런이 끝납니다. 이긴 듀얼마다 코인을 받고, 나머지 보상은 매치에서 이기면 받습니다.',
    '每个对手都是三局两胜：赢下两场决斗即可前进，输掉两场则冒险结束。每赢一场决斗都能获得该场的金币；其他奖励在赢下对局后获得。'),
 'A defeat ends the run, but the cards you owned are kept and join the start of your next Legacy run.': (
    'Eine Niederlage beendet den Durchlauf, aber deine Karten bleiben erhalten und kommen zu Beginn deines nächsten '
    'Vermächtnis-Durchlaufs dazu.',
    'Una derrota termina la partida, pero tus cartas se guardan y se suman al inicio de tu próxima partida Legado.',
    'Une défaite met fin à la partie, mais vos cartes sont conservées et rejoignent le début de votre prochaine partie '
    'Héritage.',
    "Una sconfitta termina la partita, ma le tue carte vengono conservate e si aggiungono all'inizio della tua prossima "
    "partita Eredità.",
    'Uma derrota encerra a jornada, mas as cartas que você tinha ficam guardadas e entram no início da sua próxima '
    'jornada Legado.',
    '敗北するとランは終わりますが、持っていたカードは保管され、次のレガシーのラン開始時に加わります。',
    '패배하면 런이 끝나지만, 가지고 있던 카드는 보관되어 다음 유산 런을 시작할 때 추가됩니다.',
    '失败会结束本次冒险，但你拥有的卡牌会被保留，并在下一次传承冒险开始时加入。'),
 'Cards kept now:': (
    'Aufbewahrte Karten:', 'Cartas guardadas ahora:', 'Cartes conservées :', 'Carte conservate ora:',
    'Cartas guardadas agora:', '保管中のカード：', '현재 보관된 카드:', '当前保留的卡牌：'),
 'Cards kept for your next Legacy run:': (
    'Aufbewahrte Karten für deinen nächsten Vermächtnis-Durchlauf:', 'Cartas guardadas para tu próxima partida Legado:',
    'Cartes conservées pour votre prochaine partie Héritage :', 'Carte conservate per la tua prossima partita Eredità:',
    'Cartas guardadas para a sua próxima jornada Legado:', '次のレガシーのランに持ち越すカード：',
    '다음 유산 런을 위해 보관된 카드:', '为下一次传承冒险保留的卡牌：'),
 'Best of 3: {0}-{1}. The next duel is against the same opponent, with your LP back to {2}.': (
    'Best of 3: {0}-{1}. Das nächste Duell ist gegen denselben Gegner, deine LP sind wieder bei {2}.',
    'Al mejor de 3: {0}-{1}. El siguiente duelo es contra el mismo rival, con tus LP de vuelta a {2}.',
    'Au meilleur des 3 : {0}-{1}. Le prochain duel est contre le même adversaire, avec vos LP revenus à {2}.',
    'Al meglio di 3: {0}-{1}. Il prossimo duello è contro lo stesso avversario, con i tuoi LP di nuovo a {2}.',
    'Melhor de 3: {0}-{1}. O próximo duelo é contra o mesmo oponente, com seus PV de volta a {2}.',
    '3本勝負：{0}-{1}。次のデュエルも同じ相手と戦います。LPは{2}に戻ります。',
    '3판 2선승: {0}-{1}. 다음 듀얼도 같은 상대와 싸우며, LP가 {2}(으)로 돌아갑니다.',
    '三局两胜：{0}-{1}。下一场决斗的对手相同，你的基本分恢复为{2}。'),
 'You won the best-of-3 match {0}-{1}!': (
    'Du hast das Best-of-3-Match {0}-{1} gewonnen!', '¡Ganaste el encuentro al mejor de 3 por {0}-{1}!',
    'Vous avez gagné le match au meilleur des 3, {0}-{1} !', "Hai vinto l'incontro al meglio di 3 per {0}-{1}!",
    'Você venceu a partida melhor de 3 por {0}-{1}!', '3本勝負に{0}-{1}で勝利！', '3판 2선승 매치에서 {0}-{1}(으)로 승리했습니다!',
    '你以{0}-{1}赢下了三局两胜的对局！'),
 'Best of 3: this counts as a lost duel. The match goes on against the same opponent.': (
    'Best of 3: Das zählt als verlorenes Duell. Das Match geht gegen denselben Gegner weiter.',
    'Al mejor de 3: cuenta como un duelo perdido. El encuentro sigue contra el mismo rival.',
    'Au meilleur des 3 : cela compte comme un duel perdu. Le match continue contre le même adversaire.',
    "Al meglio di 3: conta come un duello perso. L'incontro continua contro lo stesso avversario.",
    'Melhor de 3: isto conta como um duelo perdido. A partida continua contra o mesmo oponente.',
    '3本勝負：このデュエルは敗北として数えられます。同じ相手との勝負は続きます。',
    '3판 2선승: 이 듀얼은 패배로 계산됩니다. 같은 상대와의 매치는 계속됩니다.',
    '三局两胜：这算作输掉一场决斗。与同一对手的对局继续进行。'),
 'Best of 3 match': (
    'Best-of-3-Match', 'Encuentro al mejor de 3', 'Match au meilleur des 3', 'Incontro al meglio di 3',
    'Partida melhor de 3', '3本勝負', '3판 2선승 매치', '三局两胜对局'),
 'Score {0}-{1} against this opponent.': (
    'Stand {0}-{1} gegen diesen Gegner.', 'Marcador {0}-{1} contra este rival.', 'Score {0}-{1} contre cet adversaire.',
    'Punteggio {0}-{1} contro questo avversario.', 'Placar {0}-{1} contra este oponente.', 'この相手との戦績：{0}-{1}。',
    '이 상대와의 점수: {0}-{1}.', '与该对手的比分：{0}-{1}。'),
 'Finish this best-of-3 match first.': (
    'Beende zuerst dieses Best-of-3-Match.', 'Termina primero este encuentro al mejor de 3.',
    "Terminez d'abord ce match au meilleur des 3.", 'Termina prima questo incontro al meglio di 3.',
    'Termine esta partida melhor de 3 primeiro.', '先にこの3本勝負を終えてください。', '먼저 이 3판 2선승 매치를 끝내세요.',
    '请先完成这场三局两胜的对局。'),
 'LEGACY RUN': (
    'VERMÄCHTNIS-DURCHLAUF', 'PARTIDA LEGADO', 'PARTIE HÉRITAGE', 'PARTITA EREDITÀ', 'JORNADA LEGADO', 'レガシーのラン',
    '유산 런', '传承冒险'),
 'BEST OF 3 RUN': (
    'BEST-OF-3-DURCHLAUF', 'PARTIDA AL MEJOR DE 3', 'PARTIE AU MEILLEUR DES 3', 'PARTITA AL MEGLIO DI 3',
    'JORNADA MELHOR DE 3', '3本勝負のラン', '3판 2선승 런', '三局两胜冒险'),
 'BEST OF 3 RUN · {0} DUEL LOST': (
    'BEST-OF-3-DURCHLAUF · {0} DUELL VERLOREN', 'PARTIDA AL MEJOR DE 3 · {0} DUELO PERDIDO',
    'PARTIE AU MEILLEUR DES 3 · {0} DUEL PERDU', 'PARTITA AL MEGLIO DI 3 · {0} DUELLO PERSO',
    'JORNADA MELHOR DE 3 · {0} DUELO PERDIDO', '3本勝負のラン · {0}敗', '3판 2선승 런 · 듀얼 {0}패', '三局两胜冒险 · 输掉{0}场决斗'),
 'BEST OF 3 RUN · {0} DUELS LOST': (
    'BEST-OF-3-DURCHLAUF · {0} DUELLE VERLOREN', 'PARTIDA AL MEJOR DE 3 · {0} DUELOS PERDIDOS',
    'PARTIE AU MEILLEUR DES 3 · {0} DUELS PERDUS', 'PARTITA AL MEGLIO DI 3 · {0} DUELLI PERSI',
    'JORNADA MELHOR DE 3 · {0} DUELOS PERDIDOS', '3本勝負のラン · {0}敗', '3판 2선승 런 · 듀얼 {0}패', '三局两胜冒险 · 输掉{0}场决斗'),
 'Legacy · Challenge LVL {0}': (
    'Vermächtnis · Schwierigkeits-LVL {0}', 'Legado · Desafío NV {0}', 'Héritage · Défi NIV {0}', 'Eredità · Sfida LVL {0}',
    'Legado · Desafio NV {0}', 'レガシー · チャレンジLVL {0}', '유산 · 챌린지 LVL {0}', '传承 · 挑战等级 {0}'),
 'Best of 3 · Challenge LVL {0}': (
    'Best of 3 · Schwierigkeits-LVL {0}', 'Al mejor de 3 · Desafío NV {0}', 'Au meilleur des 3 · Défi NIV {0}',
    'Al meglio di 3 · Sfida LVL {0}', 'Melhor de 3 · Desafio NV {0}', '3本勝負 · チャレンジLVL {0}', '3판 2선승 · 챌린지 LVL {0}',
    '三局两胜 · 挑战等级 {0}'),
}
# Run history (mobile.js renderRunHistory): the mode goes before the level, like Easy does in its own pattern.
HISTORY = '{0} · LVL {1} · Loop {2} · {3}/9 victories'
HISTORY_MODES = {'Best of 3': '{0} · Best of 3 · LVL {1} · Loop {2} · {3}/9 victories',
                 'Legacy': '{0} · Legacy · LVL {1} · Loop {2} · {3}/9 victories'}
CONTEXT = 'mobile.js, run-card.js and alternate_rules.py Alternate Rules: Best of 3 and Legacy (2026-12-03)'


def main():
    catalog_path = ROOT / 'data/i18n/catalog.json'
    catalog = json.loads(catalog_path.read_text(encoding='utf8'))
    rows = catalog if isinstance(catalog, list) else catalog.get('strings', catalog.get('entries'))
    known = {r['en'] for r in rows}
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f'data/i18n/ui/{lang}.json'
        table = json.loads(path.read_text(encoding='utf-8-sig'))
        terms = {key: values[index] for key, values in TERMS.items()}
        base = table.get(HISTORY)
        for mode, key in HISTORY_MODES.items():
            name = table.get(mode) or terms.get(mode)
            if base and name and base.startswith('{0} · '):
                terms[key] = '{0} · ' + name + ' · ' + base[len('{0} · '):]
        count = 0
        for key, value in terms.items():
            if key not in table:
                table[key] = value
                count += 1
        if count:
            path.write_text(json.dumps(table, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
        added[lang] = count
    keys = list(TERMS) + list(HISTORY_MODES.values())
    fresh = [key for key in keys if key not in known]
    for key in fresh:
        rows.append({'group': 'ui', 'en': key, 'kind': 'pattern' if '{0}' in key else 'exact', 'ctx': CONTEXT})
    if fresh:
        catalog_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=1) + '\n', encoding='utf8', newline='\n')
    print('added', added, 'catalog rows', len(fresh))


if __name__ == '__main__':
    main()
