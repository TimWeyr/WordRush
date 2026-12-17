# Performance, 16. Dezember 2026

Gemessen an der Session aus Phase 5, lokal auf `http://localhost:3000/`, Vite 8.4.4. Der Canvas-Puffer bleibt bei den CSS-Pixeln. Der DPR-Deckel wird hier entschieden und in Phase 8 auf die Zeichenfläche gelegt.

## Galaxie

Dieselbe Szene wie in der Baseline (19 Welten, laufende Bahn).

| Szene | Fläche | DPR | Schnitt | p95 | Maximum | über 50 ms |
|---|---|---|---|---|---|---|
| Baseline, Galaxie | 734×893 | 1,5 | 16,58 ms | 17,2 ms | 17,8 ms | 0 |
| Galaxie, Desktop | 734×894 | 1,25 | 33,26 ms | 33,5 ms | 33,9 ms | 0 |
| Galaxie, Telefon | 390×844 | 2 | 33,27 ms | 33,7 ms | 49,9 ms | 0 |

Der Desktop- und der Telefondurchgang sitzen auf einer festen 30-Hz-Folge. Die Abstände streuen kaum. Das ist die Bildwiederholung dieser Ansicht, nicht eine Galaxie, die plötzlich doppelt so viel rechnet. Die Baseline vom selben Tag lief mit etwa 60 Hz. Der Telefon-Canvas war 390×844, also die CSS-Pixel, nicht die 780×1688 Gerätepixel.

Heap nach dem Telefon-Durchgang: 49 MB. Die Baseline nannte 15,9 MB direkt nach 180 Galaxie-Frames.

## Spielsession

Gast, Universum Fußball, Thema Deutschland, Chaotic Mode, 34 freie Runden. Shooter, Gesundheit 10, Runde 1. Der Canvas ist gezeichnet. Während der Messung kollidiert das Schiff, die Gesundheit fällt auf 9, der Punktestand auf −100, die Kontextmeldung steht.

180 Frames, Fläche 734×894, DPR 1,25:

- Schnitt 37,72 ms, p95 33,8 ms, Maximum 756 ms
- Der p95 liegt auf derselben 33-ms-Folge wie die Galaxie. Der Schnitt ist höher, weil ein Frame 756 ms braucht. Das fällt mit der Kollision und der Kontextmeldung zusammen.
- Heap davor 31,1 MB, danach 31,9 MB

Eine zweite Runde ist in diesem Durchgang nicht angelaufen, weil die Meldung die Runde hält. Ein unbegrenztes Wachstum über viele Runden ist damit nicht belegt. In diesem einen Fenster steigt der Heap um unter 1 MB.

## Was der Frame nicht jedes Mal neu baut

- Der Kapitel-Verlauf wird einmal in eine Fläche gezeichnet und danach kopiert. Schlüssel sind Größe und Farbstopps.
- Die Breite des Basisworts wird gemessen, wenn Wort, Schrift oder verfügbare Breite sich ändern.

## DPR-Deckel

Höchstens das Zweifache der CSS-Pixel. Das Telefonprofil mit Faktor 2 bleibt auf der gleichen Folge, kein Frame über 50 ms. Der Deckel wird deshalb nicht unter 2 gesenkt. Layout, Kamera, Eingabe und Treffer bleiben in CSS-Pixeln. Die Zeichenfläche schaltet in Phase 8 um, nicht hier.
