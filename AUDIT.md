# WordRush – Projekt-Audit

**Datum:** 25. August 2026
**Version:** 0.3.1 (package.json) / Release-Commits nennen 0.8.7
**Umfang:** Vollaudit (Architektur, Code-Qualität, Typsicherheit, Security, Performance, Dependencies, Tests, Dokumentation, Repo-Hygiene)

## Stand 17. Dezember 2026

Der Text darunter ist das August-Audit. Was hier steht, gilt. Das Protokoll der Modernisierung liegt in `docs/modernization/abschluss.md`.

Erledigt und nicht mehr offen:

- Serverseitige Rollen liegen in `supabase/migrations/0001_rls_and_roles.sql`. `anon` liest, Schreiben prüft `is_editor()`.
- Die Spielsession gehört `GameSession`, nicht dem React-State. Ein Punktestand startet keine neue Schleife.
- Punkte, Streak und Modusfarben kommen aus `learningRules.ts` und `feedbackColor`.
- Vitest, 47 Tests, und `.github/workflows/ci.yml` sind da. `tsc --noEmit` ist sauber. Lint hat 0 Fehler und 80 Warnungen, unter der Grenze von 85.
- Galaxie, Planet und Spiel hängen an der URL, nicht an der alten `useState`-Union.
- Der Hauptchunk ist 1.068 kB, gzip 297 kB. Der PDF-Export liegt in einem eigenen Chunk.

Weiter offen:

- `VITE_ATOMIC_WRITES` ist aus. Der alte Schreibweg bleibt. Die RPC aus `0002_atomic_round_rpcs.sql` ist damit nicht der Live-Weg.
- Der Rest von Phase 8: HUD, Glasrand, dichtere Zeichenfläche, weitere Schiffe, Übergänge, Sound.
- JSON-Zweig hinter `VITE_USE_SUPABASE_CONTENT`.
- `free_tier` bleibt eine Client-Regel. `waveDuration` bleibt uneinheitlich. Die 58 leeren `sw`-Runden bleiben.
- `overlapTolerance` in `config.json` bleibt unbenutzt. `DetailView.tsx` bleibt unzerlegt.
- Lernstand bleibt in localStorage.
- `npm audit`: 4 Befunde, davon 3 kritisch, alle in Dev-Abhängigkeiten (`vitest`, `tinypool`, `cross-spawn`). Kein Laufzeitpaket des Spiels. Der Vitest-Fix ist ein Major auf 5.1.2 und ist nicht gezogen.

---

## Executive Summary

| Bereich | Bewertung | Status |
|---|---|---|
| Typecheck (`tsc --noEmit`) | ✅ Clean | OK |
| Lint (`eslint`) | ❌ 19 Errors, 85 Warnings | Handlungsbedarf |
| Build (`npm run build`) | ⚠️ Erfolgreich, aber Main-Chunk 1.2 MB (359 KB gzip) | Optimierung |
| Security (npm audit) | ❌ 22 Schwachstellen (1 kritisch, 17 hoch) – alle via `npm audit fix` behebbar | Sofort |
| AuthZ / RLS | ❌ Kein nachweisbares serverseitiges Rollenkonzept; Editor-Schutz nur client-seitig | Kritisch prüfen |
| Tests | ❌ Keine Tests vorhanden (0 Test-Dateien, kein Test-Framework) | Lücke |
| CI/CD | ❌ `.github/workflows/` existiert, ist aber leer | Lücke |
| Dokumentation | ⚠️ README + AGENTS.md teilweise veraltet (wurden im Zuge dieses Audits aktualisiert) | Erledigt |
| Repo-Hygiene | ⚠️ ~5,5 MB CSV-Dumps, ~20 Legacy-Python-Skripte, 9 todo.*.md im Root | Aufräumen |

