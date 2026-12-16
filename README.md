# WordRush

Educational 2D shooter game built with React + TypeScript + Canvas + Supabase.

Lerne Begriffe und Konzepte, indem du mit einem Raumschiff korrekte Objekte einsammelst und Distraktoren abschießt – organisiert in einer Galaxie aus Universen (Fächern), Planeten (Themen) und Monden (Kapiteln).

## Features

- **Galaxie-Navigation** – Rotierende Planeten-Orbit-Ansicht (`GalaxyUniverseView`) mit Inertia + Snapping, Planetenansicht mit Monden (`GalaxyPlanetView`) inkl. Pan & Zoom
- **Shooter-Gameplay** – Schiffssteuerung (Maus/Touch), Laser, Partikeleffekten, Screen Shake, Streak-System mit Schild-Bonus
- **Zwei Spielmodi** – Lernmodus (farbcodiert, 10% Punkte) und Shooter-Modus (Themenfarben, volle Punkte)
- **Adaptive Schwierigkeit** – Geschwindigkeit steigt bei erfolgreichen Wiederholungen
- **Content-Editor** (`/editor`) – Visueller Editor (Table View + Detail View) und Text Parser für Bulk-Import; Content liegt in Supabase
- **Authentication** – Supabase E-Mail/Passwort, E-Mail-Verifizierung, Passwort-Reset, Guest Mode mit Free-Tier-Inhalten
- **URL-Deep-Linking** – Universen filtern, direkt zu Thema/Modus/Preset springen (siehe unten)
- **PDF-Export** – Kapitelinhalt als Lernzettel exportieren

## Quick Start

```bash
npm install
npm run dev          # Dev Server auf http://localhost:3000
npm run build        # ProduktionBuild (tsc + vite build)
npm run preview      # Build lokal testen
npm run lint         # ESLint
```

### Supabase Setup

1. Projekt auf [supabase.com](https://supabase.com) anlegen
2. `.env.local` im Projektroot erstellen:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

3. Authentication → URL Configuration: Site URL `http://localhost:3000`, Redirect URL `http://localhost:3000/*`
4. Email Provider aktivieren

Ohne `.env.local` läuft die App im Guest Mode (Free-Tier-Inhalte).

> Alle Inhalte (Universes, Themes, Chapters, Items) werden in der **Supabase-Datenbank** gespeichert – nicht in JSON-Dateien. Inhalt wird über den Editor unter `/editor` erstellt. Siehe `docs/SUPABASE_CONTENT_SETUP.md`.

## Zugriffsebenen

| Ebene | Rechte |
|---|---|
| **Gast** | Free-Tier-Inhalte spielen, Progress in LocalStorage |
| **Registriert** | Alle Inhalte spielen |
| **Verifiziert** | Zusätzlich Vollzugriff auf den Editor (`/editor`) |

## Steuerung

**Desktop:** Maus bewegt das Schiff, Linksklick feuert, ESC beendet.
**Touch:** 1 Finger bewegt, zweiter Finger schießt.

### Spielablauf
1. Universe → Theme → Chapter in der Galaxie wählen
2. Modus & Preset wählen (zen/easy/medium/hard/custom)
3. Korrekte Objekte einsammeln (Berührung), Distraktoren abschießen
4. Streak von 5 aktiviert einen Schild; Reihenfolge-Bonus gibt x2 Punkte

## Projektstruktur

```
src/
├── components/        # React UI
│   ├── GalaxyUniverseView.tsx   # Orbit-Ansicht (Planeten)
│   ├── GalaxyPlanetView.tsx     # Planet mit Monden
│   ├── GalaxyRenderer.ts        # Canvas-Rendering (Sonne, Planeten, Monde)
│   ├── Game.tsx                 # Gameplay-Screen + HUD
│   └── Editor/                  # Content-Editor (/editor)
├── core/              # GameLoop, Renderer, CollisionSystem
├── entities/          # Ship, Laser, GameObjects, Particle
├── logic/             # ShooterEngine, LearningStateManager, GalaxyLayout
├── infra/
│   ├── supabase/      # Client(s)
│   ├── utils/         # SupabaseLoader, JSONLoader (Cache), SessionManager
│   ├── providers/     # ProgressProvider (LocalStorage)
│   └── auth/          # AuthContext
├── types/             # content/game/progress/database Typen
├── config/            # config.json, gameplayPresets.ts
└── effects/           # Starfield, NebulaCloud, ObjectTrail
```

## URL-Parameter

| Parameter | Wirkung | Beispiel |
|---|---|---|
| `universes` / `universeIds` | Nur diese Universen laden | `?universes=psychiatrie,englisch` |
| `universe` | Universe vorauswählen | `?universe=geschichte` |
| `theme` | Theme fokussieren | `?theme=f10_f19` |
| `mode` | Spielmodus (`lernmodus`/`shooter`) | `?mode=shooter` |
| `preset` | Preset (`zen`/`easy`/`medium`/`hard`/`custom`) | `?preset=hard` |

Beispiel: `?universe=psychiatrie&theme=f10_f19&mode=shooter&preset=hard`

## Dokumentation

| Dokument | Inhalt |
|---|---|
| [AGENTS.md](AGENTS.md) | Leitfaden für KI-Assistenten & Automatisierung |
| [TYPES.md](TYPES.md) | Typ-Dokumentation |
| [AUDIT.md](AUDIT.md) | Projekt-Audit (Stand Aug 2026) mit Findings & Prioritäten |
| [docs/](docs/) | Supabase-Setup, Migrationen, Performance-Notizen |
| [todo.*.md](.) | Offene Arbeitslisten (Editor, Mobile, Telemetrie, Rollen …) |

## Bekannte Einschränkungen

- Keine Audio-/Soundeffekte
- Keine Tests / kein CI-Workflow eingerichtet (siehe AUDIT.md)
- Progress-Sync zu Supabase noch nicht umgesetzt (nur LocalStorage)
- Web only (keine nativen Apps)

---

**Version:** 0.3.1 · **Stack:** React 18, TypeScript 5, Vite 5, Supabase JS 2
