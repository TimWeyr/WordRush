# React 19

**Entscheidung: Go.** Stand 16.12.2026.

Installiert sind `react` 19.3.1, `react-dom` 19.3.1, `@types/react` 19.3.4 und `@types/react-dom` 19.3.0.

Geprüft:

- `tsc` ist sauber, ohne Änderung an Spiel- oder Editorpfaden.
- 27 bestehende Tests plus die neuen Regelfälle sind grün.
- Der Produktionsbuild läuft. Das Hauptskript ist 1060 kB, gzip 295 kB. Das liegt über dem Vite-8-Stand mit React 18 (849 kB / 234 kB) und unter der Baseline (1226 kB / 362 kB).
- Die Galaxie lädt 19 Welten und zeichnet. `/editor` führt weiter zum Login.
- `react-router-dom` 7.18.7 und das Hooks-Plugin 7.1.1 laufen mit. Die neuen Regeln `immutability` und `set-state-in-effect` bleiben aus, bis die Session aus React herausgelöst ist.

Kein Verhalten wurde für den Sprung umgebaut.
