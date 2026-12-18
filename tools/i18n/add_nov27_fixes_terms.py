"""Nov 27 Discord/flag fixes in all 8 languages: the fixed-count material picker count, the outdated WebView2 notice
(online-status.js) and the booster window's ★ count. Never overwrites a translation."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]


def t(*values):
    return dict(zip(L, values))


TERMS = {
    "{0} of {1} chosen. Choose 1 more.": t(
        "{0} von {1} gewählt. Wähle noch 1.",
        "{0} de {1} elegidas. Elige 1 más.",
        "{0} sur {1} choisies. Choisis-en encore 1.",
        "{0} di {1} scelte. Scegline ancora 1.",
        "{1}枚中{0}枚選択済み。あと1枚選んでください。",
        "{1}장 중 {0}장 선택. 1장 더 고르세요.",
        "{0} de {1} escolhidas. Escolha mais 1.",
        "已选{0}/{1}。再选择1张。",
    ),
    "{0} of {1} chosen. Choose {2} more.": t(
        "{0} von {1} gewählt. Wähle noch {2}.",
        "{0} de {1} elegidas. Elige {2} más.",
        "{0} sur {1} choisies. Choisis-en encore {2}.",
        "{0} di {1} scelte. Scegline ancora {2}.",
        "{1}枚中{0}枚選択済み。あと{2}枚選んでください。",
        "{1}장 중 {0}장 선택. {2}장 더 고르세요.",
        "{0} de {1} escolhidas. Escolha mais {2}.",
        "已选{0}/{1}。再选择{2}张。",
    ),
    "Your Microsoft Edge WebView2 Runtime is out of date, which stops the game from reaching its online servers. Update it from Microsoft's WebView2 Runtime download page, then restart the game. Your progress on this device is safe.": t(
        "Deine Microsoft Edge WebView2 Runtime ist veraltet und verhindert, dass das Spiel seine Onlineserver erreicht. Aktualisiere sie über Microsofts Downloadseite für die WebView2 Runtime und starte das Spiel dann neu. Dein Fortschritt auf diesem Gerät ist sicher.",
        "Tu Microsoft Edge WebView2 Runtime está desactualizado y eso impide que el juego llegue a sus servidores en línea. Actualízalo desde la página de descarga de WebView2 Runtime de Microsoft y luego reinicia el juego. Tu progreso en este dispositivo está a salvo.",
        "Ton Microsoft Edge WebView2 Runtime n'est pas à jour, ce qui empêche le jeu de joindre ses serveurs en ligne. Mets-le à jour depuis la page de téléchargement de WebView2 Runtime de Microsoft, puis redémarre le jeu. Ta progression sur cet appareil ne risque rien.",
        "Il tuo Microsoft Edge WebView2 Runtime non è aggiornato e impedisce al gioco di raggiungere i server online. Aggiornalo dalla pagina di download di WebView2 Runtime di Microsoft, poi riavvia il gioco. I tuoi progressi su questo dispositivo sono al sicuro.",
        "Microsoft Edge WebView2 ランタイムが古いため、ゲームがオンラインサーバーに接続できません。Microsoft の WebView2 ランタイムのダウンロードページから更新し、ゲームを再起動してください。この端末の進行状況は安全です。",
        "Microsoft Edge WebView2 런타임이 오래되어 게임이 온라인 서버에 연결할 수 없습니다. Microsoft의 WebView2 런타임 다운로드 페이지에서 업데이트한 뒤 게임을 다시 시작하세요. 이 기기의 진행 상황은 안전합니다.",
        "Seu Microsoft Edge WebView2 Runtime está desatualizado, e isso impede o jogo de alcançar os servidores online. Atualize-o pela página de download do WebView2 Runtime da Microsoft e reinicie o jogo. Seu progresso neste dispositivo está seguro.",
        "你的 Microsoft Edge WebView2 运行时版本过旧，导致游戏无法连接在线服务器。请从微软的 WebView2 运行时下载页面更新它，然后重新启动游戏。你在这台设备上的进度是安全的。",
    ),
    "Your ★ cards in this pack": t(
        "Deine ★-Karten in diesem Booster",
        "Tus cartas ★ en este sobre",
        "Tes cartes ★ dans ce booster",
        "Le tue carte ★ in questa busta",
        "このパックに入っている★カード",
        "이 팩에 있는 ★ 카드",
        "Suas cartas ★ neste pacote",
        "此补充包中你的★卡",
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
