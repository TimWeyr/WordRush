// PDF Export Utility
// Generates PDF reports for learning progress

import jsPDF from 'jspdf';
import type { Universe, Theme, Item } from '@/types/content.types';
import type { LearningState } from '@/types/progress.types';
import { jsonLoader } from '@/infra/utils/JSONLoader';
import { localProgressProvider } from '@/infra/providers/LocalProgressProvider';
import { getItemScore } from './ScoreCalculator';
import { getCurrentPdfSelection } from './pdfSelection';
import { toPdfText, wrapPdfParagraphs, wrapPdfRuns, type PdfRun } from './pdfText';

interface ExportScope {
  universe: Universe;
  theme?: Theme;
  chapterId?: string;
  items: Item[];
}

const INK: readonly [number, number, number] = [28, 36, 48];
const MUTED: readonly [number, number, number] = [109, 117, 128];
const RULE: readonly [number, number, number] = [214, 218, 224];
const CORRECT: readonly [number, number, number] = [40, 72, 58];
const DISTRACTOR: readonly [number, number, number] = [112, 74, 74];

interface PaintedLine {
  runs: PdfRun[];
  size: number;
  leading: number;
  color: readonly [number, number, number];
}

export class PDFExporter {
  private doc!: jsPDF;
  private pageWidth = 210;
  private pageHeight = 297;
  private marginLeft = 16;
  private marginRight = 16;
  private currentY = 16;
  private contentBottom = 277;
  private bodyStart = 16;
  private headerUniverse: Universe | null = null;
  private headerTheme: Theme | undefined;
  private headerChapterId: string | undefined;

  /**
   * Load items for export based on selection
   */
  static async loadItemsForExport(): Promise<ExportScope | null> {
    const selection = getCurrentPdfSelection();
    if (!selection || !selection.universeId) {
      throw new Error('Keine Auswahl gefunden. Bitte wähle zuerst ein Universum oder einen Planeten aus.');
    }

    const universe = await jsonLoader.loadUniverse(selection.universeId);
    if (!universe) {
      throw new Error(`Universum "${selection.universeId}" konnte nicht geladen werden.`);
    }

    const items: Item[] = [];

    // Normalize chapterId and themeId: treat empty strings as undefined
    const chapterId = selection.chapterId && selection.chapterId.trim() !== '' 
      ? selection.chapterId 
      : undefined;
    const themeId = selection.themeId && selection.themeId.trim() !== '' 
      ? selection.themeId 
      : undefined;

    // If chapter is selected, load only that chapter
    if (chapterId && themeId) {
      const theme = await jsonLoader.loadTheme(selection.universeId, themeId);
      if (!theme) {
        throw new Error(`Theme "${themeId}" konnte nicht geladen werden.`);
      }

      const chapterItems = await jsonLoader.loadChapter(
        selection.universeId,
        themeId,
        chapterId
      );
      items.push(...chapterItems);

      return {
        universe,
        theme,
        chapterId: chapterId,
        items
      };
    }

    // If theme is selected but no chapter, load all chapters of that theme
    if (themeId && !chapterId) {
      const theme = await jsonLoader.loadTheme(selection.universeId, themeId);
      if (!theme) {
        throw new Error(`Theme "${themeId}" konnte nicht geladen werden.`);
      }

      for (const chapterId of Object.keys(theme.chapters)) {
        const chapterItems = await jsonLoader.loadChapter(
          selection.universeId,
          themeId,
          chapterId
        );
        items.push(...chapterItems);
      }

      return {
        universe,
        theme,
        items
      };
    }

    // If only universe is selected, load all chapters from all themes
    if (selection.universeId && !themeId) {
      for (const themeId of universe.themes) {
        const theme = await jsonLoader.loadTheme(selection.universeId, themeId);
        if (!theme) continue;

        for (const chapterId of Object.keys(theme.chapters)) {
          const chapterItems = await jsonLoader.loadChapter(
            selection.universeId,
            themeId,
            chapterId
          );
          items.push(...chapterItems);
        }
      }

      return {
        universe,
        items
      };
    }

    throw new Error('Ungültige Auswahl. Bitte wähle ein Universum oder einen Planeten aus.');
  }


  private get contentWidth(): number {
    return this.pageWidth - this.marginLeft - this.marginRight;
  }

  private measure(text: string, bold: boolean): number {
    this.doc.setFont('helvetica', bold ? 'bold' : 'normal');
    return this.doc.getTextWidth(text);
  }