**Gesamteindruck:** Die Engine-Basis (GameLoop, Renderer, CollisionSystem) und die Domain-Typen sind solide. Die größten Risiken liegen bei **fehlender serverseitiger Autorisierung (RLS)**, **nicht-transaktionalen DB-Writes**, **geschluckten Fehlern im SupabaseLoader** und der **völligen Abwesenheit von Tests und CI**.

---

## 1. Kritische Findings

### 1.1 Autorisierung: Editor nur client-seitig geschützt

Stand 17.12.2026: umgesetzt in `0001_rls_and_roles.sql`. Der Absatz beschreibt den August.
- Der einzige Schutz für `/editor` ist `requiresVerification` → `src/components/Auth/ProtectedRoute.tsx:44`.
- `isVerified` ist lediglich `!!user?.email_confirmed_at` (`src/infra/auth/AuthContext.tsx:40`). Es gibt **kein Rollenmodell** – jeder verifizierte User darf global Content erstellen/löschen.
- Alle Writes laufen mit dem **Anon-Key im Browser** (`src/infra/supabase/client.ts:17`).
- **Aktion:** RLS-Policies auf Supabase-Seite verifizieren/dokumentieren. Ohne RLS ist die Datenbank faktisch offen. Siehe auch `todo.rolesAndRights.md`.

### 1.2 Nicht-transaktionale DB-Writes

Stand 17.12.2026: die RPC liegt in `0002_atomic_round_rpcs.sql`. `VITE_ATOMIC_WRITES` ist aus, der alte Weg bleibt.
- `saveCompleteItem()` (`src/infra/utils/SupabaseLoader.ts:621–858`): Updatepfad löscht zuerst alle Items des Rounds (:670), legt sie danach neu an. Ein Fehler dazwischen hinterlässt einen Round mit **verlorenen Items**.
- `deleteRound()` (`SupabaseLoader.ts:240–281`): gleiche Muster ohne Rollback.
- **Aktion:** RPC/Stored Procedure in Postgres für atomare Writes nutzen.

### 1.3 🔴 Dependencies: 22 bekannte Schwachstellen
```
jspdf          <=4.2.0        critical (Arbitrary File Read via sourceMappingURL)
ws             8.0.0–8.20.1   high (Memory Disclosure, DoS)
brace-expansion               high (mehrere DoS-Advisories)
react-router   <=7.11.0       high
@babel/core    <=7.29.0       high
ajv            <6.14.0        moderate
+ weitere (low/moderate)
```
- **Aktion:** `npm audit fix` ausführen (alle sind ohne Breaking Change behebbar laut Audit-Output), danach `npm test`/Build verifizieren.

---

## 2. Hohe Findings

### 2.1 Fehlerbehandlung im SupabaseLoader
DB-Fehler werden still verschluckt – Loader geben bei Ausfall einfach `[]` zurück:
- `loadThemeIds` (:69), `loadAllThemeIdsBatch` (:100), `loadAllThemesForUniverse` (:980), `loadChapters` (:1081), `loadRounds` (:1132), `loadItemsForRounds` (:1168)
- Folge: UI kann „leerer Content" nicht von „DB-Ausfall" unterscheiden.
- Zusätzlich: stiller JSON-Fallback in `JSONLoader.ts:160,220,529` maskiert Produktionsfehler.

### 2.2 React Hooks Violations (Lint-Errors)
- `DetailView.tsx:791–794`, `EditorLayout.tsx:33`, `EditorSidebar.tsx:44–45`: `useEditorMobileSectionInitiallyOpen` wird **innerhalb von Callbacks** aufgerufen (`react-hooks/rules-of-hooks`) – potenziell Laufzeit-Bugs bei Re-Renders.
- 9× „Unused eslint-disable directive" (u.a. `GalaxyLayout.ts`, `DetailView.tsx:708`).

### 2.3 GameLoop-Churn in Game.tsx

