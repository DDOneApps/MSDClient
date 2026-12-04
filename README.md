# MSDClient
Alternative web Client for Meine Schule.digital with improved design and better stability.


## Dateien als Text & Bilder im Chat
* Bilder-Anhänge werden im Chat direkt als Bild angezeigt (lazy geladen, Tippen = Zoom/Speichern).
* Experimentell: Dateien als Text senden/empfangen, kompatibel mit der Android-App. Empfangen ist immer aktiv, Senden unter Profil → „Dateien als Text“ (Dateigröße und Zeichen pro Nachricht einstellbar, Übertragungstest). Spec: `docs/file-to-text.md`, Code: `src/ftt.js`, Test: `node test/ftt.test.mjs`.

## Ende-zu-Ende-Verschlüsselung (experimentell)
1:1-Chats können mit ECDH P-256 + HKDF + AES-GCM verschlüsselt werden, kompatibel mit der Android-App. Schloss-Symbol im Chat; Schlüsselaustausch automatisch über den Hilfs-Chat. Nur Text wird verschlüsselt. Spec: `docs/e2e.md`, Code: `src/e2e.js`, Test: `node test/e2e.test.mjs`.

Schlüssel-Backup: Der Schlüssel wird im Browser **nicht exportierbar** gespeichert. Direkt beim Erzeugen eines neuen Schlüssels bietet die App einmalig ein passwortgeschütztes Backup an (`MSDFKEY1`, kompatibel mit der Android-App; Kopieren oder Datei). Später ist kein Export mehr möglich; ein Backup lässt sich über „Schlüssel-Backup einspielen“ wiederherstellen.

## Medien
Die Medienliste hat einen „Alle“-Filter sowie einen Filter pro Kategorie (plus „Ohne Kategorie“). Geladen werden die Standardliste und je Kategorie `Media/Index?category=<id>`; die Ergebnisse werden zusammengeführt.
