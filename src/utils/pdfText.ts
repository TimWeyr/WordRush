export interface PdfRun {
  text: string;
  bold: boolean;
  color?: readonly [number, number, number];
}

type WidthOf = (text: string, bold: boolean) => number;

/** Standard PDF fonts only cover WinAnsi. Other characters otherwise stretch the line. */
export function toPdfText(value: string): string {
  return value
    .replace(/\u00ad/g, '')
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u2035]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u00a0\u202f\u2007\u2009]/g, ' ')
    .replace(/\u2190/g, '<-')
    .replace(/[\u2192\u2794\u27a1]/g, '->')
    .replace(/[\u0080-\u009f]/g, '')
    .replace(/[^\n\u0020-\u00ff]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function runsWithBold(text: string, word: string): PdfRun[] {
  if (!word || !text.includes(word)) return [{ text, bold: false }];
  const runs: PdfRun[] = [];
  let rest = text;
  while (rest.length > 0) {
    const index = rest.indexOf(word);
    if (index < 0) {
      runs.push({ text: rest, bold: false });
      break;
    }
    if (index > 0) runs.push({ text: rest.slice(0, index), bold: false });
    runs.push({ text: word, bold: true });
    rest = rest.slice(index + word.length);
  }
  return runs;
}

export function wrapPdfRuns(runs: PdfRun[], maxWidth: number, widthOf: WidthOf): PdfRun[][] {
  const lines: PdfRun[][] = [];
  let line: PdfRun[] = [];
  let used = 0;

  const commit = (): void => {
    const last = line[line.length - 1];
    if (last && /^\s+$/.test(last.text)) {
      used -= widthOf(last.text, last.bold);
      line.pop();
    }
    if (line.length > 0) lines.push(line);
    line = [];
    used = 0;
  };

  const add = (text: string, bold: boolean, color?: PdfRun['color']): void => {
    if (!text) return;
    if (/^\s+$/.test(text)) {
      if (line.length === 0) return;
      const space = widthOf(text, bold);
      if (used + space > maxWidth) {
        commit();
        return;
      }
      line.push({ text, bold, color });
      used += space;
      return;
    }

    const width = widthOf(text, bold);
    if (width > maxWidth && [...text].length > 1) {
      let chunk = '';
      for (const char of text) {
        const next = chunk + char;
        if (chunk && widthOf(next, bold) > maxWidth) {
          add(chunk, bold, color);
          chunk = char;
        } else {
          chunk = next;
        }
      }
      if (chunk) add(chunk, bold, color);
      return;
    }

    if (line.length > 0 && used + width > maxWidth) commit();
    line.push({ text, bold, color });
    used += width;
  };

  for (const run of runs) {
    for (const part of run.text.split(/(\s+)/)) add(part, run.bold, run.color);
  }
  commit();
  return lines;
}

export function wrapPdfParagraphs(
  text: string,
  boldWord: string,
  maxWidth: number,
  widthOf: WidthOf,
): PdfRun[][] {
  const safeWord = toPdfText(boldWord);
  const lines: PdfRun[][] = [];
  for (const paragraph of toPdfText(text).split('\n')) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;
    lines.push(...wrapPdfRuns(runsWithBold(trimmed, safeWord), maxWidth, widthOf));
  }
  return lines;
}
