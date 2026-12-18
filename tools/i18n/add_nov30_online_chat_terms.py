"""Adds the online chat text, phase 1 (user, 2026-11-30): a speech-bubble Chat button on every online screen (Tag,
Draft Duels, Ultimate Collector rooms) opens a chat window with a message list, a text box and Send. Phase 1 sends
nothing yet, so the window says so. "Chat", "Send", "Message" and "You" already exist in every language (engine
system strings and the emote picker) and are kept; FIXES corrects the Chinese "Chat", which read "turn on sound
effects" (开启音效) and would have labelled the new button wrongly. Existing translations are otherwise never
overwritten. Phase 2 (same day) sends messages for real: REMOVED drops the preview notice, and the window gains
Report, Mute/Unmute, connection and rate notes, and the Settings "Online chat" toggle. Running it again changes
nothing."""

import json
import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
runpy.run_path(str(ROOT / "tools/safe_write.py"))["install"]()
LANGS = ("de", "es", "fr", "it", "pt", "ja", "ko", "zh")
FIXES = {"zh": {"Chat": ("开启音效", "聊天")}}
REMOVED = ("Preview: messages are not sent yet.",)
TERMS = {
    "Report": (
        "Melden",
        "Denunciar",
        "Signaler",
        "Segnala",
        "Denunciar",
        "通報",
        "신고",
        "举报",
    ),
    "Report these messages": (
        "Diese Nachrichten melden",
        "Denunciar estos mensajes",
        "Signaler ces messages",
        "Segnala questi messaggi",
        "Denunciar estas mensagens",
        "これらのメッセージを通報",
        "이 메시지 신고",
        "举报这些消息",
    ),
    "Mute": (
        "Stummschalten",
        "Silenciar",
        "Masquer",
        "Silenzia",
        "Silenciar",
        "ミュート",
        "음소거",
        "屏蔽",
    ),
    "Unmute": (
        "Stummschaltung aufheben",
        "Dejar de silenciar",
        "Réafficher",
        "Riattiva",
        "Reativar",
        "ミュート解除",
        "음소거 해제",
        "取消屏蔽",
    ),
    "Send the last messages of this chat to the developer as a report?": (
        "Die letzten Nachrichten dieses Chats als Meldung an den Entwickler senden?",
        "¿Enviar los últimos mensajes de este chat al desarrollador como denuncia?",
        "Envoyer les derniers messages de ce chat au développeur comme signalement ?",
        "Inviare gli ultimi messaggi di questa chat allo sviluppatore come segnalazione?",
        "Enviar as últimas mensagens deste chat ao desenvolvedor como denúncia?",
        "このチャットの最新メッセージを開発者に通報として送信しますか？",
        "이 채팅의 최근 메시지를 개발자에게 신고로 보낼까요?",
        "要将此聊天的最近消息作为举报发送给开发者吗？",
    ),
    "Send report": (
        "Meldung senden",
        "Enviar denuncia",
        "Envoyer le signalement",
        "Invia segnalazione",
        "Enviar denúncia",
        "通報を送信",
        "신고 보내기",
        "发送举报",
    ),
    "Chat is not available in this room yet.": (
        "Chat ist in diesem Raum noch nicht verfügbar.",
        "El chat aún no está disponible en esta sala.",
        "Le chat n'est pas encore disponible dans cette salle.",
        "La chat non è ancora disponibile in questa stanza.",
        "O chat ainda não está disponível nesta sala.",
        "このルームではまだチャットを利用できません。",
        "이 방에서는 아직 채팅을 사용할 수 없습니다.",
        "此房间暂不支持聊天。",
    ),
    "Chat opens when the other players are connected.": (
        "Der Chat öffnet sich, sobald die anderen Spieler verbunden sind.",
        "El chat se abre cuando los demás jugadores están conectados.",
        "Le chat s'ouvre quand les autres joueurs sont connectés.",
        "La chat si apre quando gli altri giocatori sono connessi.",
        "O chat abre quando os outros jogadores estiverem conectados.",
        "他のプレイヤーが接続するとチャットが使えます。",
        "다른 플레이어가 연결되면 채팅이 열립니다.",
        "其他玩家连接后即可聊天。",
    ),
    "Slow down: wait a moment before the next message.": (
        "Langsamer: Warte kurz vor der nächsten Nachricht.",
        "Más despacio: espera un momento antes del siguiente mensaje.",
        "Doucement : attendez un instant avant le prochain message.",
        "Rallenta: aspetta un momento prima del prossimo messaggio.",
        "Mais devagar: espere um pouco antes da próxima mensagem.",
        "少し待ってから次のメッセージを送ってください。",
        "잠시 후에 다음 메시지를 보내세요.",
        "请稍等片刻再发送下一条消息。",
    ),
    "Not connected. Your message was not sent.": (
        "Nicht verbunden. Deine Nachricht wurde nicht gesendet.",
        "Sin conexión. Tu mensaje no se envió.",
        "Non connecté. Votre message n'a pas été envoyé.",
        "Non connesso. Il messaggio non è stato inviato.",
        "Sem conexão. Sua mensagem não foi enviada.",
        "接続されていません。メッセージは送信されませんでした。",
        "연결되지 않았습니다. 메시지가 전송되지 않았습니다.",
        "未连接。消息未发送。",
    ),
    "Sending report…": (
        "Meldung wird gesendet…",
        "Enviando denuncia…",
        "Envoi du signalement…",
        "Invio della segnalazione…",
        "Enviando denúncia…",
        "通報を送信中…",
        "신고 보내는 중…",
        "正在发送举报…",
    ),
    "Report sent. Thank you.": (
        "Meldung gesendet. Danke!",
        "Denuncia enviada. ¡Gracias!",
        "Signalement envoyé. Merci !",
        "Segnalazione inviata. Grazie!",
        "Denúncia enviada. Obrigado!",
        "通報を送信しました。ありがとうございます。",
        "신고를 보냈습니다. 감사합니다.",
        "举报已发送。谢谢！",
    ),
    "Report saved on this device; it will be sent when the service is reachable.": (
        "Meldung auf diesem Gerät gespeichert; sie wird gesendet, sobald der Dienst erreichbar ist.",
        "Denuncia guardada en este dispositivo; se enviará cuando el servicio esté disponible.",
        "Signalement enregistré sur cet appareil ; il sera envoyé quand le service sera joignable.",
        "Segnalazione salvata su questo dispositivo; verrà inviata quando il servizio sarà raggiungibile.",
        "Denúncia salva neste dispositivo; será enviada quando o serviço estiver disponível.",
        "通報はこの端末に保存されました。サービスに接続できたときに送信されます。",
        "신고가 이 기기에 저장되었습니다. 서비스에 연결되면 전송됩니다.",
        "举报已保存在此设备上，服务可用时将自动发送。",
    ),
    "The report could not be sent.": (
        "Die Meldung konnte nicht gesendet werden.",
        "No se pudo enviar la denuncia.",
        "Le signalement n'a pas pu être envoyé.",
        "Impossibile inviare la segnalazione.",
        "Não foi possível enviar a denúncia.",
        "通報を送信できませんでした。",
        "신고를 보낼 수 없습니다.",
        "无法发送举报。",
    ),
    "Online chat": (
        "Online-Chat",
        "Chat en línea",
        "Chat en ligne",
        "Chat online",
        "Chat online",
        "オンラインチャット",
        "온라인 채팅",
        "在线聊天",
    ),
    "The chat button in Tag, Draft Duels and Ultimate Collector rooms. Off hides it and ignores incoming messages.": (
        "Die Chat-Schaltfläche in Räumen für Tag, Draft-Duelle und Ultimate Collector. Aus blendet sie aus und ignoriert eingehende Nachrichten.",
        "El botón de chat en las salas de Tag, Duelos Draft y Ultimate Collector. Desactivado lo oculta e ignora los mensajes recibidos.",
        "Le bouton de chat dans les salles Tag, Duels Draft et Ultimate Collector. Désactivé, il est masqué et les messages reçus sont ignorés.",
        "Il pulsante della chat nelle stanze Tag, Duelli Draft e Ultimate Collector. Disattivato lo nasconde e ignora i messaggi in arrivo.",
        "O botão de chat nas salas de Tag, Duelos Draft e Ultimate Collector. Desligado, ele some e as mensagens recebidas são ignoradas.",
        "タッグ、ドラフトデュエル、アルティメットコレクターのルームのチャットボタンです。オフにすると非表示になり、受信メッセージを無視します。",
        "태그, 드래프트 듀얼, 얼티밋 컬렉터 방의 채팅 버튼입니다. 끄면 숨겨지고 받은 메시지를 무시합니다.",
        "双打、轮抽决斗和终极收藏家房间中的聊天按钮。关闭后将隐藏按钮并忽略收到的消息。",
    ),
    "Chat": ("Chat", "Chat", "Chat", "Chat", "Bate-papo", "チャット", "채팅", "聊天"),
    "Close chat": (
        "Chat schließen",
        "Cerrar chat",
        "Fermer le chat",
        "Chiudi chat",
        "Fechar bate-papo",
        "チャットを閉じる",
        "채팅 닫기",
        "关闭聊天",
    ),
    "Type a message": (
        "Nachricht eingeben",
        "Escribe un mensaje",
        "Écrivez un message",
        "Scrivi un messaggio",
        "Digite uma mensagem",
        "メッセージを入力",
        "메시지 입력",
        "输入消息",
    ),
    "Message": (
        "Nachricht",
        "Mensaje",
        "Message",
        "Messaggio",
        "Mensagem",
        "メッセージ",
        "메시지",
        "消息",
    ),
    "Send": (
        "Senden",
        "Enviar",
        "Envoyer",
        "Invia",
        "Enviar",
        "送信",
        "보내기",
        "发送",
    ),
    "Messages in this room show here.": (
        "Nachrichten in diesem Raum erscheinen hier.",
        "Los mensajes de esta sala aparecen aquí.",
        "Les messages de cette salle s'affichent ici.",
        "I messaggi di questa stanza compaiono qui.",
        "As mensagens desta sala aparecem aqui.",
        "このルームのメッセージはここに表示されます。",
        "이 방의 메시지가 여기에 표시됩니다.",
        "此房间的消息会显示在这里。",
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
    added = {}
    for index, lang in enumerate(LANGS):
        path = ROOT / f"data/i18n/ui/{lang}.json"
        table = json.loads(path.read_text(encoding="utf8"))
        count = 0
        for key in REMOVED:
            if key in table:
                del table[key]
                count += 1
        for key, (wrong, right) in FIXES.get(lang, {}).items():
            if table.get(key) == wrong:
                table[key] = right
                count += 1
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
    before = len(rows)
    rows[:] = [r for r in rows if r.get("en") not in REMOVED]
    known = {r["en"] for r in rows}
    fresh = [key for key in TERMS if key not in known]
    for key in fresh:
        rows.append(
            {
                "group": "ui",
                "en": key,
                "kind": "exact",
                "ctx": "online-chat.js, online chat (2026-11-30)",
            }
        )
    if fresh or len(rows) != before:
        catalog_path.write_text(
            json.dumps(catalog, ensure_ascii=False, indent=1) + "\n",
            encoding="utf8",
            newline="\n",
        )
    print("changed", added, "catalog rows added", len(fresh))


if __name__ == "__main__":
    main()
