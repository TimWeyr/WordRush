import { contrastRatio } from './colorStudio';

interface ContrastMeterProps {
  sky: string;
  laser: string;
  objectColor?: string;
}

export function ContrastMeter({ sky, laser, objectColor }: ContrastMeterProps) {
  return (
    <div className="editor-contrast" aria-label="Kontrast auf der Spielfläche">
      <ContrastRow label="Schrift" ratio={contrastRatio('#ffffff', sky)} />
      <ContrastRow label="Laser" ratio={contrastRatio(laser, sky)} />
      {objectColor ? <ContrastRow label="Objekt" ratio={contrastRatio(objectColor, sky)} /> : null}
    </div>
  );
}

function ContrastRow({ label, ratio }: { label: string; ratio: number | null }) {
  const width = ratio === null ? 0 : Math.min(100, (ratio / 7) * 100);
  const weak = ratio !== null && ratio < 2;
  return (
    <div className={`editor-contrast-row${weak ? ' editor-contrast-row--weak' : ''}`}>
      <span>{label}</span>
      <span className="editor-contrast-track">
        <span style={{ width: `${width}%` }} />
      </span>
      <span>{ratio === null ? '—' : ratio.toFixed(1)}</span>
    </div>
  );
}
