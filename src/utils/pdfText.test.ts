import { describe, expect, it } from 'vitest';
import jsPDF from 'jspdf';
import { toPdfText, wrapPdfParagraphs, wrapPdfRuns } from '@/utils/pdfText';

describe('toPdfText', () => {
  it('maps punctuation that standard PDF fonts cannot draw', () => {
    expect(toPdfText('Konsum \u2013 „Glutamat“ \u2026')).toBe('Konsum - "Glutamat" ...');
    expect([...toPdfText('Nalmefen\u2019s Rezeptoren')].every(char => char.charCodeAt(0) <= 255)).toBe(true);
  });
});

describe('wrapPdfRuns', () => {
  it('wraps a bold word without letting the line grow past the measure', () => {
    const widthOf = (text: string, bold: boolean): number => text.length * (bold ? 2 : 1);
    const lines = wrapPdfRuns(
      [
        { text: 'Nalmefen', bold: true },
        { text: ' blockiert Opioidrezeptoren und reduziert die Trinkmenge deutlich', bold: false },
      ],
      24,
      widthOf,
    );
    for (const line of lines) {
      const width = line.reduce((sum, run) => sum + widthOf(run.text, run.bold), 0);
      expect(width).toBeLessThanOrEqual(24);
    }
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0][0]).toMatchObject({ text: 'Nalmefen', bold: true });
  });

  it('draws a long answer inside the page and keeps it in the standard font', () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    doc.setFontSize(10);
    const maxWidth = 170;
    const widthOf = (text: string, bold: boolean): number => {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      return doc.getTextWidth(text);
    };
    const source = 'Opiodantagonist, reduziert Trinkmenge \u2013 Nalmefen blockiert Opioidrezeptoren und senkt die Trinkmenge im Alltag.';
    const lines = wrapPdfParagraphs(source, 'Nalmefen', maxWidth, widthOf);
    let y = 20;
    for (const line of lines) {
      let x = 20;
      let width = 0;
      for (const run of line) {
        doc.setFont('helvetica', run.bold ? 'bold' : 'normal');
        doc.text(run.text, x, y);
        const runWidth = doc.getTextWidth(run.text);
        width += runWidth;
        x += runWidth;
      }
      expect(width).toBeLessThanOrEqual(maxWidth + 0.2);
      y += 5;
    }
    const bytes = Buffer.from(doc.output('arraybuffer'));
    expect(bytes.includes(Buffer.from('Nalmefen'))).toBe(true);
    expect(bytes.includes(Buffer.from('N\0a\0l\0m'))).toBe(false);
  });
});