Stand 17.12.2026: erledigt. Die Schleife gehört `GameSession` und hängt nicht mehr am Punktestand.
- Der Loop-Effekt (`Game.tsx:772`) hängt an Callbacks mit `score` in den Deps → bei **jedem Punktewechsel** wird der komplette RAF-Loop gestoppt und neu gestartet.
- Cleanup des Init-Effekts liest `gameLoop` aus stale Closure (immer `null`, `Game.tsx:565–570`) → toter Cleanup-Code.

### 2.4 Toter Code im src-Baum
- `src/components/GalaxyMap.tsx_dec` (~1500 Zeilen) + `GalaxyMap.css_dec` – komplett tot, wird von nichts importiert.
- `src/components/UniverseSelector.tsx` (+ CSS) – wird nirgends importiert.
- `src/effects/SpeedLines.ts.disabled`

### 2.5 ~100 `any`-Verwendungen
- Hotspots: `SupabaseLoader.ts` (`saveCompleteItem(item: any)`:621, `createUniverse/createTheme/createChapter`:1437–1516), `JSONWriter.ts`, gesamte Editor-Komponenten (`DetailView.tsx:845`, `MetadataEditor.tsx`).
- `database.types.ts` ist **handgeschrieben** und wird von keinem Client als Generic genutzt (`client.ts:17`, `contentClient.ts:29`) → keine typsichere Query-API.
- **Größter Einzelhebel:** generierte Supabase-Typen einführen (`supabase gen types typescript`).

### 2.6 Keine Tests, keine CI

Stand 17.12.2026: erledigt. Vitest mit 47 Tests, CI in `.github/workflows/ci.yml`. Lint ist bei 0 Fehlern und 80 Warnungen.
- 0 Test-Dateien, kein Test-Runner in `package.json`.
- `.github/workflows/` leer. Empfohlenes Minimal-Setup: `lint + tsc + build` bei Push/PR.

### 2.7 Repo-Hygiene Root
- ~5,5 MB CSV-Dumps im Git (`round_objects_export.csv` 3,1 MB, `items_export.csv` 1,9 MB, …).
- ~20 Legacy-Python-Skripte im Root (laut eigener Doku deprecated), `scripts/` existiert und ist **leer**.
- 9 `todo.*.md`-Dateien + 6 Bugfix/Feature-MDs + lose SQL-Migrationen im Root.

---

## 3. Mittlere Findings

| # | Finding | Referenz |
|---|---|---|
| 3.1 | Zwei parallele Supabase-Clients mit unterschiedlicher Env-Auflösung (`VITE_SUPABASE_*` vs. Content-Fallback) | `client.ts` vs. `contentClient.ts` |
| 3.2 | Doppelte Lade-Pfade JSON ↔ Supabase komplett vorgehalten; JSON-Parallelwelt sollte entfernt werden | `JSONLoader.ts:414,476` |
| 3.3 | Zwei Navigationssysteme. Stand 17.12.2026 erledigt: Galaxie, Planet und Spiel hängen an der URL. | `src/navigation/playLocation.ts`, `App.tsx` |
| 3.4 | Redirect-Param ungefiltert aus URL in `navigate()` (fehlende Allowlist auf `/`-Präfix) | `LoginScreen.tsx:23,62,76` |
| 3.5 | Inkonsistente Zugriffslogik: Game.tsx gibt Unverifizierten vollen Zugriff, LoginScreen verspricht Gegenteil, Gäste hart auf `freeTier` gefiltert | `Game.tsx:181–190`, `LoginScreen.tsx:188–193` |
| 3.6 | Gott-Komponenten: `DetailView.tsx` (3602 Zeilen), `Game.tsx` (1244), `TableView.tsx` (1740), `SupabaseLoader.ts` (1576), `ShooterEngine.ts` (1232) | – |
| 3.7 | `config.json` enthält tote Werte (`waveDuration`, `maxConcurrentObjects`, `collision.*` werden nicht gelesen); stattdessen hardcoded `new CollisionSystem(0.9)` – Diskrepanz zur Config (0.1) ist eine Fallmine | `config.json:9–15`, `ShooterEngine.ts:178` |
| 3.8 | Einheiten-Inkonsistenz `waveDuration`: Config 8 (s?) vs. DB/Editor 30000 (ms) | `config.json:10`, `SupabaseLoader.ts:1542` |
| 3.9 | Bundle: Main-Chunk 1219 KB (359 KB gzip) > 500-KB-Limit; dynamische Imports werden durch statische Imports andernorts neutralisiert (Build-Warnings) | `dist/`, Vite-Output |
| 3.10 | 314 `console.log`-Statements im src-Baum (Hotspot: `SupabaseLoader.ts` 69×) – Noise + minimale Performance-Kosten | – |
| 3.11 | Kein Objekt-Pooling trotz eigener Vorgabe; O(n²)-Brute-Force-Collision mit unnötigem `Math.sqrt` (bei ~10 Objekten okay) | `ShooterEngine.ts:520,1142`, `CollisionSystem.ts:18–31` |
| 3.12 | `database.types.ts` dokumentiert Schema-Typo `obsoloete_uuid` – Schema-Drift bleibt untypisiert sichtbar | `database.types.ts:45` |

