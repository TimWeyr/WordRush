# Farben der Begriffe

Die Farbe eines Begriffs erscheint erst nach dem Einsammeln im Shooter: Das Wort zerspringt in ihr und
wird im Rückblick zu einem Stern. Vor dem Treffer sehen alle Wörter gleich aus. Der Lernmodus behält Grün und Rot.

## `items.color` füllen

- Nur Lösungen (`object_type = 'correct'`) nutzen die Farbe. Bei Basis und Distraktoren leer lassen.
- Eine **Eigenfarbe** nur setzen, wenn der Begriff wirklich eine hat: Vereinsfarbe, Flagge, Naturstoff.
- Die Runde bekommt dann zusätzlich das Tag `eigenfarbe` in `rounds.meta_tags`. Ohne das Tag ignoriert das Spiel
  die Farbe, weil die meisten alten Werte zufällig erzeugt wurden.
- Alle Lösungen einer Runde mit Tag brauchen eine echte Farbe oder ein leeres Feld (`null`).
- Format `#rrggbb`. Zu dunkle Farben hellt das Spiel für den Nachthimmel selbst auf.

## Ohne Eigenfarbe

Der Begriff erbt die Farbe seines Mondes, die erste Farbe in `chapters.background_gradient`. Teilen sich Monde
eines Planeten dieselbe Farbe, dreht das Spiel den Farbton der weiteren Monde, auch auf der Karte.

## Sternbild

Jede im Shooter eingesammelte Lösung ist ein Stern ihres Mondes, einmal je Wort. Die Sterne liegen im Browser
(`wf_stars`), getrennt nach Konto und Gast. Sie wandern noch nicht auf andere Geräte.
