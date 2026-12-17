# Zweites Code-Review

Stand 16.12.2026. Unabhängig vom August-Audit. Wirkung mal Aufwand. Behobene Punkte verweisen auf den Befund. Was einer späteren Phase gehört, wird hier nicht schon halb gebaut.

## Behoben in diesem Stand

- Doppelte Maximalpunktzahl. `Game.tsx` hat die Summe aus richtigen Punkten, Ablenkerpunkten und Sammelreihenfolge selbst gerechnet, parallel zu `calculateMaxPossibleScore`. Der Abschluss einer Runde ruft jetzt nur noch diese Funktion. Die Fälle dazu stehen in `ScoreCalculator.test.ts`.
- Die Punkteformeln für Einsammeln, Ablenker-Abschuss und Treffer auf ein richtiges Objekt liegen in `src/logic/learningRules.ts`. Dieselbe Datei entscheidet Streak, Schild, Geschwindigkeit und welche zwei Einträge eine Runde speichert. Die Engine ruft sie auf.
- Die Schleife gehört `GameSession`. React hängt den Canvas ein und liest den HUD-Schnappschuss. Ein zweiter Start baut keine zweite Schleife.
- Lernmodus- und Shooterfarben kommen aus `feedbackColor`. Die Engine übergibt `correct` oder `incorrect`. Der Renderer und die Partikel lösen den Farbwert dort auf.

## Hoch, nächste Umsetzung

1. Erledigt in Phase 9. Galaxie, Planet und Spiel hängen an der URL. Ein anderer Bildschirm schreibt History, eine Korrektur desselben Links ersetzt ihn. Ein direkt geöffneter Planet hat den Zurück-Knopf zur Galaxie. Neuladen einer Runde startet bei Punktestand 0, ohne Laser und ohne Objekte aus der vorherigen Welle.
2. `JSONLoader` behält den JSON-Zweig hinter `VITE_USE_SUPABASE_CONTENT`. Der Zweig ist nicht tot, solange das Flag fehlt und der Editor über `JSONWriter` daran scheitert. Streichen erst, wenn ein Lauf ohne das Flag geprüft ist. Nicht in diesem Review gelöscht.

## Mittel, liegen bis zur genannten Phase

- Viele Lader geben bei einem Fehler `[]` oder `null` zurück. Der Galaxie-Start unterscheidet das seit Phase 2. Planet, Kapitel und Runde nutzen den Adapter weiter. Kein zweiter Umbau aller Leser hier.
- `setState` direkt in Effekten und Funktionen, die erst unter dem Effekt deklariert sind, meldet das neue Hooks-Plugin. Die Regeln sind aus, weil ein Umbau die Lade- und Editorpfade verschiebt. Die Session-Phase und ein späterer Editor-Fix besitzen das.
- `overlapTolerance` in `config.json` ist 0.1 und unbenutzt. `CollisionSystem` bekommt 0.9. Der Schlüssel bleibt, wie der Plan sagt. `shipRadius` wird gelesen.
- `waveDuration` hat Kapitel mit 3 und 30000. Inhaltlich unangetastet.
- 58 leere veröffentlichte `sw`-Runden. Nicht löschen.
- `DetailView.tsx` bleibt ein großer Editor. Zerlegen erst, wenn ein Fix den Kontexteditor anfasst, und erst nach einem Test für den Wechsel von Item A nach B.

## Niedrig

- Zwei tote Zuweisungen (`bonus` in der Engine, `finalParticleCount` in den Partikeln) sind Warnungen. Sie verschwinden, wenn die Session die betreffenden Funktionen anfasst.
- Dynamische Imports von `JSONLoader`, `LocalProgressProvider` und `gameplayPresets` bleiben wirkungslos, weil dieselben Module statisch importiert werden. Kein Bundle-Schnitt in diesem Review.

## Bewusst nicht angefasst

Logische Pixel und der DPR-Deckel bleiben Phase 8 und sind nicht gebaut. HUD-Neubau ebenfalls. `VITE_ATOMIC_WRITES` bleibt aus, der alte Schreibweg bleibt.
