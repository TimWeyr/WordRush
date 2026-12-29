import { contrastRatio } from './colorStudio';

interface ContrastMeterProps {
  sky: string;
  laser: string;
  objectColor?: string;
}

export function ContrastMeter({ sky, laser, objectColor }: ContrastMeterProps) {
  return (
    <div className="editor-contrast" role="group" aria-label="Kontrast auf der Spielfläche (WCAG AA)">
      <ContrastRow label="Schrift" ratio={contrastRatio('#ffffff', sky)} minRatio={4.5} />
      <ContrastRow label="Laser" ratio={contrastRatio(laser, sky)} minRatio={3.0} />
      {objectColor ? <ContrastRow label="Objekt" ratio={contrastRatio(objectColor, sky)} minRatio={3.0} /> : null}
    </div>
  );
}

function ContrastRow({ label, ratio, minRatio }: { label: string; ratio: number | null; minRatio: number }) {
  const width = ratio === null ? 0 : Math.min(100, (ratio / 7) * 100);
  const weak = ratio !== null && ratio < minRatio;
  return (
    <div
      className={`editor-contrast-row${weak ? ' editor-contrast-row--weak' : ''}`}
      title={`${label}: Ziel mindestens ${minRatio.toFixed(1)}:1 (WCAG AA)`}
    >
      <span>{label}</span>
      <span className="editor-contrast-track">
        <span style={{ width: `${width}%` }} />
      </span>
      <span>{ratio === null ? '—' : `${ratio.toFixed(1)}:1`}</span>
    </div>
  );
}
