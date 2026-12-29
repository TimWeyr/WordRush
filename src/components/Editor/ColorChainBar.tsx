export type ChainLevel = 'universe' | 'theme' | 'chapter' | 'object';

interface ColorChainBarProps {
  universe?: string;
  theme?: string;
  chapter?: string;
  object?: string;
  skyWinner: ChainLevel;
  onOpen: (level: ChainLevel) => void;
}

const LABELS: Record<ChainLevel, string> = {
  universe: 'Universum',
  theme: 'Thema',
  chapter: 'Kapitel',
  object: 'Objekt',
};

export function ColorChainBar({ universe, theme, chapter, object, skyWinner, onOpen }: ColorChainBarProps) {
  const chips: { level: ChainLevel; color?: string }[] = [
    { level: 'universe', color: universe },
    { level: 'theme', color: theme },
    { level: 'chapter', color: chapter },
    { level: 'object', color: object },
  ];
  return (
    <div className="editor-chain" role="group" aria-label="Farbkette">
      {chips.map(chip => (
        <button
          key={chip.level}
          type="button"
          aria-current={chip.level === skyWinner ? 'true' : undefined}
          className={`editor-chain-chip${chip.level === skyWinner ? ' editor-chain-chip--live' : ''}`}
          onClick={() => onOpen(chip.level)}
          disabled={!chip.color && chip.level !== 'object'}
        >
          <span className="editor-chain-swatch" style={{ background: chip.color || 'transparent' }} />
          <span>{LABELS[chip.level]}</span>
        </button>
      ))}
    </div>
  );
}
