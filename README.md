# MSDClient
Alternative web Client for Meine Schule.digital with improved design and better stability.


## Dateien als Text & Bilder im Chat
* Bilder-Anhänge werden im Chat direkt als Bild angezeigt (lazy geladen, Tippen = Zoom/Speichern).
* Experimentell: Dateien als Text senden/empfangen, kompatibel mit der Android-App. Empfangen ist immer aktiv, Senden unter Profil → „Dateien als Text“ (Dateigröße und Zeichen pro Nachricht einstellbar, Übertragungstest). Spec: `docs/file-to-text.md`, Code: `src/ftt.js`, Test: `node test/ftt.test.mjs`.
