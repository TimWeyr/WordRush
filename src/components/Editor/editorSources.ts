/** True if value looks like a web URL (http(s) or www…) — „URL öffnen“ anzeigen */
export function isUrlOpenable(raw: string): boolean {
  const t = raw.trim();
  if (!t) return false;
  return /^https?:\/\//i.test(t) || /^www\./i.test(t);
}

export function openUrlFromSource(raw: string): void {
  const t = raw.trim();
  if (!t) return;
  let url = t;
  if (/^www\./i.test(t)) url = `https://${t}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

/** Meta `meta.source`: mehrere Einträge, getrennt durch `|` (URLs oder Freitext). */
export function splitMetaSourcePipe(raw: string): string[] {
  const s = raw ?? '';
  if (!s.trim()) return [''];
  return s.split('|').map((p) => p.trim());
}

export function joinMetaSourcePipe(lines: string[]): string {
  return lines.map((x) => x.trim()).filter((x) => x.length > 0).join('|');
}

export function countMetaSources(raw: string): number {
  return splitMetaSourcePipe(raw).filter((x) => x.trim()).length;
}
