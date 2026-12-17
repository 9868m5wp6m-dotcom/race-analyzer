# Race Analyzer

Web-App zur **Videoanalyse von Schwimmrennen** auf iPhone und iPad. Sie läuft komplett offline. Alle Daten bleiben auf deinem Gerät.

**App öffnen:** https://9868m5wp6m-dotcom.github.io/race-analyzer/

## Was die App kann

**1 Setup**
- Strecke (50–1500 m oder eigene), 25-m- oder 50-m-Bahn, Schwimmart inkl. Lagen.
- Optionale Marken: Eintauchen, 25-m-Marke (Langbahn), 5 m vor und 10 m nach der Wand, Atemzüge zählen.
- **Wettkampfziel** wählen. Strecke, Bahn, Schwimmart und Zielzeit werden übernommen, die Splitverteilung wird erzeugt.
- Bildrate automatisch erkennen oder selbst wählen (bis 240 fps), Zeitlupenfaktor für Slow-Mo-Videos.

**2 Video**
- Video vom Gerät laden. Es wird **nie gespeichert oder hochgeladen**.
- Bildgenau vor- und zurückspringen (`requestVideoFrameCallback`), Wiedergabe mit 0,1× bis 1×.
- Mit zwei Fingern zoomen, mit einem Finger verschieben, Doppeltipp setzt zurück. Am Rechner geht das mit Mausrad oder Trackpad.
- Mit „Markieren“ setzt du Marken der Reihe nach: Startsignal, Eintauchen, Breakout, 15 m, 25 m, Wenden, 5 m/10 m, Ziel.
- Tipp-Knöpfe für **Zug**, **Atmung** und **Kick**. Sie werden automatisch der richtigen Bahn zugeordnet.
- Zusatzwerte, alle optional: Reaktionszeit (z. B. von der Anzeigetafel), Kicks je Start und Wende, geschätzte Breakout-Distanz, Atemzüge. **Ein leeres Feld heißt „nicht erfasst“, nie 0.**
- **Plausibilitätsprüfung:** Marken in falscher Reihenfolge oder unmögliche Tempi werden rot markiert, zum Beispiel über 2,4 m/s Freistil oder eine 15-m-Marke nach der 25-m-Marke. Solange etwas unplausibel ist, gibt die App keine Hinweise.
- Am iPad quer ist das Video links groß und die Steuerung rechts.
- Mit angeschlossener Tastatur:

  | Taste | Funktion |
  |---|---|
  | Leertaste | Start/Pause |
  | ←/→ | ein Bild zurück/vor |
  | Shift+←/→ | 1 Sekunde zurück/vor |
  | M | Markieren |
  | Z | Zug |
  | A | Atmung |
  | K | Kick |

**3 Auswertung**
- Endzeit und Abweichung zum Ziel, Splits je Bahn, je 50 m (Kurzbahn) und **je 25 m** (Langbahn).
- Start und Wenden:
  - Eintauchen, Breakout, Unterwasserzeit, 15 m und 25 m
  - Kicks, Breakout-Distanz und Tempo bis zum Breakout
  - 5 m rein / 10 m raus
- Zielanschlag: letzte 5 m, letzter Zug bis Anschlag (Gleitphase), letzte Atmung bis Anschlag.
- Zugwerte: Stroke Count, Frequenz, m/Zyklus, m/Zug, Stroke Index, Atemzüge.
- Rennkennzahlen:
  - Anteil von Start, Wenden, freiem Schwimmen und Ziel an der Gesamtzeit
  - 2. Hälfte minus 1. Hälfte
  - Abfall von Tempo, Frequenz und m/Zyklus
- Pacing-Grafik (Tempo, Frequenz, m/Zyklus) mit Werten beim Antippen.
- „Wo liegt das Potenzial?“: bis zu drei Hinweise mit grober Zeitschätzung.
- Speichern mit Datum, Ort und Notizen. „Zusammenfassung kopieren“ liefert alle Werte als Text.

**Archiv**
- **Analysen:** öffnen, löschen, nach Strecke filtern.
- **Vergleich:** zwei oder mehr Rennen derselben Strecke nebeneinander, mit Splits, 25-m-Abschnitten, Wenden und Zugwerten. Die Unterschiede (Δ) sind farbig.
- **Verlauf:** Bestwerte und Entwicklung der Endzeit über alle Rennen einer Strecke, mit Zielzeit-Linie.
- **Ziele:** Wettkampfziele anlegen, ändern und löschen. Voreingestellt sind zwei Ziele, die du anpassen oder löschen kannst:
  - Heidelberg 07.03.2027, 50 m Freistil Langbahn, 25,70
  - 100 m Freistil Langbahn, 56,50
- **Daten:** alles exportieren (Teilen-Menü, z. B. AirDrop) und importieren.

## Installieren

**iPhone und iPad**
1. Den Link oben in **Safari** öffnen.
2. Unten bzw. oben auf **Teilen** (Quadrat mit Pfeil) tippen.
3. **„Zum Home-Bildschirm“** wählen und **„Hinzufügen“** tippen.
4. Die App startet jetzt wie eine normale App ohne Browserleiste und funktioniert auch ohne Internet.

## Wo liegen die Daten?

- Analysen, Ziele und der aktuelle Entwurf liegen in **IndexedDB**, also im Speicher der App auf genau diesem Gerät.
- Es gibt keinen Server, kein Konto und keine Übertragung ins Internet.
- **Videos werden nie gespeichert.** Gespeichert werden nur Marken, Zug-, Atem- und Kick-Tipps (als Zeitpunkte), Setup, Zusatzwerte und Notizen.
- iPhone und iPad haben getrennte Speicher. Zum Übertragen: **Archiv → Daten → Alles exportieren** → AirDrop → auf dem anderen Gerät in „Dateien“ sichern → dort **Archiv → Daten → Datei importieren**. Beim Import gewinnt die jeweils neuere Version einer Analyse.
- Wenn du die App löschst oder die Website-Daten in Safari entfernst, sind auch die Analysen weg. Exportiere also ab und zu eine Sicherung.

## Technik

- Reines HTML, CSS und JavaScript (ES-Module), ohne Frameworks und ohne Build-Schritt.
- `index.html`, `css/app.css`
  - `js/app.js`: Oberfläche
  - `js/calc.js`: Rechenlogik
  - `js/db.js`: IndexedDB
- `sw.js`: Service Worker für den Offline-Betrieb. Bei Änderungen `VERSION` erhöhen.
- `manifest.webmanifest` und `icons/`
- Schrift Barlow lokal in `fonts/` (SIL Open Font License, siehe `fonts/OFL.txt`).

**Tests**
- `node --test tests/*.test.mjs`: Rechenlogik
- `node tests/e2e.cjs <url> <video.webm> <ordner>`: kompletter Ablauf mit Playwright in iPhone- und iPad-Größe

Ein Testvideo lässt sich mit ffmpeg erzeugen, z. B.:

```
ffmpeg -f lavfi -i testsrc2=size=640x360:rate=30:duration=34 -c:v libvpx-vp9 race30.webm
```