  private paintRuns(lines: PdfRun[][], size: number, color: readonly [number, number, number], leading: number): void {
    this.doc.setFontSize(size);
    for (const line of lines) {
      let x = this.marginLeft;
      for (const run of line) {
        const ink = run.color ?? color;
        this.doc.setFont('helvetica', run.bold ? 'bold' : 'normal');
        this.doc.setTextColor(ink[0], ink[1], ink[2]);
        this.doc.text(run.text, x, this.currentY);
        x += this.doc.getTextWidth(run.text);
      }
      this.currentY += leading;
    }
  }

  private paintHeader(): void {
    const universe = this.headerUniverse;
    if (!universe) return;
    const theme = this.headerTheme;
    const chapterId = this.headerChapterId;
    this.currentY = 16;
    this.doc.setCharSpace(0);

    if (theme) {
      const kicker = toPdfText(universe.name).toUpperCase();
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8);
      this.doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
      const tracked = this.doc.getTextWidth(kicker) + Math.max(0, kicker.length - 1) * 0.22;
      if (tracked <= this.contentWidth) {
        this.doc.setCharSpace(0.22);
        this.doc.text(kicker, this.marginLeft, this.currentY);
        this.doc.setCharSpace(0);
        this.currentY += 6;
      } else {
        const lines = wrapPdfRuns([{ text: kicker, bold: false }], this.contentWidth, (text, bold) => this.measure(text, bold));
        this.paintRuns(lines, 8, MUTED, 3.6);
        this.currentY += 1.5;
      }
    }

    const headline = toPdfText(theme?.name || universe.name);
    if (headline) {
      this.doc.setFontSize(13);
      const title = wrapPdfRuns(
        [{ text: headline, bold: true }],
        this.contentWidth,
        (text, bold) => this.measure(text, bold),
      );
      this.paintRuns(title, 13, INK, 5.6);
      const chapterTitle = theme && chapterId ? theme.chapters[chapterId]?.title || chapterId : '';
      const chapter = toPdfText(chapterTitle);
      if (theme && chapter && chapter !== toPdfText(theme.name)) {
        this.doc.setFontSize(10);
        const lines = wrapPdfRuns(
          [{ text: chapter, bold: false }],
          this.contentWidth,
          (text, bold) => this.measure(text, bold),
        );
        this.paintRuns(lines, 10, MUTED, 4.4);
      }
    }

