# Abschluss, 17. Dezember 2026

Vergleich mit [baseline.md](baseline.md). Gemessen am lokalen Stand, Vite 8.4.4. Produktion `wordRush` (`lvawknllwslmfutvxomj`) wurde nicht beschrieben. `0000_baseline.sql` und `supabase/seed.sql` wurden nicht ausgeführt. `VITE_ATOMIC_WRITES` bleibt aus, der alte Schreibweg bleibt.

Der Rest von Phase 8 ist nicht Teil dieses Abschlusses. HUD, Glasrand, dichtere Zeichenfläche, weitere Schiffe, Übergänge und Sound warten.

## Die sechs Entscheidungen

| Entscheidung | Phase | Stand |
|---|---|---|
| Eine Runde ist ein Befehl an die Datenbank | 1 | RPC in `0002_atomic_round_rpcs.sql`. Der Schalter ist aus. |
| Die URL ist der Bildschirm | 9 | Galaxie, Planet und Spiel sind Links. |
| Die Spielsession gehört React nicht | 5 | `GameSession` besitzt die Schleife. |
| Die Welt liegt in logischen Pixeln | 8 | Deckel ist das Zweifache. Der Puffer schaltet noch nicht um. |
| Laden ist ein Ergebnis, Schreiben liegt beim Editor | 1 und 2 | Lesepfad und RPC-Modul. `free_tier` bleibt im Client. |
| Lernlogik und Spielmechanik sind getrennt | 5 | `learningRules.ts` und `feedbackColor`. |

## Bundle

`npm run build` am 17.12.2026:

| | Baseline 16.12. | Jetzt |
|---|---:|---:|
| Hauptchunk roh | 1.225,87 kB | 1.068,46 kB (`index-DCX8SK94.js`) |
| Hauptchunk gzip | 362,13 kB | 297,13 kB |
| CSS roh / gzip | 62,26 / 11,60 kB | 60,35 / 11,27 kB |
| PDF | im Hauptchunk | eigener Chunk, 405,89 kB, gzip 130,95 kB |

`html2canvas` gzip 46,36 kB, das ES-Bundle 48,61 kB, `purify` 12,11 kB. Der Build meldet weiter, dass dynamische Imports von `gameplayPresets` wirkungslos bleiben, weil die Datei auch statisch importiert wird.

## Prüfstrecke

Im lokalen Browser, ohne die Produktion zu schreiben.

- Direkt `/?universe=englisch&theme=business_english&mode=lernmodus&preset=easy` zeigt Business Englisch und den Knopf Zurück. Der Knopf schreibt die Galaxie als neuen History-Eintrag, auch wenn der Planet der erste Eintrag war.
- Zurück und Vorwärts wechseln zwischen Planet und Galaxie. Modus und Preset bleiben im Link. Das Preset `easy` steht danach in den lokalen Einstellungen.
- `chapter=Business_Communication` startet die Runde. Lernmodus und Shooter zeigen jeweils Runde 1/19 und Punktestand 0. Der Link enthält keinen Punktestand.
- Neuladen desselben Links zeigt wieder Runde 1 und Punktestand 0. Laser und Objekte einer halben Welle kommen nicht zurück.
- Die Zeichenfläche folgt der CSS-Größe: von 1528×1554 auf 400×300, Bitmap und Kasten gleich.

Bilder dieser Strecke fehlen. Das Fenster des Prüfbrowsers lag im Hintergrund und konnte keinen Frame zeichnen. Der Desktop wurde dafür nicht nach vorn geholt.

Eine Framezeit der sichtbaren Galaxie fehlt aus demselben Grund. Der versteckte Tab meldet `document.hidden`, die Schleife pausiert, und `requestAnimationFrame` kommt dort nur etwa einmal pro Sekunde. Der Test `GameLoop.test.ts` prüft, dass die Pause die verstrichene Zeit nicht nachholt. Die Baseline der sichtbaren Galaxie bleibt 16,58 ms im Schnitt.

## Tests

`npx vitest run`: 15 Dateien, 47 Tests, grün. Darin die Punktefälle beider Modi, die Navigationslinks, die Zeichenfläche, die Kamera und die Pause. `tsc --noEmit` ist sauber. `eslint . --max-warnings 85`: 0 Fehler, 80 Warnungen.

## Rechte

Auf dem Branch gilt `0001_rls_and_roles.sql`. `anon` und `authenticated` haben `SELECT` auf den fünf Inhaltstabellen. `INSERT`, `UPDATE` und `DELETE` hat `authenticated`, die Policies verlangen `is_editor()`. `TRUNCATE` ist beiden API-Rollen entzogen. `service_role` ist nicht angefasst. Ein Live-Speichervorgang auf `wordRush` hat nicht stattgefunden, weil der Schalter nicht freigegeben ist.

## Was offen bleibt

- Phase 8 ab dem HUD.
- Live-Schalter und das Entfernen des alten Schreibwegs.
- JSON-Zweig, `free_tier` in den Leseregeln, `waveDuration`, die 58 leeren `sw`-Runden, `overlapTolerance`, das Zerlegen von `DetailView.tsx`, Lernstand auf dem Server.
- `npm audit`: 4 Befunde, 3 davon kritisch, alle in Dev-Abhängigkeiten. Vitest zieht den Fix erst mit Version 5.1.2.
