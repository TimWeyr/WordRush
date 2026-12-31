/** One button for each thumb. The ship never moves in the quiz. */
export function DuelButtons({ onAim }: { onAim: (side: 0 | 1) => void }) {
  return <>
    {([0, 1] as const).map(side => <button key={side} type="button"
      className={'fire-button duel-button' + (side ? '' : ' left')}
      aria-label={side ? 'Rechten Begriff wählen' : 'Linken Begriff wählen'}
      onPointerDown={event => {
        event.preventDefault();
        onAim(side);
      }}>
      <svg viewBox="0 0 40 40" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="2.6"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={side ? 'M21 11l9 9-9 9M29 20H10' : 'M19 11l-9 9 9 9M11 20h19'}/>
      </svg>
    </button>)}
  </>;
}