---

## 4. Niedrige Findings

- `uploadContentBucketMedia.ts` liegt in `src/utils/media`, gehört in `scripts/`.
- UTF-8-Reparatur-Fix in `JSONLoader.ts:19–43` deutet auf Encoding-Problem an der Content-Quelle hin.
- Versionsdrift: package.json `0.3.1` vs. Commit-Messages/Settings-Anzeige `0.8.x`.
- Nach `signUp` sofortige Weiterleitung trotz unverifiziertem Account (`LoginScreen.tsx:66–77`).

---

## 5. Positive Befunde

- ✅ TypeScript strict mode aktiv (`strict`, `noUnusedLocals`, `noUnusedParameters`), Typecheck clean.
- ✅ `.env.local` korrekt gitignored; keine Secrets im Repo gefunden.
- ✅ Session-Handling sauber (`getSession` + `onAuthStateChange` mit Unsubscribe); E-Mail-Redirects fest auf `window.location.origin`.
- ✅ EventListener-Cleanup in Galaxy-Views korrekt; Delta-Cap im GameLoop korrekt.
- ✅ SQL-Injection praktisch unkritisch (PostgREST parametrisiert).
- ✅ Domain-Typen (`content.types.ts`, `game.types.ts`, `progress.types.ts`) ordentlich modelliert.
- ✅ Lazy Loading der Galaxie-Views umgesetzt.

---

## 6. Empfohlene Reihenfolge

1. **Sofort:** `npm audit fix`; RLS-Policies auf Supabase prüfen und dokumentieren (oder Rollenmodell + Server-seitige Absicherung planen → siehe `todo.rolesAndRights.md`).
2. **Diese Woche:** Rules-of-hooks-Errors fixen; Redirect-Validierung in LoginScreen; toten Code löschen (`*_dec`, `UniverseSelector`, `SpeedLines.disabled`); GameLoop-Deps in Game.tsx entkoppeln (Refs statt Deps).
3. **Kurzfristig:** Minimal-CI (lint + tsc + build); Fehlerbehandlung im SupabaseLoader (Errors werfen statt `[]`); atomare Writes via Postgres-RPC; ESLint auf 0 Warnings bringen oder Budget definieren.
4. **Mittelfristig:** Generierte Supabase-Typen; DetailView/Game/TableView splitten; JSON-Ladepfad entfernen; Root aufräumen (Skripte → `scripts/`, Dumps/Migrationen → `archiv` bzw. `docs/migrations/`); Test-Framework (z.B. Vitest) für Engine-Logik einführen; Code-Splitting für Bundle.