    this.currentY += 1.2;
    this.doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    this.doc.setLineWidth(0.25);
    this.doc.line(this.marginLeft, this.currentY, this.pageWidth - this.marginRight, this.currentY);
    this.currentY += 7;
    this.bodyStart = this.currentY;
  }

  private finishPage(): void {
    const y = this.pageHeight - 11;
    this.doc.setCharSpace(0);
    this.doc.setDrawColor(RULE[0], RULE[1], RULE[2]);
    this.doc.setLineWidth(0.2);
    this.doc.line(this.marginLeft, y - 4.5, this.pageWidth - this.marginRight, y - 4.5);
    this.doc.setFont('helvetica', 'normal');
    this.doc.setFontSize(8);
    this.doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
    this.doc.text('WordRush  ·  Tim Weyrauch', this.marginLeft, y);
    const label = `Seite ${this.doc.getNumberOfPages()}`;
    this.doc.text(label, this.pageWidth - this.marginRight - this.doc.getTextWidth(label), y);
  }

  private newPage(): void {
    this.finishPage();
    this.doc.addPage();
    this.paintHeader();
  }

  private ensureSpace(needed: number): void {
    if (this.currentY + needed <= this.contentBottom) return;
    this.newPage();
  }

  private entryText(word: string, context: string): string {
    const safe = toPdfText(context);
    if (safe && word && safe.includes(word)) return safe;
    if (safe) return `${word} - ${safe}`;
    return word;
  }

  private layoutItem(item: Item, learningState: LearningState): PaintedLine[] {
    const score = getItemScore(item.id, item, learningState);
    const word = toPdfText(item.base.word || 'Eintrag');
    const meta = `   Level ${item.level}   ·   ${score.bestScore} / ${score.maxScore} Punkte`;
    this.doc.setFontSize(12);
    const title = wrapPdfRuns(
      [
        { text: word, bold: true, color: INK },
        { text: meta, bold: false, color: MUTED },
      ],
      this.contentWidth,
      (text, bold) => this.measure(text, bold),
    );
    const lines: PaintedLine[] = title.map(runs => ({ runs, size: 12, leading: 5.2, color: INK }));
    lines.push({ runs: [], size: 0, leading: 1.4, color: INK });

    const pushBody = (text: string, boldWord: string, color: readonly [number, number, number]): void => {
      this.doc.setFontSize(9.5);
      const wrapped = wrapPdfParagraphs(text, boldWord, this.contentWidth, (value, bold) => this.measure(value, bold));
      for (const runs of wrapped) lines.push({ runs, size: 9.5, leading: 4.15, color });
    };

    for (const correct of item.correct ?? []) {
      const answer = toPdfText((correct.entry.word || '').replace(/^[''`]+/, ''));
      const context = (correct.context || '').replace(/^[''`]+/, '');
      pushBody(this.entryText(answer, context), answer, CORRECT);
    }
    if ((item.correct?.length ?? 0) > 0 && (item.distractors?.length ?? 0) > 0) {
      lines.push({ runs: [], size: 0, leading: 1.3, color: INK });
    }
    for (const distractor of item.distractors ?? []) {
      const answer = toPdfText((distractor.entry.word || '').replace(/^[''`]+/, ''));
      const extra = (distractor.redirect || distractor.context || '').replace(/^[''`]+/, '');
      pushBody(this.entryText(answer, extra), answer, DISTRACTOR);
    }
    lines.push({ runs: [], size: 0, leading: 5.2, color: INK });
    return lines;
  }

  private paintItem(lines: PaintedLine[]): void {
    for (const line of lines) {
      if (line.runs.length === 0) {
        if (this.currentY + line.leading <= this.contentBottom) this.currentY += line.leading;
        continue;
      }
      this.ensureSpace(line.leading);
      this.doc.setFontSize(line.size);
      let x = this.marginLeft;
      for (const run of line.runs) {
        const ink = run.color ?? line.color;
        this.doc.setFont('helvetica', run.bold ? 'bold' : 'normal');
        this.doc.setTextColor(ink[0], ink[1], ink[2]);
        this.doc.text(run.text, x, this.currentY);
        x += this.doc.getTextWidth(run.text);
      }
      this.currentY += line.leading;
    }
  }

  /**
   * Generate PDF and trigger download
   */
  async generatePDF(): Promise<void> {
    try {
      // Create FRESH PDF document for each export (fixes cache issue)
      this.doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });
      this.pageWidth = this.doc.internal.pageSize.getWidth();
      this.pageHeight = this.doc.internal.pageSize.getHeight();
      this.contentBottom = this.pageHeight - 20;
      
      const scope = await PDFExporter.loadItemsForExport();
      if (!scope || scope.items.length === 0) {
        throw new Error('Keine Items zum Exportieren gefunden.');
      }

      const learningState = await localProgressProvider.getLearningState();

      this.headerUniverse = scope.universe;
      this.headerTheme = scope.theme;
      this.headerChapterId = scope.chapterId;
      this.paintHeader();

      let lastThemeId: string | undefined = scope.theme?.id;
      let lastChapterId: string | undefined = scope.chapterId;
      
      for (let i = 0; i < scope.items.length; i++) {
        const item = scope.items[i];
        const themeChanged = item.theme !== lastThemeId;
        const chapterChanged = item.chapter !== lastChapterId;
        
        if (themeChanged || chapterChanged) {
          if (themeChanged) {
            const loadedTheme = await jsonLoader.loadTheme(scope.universe.id, item.theme);
            if (loadedTheme) {
              this.headerTheme = loadedTheme;
              lastThemeId = item.theme;
            }
          }
          if (chapterChanged) {
            this.headerChapterId = item.chapter;
            lastChapterId = item.chapter;
          }
          if (i > 0) this.newPage();
        }
        
        const lines = this.layoutItem(item, learningState);
        const itemHeight = lines.reduce((sum, line) => sum + line.leading, 0);
        const room = this.contentBottom - this.currentY;
        if (this.currentY > this.bodyStart + 0.5 && itemHeight > room) this.newPage();
        this.paintItem(lines);
      }

      this.finishPage();

      // Generate filename
      let filename = scope.universe.name;
      if (scope.theme) {
        filename += `_${scope.theme.name}`;
      }
      if (scope.chapterId) {
        filename += `_${scope.chapterId}`;
      }
      filename = filename.replace(/[^a-z0-9]/gi, '_').toLowerCase();
      filename += '_wordrush.pdf';

      // Save PDF
      this.doc.save(filename);
    } catch (error) {
      console.error('PDF generation failed:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const pdfExporter = new PDFExporter();

