import { football } from './football';
import { psychiatry } from './psychiatry';
import type { UniverseStyle } from './style';

export { STAR_BOX } from './style';
export type { MistColors, UniverseStyle } from './style';

const plain: UniverseStyle = {
  mist: { left: [22, 102, 159], right: [98, 44, 159] },
  pulse: '#aedefe',
};

// To give a universe its own world, add a file next to football.ts and register its id here.
const styles = new Map<string, UniverseStyle>([
  ['psychiatrie', psychiatry], // Shown as ICD-10.
  ['psychiatrie_themen', psychiatry],
  ['fussball', football],
]);

export function skyStyle(universe: string): UniverseStyle {
  return styles.get(universe) ?? plain;
}
