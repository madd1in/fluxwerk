# FLUXWERK

Ein eigenständiges Physik-Puzzlespiel für den Browser. Bauteile platzieren, die Maschine starten und den leuchtenden Fluxkern über Rampen, Gebläse, Federpads, Magnete und Bumper in die Zielbuchse lenken.

Enthalten sind sechs Kampagnen-Aufträge, ein freies Labor, Drei-Sterne-Wertungen, Hinweise, lokaler Fortschritt, synthetische Sounds und eine responsive Touch-/Tastatursteuerung.

**Live spielen:** [madd1in.github.io/fluxwerk](https://madd1in.github.io/fluxwerk/)

![FLUXWERK Desktop-Vorschau](artifacts/fluxwerk-desktop.png)

## Starten

```powershell
npm run serve
```

Danach `http://127.0.0.1:4179` öffnen.

## Steuerung

- Bauteil anklicken, dann im Spielfeld platzieren
- Platziertes Bauteil ziehen, um es zu verschieben
- `Q` / `E` oder Mausrad: drehen
- `Entf`: ausgewähltes Bauteil entfernen
- `Leertaste`: Maschine starten oder pausieren
- Pfeiltasten: Montagecursor oder ausgewähltes Teil bewegen
- `Enter`: gewähltes Teil per Tastatur platzieren
- `Esc`: Werkzeug ablegen

Auf Touch-Geräten stehen Drehen und Entfernen als eigene Schaltflächen unter dem Teilemagazin bereit.

## Prüfen

```powershell
npm run check
npm run browser-test
```

`check` validiert Syntax, Struktur und alle sechs deterministischen Musterlösungen. `browser-test` prüft zusätzlich die echte Bedienung und Desktop-/Mobil-Layouts in Chromium.

## Technik

FLUXWERK ist eine dependency-freie statische Web-App. Physik, Grafik, Partikel, Audio und Fortschrittsspeicherung sind in Vanilla JavaScript umgesetzt. Der Spielstand liegt ausschließlich lokal im Browser.
