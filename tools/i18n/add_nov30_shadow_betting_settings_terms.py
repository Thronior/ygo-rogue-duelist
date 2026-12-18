"""Shadow Betting settings in sections, the Destiny Duels switch and Shadow Betting on linked devices (user, 2026-11-30:
"add a toggle in shadowbetting settings that can turn off destiny duels", "Generally organise the settings in shadowbetting
better", "make linking devices also link shadow betting progress"), in the 8 game languages. Headings that already exist
(Gameplay, Sound, Display, Language, Records, Progress) are reused. Names follow add_nov29b_shadow_betting_terms.py
(Schicksalsduell, Duelo del Destino, Duel du Destin...). Existing translations are never overwritten. Run once; running it
again changes nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
TERMS = {
    "Destiny Duels": (
        "Schicksalsduelle",
        "Duelos del Destino",
        "Duels du Destin",
        "Duelli del Destino",
        "Duelos do Destino",
        "運命のデュエル",
        "운명의 듀얼",
        "命运决斗",
    ),
    "When off, Destiny Duels never start and betting carries on as usual.": (
        "Ausgeschaltet beginnen keine Schicksalsduelle, und das Wetten geht normal weiter.",
        "Si están desactivados, nunca empieza un Duelo del Destino y las apuestas siguen como siempre.",
        "Désactivés, aucun Duel du Destin ne commence et les paris continuent normalement.",
        "Se disattivati, nessun Duello del Destino inizia e le scommesse continuano come sempre.",
        "Desativados, nenhum Duelo do Destino começa e as apostas continuam normalmente.",
        "オフにすると運命のデュエルは始まらず、ベットはいつも通り続きます。",
        "끄면 운명의 듀얼이 시작되지 않고 베팅은 평소대로 계속됩니다.",
        "关闭后不会开始命运决斗，下注照常进行。",
    ),
    "Press F11 for full screen.": (
        "Drücke F11 für Vollbild.",
        "Pulsa F11 para pantalla completa.",
        "Appuyez sur F11 pour le plein écran.",
        "Premi F11 per lo schermo intero.",
        "Pressione F11 para tela cheia.",
        "F11キーで全画面表示。",
        "F11 키를 누르면 전체 화면이 됩니다.",
        "按 F11 进入全屏。",
    ),
    "Cloud and devices": (
        "Cloud und Geräte",
        "Nube y dispositivos",
        "Cloud et appareils",
        "Cloud e dispositivi",
        "Nuvem e dispositivos",
        "クラウドと端末",
        "클라우드와 기기",
        "云端与设备",
    ),
    "Saved in the game's cloud save.": (
        "Im Cloud-Speicherstand des Spiels gesichert.",
        "Se guarda en el guardado en la nube del juego.",
        "Enregistré dans la sauvegarde cloud du jeu.",
        "Salvato nel salvataggio cloud del gioco.",
        "Salvo no salvamento na nuvem do jogo.",
        "ゲームのクラウドセーブに保存されます。",
        "게임의 클라우드 저장에 저장됩니다.",
        "保存在游戏的云存档中。",
    ),
    "Synced with your linked devices.": (
        "Mit deinen verknüpften Geräten synchronisiert.",
        "Se sincroniza con tus dispositivos vinculados.",
        "Synchronisé avec vos appareils liés.",
        "Sincronizzato con i tuoi dispositivi collegati.",
        "Sincronizado com seus dispositivos vinculados.",
        "リンクした端末と同期されます。",
        "연결된 기기와 동기화됩니다.",
        "与已连接的设备同步。",
    ),
    "Saved on this device only. Cloud save and Link devices are in the game's Settings.": (
        "Nur auf diesem Gerät gespeichert. Cloud-Speicherstand und Geräte verknüpfen findest du in den Einstellungen des Spiels.",
        "Solo se guarda en este dispositivo. El guardado en la nube y Vincular dispositivos están en los Ajustes del juego.",
        "Enregistré sur cet appareil uniquement. La sauvegarde cloud et Lier des appareils se trouvent dans les Paramètres du jeu.",
        "Salvato solo su questo dispositivo. Salvataggio cloud e Collega dispositivi sono nelle Impostazioni del gioco.",
        "Salvo apenas neste dispositivo. Salvamento na nuvem e Vincular dispositivos ficam nas Configurações do jogo.",
        "この端末にのみ保存されます。クラウドセーブと端末をリンクはゲームの設定にあります。",
        "이 기기에만 저장됩니다. 클라우드 저장과 기기 연결은 게임 설정에 있습니다.",
        "仅保存在此设备上。云存档和连接设备在游戏的设置中。",
    ),
    "Destiny Duels are off. Turn them on in Settings to choose your {0} duelist.": (
        "Schicksalsduelle sind aus. Schalte sie in den Einstellungen ein, um deinen {0}-Duellanten zu wählen.",
        "Los Duelos del Destino están desactivados. Actívalos en Ajustes para elegir a tu duelista de {0}.",
        "Les Duels du Destin sont désactivés. Activez-les dans les Paramètres pour choisir votre duelliste {0}.",
        "I Duelli del Destino sono disattivati. Attivali nelle Impostazioni per scegliere il duellante {0}.",
        "Os Duelos do Destino estão desativados. Ative-os nas Configurações para escolher seu duelista {0}.",
        "運命のデュエルはオフです。{0}のデュエリストを選ぶには設定でオンにしてください。",
        "운명의 듀얼이 꺼져 있습니다. {0} 듀얼리스트를 고르려면 설정에서 켜세요.",
        "命运决斗已关闭。在设置中开启后即可选择你的{0}决斗者。",
    ),
    "Shadow Betting progress syncs too. The save with the most progress is kept.": (
        "Der Fortschritt in Shadow Betting wird ebenfalls synchronisiert. Der Spielstand mit dem meisten Fortschritt bleibt erhalten.",
        "El progreso de Shadow Betting también se sincroniza. Se conserva la partida con más progreso.",
        "La progression de Shadow Betting est aussi synchronisée. La sauvegarde la plus avancée est conservée.",
        "Anche i progressi di Shadow Betting vengono sincronizzati. Si tiene il salvataggio più avanti.",
        "O progresso do Shadow Betting também é sincronizado. O save com mais progresso é mantido.",
        "シャドウ・ベッティングの進行状況も同期されます。最も進んだセーブが残ります。",
        "섀도 베팅 진행 상황도 동기화됩니다. 가장 많이 진행한 저장 데이터가 유지됩니다.",
        "暗影赌局的进度也会同步。保留进度最多的存档。",
    ),
}


def main():
    catalog_path = ROOT / "data/i18n/catalog.json"
    catalog = json.loads(catalog_path.read_text(encoding="utf8"))
    rows = (
        catalog
        if isinstance(catalog, list)
        else catalog.get("strings", catalog.get("entries"))
    )
    known = {r["en"] for r in rows}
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
            path.write_text(
                json.dumps(table, ensure_ascii=False, indent=1) + "\n",
                encoding="utf8",
                newline="\n",
            )
        added[lang] = count
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "pattern" if "{0}" in key else "exact",
                "ctx": "Shadow Betting settings and linked devices, 2026-11-30",
            }
        )
    if fresh:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("added", added, "catalog rows", len(fresh))


if __name__ == "__main__":
    main()
